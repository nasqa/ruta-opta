'use client';

import { useLayoutEffect } from 'react';
import { themeScriptId } from './theme-script';

// A page that answers 404 while it is drawn comes empty, and the browser draws all of it (Next's __next_error__ document). A script React puts in a page never runs, so
// the one that decides light or dark (theme-script.ts) would not have: it is run here, from a copy, before anything is painted
export const ThemeRerun = () => {
  useLayoutEffect(() => {
    const idle = document.getElementById(themeScriptId);
    if (!idle || document.documentElement.dataset.themeChoice) return;
    const script = document.createElement('script');
    script.textContent = idle.textContent;
    document.head.append(script);
    script.remove();
  }, []);

  return null;
};
