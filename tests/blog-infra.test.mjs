import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');
const read = (path) => readFile(join(root, path), 'utf8');
const readJSON = async (path) => JSON.parse(await read(path));

// The run block of the step with this name, as bash would receive it (a YAML literal block, dedented by its first line)
const stepScript = (workflow, name) => {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => line.trimEnd().endsWith(`- name: ${name}`));
  assert.ok(start >= 0, `no step named "${name}"`);
  const run = lines.findIndex((line, index) => index > start && /^\s+run: \|$/.test(line));
  const indent = /^(\s*)/.exec(lines[run + 1])[1].length;
  const body = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== '' && !line.startsWith(' '.repeat(indent))) break;
    body.push(line.slice(indent));
  }
  return body.join('\n');
};

const runBash = async (script, env) => {
  const dir = await mkdtemp(join(tmpdir(), 'blog-guard-'));
  try {
    const output = join(dir, 'output');
    const result = spawnSync('bash', ['-eo', 'pipefail', '-c', script], { encoding: 'utf8', env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, ...env } });
    const written = await readFile(output, 'utf8').catch(() => '');
    return { status: result.status, stdout: result.stdout, ready: /^ready=(\w+)$/m.exec(written)?.[1] };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

const workflows = ['check', 'blog-migrate', 'blog-backup'];
const text = Object.fromEntries(await Promise.all(workflows.map(async (name) => [name, await read(`.github/workflows/${name}.yml`)])));

test("the blog's netlify.toml builds the blog and rebuilds only for its own changes", async () => {
  const toml = await read('apps/blog/netlify.toml');
  assert.match(toml, /^\s*command = "npm run build -w apps\/blog && node apps\/blog\/scripts\/netlify-asset-prefix\.mjs"$/m);
  const ignore = /^\s*ignore = '(.+)'$/m.exec(toml)?.[1];
  assert.ok(ignore, 'netlify.toml has no ignore rule');
  assert.match(ignore, /-- apps\/blog package\.json package-lock\.json$/, 'the ignore rule must list the app, the root package.json and the lockfile');
  // The landing's rule, with its own folder: same logic, same refs
  const landing = /^\s*ignore = '(.+)'$/m.exec(await read('apps/landing/netlify.toml'))[1];
  assert.equal(ignore, landing.replace('apps/landing', 'apps/blog'));
});

test('the Netlify build publishes .next/static under the assetPrefix recorded by the build', async () => {
  const app = await mkdtemp(join(tmpdir(), 'blog-asset-prefix-'));
  try {
    await mkdir(join(app, '.next/static/chunks'), { recursive: true });
    await writeFile(join(app, '.next/static/chunks/a.css'), 'body{}');
    await writeFile(join(app, '.next/required-server-files.json'), JSON.stringify({ config: { assetPrefix: '/blog-static' } }));
    await mkdir(join(app, 'public/blog-static/stale'), { recursive: true });
    const result = spawnSync(process.execPath, [join(root, 'apps/blog/scripts/netlify-asset-prefix.mjs'), app], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await readFile(join(app, 'public/blog-static/_next/static/chunks/a.css'), 'utf8'), 'body{}');
    await assert.rejects(access(join(app, 'public/blog-static/stale')), 'a stale copy is replaced, not merged');
    // The value the script reads is the one next.config.ts sets
    assert.match(await read('apps/blog/next.config.ts'), /^\s*assetPrefix: '\/blog-static',$/m);
  } finally {
    await rm(app, { recursive: true, force: true });
  }
});

test("the blog's netlify.toml holds no secret, no context override and no redirect of its own host", async () => {
  const toml = (await read('apps/blog/netlify.toml')).split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
  // The landing's rewrites target this site's *.netlify.app host: sending it to www would loop the mount
  assert.doesNotMatch(toml, /\[\[redirects\]\]/);
  assert.doesNotMatch(toml, /\[context|\[build\.environment|\[template\.environment/);
});

// The copy of .next/static under the assetPrefix is a plain public file to Netlify, so it needs the header the runtime gives only to /_next/static.
// The path comes from next.config.ts: a new prefix without its rule would bring back a check of every font on every page load
test('only the hashed files under the assetPrefix are cached for good, and no page is', async () => {
  const toml = (await read('apps/blog/netlify.toml')).split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
  const prefix = /^\s*assetPrefix: '(.+)',$/m.exec(await read('apps/blog/next.config.ts'))[1];
  const rules = toml.split('[[headers]]').slice(1).map((rule) => rule.split(/^\[(?!headers\.values)/m)[0]);
  assert.equal(rules.length, 1);
  const [, path] = /^\s*for = "(.+)"$/m.exec(rules[0]);
  assert.equal(path, `${prefix}/_next/static/*`);
  assert.deepEqual([...rules[0].matchAll(/^\s*([\w-]+) = "(.+)"$/gm)].map(([, name, value]) => [name, value]), [['for', path], ['Cache-Control', 'public, max-age=31536000, immutable']]);
});

test('R2 CORS lets only the blog origin PUT, with the header the presigned upload signs', async () => {
  const { rules } = await readJSON('apps/blog/infra/r2-cors.json');
  assert.equal(rules.length, 1);
  assert.deepEqual(rules[0].allowed, { origins: ['https://www.rutaopta.org'], methods: ['PUT'], headers: ['Content-Type'] });
  assert.deepEqual(rules[0].exposeHeaders, ['ETag']);
  assert.ok(rules[0].maxAgeSeconds > 0 && rules[0].maxAgeSeconds <= 86400);
});

test('R2 lifecycle expires the private uploads after a day and the encrypted backups after 35, aborts unfinished multipart uploads after 7, and nothing else', async () => {
  const only = async (file) => {
    const { rules } = await readJSON(`apps/blog/infra/${file}`);
    assert.equal(rules.length, 2);
    const [rule, abort] = rules;
    // `set` replaces the whole configuration, the rule every new bucket comes with included, so the file carries that rule too
    assert.deepEqual(abort, { id: 'abort-incomplete-multipart-uploads', enabled: true, conditions: { prefix: '' }, abortMultipartUploadsTransition: { condition: { type: 'Age', maxAge: 7 * 86400 } } });
    assert.equal(rule.enabled, true);
    assert.deepEqual(Object.keys(rule).toSorted(), ['conditions', 'deleteObjectsTransition', 'enabled', 'id']);
    assert.deepEqual(Object.keys(rule.conditions), ['prefix']);
    assert.equal(rule.deleteObjectsTransition.condition.type, 'Age');
    return { prefix: rule.conditions.prefix, days: rule.deleteObjectsTransition.condition.maxAge / 86400 };
  };
  assert.deepEqual(await only('r2-lifecycle.json'), { prefix: 'uploads/', days: 1 });
  assert.deepEqual(await only('r2-backups-lifecycle.json'), { prefix: 'backups/', days: 35 });
});

test('workflows name a secret only to hand it to an environment variable, never to print it', () => {
  for (const [name, source] of Object.entries(text)) {
    const uses = source.split('\n').filter((line) => /secrets\./.test(line) && !/^\s*#/.test(line));
    for (const line of uses) {
      assert.match(line, /^\s+[A-Z][A-Z0-9_]*: \$\{\{ secrets\.[A-Z][A-Z0-9_]* \}\}$/, `${name}: "${line.trim()}" uses a secret outside an env mapping`);
    }
    assert.doesNotMatch(source, /(echo|printf|cat)[^\n]*\$\{\{ *secrets\./);
    assert.doesNotMatch(source, /\bset -x\b|--debug|ACTIONS_STEP_DEBUG/, `${name}: a trace would print expanded secrets`);
  }
  // The only secrets the blog workflows read: a database URL, the age public key and the backup bucket's S3 credentials
  const names = new Set([...text['blog-migrate'].matchAll(/secrets\.([A-Z0-9_]+)/g), ...text['blog-backup'].matchAll(/secrets\.([A-Z0-9_]+)/g)].map(([, secret]) => secret));
  assert.deepEqual([...names].toSorted(), [
    'BLOG_BACKUP_AGE_RECIPIENT',
    'BLOG_BACKUP_R2_ACCESS_KEY_ID',
    'BLOG_BACKUP_R2_ACCOUNT_ID',
    'BLOG_BACKUP_R2_BUCKET',
    'BLOG_BACKUP_R2_SECRET_ACCESS_KEY',
    'BLOG_DATABASE_URL_UNPOOLED',
    'GITHUB_TOKEN',
  ]);
});

test('the check workflow builds, tests and budgets the blog in its own jobs, and the check named blog passes only when both did', () => {
  const [, blog = '', gate = ''] = /\n {2}blog-parts:\n([\s\S]*?)\n {2}blog:\n([\s\S]*)$/.exec(text.check) ?? [];
  assert.ok(blog && gate, 'no blog jobs');
  for (const command of ['npm run db:migrate -w apps/blog', 'npm run db:seed -w apps/blog', 'npm run build -w apps/blog', 'npm run ${{ matrix.part }} -w apps/blog']) {
    assert.ok(blog.includes(`run: ${command}`) || blog.includes(`          ${command}`), `the blog job never runs ${command}`);
  }
  // Nothing outside this repository's stand-ins: no secret in the blog's job, and the database is the in-memory one
  assert.doesNotMatch(blog, /secrets\.(?!GITHUB_TOKEN)/);
  assert.match(blog, /local-db\.mjs --memory/);
  assert.match(blog, /^ {8}part: \[e2e, budget\]$/m);
  assert.doesNotMatch(blog, /continue-on-error/);
  // main requires `blog`: a skipped check counts as passed on GitHub, so it always runs and asks for success by name
  assert.match(gate, /^ {4}needs: blog-parts$/m);
  assert.match(gate, /^ {4}if: always\(\)$/m);
  assert.match(gate, /run: test "\$RESULT" = success/);
  assert.match(gate, /RESULT: \$\{\{ needs\.blog-parts\.result \}\}/);
});

test('the migrate workflow waits instead of cancelling, runs on the blog migrations and the unpooled endpoint', () => {
  const source = text['blog-migrate'];
  assert.match(source, /concurrency:\n {2}group: blog-migrate\n {2}cancel-in-progress: false/);
  assert.match(source, /paths: \['apps\/blog\/drizzle\/\*\*'\]/);
  assert.match(source, /branches: \[main\]/);
  assert.match(source, /workflow_dispatch:/);
  assert.match(source, /DATABASE_URL_UNPOOLED: \$\{\{ secrets\.BLOG_DATABASE_URL_UNPOOLED \}\}/);
  assert.match(source, /run: npm run db:migrate -w apps\/blog/);
  // An environment is created on first use: that is a settings change the owner makes (docs/runbooks/blog-infra.md)
  assert.doesNotMatch(source, /^\s+environment:/m);
});

// A job-level env reaches every step, and `npm ci` runs install scripts of the dependency tree (and the root `prepare`) with it: a compromised
// package would read the Neon owner credential. Only the guard (which tests it) and the migration (which uses it) get it
test('the migrate workflow gives the database URL to the two steps that read it and to nothing else, never to the job', () => {
  const [header, steps] = text['blog-migrate'].split(/^ {4}steps:\n/m);
  assert.ok(steps, 'the job has no steps');
  assert.doesNotMatch(header, /DATABASE_URL_UNPOOLED|BLOG_DATABASE_URL_UNPOOLED/, 'the job-level env holds the database URL');
  const holders = steps.split(/^ {6}- /m).slice(1).filter((block) => block.includes('secrets.BLOG_DATABASE_URL_UNPOOLED'));
  assert.equal(holders.length, 2);
  assert.ok(holders.some((block) => block.includes('name: Is the database secret set')));
  assert.ok(holders.some((block) => block.includes('run: npm run db:migrate -w apps/blog')));
  for (const block of holders) assert.match(block, /\n {8}env:\n {10}DATABASE_URL_UNPOOLED: \$\{\{ secrets\.BLOG_DATABASE_URL_UNPOOLED \}\}/);
});

test('the migrate workflow ends green until its secret exists, and refuses the pooled endpoint', async () => {
  const guard = stepScript(text['blog-migrate'], 'Is the database secret set');
  assert.deepEqual(await runBash(guard, { DATABASE_URL_UNPOOLED: '' }), { status: 0, stdout: '::notice::BLOG_DATABASE_URL_UNPOOLED is not set, so nothing was migrated (docs/runbooks/blog-infra.md, Neon).\n', ready: 'false' });
  const set = await runBash(guard, { DATABASE_URL_UNPOOLED: 'postgres://role@ep-quiet-cell.us-east-2.aws.neon.tech/db' });
  assert.equal(set.ready, 'true');
  assert.equal(set.stdout, '');
  const pooled = await runBash(guard, { DATABASE_URL_UNPOOLED: 'postgres://role@ep-quiet-cell-pooler.us-east-2.aws.neon.tech/db' });
  assert.notEqual(pooled.status, 0);
  assert.equal(pooled.ready, undefined);
});

test('the backup workflow is nightly, never uploads the dump as an artifact and stops on a failed pipe', () => {
  const source = text['blog-backup'];
  assert.match(source, /schedule:\n\s+#.*\n(\s+#.*\n)*\s+- cron: '\d+ \d+ \* \* \*'/);
  assert.doesNotMatch(source, /minute: 0|cron: '0 /, 'a schedule on the hour is delayed or dropped');
  assert.doesNotMatch(source, /upload-artifact/, 'a public repository\'s artifacts can be downloaded');
  assert.match(source, /defaults:\n {2}run:\n(\s+#.*\n)?\s+shell: bash/);
  assert.match(source, /set -euo pipefail/);
  assert.match(source, /pg_dump --format=custom --no-owner --no-acl "\$DATABASE_URL_UNPOOLED" \| age --recipient "\$AGE_RECIPIENT" > /);
  assert.match(source, /AWS_REQUEST_CHECKSUM_CALCULATION: when_required/);
  // age is downloaded from its release: a version and a checksum, so a moved tag cannot change what runs on the dump
  assert.match(source, /AGE_VERSION: v\d+\.\d+\.\d+/);
  assert.match(source, /AGE_SHA256: [0-9a-f]{64}$/m);
  assert.match(source, /sha256sum --check --status/);
  assert.match(source, /concurrency:\n {2}group: blog-backup\n {2}cancel-in-progress: false/);
});

const allSix = {
  DATABASE_URL_UNPOOLED: 'postgres://role@ep-quiet-cell.us-east-2.aws.neon.tech/db',
  AGE_RECIPIENT: 'age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq',
  R2_ACCOUNT_ID: 'acct-0001',
  R2_BUCKET: 'bucket-0001',
  AWS_ACCESS_KEY_ID: 'akid-0001',
  AWS_SECRET_ACCESS_KEY: 'sk-0001',
};

test('the backup workflow skips with a notice when no secret is set, fails when only some are, and never prints a value', async () => {
  const guard = stepScript(text['blog-backup'], 'Are the secrets set');
  const none = await runBash(guard, Object.fromEntries(Object.keys(allSix).map((name) => [name, ''])));
  assert.equal(none.status, 0);
  assert.equal(none.ready, 'false');
  assert.match(none.stdout, /^::notice::No backup secret is set/);
  assert.equal((await runBash(guard, allSix)).ready, 'true');

  const some = await runBash(guard, { ...allSix, R2_BUCKET: '' });
  assert.notEqual(some.status, 0);
  assert.match(some.stdout, /::error::These repository secrets are missing: BLOG_BACKUP_R2_BUCKET\./);
  for (const value of Object.values(allSix)) assert.ok(!some.stdout.includes(value), `the guard printed ${value}`);

  const privateKey = await runBash(guard, { ...allSix, AGE_RECIPIENT: 'AGE-SECRET-KEY-1QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ' });
  assert.notEqual(privateKey.status, 0);
  assert.ok(!privateKey.stdout.includes('QQQQQQQQ'), 'the guard printed the private key it refused');
  assert.notEqual((await runBash(guard, { ...allSix, DATABASE_URL_UNPOOLED: 'postgres://role@ep-quiet-cell-pooler.us-east-2.aws.neon.tech/db' })).status, 0);
});

const runbooks = ['docs/runbooks/blog-infra.md', 'docs/runbooks/blog-restore-drill.md'];
const runbookText = Object.fromEntries(await Promise.all(runbooks.map(async (path) => [path, await read(path)])));

test('every repository path a runbook names exists', async () => {
  for (const [runbook, source] of Object.entries(runbookText)) {
    const paths = [...source.matchAll(/`((?:apps|docs|scripts|tests|\.github)\/[^`\s*<>$]+)`/g)].map(([, path]) => path.replace(/[.,;:]$/, ''));
    assert.ok(paths.length > 0, `${runbook} names no path`);
    for (const path of paths) await access(join(root, path)).catch(() => assert.fail(`${runbook} names ${path}, which does not exist`));
  }
});

test('the runbook lists every secret the workflows read, and every secret it lists is read', () => {
  const read = new Set(['blog-migrate', 'blog-backup'].flatMap((name) => [...text[name].matchAll(/secrets\.(BLOG_[A-Z0-9_]+)/g)].map(([, secret]) => secret)));
  const listed = new Set([...runbookText['docs/runbooks/blog-infra.md'].matchAll(/`(BLOG_[A-Z0-9_]+)`/g)].map(([, secret]) => secret));
  // Settings the runbook names, not secrets a workflow reads
  for (const setting of ['BLOG_INDEXING', 'BLOG_LOCAL_RUN', 'BLOG_DEPLOY_CONTEXT']) listed.delete(setting);
  assert.deepEqual([...listed].toSorted(), [...read].toSorted());
});

test('the runbook applies the R2 files that exist, with wrangler 4, and no secret value appears in either runbook', () => {
  const infra = runbookText['docs/runbooks/blog-infra.md'];
  for (const [verb, file] of [['cors', 'r2-cors.json'], ['lifecycle', 'r2-lifecycle.json'], ['lifecycle', 'r2-backups-lifecycle.json']]) {
    assert.match(infra, new RegExp(`wrangler@4 r2 bucket ${verb} set <[a-z-]+> --file apps/blog/infra/${file}`));
  }
  for (const source of Object.values(runbookText)) {
    assert.doesNotMatch(source, /AGE-SECRET-KEY-1[0-9A-Z]{20,}|age1[0-9a-z]{58}|postgres(ql)?:\/\/[^\s<]+:[^\s<@]+@/, 'a runbook holds something that looks like a secret');
  }
});
