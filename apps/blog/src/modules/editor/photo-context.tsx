'use client';

import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Action } from './actions-menu';
import type { Photo, PhotoStore } from './photo-store';

export type PhotoTools = {
  store: PhotoStore;
  // The private address of a picture the post already had
  sourceOf: (mediaId: string) => string | undefined;
  coverId: string | null;
  setCover: (cover: { mediaId: string; src: string; alt: string }) => void;
  // Moving, copying and taking out the block that is selected
  actions: Action[];
};

export const PhotoContext = createContext<PhotoTools | null>(null);

export const usePhotoTools = () => {
  const tools = useContext(PhotoContext);
  if (!tools) throw new Error('a photo outside the editor');

  return tools;
};

export const usePhoto = (store: PhotoStore, name: string | null): Photo | undefined =>
  useSyncExternalStore(
    store.subscribe,
    () => (name ? store.get(name) : undefined),
    () => undefined,
  );
