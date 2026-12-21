import type { JSONContent } from '@tiptap/core';

// A body's pictures are references: the stored node carries the media id, and the server fills in the rest from the asset's own row
// (alt text, size), so an author cannot make a body say what its image's record does not. The editor shows a picture through a `src` it is
// given for display; that never reaches storage.
export const imageNodes = (doc: JSONContent): JSONContent[] =>
  (doc.type === 'image' ? [doc] : []).concat((doc.content ?? []).flatMap(imageNodes));

export const mediaIdsOf = (doc: JSONContent) => [...new Set(imageNodes(doc).flatMap((node) => (typeof node.attrs?.mediaId === 'string' ? [node.attrs.mediaId] : [])))];

export const strayImages = (doc: JSONContent) => imageNodes(doc).filter((node) => typeof node.attrs?.mediaId !== 'string').length;

export type AssetFacts = { alt: string; width: number; height: number };

// The body as it is stored: every image is exactly {mediaId, alt, width, height} taken from its asset, whatever the client sent
export const normalizeImages = (doc: JSONContent, facts: ReadonlyMap<string, AssetFacts>): JSONContent => {
  if (doc.type === 'image') {
    const asset = facts.get(String(doc.attrs?.mediaId));
    if (!asset) throw new Error('image without a known asset');
    return { type: 'image', attrs: { mediaId: doc.attrs?.mediaId, alt: asset.alt, width: asset.width, height: asset.height } };
  }

  return doc.content ? { ...doc, content: doc.content.map((child) => normalizeImages(child, facts)) } : doc;
};

// Plain text of a body, for the readiness check and the OG card's fallback
export const textOf = (doc: JSONContent): string => (doc.type === 'text' ? (doc.text ?? '') : (doc.content ?? []).map(textOf).join(' '));

// ProseMirror builds a node's attributes with no prototype, and a Server Action refuses to encode an object like that (it would arrive as an
// opaque reference, and the server would refuse the body). What leaves the editor is plain data
export const plainBody = (doc: JSONContent): JSONContent => JSON.parse(JSON.stringify(doc));
