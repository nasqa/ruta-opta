import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const landing = join(import.meta.dirname, '../apps/landing');
const read = (path) => readFile(join(landing, path), 'utf8');

const { proxyPaths, vendorEventUrl } = await import(join(landing, 'src/modules/analytics/plausible.ts'));
const { config } = await import(join(landing, 'src/proxy.ts'));

// Netlify runs the proxy before the edge function: a path it matched would be redirected to a locale and never reach the vendor
test('the proxy matches the pages and leaves the analytics paths to the edge function', () => {
  const matcher = new RegExp(`^${config.matcher}$`);
  for (const path of ['/', '/es', '/es/confirmar', '/privacidad', '/en/privacy', '/ofertas']) assert.match(path, matcher);
  for (const path of [proxyPaths.event, proxyPaths.script]) assert.doesNotMatch(path, matcher);
});

const toml = await read('netlify.toml');
// Read line by line, so a commented-out key never counts; each table ends where the next one starts
const tables = (name) =>
  toml
    .split(new RegExp(`^\\[\\[?${name}\\]\\]?`, 'm'))
    .slice(1)
    .map((table) => table.split(/^\[/m)[0]);
const value = (table, key) => new RegExp(`^\\s*${key}\\s*=\\s*(.+?)\\s*$`, 'm').exec(table)?.[1];
const text = (table, key) => value(table, key)?.replace(/^"(.*)"$/, '$1');

const redirects = tables('redirects').map((table) => ({ from: text(table, 'from'), to: text(table, 'to'), writtenTo: value(table, 'to') }));
const declarations = tables('edge_functions').map((table) => ({ path: text(table, 'path'), writtenPath: value(table, 'path'), fn: text(table, 'function') }));
const [build] = tables('build');

const functionPath = 'netlify/edge-functions/analytics-proxy.ts';
const edgeDirectory = text(build, 'edge_functions');
const edgeSource = await readFile(join(landing, functionPath), 'utf8');
const { routes, fixedReferer } = await import(join(landing, functionPath));

// A rewrite passes the browser's headers on, so a session cookie would reach the vendor: the proxy is a function, never a redirect rule
test('no redirect rule sends the analytics paths or anything else to the vendor', () => {
  assert.ok(redirects.length > 0, 'the redirect parser found no rule');
  for (const { from, to } of redirects) {
    assert.notEqual(URL.parse(to)?.hostname, 'plausible.io', `${from} goes to the vendor`);
    assert.ok(!Object.values(proxyPaths).includes(from), `${from} is a redirect rule, not the edge function`);
  }
});

// TOML has other spellings of a string, and one this file does not unquote would hide its host from the test above
test('every redirect target is written as a double-quoted string', () => {
  for (const { from, writtenTo } of redirects) assert.match(writtenTo ?? '', /^"[^"]*"$/, `the target of the redirect from ${from}`);
});

// Everything under /o/ goes to the function, so a path that is not one of the two answers its 404 instead of the page router's. One declaration
// and no inline config: Netlify would merge the two, and this test reads one source
test('the edge function is declared once, for everything under /o/', () => {
  assert.deepEqual(declarations, [{ path: '/o/*', writtenPath: '"/o/*"', fn: 'analytics-proxy' }]);
  const pattern = new URLPattern({ pathname: declarations[0].path });
  for (const path of Object.values(proxyPaths)) assert.ok(pattern.test({ pathname: path }), path);
  assert.ok(pattern.test({ pathname: '/o/anything-else' }));
  assert.ok(!pattern.test({ pathname: '/es' }));
  assert.doesNotMatch(edgeSource, /export\s+const\s+config\b/, 'the declaration lives in netlify.toml only');
});

// Netlify resolves the directory from the base directory, the repository root here, so the default netlify/edge-functions names a folder at
// the root. Under apps/landing, the build's ignore command sees a change to the function and builds
test('the edge functions directory belongs to the landing app and holds the declared function', () => {
  assert.equal(edgeDirectory, 'apps/landing/netlify/edge-functions');
  assert.ok(existsSync(join(landing, '../..', edgeDirectory, `${declarations[0].fn}.ts`)));
  assert.match(text(build, 'ignore') ?? '', /-- apps\/landing /);
});

test('the function proxies exactly the two analytics paths', () => {
  assert.deepEqual(Object.keys(routes).toSorted(), Object.values(proxyPaths).toSorted());
});

test('the event path goes to the vendor event endpoint', () => {
  assert.equal(vendorEventUrl, 'https://plausible.io/api/event');
  assert.equal(routes[proxyPaths.event].target, vendorEventUrl);
});

// Only the per-site script: an older one ignores the options of plausible.init, so the sanitiser would never run
test('the script path goes to the per-site vendor script', () => {
  assert.match(routes[proxyPaths.script].target, /^https:\/\/plausible\.io\/js\/pa-[\w-]+\.js$/);
});

// The function names no address but these, and the Referer it sends is the production home
test('nothing else is sent to the vendor', () => {
  const addresses = edgeSource.match(/https?:\/\/[^'"`\s)]+/g) ?? [];
  assert.deepEqual(addresses.toSorted(), [vendorEventUrl, routes[proxyPaths.script].target, fixedReferer].toSorted());
  assert.equal(new URL(fixedReferer).host, 'www.rutaopta.org');
});

// server.ts is server-only, so its source is read. Next inlines the variable only where it is read as a direct member
test('the server entry reads the inlined script address and names the production host', async () => {
  const source = await read('src/modules/analytics/server.ts');
  assert.match(source, /scriptTags\(process\.env\.ANALYTICS_SCRIPT_SRC, 'www\.rutaopta\.org'\)/);
});

test('the layout renders the analytics script inside <head>', async () => {
  const source = await read('src/app/[locale]/layout.tsx');
  const head = source.slice(source.indexOf('<head>'), source.indexOf('</head>'));
  assert.ok(head.includes('<AnalyticsScript />'), 'no <AnalyticsScript /> between <head> and </head>');
});
