import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import './support/next-resolution.mjs';

const config = pathToFileURL(join(import.meta.dirname, '../apps/landing/next.config.ts')).href;
let run = 0;
// A new query string is a new module, so Node evaluates the file again under the env of each case
const load = () => import(`${config}?case=${++run}`);

const withEnv = async (env, check) => {
  const saved = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
  const apply = (values) => Object.entries(values).forEach(([name, value]) => (value === undefined ? delete process.env[name] : (process.env[name] = value)));
  try {
    apply(env);
    await check();
  } finally {
    apply(saved);
  }
};

test('next.config.ts throws for a production build without WAITLIST_ADAPTER=live', async () => {
  const message = 'Production builds need WAITLIST_ADAPTER=live (Netlify, Production context).';
  await withEnv({ CONTEXT: 'production', WAITLIST_ADAPTER: undefined }, () => assert.rejects(load(), { message }));
  await withEnv({ CONTEXT: 'production', WAITLIST_ADAPTER: 'fake' }, () => assert.rejects(load(), { message }));
  await withEnv({ CONTEXT: 'production', WAITLIST_ADAPTER: 'live' }, () => assert.doesNotReject(load()));
  // next dev, the e2e's next start and a local next build have no CONTEXT; deploy previews run fake
  await withEnv({ CONTEXT: undefined, WAITLIST_ADAPTER: undefined }, () => assert.doesNotReject(load()));
  await withEnv({ CONTEXT: 'deploy-preview', WAITLIST_ADAPTER: 'fake' }, () => assert.doesNotReject(load()));
});

test('next.config.ts throws for a deploy preview or branch deploy with WAITLIST_ADAPTER=live', async () => {
  const message = 'Deploy previews and branch deploys must not run WAITLIST_ADAPTER=live: set it for the Production context only.';
  await withEnv({ CONTEXT: 'deploy-preview', WAITLIST_ADAPTER: 'live' }, () => assert.rejects(load(), { message }));
  await withEnv({ CONTEXT: 'branch-deploy', WAITLIST_ADAPTER: 'live' }, () => assert.rejects(load(), { message }));
  // netlify dev sets CONTEXT=dev, and testing live locally stays possible
  await withEnv({ CONTEXT: 'dev', WAITLIST_ADAPTER: 'live' }, () => assert.doesNotReject(load()));
  await withEnv({ CONTEXT: 'deploy-preview', WAITLIST_ADAPTER: 'fake' }, () => assert.doesNotReject(load()));
});

test('next.config.ts inlines the deploy context, which tells staging from production', async () => {
  const inlined = async (env) => {
    let value;
    await withEnv(env, async () => {
      value = (await load()).default.env.DEPLOY_CONTEXT;
    });
    return value;
  };
  assert.equal(await inlined({ CONTEXT: 'branch-deploy', WAITLIST_ADAPTER: 'fake' }), 'branch-deploy');
  assert.equal(await inlined({ CONTEXT: 'production', WAITLIST_ADAPTER: 'live' }), 'production');
  // Never undefined: Next would skip it and the runtime environment would answer instead
  assert.equal(await inlined({ CONTEXT: undefined, WAITLIST_ADAPTER: undefined }), '');
});

test('next.config.ts inlines the address of the deploy context as SITE_URL', async () => {
  const urls = { URL: 'https://www.rutaopta.org', DEPLOY_PRIME_URL: 'https://deploy-preview-12--rutaopta.netlify.app' };
  const siteUrl = async (env) => {
    let value;
    await withEnv({ ...urls, ...env }, async () => {
      value = (await load()).default.env.SITE_URL;
    });
    return value;
  };
  assert.equal(await siteUrl({ CONTEXT: 'production', WAITLIST_ADAPTER: 'live' }), urls.URL);
  // A preview's canonical, Open Graph and JSON-LD point at the preview, where its new files exist; Netlify marks previews noindex
  assert.equal(await siteUrl({ CONTEXT: 'deploy-preview', WAITLIST_ADAPTER: 'fake' }), urls.DEPLOY_PRIME_URL);
  assert.equal(await siteUrl({ CONTEXT: 'branch-deploy', WAITLIST_ADAPTER: 'fake' }), urls.DEPLOY_PRIME_URL);
  assert.equal(await siteUrl({ CONTEXT: 'deploy-preview', WAITLIST_ADAPTER: 'fake', DEPLOY_PRIME_URL: undefined }), urls.URL);
  // netlify dev and a local build with URL in the shell keep URL; a plain local build has none, and env.ts falls back to localhost
  assert.equal(await siteUrl({ CONTEXT: 'dev', WAITLIST_ADAPTER: undefined }), urls.URL);
  assert.equal(await siteUrl({ CONTEXT: undefined, WAITLIST_ADAPTER: undefined }), urls.URL);
  assert.equal(await siteUrl({ CONTEXT: undefined, WAITLIST_ADAPTER: undefined, URL: undefined, DEPLOY_PRIME_URL: undefined }), undefined);
});

test('next.config.ts answers noindex on a branch deploy and nowhere else', async () => {
  const headers = async (env) => {
    let value;
    await withEnv(env, async () => {
      value = await (await load()).default.headers();
    });
    return value;
  };
  assert.deepEqual(await headers({ CONTEXT: 'branch-deploy', WAITLIST_ADAPTER: undefined }), [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }]);
  assert.deepEqual(await headers({ CONTEXT: 'production', WAITLIST_ADAPTER: 'live' }), []);
  assert.deepEqual(await headers({ CONTEXT: undefined, WAITLIST_ADAPTER: undefined }), []);
});

test('next.config.ts inlines ANALYTICS_SCRIPT_SRC for production only, and an empty string everywhere else', async () => {
  const scriptSrc = async (env) => {
    let value;
    await withEnv({ ANALYTICS_SCRIPT_SRC: '/o/s.js', ...env }, async () => {
      value = (await load()).default.env.ANALYTICS_SCRIPT_SRC;
    });
    return value;
  };
  assert.equal(await scriptSrc({ CONTEXT: 'production', WAITLIST_ADAPTER: 'live' }), '/o/s.js');
  // Never undefined: Next skips it, and the runtime environment of a Function would answer instead
  assert.equal(await scriptSrc({ CONTEXT: undefined, WAITLIST_ADAPTER: undefined }), '');
  assert.equal(await scriptSrc({ CONTEXT: 'deploy-preview', WAITLIST_ADAPTER: 'fake' }), '');
  assert.equal(await scriptSrc({ CONTEXT: 'branch-deploy', WAITLIST_ADAPTER: 'fake' }), '');
  assert.equal(await scriptSrc({ CONTEXT: 'dev', WAITLIST_ADAPTER: undefined }), '');
  assert.equal(await scriptSrc({ CONTEXT: 'production', WAITLIST_ADAPTER: 'live', ANALYTICS_SCRIPT_SRC: undefined }), '');
});
