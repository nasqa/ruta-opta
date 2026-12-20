'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';

export type SheetProps = {
  opened: boolean;
  onClose: () => void;
  // Same-origin path to open once signed in; run it through safeNextPath if it came from anywhere but the route's own code
  next: string;
};

// The drawer, Mantine's form pieces and the captcha load only when a route opens the sheet for the first time, so a reader page that never
// opens it ships none of that. The route renders <SignInSheet> always and flips `opened` when the person taps an action that needs an account;
// it wraps it in NextIntlClientProvider with the SignIn messages
const Body = dynamic(() => import('./sign-in-sheet-body'), { ssr: false });

export const SignInSheet = (props: SheetProps) => {
  const [used, setUsed] = useState(false);
  if (props.opened && !used) setUsed(true);

  return used ? <Body {...props} /> : null;
};
