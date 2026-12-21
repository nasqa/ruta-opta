// A Netlify scheduled function: every 15 minutes it asks the blog to run the deletions that failed the first time (the media_cleanup rows: objects not
// deleted, CDN entries not purged). It only calls the app's own route with a bearer token; the work, and every credential it needs, stay in the app.
// Inert without MEDIA_CLEANUP_TOKEN (it logs that and stops), and Netlify runs scheduled functions only on the published deploy. Nothing here is a
// secret: the token is read from the site's environment, whose scope must include Functions (docs/runbooks/blog-infra.md)
const run = async (_request, context) => {
  const token = process.env.MEDIA_CLEANUP_TOKEN;
  if (!token) {
    console.log('media-cleanup: MEDIA_CLEANUP_TOKEN is not set, nothing to do');
    return;
  }
  const response = await fetch(new URL('/api/media-cleanup', context.site.url), { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  // Status and counts only
  console.log(`media-cleanup: ${response.status} ${response.ok ? await response.text() : ''}`.trim());
};

export default run;

export const config = { schedule: '*/15 * * * *' };
