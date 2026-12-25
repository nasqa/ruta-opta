import type { DeskItem, DeskList } from '@/modules/editor';
import type { View } from './view';

// Where in the list a person is: the filter and the page. It is in the address, so a reload and the back button find it, and it is not remembered for the next visit
// as the view is (view.ts). What is searched is in neither: it may be a name
export const filters = {
  all: { name: 'todas', states: null },
  drafts: { name: 'borradores', states: ['draft', 'unpublished'] },
  review: { name: 'en-revision', states: ['in_review'] },
  published: { name: 'publicadas', states: ['published'] },
} as const satisfies Record<string, { name: string; states: readonly DeskItem['status'][] | null }>;
export type Filter = keyof typeof filters;
export type Spot = { filter: Filter; page: number };

export const filterIds = Object.keys(filters) as Filter[];
export const passes = (item: Pick<DeskItem, 'status'>, filter: Filter) => filters[filter].states?.some((state) => state === item.status) ?? true;

type Query = { mostrar?: string | string[]; pagina?: string | string[] };
export const spotOf = ({ mostrar, pagina }: Query): Spot => ({
  filter: filterIds.find((id) => filters[id].name === mostrar) ?? 'all',
  page: typeof pagina === 'string' && /^[1-9]\d{0,5}$/.test(pagina) ? Number(pagina) : 1,
});

// The rest of the address stays; the first page of everything is not written
export const withSpot = (search: string, { filter, page }: Spot) => {
  const query = new URLSearchParams(search);
  const write = (name: string, value: string | null) => (value === null ? query.delete(name) : query.set(name, value));
  write('mostrar', filter === 'all' ? null : filters[filter].name);
  write('pagina', page === 1 ? null : String(page));
  const text = query.toString().replaceAll('%2C', ',');

  return text ? `?${text}` : '';
};

// The address without the offer to undo (`deshacer`, editor-links.ts), for when it has been taken
export const withoutUndo = (search: string) => {
  const query = new URLSearchParams(search);
  query.delete('deshacer');
  const text = query.toString().replaceAll('%2C', ',');

  return text ? `?${text}` : '';
};

// Another order or another size of page is another list, read from its start; the same posts with their columns elsewhere are not
export const startsOver = (one: View, other: View) => one.sort !== other.sort || one.descending !== other.descending || one.size !== other.size;

// The posts of a page, and which ones they are of how many. A page past the end, as when posts are deleted or a link is old, is the last one
export const pageOf = <Row>(all: readonly Row[], page: number, size: number) => {
  const pages = Math.max(1, Math.ceil(all.length / size));
  const at = Math.min(page, pages);
  const start = (at - 1) * size;
  const rows = all.slice(start, start + size);

  return { rows, page: at, pages, from: rows.length && start + 1, to: start + rows.length, total: all.length };
};

// How many posts of a filter there are among the ones the list did not bring
export const countOf = (groups: DeskList['beyond'], filter: Filter) => groups.filter((group) => passes(group, filter)).reduce((sum, { count }) => sum + count, 0);

// Why there is no row: there are no posts, none matches, or the ones there are did not come and nobody looked in them
export const silence = ({ loaded, beyond, filter, searched }: { loaded: number; beyond: DeskList['beyond']; filter: Filter; searched: boolean }) => {
  if (countOf(beyond, filter) > 0) return searched ? 'notSearched' : 'notHere';

  return loaded === 0 ? 'empty' : 'nothing';
};
