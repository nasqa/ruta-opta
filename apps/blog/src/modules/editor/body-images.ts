import type { JSONContent } from '@tiptap/core';
import { limits } from './constants';

// A body's pictures are references: the stored node carries the media id, the size from the asset's own row, and what the writer says about the
// picture in this post (its description and its caption). The editor shows a picture through a `src` it is given for display; that never
// reaches storage.
export const imageNodes = (doc: JSONContent): JSONContent[] =>
  (doc.type === 'image' ? [doc] : []).concat((doc.content ?? []).flatMap(imageNodes));

export const mediaIdsOf = (doc: JSONContent) => [...new Set(imageNodes(doc).flatMap((node) => (typeof node.attrs?.mediaId === 'string' ? [node.attrs.mediaId] : [])))];

// The body without the pictures of these assets, at any depth: what is left when an image is withdrawn, so no draft keeps a reference that every
// save would refuse (a body may use only pictures that exist)
export const removeImages = (doc: JSONContent, mediaIds: ReadonlySet<string>): JSONContent =>
  doc.content
    ? { ...doc, content: doc.content.filter((child) => !(child.type === 'image' && typeof child.attrs?.mediaId === 'string' && mediaIds.has(child.attrs.mediaId))).map((child) => removeImages(child, mediaIds)) }
    : doc;

export type AssetFacts = { width: number; height: number };

const words = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// The body as it is stored: every image is exactly {mediaId, alt, caption, width, height}. One that is not a finished upload the writer may use is
// left out, and the text around it is kept: a picture that was withdrawn meanwhile must not cost anybody their words. `dropped` says how many
export const normalizeImages = (doc: JSONContent, facts: ReadonlyMap<string, AssetFacts>): { body: JSONContent; dropped: number } => {
  let dropped = 0;
  const clean = (node: JSONContent): JSONContent[] => {
    if (node.type !== 'image') return [node.content ? { ...node, content: node.content.flatMap(clean) } : node];
    const asset = facts.get(String(node.attrs?.mediaId));
    if (!asset) {
      dropped += 1;
      return [];
    }
    const caption = words(node.attrs?.caption, limits.caption);

    return [{ type: 'image', attrs: { mediaId: node.attrs?.mediaId, alt: words(node.attrs?.alt, limits.alt), ...(caption ? { caption } : {}), width: asset.width, height: asset.height } }];
  };
  const [body = doc] = clean(doc);

  return { body, dropped };
};

const isEmptyLine = (node: JSONContent | undefined) => node?.type === 'paragraph' && !node.content?.length;
// The editor keeps a line after the last photo, table or list, to go on writing. It is put there before the text is opened: added by the editor later it would be a
// change nobody made, saved on its own
export const withLastLine = (doc: JSONContent): JSONContent => (doc.content?.at(-1)?.type === 'paragraph' ? doc : { ...doc, content: [...(doc.content ?? []), { type: 'paragraph' }] });
// And it is not the text's: no empty line at the end is stored
export const withoutLastLines = (doc: JSONContent): JSONContent => {
  const last = doc.content?.findLastIndex((node) => !isEmptyLine(node)) ?? 0;

  return { ...doc, content: doc.content?.slice(0, Math.max(last, 0) + 1) };
};

// Plain text of a body, for the readiness check and the OG card's fallback
export const textOf = (doc: JSONContent): string => (doc.type === 'text' ? (doc.text ?? '') : doc.type === 'hardBreak' ? ' ' : (doc.content ?? []).map(textOf).join(doc.type === 'paragraph' || doc.type === 'heading' ? '' : ' '));

// ProseMirror builds a node's attributes with no prototype, and a Server Action refuses to encode an object like that (it would arrive as an
// opaque reference, and the server would refuse the body). What leaves the editor is plain data
export const plainBody = (doc: JSONContent): JSONContent => JSON.parse(JSON.stringify(doc));
