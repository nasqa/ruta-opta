import type { JSONContent } from '@tiptap/core';

export type UploadedPhoto = { mediaId: string; src: string; width: number; height: number };
export type UploadPhoto = (file: File, onProgress: (percent: number) => void) => Promise<{ status: 'ok'; image: UploadedPhoto } | { status: 'error'; message: string }>;
export type Photo = { status: 'uploading'; percent: number } | { status: 'error'; message: string } | { status: 'ready'; image: UploadedPhoto };

// The photos that are going up while the person writes. A picture is on the sheet from the moment it is dropped, drawn from the file itself, under an
// address (blob:) that stays its name for as long as the page is open: undoing, moving or copying the picture never loses what became of its upload.
// `settle` turns those names into media ids on the way to the server, and leaves out the ones that are not there yet
export const createPhotoStore = ({ upload, urlOf = (file: File) => URL.createObjectURL(file) }: { upload: UploadPhoto; urlOf?: (file: File) => string }) => {
  const photos = new Map<string, Photo>();
  const files = new Map<string, File>();
  const listeners = new Set<() => void>();
  const set = (name: string, photo: Photo) => {
    photos.set(name, photo);
    listeners.forEach((listener) => listener());
  };

  const send = async (name: string): Promise<UploadedPhoto | null> => {
    const file = files.get(name);
    if (!file) return null;
    set(name, { status: 'uploading', percent: 0 });
    const outcome = await upload(file, (percent) => set(name, { status: 'uploading', percent }));
    set(name, outcome.status === 'ok' ? { status: 'ready', image: outcome.image } : { status: 'error', message: outcome.message });

    return outcome.status === 'ok' ? outcome.image : null;
  };

  const settle = (doc: JSONContent): JSONContent => {
    if (!doc.content) return doc;

    return {
      ...doc,
      content: doc.content.flatMap((node) => {
        if (node.type !== 'image' || node.attrs?.mediaId) return [settle(node)];
        const photo = photos.get(String(node.attrs?.src));

        return photo?.status === 'ready' ? [{ ...node, attrs: { ...node.attrs, mediaId: photo.image.mediaId, width: photo.image.width, height: photo.image.height } }] : [];
      }),
    };
  };

  return {
    add: (file: File) => {
      const name = urlOf(file);
      files.set(name, file);

      return { name, done: send(name) };
    },
    retry: send,
    get: (name: string) => photos.get(name),
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => void listeners.delete(listener);
    },
    uploading: () => [...photos.values()].some((photo) => photo.status === 'uploading'),
    settle,
  };
};
export type PhotoStore = ReturnType<typeof createPhotoStore>;
