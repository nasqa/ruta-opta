import type { DeskItem } from '@/modules/editor';

export type ListItem = DeskItem & { support: number | null };

// What a cell holds, as data: the table draws each kind in one place (post-table.tsx), so a column of a kind that exists is one entry here and its name in
// Desk.look.columns
export type Cell =
  | { kind: 'state'; status: DeskItem['status']; changed: boolean }
  | { kind: 'count'; unit: 'words' | 'support'; count: number }
  | { kind: 'reading'; words: number }
  | { kind: 'day'; at: string; said?: 'publishedOn' }
  | { kind: 'names'; names: string[] }
  | { kind: 'text'; text: string };

// How a column is sorted, which is also what its two ways round are called (Desk.look.<order>): figures and dates start from the most, words from the first letter
export type Order = 'words' | 'numbers' | 'dates' | 'states';

type Column = {
  id: string;
  // Its name in the address. Links that people saved carry it: never change one
  name: string;
  order: Order;
  // The room it takes on a desktop, the same on every row and whatever the list holds
  width: 'narrow' | 'medium' | 'wide';
  // In sight before anybody chooses
  shown: boolean;
  // What it is sorted by: a post without it goes last both ways round
  value: (item: ListItem) => string | number | null;
  // What it shows: nothing leaves the cell empty
  cell: (item: ListItem) => Cell | null;
};

// What waits for somebody comes first
const steps: Record<DeskItem['status'], number> = { in_review: 0, draft: 1, published: 2, unpublished: 3 };
const time = (value: string | null) => (value ? Date.parse(value) : null);

// The title is the name of the row: always first, never hidden, never moved. It sorts like any other
export const title = { id: 'title', name: 'titulo', order: 'words', value: (item: ListItem) => item.title || null } as const;

// Every other column, in the order they come in
export const columns = [
  { id: 'status', name: 'estado', order: 'states', width: 'wide', shown: true, value: (item) => steps[item.status] + (item.changed ? 0 : 0.5), cell: ({ status, changed }) => ({ kind: 'state', status, changed }) },
  { id: 'words', name: 'palabras', order: 'numbers', width: 'narrow', shown: true, value: (item) => item.words, cell: ({ words }) => ({ kind: 'count', unit: 'words', count: words }) },
  // Nothing written is nothing to read, whatever the least a reader is told
  { id: 'reading', name: 'lectura', order: 'numbers', width: 'narrow', shown: true, value: (item) => item.words, cell: ({ words }) => (words > 0 ? { kind: 'reading', words } : null) },
  { id: 'updated', name: 'editada', order: 'dates', width: 'narrow', shown: true, value: (item) => time(item.updatedAt), cell: (item) => ({ kind: 'day', at: item.updatedAt }) },
  { id: 'author', name: 'autoria', order: 'words', width: 'medium', shown: true, value: (item) => item.bylines.join(', ') || null, cell: ({ bylines }) => (bylines.length > 0 ? { kind: 'names', names: bylines } : null) },
  { id: 'label', name: 'etiqueta', order: 'words', width: 'medium', shown: false, value: (item) => item.label, cell: ({ label }) => (label ? { kind: 'text', text: label } : null) },
  { id: 'published', name: 'publicada', order: 'dates', width: 'narrow', shown: false, value: (item) => time(item.publishedAt), cell: ({ publishedAt }) => (publishedAt ? { kind: 'day', at: publishedAt, said: 'publishedOn' } : null) },
  { id: 'support', name: 'apoyos', order: 'numbers', width: 'narrow', shown: false, value: (item) => item.support, cell: ({ support }) => (support === null ? null : { kind: 'count', unit: 'support', count: support }) },
] as const satisfies readonly Column[];

export type ColumnId = (typeof columns)[number]['id'];
export type SortId = ColumnId | typeof title.id;

export const byId = Object.fromEntries([title, ...columns].map((column) => [column.id, column])) as unknown as Record<ColumnId, Column> & Record<typeof title.id, typeof title>;
