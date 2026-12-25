// Sends the blog's paths to the staging blog. Netlify runs it only for a branch deploy ([context.branch-deploy] in netlify.toml): the redirects
// of netlify.toml are the same in every deploy context, and a _redirects file is read before them. The file is never committed
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const stagingBlog = 'https://dev--rutaopta-blog-staging.netlify.app';
const paths = [
  ['/es/blog', '/es/blog'],
  ['/es/blog/*', '/es/blog/:splat'],
  ['/en/blog', '/en/blog'],
  ['/en/blog/*', '/en/blog/:splat'],
  ['/blog-static/*', '/blog-static/:splat'],
  ['/api/auth/*', '/api/auth/:splat'],
];
export const rules = paths.map(([from, to]) => `${from} ${stagingBlog}${to} 200!`);

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.env.CONTEXT !== 'branch-deploy') throw new Error(`The staging redirects are for a branch deploy, not for "${process.env.CONTEXT}".`);
  writeFileSync(new URL('../public/_redirects', import.meta.url), `${rules.join('\n')}\n`);
  console.log(`staging redirects written:\n${rules.join('\n')}`);
}
