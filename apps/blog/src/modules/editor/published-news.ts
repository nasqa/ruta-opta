'use client';

import { useSyncExternalStore } from 'react';

// "Your post is published" outlives the screen that published it. The action refreshes the route, and that draws a new editor when the post was born on the blank sheet or
// was published from its review: the news waits here for the one that is on the screen
export type News = { postId: string; address: string; title: string };
let news: News | null = null;
const listeners = new Set<() => void>();
const set = (next: News | null) => {
  news = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => void listeners.delete(listener);
};

// `live` has `slug-placeholder` where the post's slug goes
export const announcePublished = (postId: string, title: string, live: string, slug: string) => set({ postId, title, address: new URL(live.replace('slug-placeholder', slug), window.location.origin).href });
export const forgetPublished = () => set(null);
export const usePublished = (postId: string) => {
  const current = useSyncExternalStore(
    subscribe,
    () => news,
    () => null,
  );

  return current?.postId === postId ? current : null;
};
