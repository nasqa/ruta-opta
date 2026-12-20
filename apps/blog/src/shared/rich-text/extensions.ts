import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { isAllowedLinkHref } from './uri';

// The ONE extension list: the editor builds its schema from it and the server renders and validates with it, so what an author can write is
// exactly what a reader can see. It is also the closed schema: a node or mark that is not here does not exist. Start small, because removing
// something later breaks the posts that used it and adding it back is free.
//
// Imported by client code (the editor island) as well as the server: no server-only here, no env, no renderer.
//
// StarterKit v3 already registers Link and Underline, so Link is configured through it: a second Link would be a duplicate extension.
// The editor may add its own editor-only extensions (placeholder, bubble menu) on top of this list; they must not change the schema.
// Open for the editor workstream: an image node that must point at a processed variant may need an attribute for its media id (mediaId). It
// is an addition here, never a second image extension, and validate.ts then lists it.
export const headingLevels: (2 | 3)[] = [2, 3];

export const richTextExtensions = [
  StarterKit.configure({
    // The post's title is the page's only h1
    heading: { levels: headingLevels },
    code: false,
    codeBlock: false,
    strike: false,
    underline: false,
    link: {
      openOnClick: false,
      isAllowedUri: (url) => isAllowedLinkHref(url),
      // No target: a link opens where the reader chose, and the server's renderer sets rel itself
      HTMLAttributes: { rel: 'noopener noreferrer', target: null },
    },
  }),
  Image.configure({ inline: false, allowBase64: false }),
];
