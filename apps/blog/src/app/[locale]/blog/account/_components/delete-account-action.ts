'use server';

import { deleteAccount } from '@/modules/accounts/actions';
import { discardAccountUploads } from '@/modules/editor/server';
import { mediaLifecycle } from '@/modules/media/server';
import { forgetReader, listSupportedPostIds } from '@/modules/reactions/server';
import { getActor } from '@/shared/auth/actor';

// The route composes what four modules know. The person's uploads that no published post shows are tombstoned and queued for deletion, and the
// drafts that used them lose them, in one transaction (editor, with media's part); if that does not commit, nothing is deleted and the person can
// ask again. Accounts then deletes the person (the foreign keys take their reactions with them); reactions knows which cached counts that changes,
// and its posts are read first, because the cascade erases the only record of them. The queued deletions run last and never stop the deletion: a
// storage or CDN error leaves their rows for the next run, which is as good as done. What a published post shows stays: its byline outlives the account
export const deleteMyAccount = async () => {
  const actor = await getActor();
  const supported = actor ? await listSupportedPostIds(actor.userId) : [];
  const media = mediaLifecycle();
  let queued: string[] = [];
  if (actor) {
    try {
      queued = await discardAccountUploads(actor.userId, media);
    } catch (error) {
      console.error(`account: the uploads could not be queued for deletion, nothing was deleted (${error instanceof Error ? error.name : 'unknown'})`);
      return { status: 'error' } as const;
    }
  }
  const result = await deleteAccount();
  await media.process(queued);
  if (actor && result.status === 'deleted') await forgetReader(actor.userId, supported);

  return result;
};
