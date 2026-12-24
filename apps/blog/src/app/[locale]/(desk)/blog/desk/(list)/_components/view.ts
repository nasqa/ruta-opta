import { byId, type ColumnId, columns, type ListItem, type SortId, title } from './columns';

// How many posts a page may have. A new size is one more here
export const sizes = [25, 50, 100] as const;
export type Size = (typeof sizes)[number];
export const isSize = (value: unknown): value is Size => sizes.some((size) => size === value);

// How a person looks at the list: its columns, in order, what it is sorted by and how many posts a page has. It lives in the address, so it lasts a reload and can be sent to somebody, and
// the writer's browser remembers the last one for an address that says nothing (view-store.ts). Nothing about it is kept on the server
// `usual` is while nobody has chosen the columns: they are then the ones the list comes with, today's and any that is added, and neither the address nor the browser
// says them
// `widths` holds only the columns somebody has made wider or narrower by hand, in pixels: the rest are as wide as they need (table.module.css). It is a thing of one
// person's screen, so the browser remembers it and the address does not say it
export type View = { usual: boolean; columns: { id: ColumnId; shown: boolean }[]; sort: SortId; descending: boolean; size: Size; widths: Partial<Record<SortId, number>> };
// Where a column goes: before or after another one
export type Place = { id: ColumnId; after: boolean };

// Every column is in sight, however wide the window is: where they do not all fit, the list goes sideways under its titles. So the list as it comes is the same for the
// server, for every browser and in every link, and nothing is hidden that nobody hid. A phone's card is the one that starts with fewer (`cardFields`)
export const defaultView: View = { usual: true, columns: columns.map(({ id }) => ({ id, shown: true })), sort: 'updated', descending: true, size: sizes[0], widths: {} };

type Query = { columnas?: string | string[]; orden?: string | string[]; filas?: string | string[] };
const named = <Id extends SortId>(all: readonly { id: Id; name: string }[], name: string) => all.find((column) => column.name === name)?.id;

// "columnas=palabras,estado,-lectura" (a dash hides one) and "orden=palabras" or "orden=-palabras" (a dash is from the most to the least). What the address does
// not name is hidden, at the end, and what it names wrong is left out. "filas=50" is the posts of a page
export const parseView = ({ columnas, orden, filas }: Query): View => {
  const wanted = (typeof columnas === 'string' ? columnas : '').split(',').flatMap((name) => {
    const id = named(columns, name.replace(/^-/, ''));
    return id ? [{ id, shown: !name.startsWith('-') }] : [];
  });
  const once = wanted.filter(({ id }, index) => wanted.findIndex((other) => other.id === id) === index);
  const all = once.length === 0 ? defaultView.columns : [...once, ...defaultView.columns.filter(({ id }) => !once.some((other) => other.id === id)).map(({ id }) => ({ id, shown: false }))];
  const sort = typeof orden === 'string' ? named([title, ...columns], orden.replace(/^-/, '')) : undefined;

  const size = sizes.find((each) => String(each) === filas) ?? defaultView.size;

  return { ...defaultView, usual: once.length === 0, columns: all, size, ...(sort && typeof orden === 'string' && { sort, descending: orden.startsWith('-') }) };
};

// Whether the address says anything about the view, right or wrong: then it wins over what the browser kept
export const saysView = ({ columnas, orden, filas }: Query) => [columnas, orden, filas].some((said) => typeof said === 'string');

const columnsText = (view: View) => view.columns.map(({ id, shown }) => `${shown ? '' : '-'}${byId[id].name}`).join(',');
const sortText = ({ sort, descending }: View) => `${descending ? '-' : ''}${byId[sort].name}`;

// The rest of the address stays; what is as it comes is not written
export const withView = (search: string, view: View) => {
  const query = new URLSearchParams(search);
  const write = (name: string, value: string, usual: boolean) => (usual ? query.delete(name) : query.set(name, value));
  write('columnas', columnsText(view), view.usual);
  write('orden', sortText(view), sortText(view) === sortText(defaultView));
  write('filas', String(view.size), view.size === defaultView.size);
  const text = query.toString().replaceAll('%2C', ',');

  return text ? `?${text}` : '';
};

const widthsText = ({ widths }: View) => Object.entries(widths).toSorted(([one], [other]) => one.localeCompare(other)).join();
export const sameView = (one: View, other: View) => one.usual === other.usual && widthsText(one) === widthsText(other) && columnsText(one) === columnsText(other) && sortText(one) === sortText(other) && one.size === other.size;

export const shownIn = (view: View) => view.columns.flatMap(({ id, shown }) => (shown ? [id] : []));
export const hiddenIn = (view: View) => view.columns.flatMap(({ id, shown }) => (shown ? [] : [id]));

// Figures and dates are looked at from the most to the least, words from the first letter
const mostFirst = (sort: SortId) => byId[sort].order === 'numbers' || byId[sort].order === 'dates';
// The column a header is pressed for: the other way round when the list is sorted by it already
export const sortBy = (view: View, sort: SortId): View => ({ ...view, sort, descending: view.sort === sort ? !view.descending : mostFirst(sort) });
// In its place, as a phone's list of fields does
export const toggleColumn = (view: View, id: ColumnId): View => ({ ...view, usual: false, columns: view.columns.map((column) => (column.id === id ? { ...column, shown: !column.shown } : column)) });
// `to` is the place it takes among all the columns, the hidden ones too
export const moveColumn = (view: View, id: ColumnId, to: number): View => {
  const moved = view.columns.find((column) => column.id === id);
  if (!moved) return view;
  const rest = view.columns.filter((column) => column.id !== id);

  return { ...view, usual: false, columns: [...rest.slice(0, to), moved, ...rest.slice(to)] };
};
// Beside another column, wherever the hidden ones are
export const placeColumn = (view: View, id: ColumnId, { id: other, after }: Place): View =>
  id === other ? view : moveColumn(view, id, view.columns.filter((column) => column.id !== id).findIndex((column) => column.id === other) + Number(after));
// At a place among the ones in sight: where a drag of the header leaves it
export const placeAt = (view: View, id: ColumnId, to: number): View => {
  const others = shownIn(view).filter((other) => other !== id);
  const last = others.at(-1);

  return others[to] ? placeColumn(view, id, { id: others[to], after: false }) : last ? placeColumn(view, id, { id: last, after: true }) : view;
};
// Which place that is, for the column `at` moved `by` that many pixels: it passes another one when its leading edge is over the middle of it. Measured on the edge and
// not on the pointer, so it does not matter where the header was held, and a wide neighbour does not jump at the first touch
export const landing = (boxes: readonly { left: number; width: number }[], at: number, by: number) => {
  const { left, width } = boxes[at];
  const middle = (box: { left: number; width: number }) => box.left + box.width / 2;

  return by > 0 ? at + boxes.slice(at + 1).filter((box) => left + width + by > middle(box)).length : at - boxes.slice(0, at).filter((box) => left + by < middle(box)).length;
};
// One place to the left or to the right among the ones in sight: what the header's menu does, for a keyboard or a finger
export const shiftColumn = (view: View, id: ColumnId, by: -1 | 1): View => {
  const shown = shownIn(view);
  const other = shown[shown.indexOf(id) + by];

  return other && shown.includes(id) ? placeColumn(view, id, { id: other, after: by === 1 }) : view;
};
// A list sorted by a column nobody sees would have no sign of it in any header: it goes back to how it comes
export const hideColumn = (view: View, id: ColumnId): View => ({
  ...view,
  usual: false,
  columns: view.columns.map((column) => (column.id === id ? { ...column, shown: false } : column)),
  ...(view.sort === id && { sort: defaultView.sort, descending: defaultView.descending }),
});
// What a phone's card shows: until somebody chooses, all but the extra ones (columns.ts). `table.module.css` draws it so, as the server cannot know it is a phone
export const cardFields = (view: View): View => (view.usual ? { ...view, columns: view.columns.map(({ id }) => ({ id, shown: !byId[id].extra })) } : view);
// `null` is as wide as it needs again
export const setWidth = (view: View, id: SortId, width: number | null): View => ({
  ...view,
  widths: Object.fromEntries([...Object.entries(view.widths).filter(([other]) => other !== id), ...(width === null ? [] : [[id, Math.round(width)]])]),
});
// As wide as somebody pulls it: up to `cap` (half the list), and never under `least`. One that is wider than that already is not cut down by a touch
export const widthFor = ({ own, by, least, cap }: { own: number; by: number; least: number; cap: number }) => Math.max(least, Math.min(own + by, Math.max(own, cap)), 1);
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
