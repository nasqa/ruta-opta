import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { withSupportIntent } from '@/modules/reactions';
import { getSupportCount } from '@/modules/reactions/server';
import { ReactionsIsland } from './reactions-island';

// The "Apoyo" of a post (workstream E). `path` is the post's own address from paths.ts, so it needs no safeNextPath. Static and shared: it renders only the cached public count and the copy; whether this reader already
// supported the post is asked for by the island after hydration, because this route is ensureStatic and a request API cannot run in it
export const ReactionsSlot = async ({ postId, path }: { postId: string; path: string }) => {
  const [count, { Reactions, SignIn }] = await Promise.all([getSupportCount(postId), getMessages()]);
  // The sheet's copy goes to the browser; the e-mail's stays on the server
  const signIn = Object.fromEntries(Object.entries(SignIn).filter(([key]) => key !== 'mail'));

  return (
    <NextIntlClientProvider messages={{ Reactions, SignIn: signIn }}>
      <ReactionsIsland postId={postId} count={count} next={withSupportIntent(path)} />
    </NextIntlClientProvider>
  );
};
