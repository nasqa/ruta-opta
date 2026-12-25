import { type EditorState, NodeSelection, type Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { Fragment, type Node, type NodeRange } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';

// What moves, duplicates and goes as one thing: a paragraph, a heading, a quote or a photo of the text, and an item inside a list of several. A list of one item is the
// item. Everything here is a plain function over the document, one transaction and one step of undo each, so tests/blog-blocks.test.mjs runs it with no browser
const isList = (node: Node) => ['bulletList', 'orderedList', 'taskList'].includes(node.type.name);
const holdsBlocks = (node: Node) => node.type.name === 'doc' || (isList(node) && node.childCount > 1);

// The block the selection is in, or the neighbours it covers
export const blocksOf = ({ $from, $to }: Pick<Selection, '$from' | '$to'>): NodeRange | null => $from.blockRange($to, holdsBlocks);
// The one at a place of the document; the place before a photo is the photo
export const blockAt = (doc: Node, pos: number): NodeRange | null => {
  const at = Math.min(Math.max(pos, 0), doc.content.size);
  const node = doc.nodeAt(at);
  if (!node) return null;
  if (node.isBlock && node.isAtom) return doc.resolve(at).blockRange(doc.resolve(at + node.nodeSize), holdsBlocks);
  const inside = doc.resolve(node.isBlock ? at + 1 : at);

  return inside.blockRange(inside, holdsBlocks);
};

// What the labels call it
export type What = 'paragraph' | 'heading' | 'blockquote' | 'callout' | 'table' | 'image' | 'horizontalRule' | 'list' | 'item' | 'task' | 'several';
const named: What[] = ['heading', 'blockquote', 'callout', 'table', 'image', 'horizontalRule'];
export const whatIs = (range: NodeRange | null): What => {
  if (!range) return 'paragraph';
  if (range.endIndex - range.startIndex > 1) return 'several';
  const node = range.parent.child(range.startIndex);
  if (isList(node)) return 'list';
  if (isList(range.parent)) return node.type.name === 'taskItem' ? 'task' : 'item';

  return named.find((name) => name === node.type.name) ?? 'paragraph';
};

export type Direction = 'up' | 'down';

// The empty line the editor keeps at the end is a place to go on writing, not something to jump over
const neighbour = ({ parent, startIndex, endIndex }: NodeRange, direction: Direction) => {
  if (direction === 'up') return startIndex > 0 ? parent.child(startIndex - 1) : null;
  const next = parent.maybeChild(endIndex);
  const isLastLine = parent.type.name === 'doc' && endIndex === parent.childCount - 1 && next?.type.name === 'paragraph' && next.content.size === 0;

  return isLastLine ? null : next;
};

// The neighbour goes to the other side, so the caret stays where it is in what moves
export const moveBlocks = (state: EditorState, range: NodeRange, direction: Direction): Transaction | null => {
  const other = neighbour(range, direction);
  if (!other) return null;
  const { start, end } = range;
  const tr = closeHistory(state.tr);
  if (direction === 'up') tr.delete(start - other.nodeSize, start).insert(end - other.nodeSize, other);
  else tr.delete(end, end + other.nodeSize).insert(start, other);

  return tr.scrollIntoView();
};

// The copy goes under the original and takes the caret, at the same letter
export const duplicateBlocks = (state: EditorState, { parent, start, end, startIndex, endIndex }: NodeRange): Transaction => {
  const nodes = Array.from({ length: endIndex - startIndex }, (_, index) => parent.child(startIndex + index));
  const { selection } = state;
  const by = end - start;
  const tr = closeHistory(state.tr).insert(end, nodes);
  const within = selection.from >= start && selection.to <= end;
  if (within) tr.setSelection(selection instanceof NodeSelection ? NodeSelection.create(tr.doc, selection.from + by) : TextSelection.create(tr.doc, selection.anchor + by, selection.head + by));

  return tr.scrollIntoView();
};

export const deleteBlocks = (state: EditorState, { parent, start, end, startIndex, endIndex }: NodeRange): Transaction => {
  const tr = closeHistory(state.tr);
  // A document is never without a line
  if (parent.type.name === 'doc' && startIndex === 0 && endIndex === parent.childCount) tr.replaceWith(start, end, state.schema.node('paragraph'));
  else tr.delete(start, end);

  return tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(start, tr.doc.content.size)), 1)).scrollIntoView();
};

// Where a block let go over another one lands: over it or under it, by the half the mouse is on. Only an item goes between items, of a list that takes its kind; anything
// else, and an item over the rest of the text, goes between the blocks of the document
export const edgesAt = (doc: Node, pos: number, moving: NodeRange): { start: number; end: number } | null => {
  const over = blockAt(doc, pos);
  if (!over) return null;
  const item = moving.parent.child(moving.startIndex).type;
  if (moving.parent.type.name !== 'doc' && over.parent.type.name !== 'doc' && over.parent.canReplaceWith(over.startIndex, over.startIndex, item)) return { start: over.start, end: over.end };
  const $pos = doc.resolve(over.start);

  return $pos.depth === 0 ? { start: over.start, end: over.end } : { start: $pos.before(1), end: $pos.after(1) };
};

// Takes a block to an edge between two others. An item that leaves its list takes a list of its kind with it
export const moveBlocksTo = (state: EditorState, range: NodeRange, to: number): Transaction | null => {
  const { parent, start, end, startIndex, endIndex } = range;
  if (to >= start && to <= end) return null;
  const content = Fragment.from(Array.from({ length: endIndex - startIndex }, (_, index) => parent.child(startIndex + index)));
  const leaves = parent.type.name !== 'doc' && state.doc.resolve(to).parent.type.name === 'doc';
  const tr = closeHistory(state.tr).delete(start, end);
  const at = tr.mapping.map(to);
  tr.insert(at, leaves ? parent.copy(content) : content);
  const first = tr.doc.nodeAt(at);

  return tr.setSelection(first?.isAtom ? NodeSelection.create(tr.doc, at) : TextSelection.near(tr.doc.resolve(at + 1))).scrollIntoView();
};
