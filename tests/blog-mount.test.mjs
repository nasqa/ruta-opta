import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const landing = join(import.meta.dirname, '../apps/landing');
const { config } = await import(join(landing, 'src/proxy.ts'));

// Netlify runs the proxy before the rewrites: a path it matched would get a locale (and NEXT_LOCALE) and never reach the blog
test('the proxy leaves the blog zone to the rewrites', () => {
  const matcher = new RegExp(`^${config.matcher}$`);
  const blogZone = ['/es/blog', '/es/blog/', '/es/blog/a-post', '/es/blog/@handle', '/blog-static/_next/image', '/blog-static/_next/static/chunks/a.js'];
  for (const path of [...blogZone, '/blog-static/x', '/api/auth/get-session']) assert.doesNotMatch(path, matcher, path);
  // A page that only starts with the same letters is still the landing's
  for (const path of ['/es/blogger', '/en/blog', '/blog', '/blog-statics', '/es/privacidad']) assert.match(path, matcher, path);
});
