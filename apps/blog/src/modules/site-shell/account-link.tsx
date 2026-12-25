'use client';

import { useEffect, useState } from 'react';

const viewers = ['none', 'reader', 'writer'] as const;
type Viewer = (typeof viewers)[number];
type Choice = { href: string; label: string };

// The answer lives in this page's memory and nowhere else: no cookie, no storage. Anything but a clear answer leaves the way in as it was
const whoIsThere = (): Promise<Viewer> =>
  fetch('/api/auth/viewer', { cache: 'no-store', priority: 'low' })
    .then((response) => (response.ok ? response.json() : null))
    .then((answer: { viewer?: unknown } | null) => viewers.find((known) => known === answer?.viewer) ?? 'none')
    .catch(() => 'none');

export const AccountLink = ({ choices, className }: { choices: Record<Viewer, Choice>; className: string }) => {
  const [viewer, setViewer] = useState<Viewer>('none');

  useEffect(() => {
    const ask = () => void whoIsThere().then(setViewer);
    // A page the browser kept whole and brings back with the Back button may be from before signing in or out
    const returned = (event: PageTransitionEvent) => event.persisted && ask();
    ask();
    window.addEventListener('pageshow', returned);

    return () => window.removeEventListener('pageshow', returned);
  }, []);

  // The three labels share one cell, as wide as the longest, so the line does not move when the answer comes. Only the one that is on is in the
  // accessibility tree (visibility: hidden takes the others out)
  return (
    <a href={choices[viewer].href} className={className}>
      {viewers.map((each) => (
        <span key={each} hidden={each !== viewer}>
          {choices[each].label}
        </span>
      ))}
    </a>
  );
};
