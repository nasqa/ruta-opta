import type { DeskItem } from '@/modules/editor';

// How a person looks at the list: its columns, in order, and what it is sorted by. It lives in the address and nowhere else, so it lasts a reload and can be
// sent to somebody, and nothing is stored in the browser or about the person (docs/privacy/workbook.md, case 4)
export type ListItem = DeskItem & { support: number | null };

// Each column by its name in the address
const names = { status: 'estado', words: 'palabras', reading: 'lectura', updated: 'editada', author: 'autoria', label: 'etiqueta', published: 'publicada', support: 'apoyos' } as const;
export type ColumnId = keyof typeof names;
export type SortId = ColumnId | 'title';
export type View = { columns: { id: ColumnId; shown: boolean }[]; sort: SortId; descending: boolean };

const sortNames = { title: 'titulo', ...names };
const ids = Object.keys(names) as ColumnId[];
const atFirst = new Set<ColumnId>(['status', 'words', 'reading', 'updated', 'author']);
export const defaultView: View = { columns: ids.map((id) => ({ id, shown: atFirst.has(id) })), sort: 'updated', descending: true };

// Figures and dates are looked at from the most to the least, words from the first letter
export const numeric = new Set<SortId>(['words', 'reading', 'updated', 'published', 'support']);

export const dates = new Set<SortId>(['updated', 'published']);

type Query = { columnas?: string | string[]; orden?: string | string[] };
const idOf = <Id extends string>(all: Record<Id, string>, name: string) => (Object.keys(all) as Id[]).find((id) => all[id] === name);

// "columnas=palabras,estado,-lectura" (a dash hides one) and "orden=palabras" or "orden=-palabras" (a dash is from the most to the least). What the address does
// not name keeps its place at the end, and what it names wrong is left out
export const parseView = ({ columnas, orden }: Query): View => {
  const wanted = (typeof columnas === 'string' ? columnas : '').split(',').flatMap((name) => {
    const id = idOf(names, name.replace(/^-/, ''));
    return id ? [{ id, shown: !name.startsWith('-') }] : [];
  });
  const named = wanted.filter(({ id }, index) => wanted.findIndex((other) => other.id === id) === index);
  const columns = named.length === 0 ? defaultView.columns : [...named, ...defaultView.columns.filter(({ id }) => !named.some((other) => other.id === id)).map(({ id }) => ({ id, shown: false }))];
  const sort = typeof orden === 'string' ? idOf(sortNames, orden.replace(/^-/, '')) : undefined;

  return sort && typeof orden === 'string' ? { columns, sort, descending: orden.startsWith('-') } : { ...defaultView, columns };
};

const columnsText = ({ columns }: View) => columns.map(({ id, shown }) => `${shown ? '' : '-'}${names[id]}`).join(',');
const sortText = ({ sort, descending }: View) => `${descending ? '-' : ''}${sortNames[sort]}`;

// The rest of the address stays; what is as it comes is not written
export const withView = (search: string, view: View) => {
  const query = new URLSearchParams(search);
  const write = (name: string, value: string, usual: string) => (value === usual ? query.delete(name) : query.set(name, value));
  write('columnas', columnsText(view), columnsText(defaultView));
  write('orden', sortText(view), sortText(defaultView));
  const text = query.toString().replaceAll('%2C', ',');

  return text ? `?${text}` : '';
};

export const sameView = (one: View, other: View) => columnsText(one) === columnsText(other) && sortText(one) === sortText(other);

// The column a header is pressed for: the other way round when the list is sorted by it already
export const sortBy = (view: View, sort: SortId): View => ({ ...view, sort, descending: view.sort === sort ? !view.descending : numeric.has(sort) });
export const toggleColumn = (view: View, id: ColumnId): View => ({ ...view, columns: view.columns.map((column) => (column.id === id ? { ...column, shown: !column.shown } : column)) });
// `to` is the place it takes among all the columns, the hidden ones too
export const moveColumn = (view: View, id: ColumnId, to: number): View => {
  const moved = view.columns.find((column) => column.id === id);
  if (!moved) return view;
  const rest = view.columns.filter((column) => column.id !== id);

  return { ...view, columns: [...rest.slice(0, to), moved, ...rest.slice(to)] };
};

// What waits for somebody comes first
const steps: Record<DeskItem['status'], number> = { in_review: 0, draft: 1, published: 2, unpublished: 3 };
const valueOf = (item: ListItem, id: SortId): string | number | null => {
  switch (id) {
    case 'title':
      return item.title || null;
    case 'status':
      return steps[item.status] + (item.changed ? 0 : 0.5);
    case 'words':
    case 'reading':
      return item.words;
    case 'updated':
      return Date.parse(item.updatedAt);
    case 'published':
      return item.publishedAt ? Date.parse(item.publishedAt) : null;
    case 'author':
      return item.bylines.join(', ') || null;
    case 'label':
      return item.label;
    case 'support':
      return item.support;
  }
};

// Whatever the way round, a post without the figure is at the end, and two alike stay with the last one edited first
export const sorted = (items: readonly ListItem[], { sort, descending }: Pick<View, 'sort' | 'descending'>, locale: string) => {
  const { compare } = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });

  return items.toSorted((one, other) => {
    const [a, b] = [valueOf(one, sort), valueOf(other, sort)];
    if (a === null || b === null) return Number(a === null) - Number(b === null);
    const order = typeof a === 'number' && typeof b === 'number' ? a - b : compare(String(a), String(b));

    return (descending ? -order : order) || Date.parse(other.updatedAt) - Date.parse(one.updatedAt);
  });
};
