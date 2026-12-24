'use client';

import { TramaProvider, type TramaTheme } from '@nasqa/trama-react';
import { type ComponentProps, type ReactNode, useSyncExternalStore } from 'react';

// The root layout's script (modules/site-shell/theme-script.ts) decides light or dark and writes it on <html>: whatever changes it there, the system, the
// switch or another tab, is read from there
const subscribe = (notify: () => void) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
};

const current = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
// The server cannot know the scheme: it renders light, and a dark browser re-renders once after hydration. The page itself is already dark by then,
// so only Mantine's context value catches up, and nothing on the page reads it
const server = () => 'light' as const;

type ThemeProviderProps = { theme: TramaTheme; labels: ComponentProps<typeof TramaProvider>['labels']; children: ReactNode };

// Keeps Mantine's color scheme (TramaProvider's colorScheme) in step with data-theme
export const ThemeProvider = ({ theme, labels, children }: ThemeProviderProps) => {
  const colorScheme = useSyncExternalStore(subscribe, current, server);

  return (
    <TramaProvider theme={theme} labels={labels} colorScheme={colorScheme}>
      {children}
    </TramaProvider>
  );
};
