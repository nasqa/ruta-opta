// Runs in the Netlify build, after next build (apps/blog/netlify.toml). Netlify's Next.js runtime uploads .next/static to the CDN at
// /_next/static and ignores assetPrefix, and its server handler (path /*) answers every other path before any rewrite, so
// /blog-static/_next/static/* answered 404 and pages rendered without CSS or JS. The runtime also uploads public/, and a static file wins
// over the handler (preferStatic), so the build publishes the same folder under the prefix. The prefix is read from the build's own output,
// so it stays in step with next.config.ts. The argument is the app folder (tests pass a temporary one)
import { cp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const app = process.argv[2] ?? join(import.meta.dirname, '..');
const { config } = JSON.parse(await readFile(join(app, '.next/required-server-files.json'), 'utf8'));
const prefix = config.assetPrefix;
if (!/^\/[a-z0-9-]+$/.test(prefix ?? '')) throw new Error('assetPrefix must be a single path segment such as /blog-static');

const published = join(app, 'public', prefix.slice(1));
await rm(published, { recursive: true, force: true });
await cp(join(app, '.next/static'), join(published, '_next/static'), { recursive: true });
console.log(`published .next/static under ${prefix}/_next/static`);
