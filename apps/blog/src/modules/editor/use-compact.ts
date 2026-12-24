'use client';

import { useLayoutEffect, useState } from 'react';

// Whether the window is like this. The server cannot know, so it draws `false`, and the answer is here before the browser paints anything of React's: Mantine's hook
// answers after that, and a phone showed a frame of the desktop's screen. What the server itself draws must be right without an answer: if it is another one on a phone,
// both are there and a stylesheet chooses
export const useMedia = (query: string) => {
  const [matches, setMatches] = useState(false);
  useLayoutEffect(() => {
    const media = window.matchMedia(query);
    const read = () => setMatches(media.matches);
    read();
    media.addEventListener('change', read);

    return () => media.removeEventListener('change', read);
  }, [query]);

  return matches;
};

// A phone, where the text has its toolbar over the keyboard and everything else comes up from the bottom as a labelled sheet. The same width as the stylesheets' query
export const useCompact = () => useMedia('(max-width: 48em)');
