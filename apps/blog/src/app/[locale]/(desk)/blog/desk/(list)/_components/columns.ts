import type { DeskItem } from '@/modules/editor';

export type ListItem = DeskItem & { support: number | null };

// What a cell holds, as data: the table draws each kind in one place (post-table.tsx), so a column of a kind that exists is one entry here and its name in
// Desk.look.columns
export type Cell =
  | { kind: 'state'; status: DeskItem['status']; changed: boolean }
  | { kind: 'count'; unit: 'words' | 'support'; count: number }
  | { kind: 'reading'; words: number }
  // `recent` says it in relative words while it is; `said` is what a phone reads before it
  | { kind: 'day'; at: string; recent?: true; said?: 'publishedOn' }
  | { kind: 'names'; names: string[] }
  | { kind: 'text'; text: string };

// How a column is sorted, which is also what its two ways round are called (Desk.look.<order>): figures and dates start from the most, words from the first letter
export type Order = 'words' | 'numbers' | 'dates' | 'states';

type Column = {
  id: string;
  // Its name in the address. Links that people saved carry it: never change one
  name: string;
  order: Order;
  // Whether what it holds is cut to the column (table.module.css), with the whole of it on hover and on focus. A state, a figure or a date never is: its column is as
  // wide as they are
  cut?: true;
  // Left out of a phone's card until somebody asks for it: the card holds what tells one post from the next, and five of them are on the screen at once
  extra?: true;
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

// Every other column, in the order they come in, all of them in sight until somebody hides one
export const columns = [
  { id: 'status', name: 'estado', order: 'states', value: (item) => steps[item.status] + (item.changed ? 0 : 0.5), cell: ({ status, changed }) => ({ kind: 'state', status, changed }) },
  { id: 'words', name: 'palabras', order: 'numbers', value: (item) => item.words, cell: ({ words }) => ({ kind: 'count', unit: 'words', count: words }) },
  // Nothing written is nothing to read, whatever the least a reader is told
  { id: 'reading', name: 'lectura', order: 'numbers', value: (item) => item.words, cell: ({ words }) => (words > 0 ? { kind: 'reading', words } : null) },
  { id: 'updated', name: 'editada', order: 'dates', value: (item) => time(item.updatedAt), cell: (item) => ({ kind: 'day', at: item.updatedAt, recent: true }) },
  { id: 'author', name: 'autoria', order: 'words', cut: true, value: (item) => item.bylines.join(', ') || null, cell: ({ bylines }) => (bylines.length > 0 ? { kind: 'names', names: bylines } : null) },
  { id: 'label', name: 'etiqueta', order: 'words', extra: true, cut: true, value: (item) => item.label, cell: ({ label }) => (label ? { kind: 'text', text: label } : null) },
  { id: 'published', name: 'publicada', order: 'dates', extra: true, value: (item) => time(item.publishedAt), cell: ({ publishedAt }) => (publishedAt ? { kind: 'day', at: publishedAt, said: 'publishedOn' } : null) },
  { id: 'support', name: 'apoyos', order: 'numbers', extra: true, value: (item) => item.support, cell: ({ support }) => (support === null ? null : { kind: 'count', unit: 'support', count: support }) },
] as const satisfies readonly Column[];

// What a column has to make room for: the cells of all the posts that say the most, and not those of a page, so that it is as wide on every page, filter, search and
// order. The rest of the cells (a figure, a date) are never wider than their header
const said = (cell: Cell | null) => (cell?.kind === 'names' ? cell.names.join(', ') : cell?.kind === 'text' ? cell.text : cell?.kind === 'state' ? `${cell.status}${cell.changed}` : '');
export const widest = (items: readonly ListItem[], { cell }: Pick<Column, 'cell'>) =>
  [...new Map(items.map((item) => [said(cell(item)), cell(item)])).entries()]
    .filter(([text]) => text !== '')
    .toSorted(([one], [other]) => other.length - one.length)
    .slice(0, 8)
    .flatMap(([, each]) => each ?? []);

export type ColumnId = (typeof columns)[number]['id'];
export type SortId = ColumnId | typeof title.id;

export const byId = Object.fromEntries([title, ...columns].map((column) => [column.id, column])) as unknown as Record<ColumnId, Column> & Record<typeof title.id, typeof title>;
