import { Mark, Node, markInputRule, mergeAttributes } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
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
// An image in a stored body is a reference: {mediaId, alt, caption, width, height} and no address. The media module owns the picture (its processed
// variants); the reader looks the id up and draws a <picture> from the media origin, so nothing in a body can point a reader's browser at
// another host. `src` stays declared, because the editor needs an address to show the picture while it is being written; the server drops it
// before a body is stored, and validate.ts refuses a stored image that carries one next to a mediaId.
export const headingLevels: (2 | 3)[] = [2, 3];

// On its own as well, because the editor draws it with a view of its own
export const imageExtension = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      mediaId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-media-id'),
        renderHTML: (attributes) => (attributes.mediaId ? { 'data-media-id': attributes.mediaId } : {}),
      },
      // An optional line under the picture. Only a picture with one carries the attribute, so a body written before it reads the same
      caption: { default: null, parseHTML: (element) => element.getAttribute('data-caption'), renderHTML: (attributes) => (attributes.caption ? { 'data-caption': attributes.caption } : {}) },
    };
  },
}).configure({ inline: false, allowBase64: false });

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    highlight: { toggleHighlight: () => ReturnType };
  }
}

// One colour, the design's, so there is nothing to store but the mark (Tiptap's own extension is for choosing among several)
const highlight = Mark.create({
  name: 'highlight',
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: ({ HTMLAttributes }) => ['mark', mergeAttributes(HTMLAttributes), 0],
  addCommands() {
    return { toggleHighlight: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addInputRules() {
    return [markInputRule({ find: /(?:^|\s)(==(?!\s)([^=]+)(?<!\s)==)$/, type: this.type })];
  },
});

// Something said apart from the text: a notice, a date, an address. Paragraphs and lists, so it is never a page within the page
const callout = Node.create({
  name: 'callout',
  group: 'block',
  content: '(paragraph | bulletList | orderedList | taskList)+',
  defining: true,
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', role: 'note' }), 0],
});

// A cell holds paragraphs, so a table is data and never a page inside the page. No width and no alignment: the columns share the room by what they hold
const cell = { content: 'paragraph+', addAttributes: () => ({ colspan: { default: 1 }, rowspan: { default: 1 } }) };
// The box around it is what scrolls when the table is wider than the screen
const table = Table.extend({
  renderHTML: () => ['div', { 'data-table': '' }, ['table', ['tbody', 0]]],
  // Tiptap's own view is for columns that are dragged wider: without it the editor draws what is above
  addNodeView: () => null,
});

// On its own as well: the editor gives its box a name in the writer's language
export const taskItemExtension = TaskItem.configure({ nested: true });

export const richTextExtensions = [
  StarterKit.configure({
    // The post's title is the page's only h1
    heading: { levels: headingLevels },
    code: false,
    codeBlock: false,
    underline: false,
    link: {
      openOnClick: false,
      isAllowedUri: (url) => isAllowedLinkHref(url),
      // No target: a link opens where the reader chose, and the server's renderer sets rel itself
      HTMLAttributes: { rel: 'noopener noreferrer', target: null },
    },
  }),
  imageExtension,
  highlight,
  callout,
  TaskList,
  taskItemExtension,
  table,
  TableRow,
  TableHeader.extend(cell),
  TableCell.extend(cell),
];
