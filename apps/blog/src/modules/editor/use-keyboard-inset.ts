'use client';

import { useCallback } from 'react';

// The on-screen keyboard covers the bottom of the layout viewport on phones and does not move a fixed element (iOS ignores interactive-widget, and
// Chrome's default resizes only the visual viewport). The gap between the two viewports is the keyboard's height: the toolbar's bottom edge follows
// it, so the toolbar stays pinned right above the keys. A callback ref, so it starts when the toolbar mounts and stops when it goes
export const useKeyboardInset = () =>
  useCallback((element: HTMLElement | null) => {
    const viewport = window.visualViewport;
    if (!element || !viewport) return;
    const update = () => {
      element.style.insetBlockEnd = `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`;
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);

    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
