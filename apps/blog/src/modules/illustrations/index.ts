// Client-safe entry. Mounting the editor's panel on a route (the desk's post editor, or this module's own page under desk/[id]/illustrations):
//
//   const panel = await loadIllustrationsPanel(postId);          // '@/modules/illustrations/server'; null when the feature is off or this
//   const { Illustrations } = await getMessages();               //   person may not work on the post: then render nothing
//   {panel && <NextIntlClientProvider messages={{ Illustrations }}><IllustrationsPanel initial={panel} /></NextIntlClientProvider>}
//
// Behind a <Suspense> boundary (the session is read from the request). The panel's actions, the preview route and the review gate
// (checkIllustrationReview(postId), which the publish action must call) are in actions.ts and server.ts
export { IllustrationsPanel } from './illustrations-panel';
export type { PanelCandidate, PanelError, PanelNotice, PanelState } from './panel-state';
export type { Concept, GenerationStatus, IllustrationCandidate, IllustrationErrorCode, IllustrationUsage, Purpose, ReviewCheck } from './types';
