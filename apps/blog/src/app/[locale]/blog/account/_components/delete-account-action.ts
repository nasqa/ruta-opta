'use server';

import { deleteAccount } from '@/modules/accounts/actions';
import { clearMediaFromDrafts } from '@/modules/editor/server';
import { mediaLifecycle } from '@/modules/media/server';
import { forgetReader, listSupportedPostIds } from '@/modules/reactions/server';
import { getActor } from '@/shared/auth/actor';

// The route composes what four modules know. Media erases the person's uploads that no published post shows (public copies, private variants and
// originals), and the editor takes them out of the drafts that used them; both come first and are read while the person still owns them (the
// foreign key clears the owner when the row goes), and a failure stops the deletion, so a retry finds the account and its photos still there
// instead of photos nobody can trace to an owner. Accounts deletes the person (the foreign keys take their reactions with them); reactions knows
// which cached counts that changes, and its posts are read first, because the cascade erases the only record of them. What a published post
// shows stays: its byline outlives the account on purpose
export const deleteMyAccount = async () => {
  const actor = await getActor();
  const supported = actor ? await listSupportedPostIds(actor.userId) : [];
  if (actor) {
    try {
      const media = mediaLifecycle();
      const uploads = await media.unpublishedUploadsOf(actor.userId);
      await media.erase(uploads);
      await clearMediaFromDrafts(uploads);
    } catch (error) {
      console.error(`account: the uploads were not erased, nothing was deleted (${error instanceof Error ? error.name : 'unknown'})`);
      return { status: 'error' } as const;
    }
  }
  const result = await deleteAccount();
  if (actor && result.status === 'deleted') await forgetReader(actor.userId, supported);

  return result;
};
