'use server';

import { deleteAccount } from '@/modules/accounts/actions';
import { forgetReader, listSupportedPostIds } from '@/modules/reactions/server';
import { getActor } from '@/shared/auth/actor';

// The route composes what two modules know: accounts deletes the person (the foreign keys take their reactions with them), reactions knows
// which cached counts that changes. The posts are read first, because the cascade erases the only record of them
export const deleteMyAccount = async () => {
  const actor = await getActor();
  const supported = actor ? await listSupportedPostIds(actor.userId) : [];
  const result = await deleteAccount();
  if (actor && result.status === 'deleted') await forgetReader(actor.userId, supported);

  return result;
};
