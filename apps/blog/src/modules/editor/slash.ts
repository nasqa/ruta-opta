import type { EditorState } from '@tiptap/pm/state';
import type { Insertable } from './blocks';

const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// What is being typed after a "/", and where the "/" is; null when there is none. It opens where a word can begin, so "y/o" and "km/h" stay what they are, and only in
// a paragraph: a heading is a name, not a place to add things
export const slashQuery = ({ selection }: Pick<EditorState, 'selection'>): { query: string; from: number; to: number } | null => {
  const { $from, empty } = selection;
  if (!empty || $from.parent.type.name !== 'paragraph') return null;
  // One character per place, so a line break or a photo inside the line does not move the count
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\u0020');
  const query = /(?:^|\s)\/([\p{L}\d]*)$/u.exec(before)?.[1];

  return query === undefined ? null : { query, from: $from.pos - query.length - 1, to: $from.pos };
};

// By the name first; when no name has it, by the other words people use for the same thing
export const matchItems = (items: readonly Insertable[], query: string, nameOf: (item: Insertable) => string, wordsOf: (item: Insertable) => string) => {
  const wanted = plain(query);
  const byName = items.filter((item) => plain(nameOf(item)).includes(wanted));

  return byName.length > 0 ? byName : items.filter((item) => plain(wordsOf(item)).includes(wanted));
};
