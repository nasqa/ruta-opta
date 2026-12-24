import type { Editor, JSONContent } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node } from '@tiptap/pm/model';
import { type EditorState, TextSelection } from '@tiptap/pm/state';

// The kinds a stretch of text can have, in the order every list of them shows. The names writers read are in Editor.blocks, and never say a font or a size: the
// writer chooses what a text is, the design decides how it looks
export const textBlocks = ['text', 'h2', 'h3', 'bullets', 'numbers', 'quote', 'callout'] as const;
export type TextBlock = (typeof textBlocks)[number];
// What can be added to the text: the kinds above, and what is not text
export const insertable = ['h2', 'h3', 'bullets', 'numbers', 'quote', 'callout', 'photo', 'divider', 'text'] as const;
export type Insertable = (typeof insertable)[number];

const lists: Partial<Record<TextBlock, true>> = { bullets: true, numbers: true };

// What the text at the caret is. The innermost list wins, so an item of a numbered list inside a bulleted one is numbered
export const textBlockAt = ({ selection: { $from } }: Pick<EditorState, 'selection'>): TextBlock | null => {
  for (let depth = $from.depth; depth > 0; depth--) {
    const { type, attrs } = $from.node(depth);
    if (type.name === 'heading') return attrs.level === 2 ? 'h2' : 'h3';
    if (type.name === 'bulletList') return 'bullets';
    if (type.name === 'orderedList') return 'numbers';
    if (type.name === 'blockquote') return 'quote';
    if (type.name === 'callout') return 'callout';
  }

  return $from.parent.isTextblock ? 'text' : null;
};

// Where every command starts. The caret goes back to the text at once and not on the next frame: iOS opens its keyboard only inside the press itself, and a menu
// that closes looks at where the focus is. And each command is one step of undo, however fast the next one comes
export const inText = (editor: Editor) => {
  editor.view.focus();

  return editor
    .chain()
    .focus()
    .command(({ tr }) => Boolean(closeHistory(tr)));
};

// One transaction, so one undo gives back what was there. A list becomes the other kind of list whole; anything else leaves its list or its quote first
export const turnInto = (editor: Editor, to: TextBlock) => {
  const now = textBlockAt(editor.state);
  const chain = inText(editor);
  if (now === to) return chain.run();
  // A callout holds lists, so one made in it stays in it
  if (lists[to]) {
    const ready = now === 'callout' || (now && lists[now]) ? chain : chain.clearNodes();

    return (to === 'bullets' ? ready.toggleBulletList() : ready.toggleOrderedList()).run();
  }
  if (to === 'text') return chain.clearNodes().run();
  // Out of a list, and of what the list is in: each call goes one level up, and does nothing at the top
  const plain = chain.clearNodes().clearNodes().clearNodes();
  if (to === 'h2' || to === 'h3') return plain.setHeading({ level: to === 'h2' ? 2 : 3 }).run();

  return plain.wrapIn(to === 'quote' ? 'blockquote' : 'callout').run();
};

// What a button that stays pressed and a key do: the same one again goes back to plain text
export const toggleKind = (editor: Editor, kind: TextBlock) => turnInto(editor, textBlockAt(editor.state) === kind ? 'text' : kind);

// Where something new goes: over the empty line the caret is on, or else under the block it is in. Never through the middle of a sentence
export const spotBelow = ({ selection: { $from, $to } }: Pick<EditorState, 'selection'>) => {
  const emptyLine = $from.depth === 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
  const to = $to.depth > 0 ? $to.after(1) : $to.pos;

  return { from: emptyLine ? $from.before(1) : to, to };
};

const line: JSONContent = { type: 'paragraph' };
const shapes: Record<Exclude<Insertable, 'photo'>, JSONContent> = {
  text: line,
  h2: { type: 'heading', attrs: { level: 2 } },
  h3: { type: 'heading', attrs: { level: 3 } },
  bullets: { type: 'bulletList', content: [{ type: 'listItem', content: [line] }] },
  numbers: { type: 'orderedList', content: [{ type: 'listItem', content: [line] }] },
  quote: { type: 'blockquote', content: [line] },
  callout: { type: 'callout', content: [line] },
  divider: { type: 'horizontalRule' },
};

// Puts whole blocks at a place between two others, with the caret ready to go on: inside what was added when it holds text, in the line after it when it does not
export const placeBlocks = (editor: Editor, blocks: JSONContent[], { from, to }: { from: number; to: number } = spotBelow(editor.state)) =>
  inText(editor)
    .command(({ tr, state }) => {
      const nodes = blocks.map((block) => state.schema.nodeFromJSON(block));
      const size = nodes.reduce((sum, node) => sum + node.nodeSize, 0);
      const holdsText = !nodes.at(-1)?.isAtom;
      if (!holdsText && to === tr.doc.content.size) nodes.push(state.schema.nodeFromJSON(line));
      tr.replaceWith(from, to, nodes).setSelection(TextSelection.near(tr.doc.resolve(holdsText ? from + 1 : from + size)));

      return true;
    })
    .scrollIntoView()
    .run();

export const insertBlock = (editor: Editor, kind: Exclude<Insertable, 'photo'>, at?: { from: number; to: number }) => placeBlocks(editor, [shapes[kind]], at);

// Back to plain text: no bold or italic in what is selected (or in the whole block when nothing is), no heading, list or quote. A link stays: it is not a look, it is where the text leads
export const clearFormatting = (editor: Editor) =>
  inText(editor)
    .command(({ tr, state }) => {
      const { from, to, empty, $from } = state.selection;
      const [start, end] = empty && $from.parent.isTextblock ? [$from.start(), $from.end()] : [from, to];
      Object.values(state.schema.marks).forEach((mark) => mark.name !== 'link' && tr.removeMark(start, end, mark));
      tr.setStoredMarks([]);

      return true;
    })
    .clearNodes()
    .run();

// The edge between two blocks of the text nearest to a place inside one of them: where a photo let go over a paragraph goes
export const edgeNear = (doc: Node, pos: number) => {
  const $pos = doc.resolve(pos);
  if ($pos.depth === 0) return pos;

  return pos - $pos.before(1) < $pos.after(1) - pos ? $pos.before(1) : $pos.after(1);
};
