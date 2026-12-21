'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { SupportButton } from '@/modules/reactions';

// The sheet's code (its form, Mantine's inputs, the captcha) arrives when a signed-out reader first taps, never with the post: a static import
// of the accounts entry point would put the whole sign-in panel in the post's first load (measured: +19 KB gzip)
const SignInSheet = dynamic(() => import('@/modules/accounts').then((accounts) => accounts.SignInSheet), { ssr: false });

// The two modules meet here, in the route: the button asks for an account, the sheet signs the person in and sends them back to `next`
export const ReactionsIsland = ({ postId, count, next }: { postId: string; count: number; next: string }) => {
  const [signingIn, setSigningIn] = useState(false);
  const [asked, setAsked] = useState(false);

  return (
    <>
      <SupportButton
        postId={postId}
        count={count}
        onSignInNeeded={() => {
          setAsked(true);
          setSigningIn(true);
        }}
      />
      {asked && <SignInSheet opened={signingIn} onClose={() => setSigningIn(false)} next={next} />}
    </>
  );
};
