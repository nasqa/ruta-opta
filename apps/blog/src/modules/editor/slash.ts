import type { EditorState } from '@tiptap/pm/state';

export const insertItems = ['photo', 'heading', 'list', 'quote', 'divider'] as const;
export type InsertItem = (typeof insertItems)[number];

const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// What is being typed after a "/" that opens a paragraph, or null: the menu is for a line that has nothing else on it, so a "/" inside a sentence stays a "/"
export const slashQuery = ({ selection }: Pick<EditorState, 'selection'>): string | null => {
  const { $from, empty } = selection;
  if (!empty || $from.depth !== 1 || $from.parent.type.name !== 'paragraph' || $from.parentOffset !== $from.parent.content.size) return null;

  return /^\/(\p{L}*)$/u.exec($from.parent.textContent)?.[1] ?? null;
};

export const matchItems = (query: string, nameOf: (item: InsertItem) => string) => insertItems.filter((item) => plain(nameOf(item)).includes(plain(query)));
