import { runMediaCleanup } from '@/modules/media/server';

// The retry of the deletions that failed (media_cleanup). Called on a schedule by netlify/functions/media-cleanup.mjs with a bearer token. It takes no
// input and does only what the queue already holds; the media module checks the token and answers 404 when none is configured. It sits under /api,
// which the proxy leaves alone
export const POST = (request: Request) => runMediaCleanup(request);
