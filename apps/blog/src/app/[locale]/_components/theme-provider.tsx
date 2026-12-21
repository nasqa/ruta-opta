'use client';

import { TramaProvider, type TramaTheme } from '@nasqa/trama-react';
import { type ComponentProps, type ReactNode, useSyncExternalStore } from 'react';

const query = '(prefers-color-scheme: dark)';

const subscribe = (notify: () => void) => {
  const media = matchMedia(query);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};

const preferred = () => (matchMedia(query).matches ? 'dark' : 'light');
// The server cannot know the preference: it renders light, and a dark browser re-renders once after hydration. The page itself is already dark
// by then: the inline script in the root layout sets data-theme and data-mantine-color-scheme while the HTML parses, so only Mantine's
// context value catches up, and nothing on the page reads it
const server = () => 'light' as const;

type ThemeProviderProps = { theme: TramaTheme; labels: ComponentProps<typeof TramaProvider>['labels']; children: ReactNode };

// Keeps Mantine's color scheme (TramaProvider's colorScheme) in step with data-theme, which the root layout's script derives from the same
// media query. No cookie and no localStorage: the reader's system preference is the only input
export const ThemeProvider = ({ theme, labels, children }: ThemeProviderProps) => {
  const colorScheme = useSyncExternalStore(subscribe, preferred, server);

  return (
    <TramaProvider theme={theme} labels={labels} colorScheme={colorScheme}>
      {children}
    </TramaProvider>
  );
};
