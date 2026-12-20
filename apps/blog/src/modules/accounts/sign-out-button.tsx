'use client';

import { Button } from '@mantine/core';
import { useState } from 'react';
import { signOut } from './sign-in-requests';

// Ends this browser's session and goes `to`. A full navigation, so the next page is rendered without the cookie
export const SignOutButton = ({ label, to }: { label: string; to: string }) => {
  const [pending, setPending] = useState(false);

  return (
    <Button
      variant="default"
      loading={pending}
      onClick={async () => {
        setPending(true);
        await signOut();
        window.location.assign(to);
      }}
    >
      {label}
    </Button>
  );
};
