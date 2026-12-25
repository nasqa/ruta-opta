'use client';

import { type KeyboardEvent, useEffect, useRef } from 'react';

// The toolbar pattern of the WAI-ARIA practices: one tab stop, the arrows inside, Home and End at the ends, Escape back to the text, when there is one. The stop is the tool used last.
// It is kept in the DOM and not in state, because which tools are there changes with the width
export const useToolbarKeys = (onEscape?: () => void) => {
  const bar = useRef<HTMLDivElement>(null);
  const tools = () => [...(bar.current?.querySelectorAll<HTMLElement>('[data-tool]') ?? [])];
  const stopAt = (stop: HTMLElement | undefined) => tools().forEach((tool) => (tool.tabIndex = tool === stop ? 0 : -1));

  useEffect(() => {
    const all = tools();
    const stops = all.filter((tool) => tool.tabIndex === 0);
    if (stops.length !== 1) stopAt(all[0]);
  });

  // On the way down: a tooltip that is open keeps Escape for itself on the way up
  const onKeyDownCapture = (event: KeyboardEvent) => {
    const all = tools();
    const at = all.findIndex((tool) => tool === event.target);
    if (at < 0) return;
    const to = { ArrowRight: (at + 1) % all.length, ArrowLeft: (at - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[event.key];
    if (event.key === 'Escape') onEscape?.();
    if (to === undefined) return;
    event.preventDefault();
    all[to]?.focus();
  };

  return { ref: bar, onKeyDownCapture, onFocus: (event: { target: EventTarget }) => stopAt(tools().find((tool) => tool === event.target) ?? tools().find((tool) => tool.tabIndex === 0)) };
};
