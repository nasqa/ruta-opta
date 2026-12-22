import { emptyTrash } from '@/modules/editor/server';
import { mediaLifecycle, runMediaCleanup } from '@/modules/media/server';

// The retry of the deletions that failed (media_cleanup), and before it the posts whose 30 days in the trash are over. Called on a schedule by
// netlify/functions/media-cleanup.mjs with a bearer token. It takes no input; the media module checks the token and answers 404 when none is configured.
// It sits under /api, which the proxy leaves alone
export const POST = (request: Request) => runMediaCleanup(request, () => emptyTrash(mediaLifecycle()));
