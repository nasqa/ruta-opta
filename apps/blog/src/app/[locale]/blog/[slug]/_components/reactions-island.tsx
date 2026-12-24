'use client';

import { type ComponentType, useEffect, useRef, useState } from 'react';
import type { SheetProps } from '@/modules/accounts';
import { SupportButton, supportAnchor } from '@/modules/reactions';

// The sheet's code (its form, Mantine's inputs, the captcha) arrives when a signed-out reader first taps, never with the post: a static import
// of the accounts entry point would put the whole sign-in panel in the post's first load (measured: +19 KB gzip). All of it is here before the sheet is
// asked to open: a download that fails is the button's to say, and never the page's to fall for
const loadSheet = async () => {
  const accounts = await import('@/modules/accounts');
  await accounts.loadSignInSheet();

  return accounts.SignInSheet;
};

// The two modules meet here, in the route: the button asks for an account, the sheet signs the person in and sends them back to `next`
export const ReactionsIsland = ({ postId, count, next }: { postId: string; count: number; next: string }) => {
  const [Sheet, setSheet] = useState<ComponentType<SheetProps> | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  // The drawer is born open, so it never learns where the focus was: it goes back to the button from here
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !signingIn) document.getElementById(supportAnchor)?.focus({ preventScroll: true });
    wasOpen.current = signingIn;
  }, [signingIn]);

  return (
    <>
      <SupportButton
        postId={postId}
        count={count}
        onSignInNeeded={async () => {
          const loaded = await loadSheet();
          setSheet(() => loaded);
          setSigningIn(true);
        }}
      />
      {Sheet && <Sheet opened={signingIn} onClose={() => setSigningIn(false)} next={next} />}
    </>
  );
};
