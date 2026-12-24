import { byId, type ColumnId, columns, type ListItem, type SortId, title } from './columns';

// How a person looks at the list: its columns, in order, and what it is sorted by. It lives in the address, so it lasts a reload and can be sent to somebody, and
// the writer's browser remembers the last one for an address that says nothing (view-store.ts). Nothing about it is kept on the server
export type View = { columns: { id: ColumnId; shown: boolean }[]; sort: SortId; descending: boolean };
// Where a column goes: before or after another one
export type Place = { id: ColumnId; after: boolean };

export const defaultView: View = { columns: columns.map(({ id, shown }) => ({ id, shown })), sort: 'updated', descending: true };

type Query = { columnas?: string | string[]; orden?: string | string[] };
const named = <Id extends SortId>(all: readonly { id: Id; name: string }[], name: string) => all.find((column) => column.name === name)?.id;

// "columnas=palabras,estado,-lectura" (a dash hides one) and "orden=palabras" or "orden=-palabras" (a dash is from the most to the least). What the address does
// not name keeps its place at the end, and what it names wrong is left out
export const parseView = ({ columnas, orden }: Query): View => {
  const wanted = (typeof columnas === 'string' ? columnas : '').split(',').flatMap((name) => {
    const id = named(columns, name.replace(/^-/, ''));
    return id ? [{ id, shown: !name.startsWith('-') }] : [];
  });
  const once = wanted.filter(({ id }, index) => wanted.findIndex((other) => other.id === id) === index);
  const all = once.length === 0 ? defaultView.columns : [...once, ...defaultView.columns.filter(({ id }) => !once.some((other) => other.id === id)).map(({ id }) => ({ id, shown: false }))];
  const sort = typeof orden === 'string' ? named([title, ...columns], orden.replace(/^-/, '')) : undefined;

  return sort && typeof orden === 'string' ? { columns: all, sort, descending: orden.startsWith('-') } : { ...defaultView, columns: all };
};

// Whether the address says anything about the view, right or wrong: then it wins over what the browser kept
export const saysView = ({ columnas, orden }: Query) => typeof columnas === 'string' || typeof orden === 'string';

const columnsText = (view: View) => view.columns.map(({ id, shown }) => `${shown ? '' : '-'}${byId[id].name}`).join(',');
const sortText = ({ sort, descending }: View) => `${descending ? '-' : ''}${byId[sort].name}`;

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

export const shownIn = (view: View) => view.columns.flatMap(({ id, shown }) => (shown ? [id] : []));
export const hiddenIn = (view: View) => view.columns.flatMap(({ id, shown }) => (shown ? [] : [id]));

// Figures and dates are looked at from the most to the least, words from the first letter
const mostFirst = (sort: SortId) => byId[sort].order === 'numbers' || byId[sort].order === 'dates';
// The column a header is pressed for: the other way round when the list is sorted by it already
export const sortBy = (view: View, sort: SortId): View => ({ ...view, sort, descending: view.sort === sort ? !view.descending : mostFirst(sort) });
// In its place, as a phone's list of fields does
export const toggleColumn = (view: View, id: ColumnId): View => ({ ...view, columns: view.columns.map((column) => (column.id === id ? { ...column, shown: !column.shown } : column)) });
// `to` is the place it takes among all the columns, the hidden ones too
export const moveColumn = (view: View, id: ColumnId, to: number): View => {
  const moved = view.columns.find((column) => column.id === id);
  if (!moved) return view;
  const rest = view.columns.filter((column) => column.id !== id);

  return { ...view, columns: [...rest.slice(0, to), moved, ...rest.slice(to)] };
};
// Beside another column, wherever the hidden ones are: what a drag of the header does
export const placeColumn = (view: View, id: ColumnId, { id: other, after }: Place): View =>
  id === other ? view : moveColumn(view, id, view.columns.filter((column) => column.id !== id).findIndex((column) => column.id === other) + Number(after));
// One place to the left or to the right among the ones in sight: what the header's menu does, for a keyboard or a finger
export const shiftColumn = (view: View, id: ColumnId, by: -1 | 1): View => {
  const shown = shownIn(view);
  const other = shown[shown.indexOf(id) + by];

  return other && shown.includes(id) ? placeColumn(view, id, { id: other, after: by === 1 }) : view;
};
// A list sorted by a column nobody sees would have no sign of it in any header: it goes back to how it comes
export const hideColumn = (view: View, id: ColumnId): View => ({
  ...view,
  columns: view.columns.map((column) => (column.id === id ? { ...column, shown: false } : column)),
  ...(view.sort === id && { sort: defaultView.sort, descending: defaultView.descending }),
});
// It comes back as the last one in sight, beside the button that brought it
export const showColumn = (view: View, id: ColumnId): View => {
  const last = shownIn(view).filter((other) => other !== id).at(-1);
  const placed = last ? placeColumn(view, id, { id: last, after: true }) : moveColumn(view, id, 0);

  return { ...placed, columns: placed.columns.map((column) => (column.id === id ? { ...column, shown: true } : column)) };
};

// Whatever the way round, a post without the figure is at the end, and two alike stay with the last one edited first
export const sorted = (items: readonly ListItem[], { sort, descending }: Pick<View, 'sort' | 'descending'>, locale: string) => {
  const { compare } = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const { value } = byId[sort];

  return items
    .map((item) => ({ item, key: value(item), edited: Date.parse(item.updatedAt) }))
    .toSorted((one, other) => {
      const [a, b] = [one.key, other.key];
      if (a === null || b === null) return Number(a === null) - Number(b === null) || other.edited - one.edited;
      const order = typeof a === 'number' && typeof b === 'number' ? a - b : compare(String(a), String(b));

      return (descending ? -order : order) || other.edited - one.edited;
    })
    .map(({ item }) => item);
};
