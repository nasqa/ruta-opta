'use client';

import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Action } from './actions-menu';
import type { EditorCover, EditorImage } from './dto';
import type { Photo, PhotoStore } from './photo-store';

export type PhotoTools = {
  store: PhotoStore;
  // A picture the post already had: its private address and its size
  imageOf: (mediaId: string) => EditorImage | undefined;
  coverId: string | null;
  setCover: (cover: EditorCover) => void;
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
