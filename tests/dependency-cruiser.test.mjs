import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');
const depcruise = () => spawnSync(process.execPath, ['scripts/depcruise.mjs'], { cwd: root, encoding: 'utf8' });
const output = ({ stdout, stderr }) => `${stdout}${stderr}`;

test('the apps pass dependency-cruiser', () => {
  const result = depcruise();
  assert.equal(result.status, 0, output(result));
});

test('npm run lint runs dependency-cruiser, and still leaves stylelint its own command', async () => {
  const { scripts } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const commands = scripts.lint.split(' && ');
  assert.ok(commands.some((command) => command.startsWith('stylelint')));
  assert.equal(scripts.deps, 'node scripts/depcruise.mjs');
  assert.ok(commands.includes('npm run deps'));
});

// One run for every rule: each probe breaks a single rule, and the report must name that rule and that file
test('dependency-cruiser reports each way an import can leave an app', async () => {
  const id = randomBytes(4).toString('hex');
  const folder = join(root, 'apps/blog/src/shared');
  const probes = {
    // stylelint is a root devDependency, hoisted into node_modules: it resolves here and fails in a deploy that installs the blog alone
    'npm-no-pkg': `import stylelint from 'stylelint';\n\nexport const value = stylelint;\n`,
    // @electric-sql/pglite is a blog devDependency, so it is declared, but not for code that ships
    'not-to-dev-dep': `import { PGlite } from '@electric-sql/pglite';\n\nexport const value = PGlite;\n`,
    'not-to-unresolvable': `import { nothing } from './does-not-exist-${id}';\n\nexport const value = nothing;\n`,
    'no-circular': `import { other } from './probe-${id}-circular-b';\n\nexport const value = other;\n`,
    'no-cross-app': `import { siteUrl } from '../../../landing/src/shared/env';\n\nexport const value = siteUrl;\n`,
  };
  const files = Object.fromEntries(Object.keys(probes).map((rule) => [rule, join(folder, `probe-${id}-${rule}.ts`)]));
  files.circularB = join(folder, `probe-${id}-circular-b.ts`);
  // A cycle that closes through a type-only import is erased by TypeScript: it must not be reported
  files.typedA = join(folder, `probe-${id}-typed-a.ts`);
  files.typedB = join(folder, `probe-${id}-typed-b.ts`);
  try {
    await mkdir(folder, { recursive: true });
    await Promise.all(Object.entries(probes).map(([rule, code]) => writeFile(files[rule], code)));
    await writeFile(files.circularB, `import { value } from './probe-${id}-no-circular';\n\nexport const other = value;\n`);
    await writeFile(files.typedA, `import type { Shape } from './probe-${id}-typed-b';\n\nexport const value: Shape = { name: 'a' };\nexport type Own = { size: number };\n`);
    await writeFile(files.typedB, `import { value } from './probe-${id}-typed-a';\n\nexport type Shape = { name: string };\nexport const again = value;\n`);
    const result = depcruise();
    assert.notEqual(result.status, 0, 'dependency-cruiser passed a file that breaks five rules');
    const report = output(result);
    // A cycle is reported from the file where the walk found it, so either end of the pair names it
    const reported = { 'no-circular': `probe-${id}-(?:no-circular|circular-b)` };
    for (const rule of Object.keys(probes)) {
      assert.match(report, new RegExp(`error ${rule}: apps/blog/src/shared/${reported[rule] ?? `probe-${id}-${rule}`}\\.ts`), `no ${rule} for its probe in:\n${report}`);
    }
    assert.doesNotMatch(report, new RegExp(`probe-${id}-typed`), 'a cycle through a type-only import was reported');
    assert.match(report, /dependency-cruiser failed in: apps\/blog\n/);
  } finally {
    await Promise.all(Object.values(files).map((file) => rm(file, { force: true })));
  }
});

test('a package that imports an app is reported', async () => {
  const existed = await stat(join(root, 'packages')).then(() => true, () => false);
  const name = `probe-${randomBytes(4).toString('hex')}`;
  const folder = join(root, 'packages', name);
  try {
    await mkdir(join(folder, 'src'), { recursive: true });
    await writeFile(join(folder, 'tsconfig.json'), '{ "compilerOptions": { "moduleResolution": "bundler", "module": "esnext" } }\n');
    await writeFile(join(folder, 'package.json'), `{ "name": "${name}", "private": true }\n`);
    await writeFile(join(folder, 'src/index.ts'), `import { siteUrl } from '../../../apps/blog/src/shared/env';\n\nexport const value = siteUrl;\n`);
    const result = depcruise();
    assert.notEqual(result.status, 0);
    assert.match(output(result), new RegExp(`error packages-not-to-apps: packages/${name}/src/index\\.ts`));
  } finally {
    await rm(folder, { recursive: true, force: true });
    if (!existed) await rmdir(join(root, 'packages')).catch(() => {});
  }
});
