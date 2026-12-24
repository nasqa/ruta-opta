import { byId, type ColumnId, type SortId } from './columns';
import { defaultView, sameView, type View } from './view';

// The view a writer left the list in is remembered in their browser (the owner's yes of 2026-12-24; docs/privacy/workbook.md, "What we hold and where"): one key,
// never sent, that holds which columns, in what order, which are in sight and what the list is sorted by. Never what was searched, a filter, a title or a name
export const viewKey = 'ruta-opta.desk-view';
// The shape of what the key holds: another number is read as nothing
const version = 1;

// Where the text is kept. The table knows only `useView` (use-view.ts), which knows only this: another place (a cookie, the account) is another one of these
export type ViewPlace = {
  read: () => string | null;
  // `null` forgets it
  write: (text: string | null) => void;
  // Tells when somebody else changed it (another tab), and returns how to stop being told
  watch: (changed: () => void) => () => void;
};

// A browser may refuse its storage (private windows, a full disk, a policy): then nothing is remembered and the list is as it comes
export const browserPlace: ViewPlace = {
  read: () => {
    try {
      return window.localStorage.getItem(viewKey);
    } catch {
      return null;
    }
  },
  write: (text) => {
    try {
      if (text === null) window.localStorage.removeItem(viewKey);
      else window.localStorage.setItem(viewKey, text);
    } catch {
      // Nothing to do about it: the address still keeps the view
    }
  },
  watch: (changed) => {
    const listen = (event: StorageEvent) => {
      if (event.key === viewKey || event.key === null) changed();
    };
    window.addEventListener('storage', listen);

    return () => window.removeEventListener('storage', listen);
  },
};

// The list as it comes is not kept: the key is gone, which is also what "Restablecer la vista" does
export const viewText = (view: View) =>
  sameView(view, defaultView) ? null : JSON.stringify({ v: version, columns: view.columns.map(({ id, shown }) => [id, shown]), sort: view.sort, descending: view.descending });

const isColumn = (id: unknown): id is ColumnId => typeof id === 'string' && id !== 'title' && Object.hasOwn(byId, id);
const isSort = (id: unknown): id is SortId => typeof id === 'string' && Object.hasOwn(byId, id);

// What was kept is read as if anybody could have written it. A column that no longer exists is left out, one that did not exist then takes the place and the
// visibility it comes with, and a text that is broken or of another version is nothing
export const viewFrom = (text: string | null): View | null => {
  if (!text) return null;
  try {
    const kept: unknown = JSON.parse(text);
    if (typeof kept !== 'object' || kept === null || !('v' in kept) || kept.v !== version || !('columns' in kept) || !Array.isArray(kept.columns)) return null;
    const named = kept.columns.flatMap((entry: unknown) => (Array.isArray(entry) && isColumn(entry[0]) ? [{ id: entry[0], shown: entry[1] === true }] : []));
    const once = named.filter(({ id }, index) => named.findIndex((other) => other.id === id) === index);
    const columns = defaultView.columns.reduce((all, column, index) => {
      if (all.some(({ id }) => id === column.id)) return all;
      const before = all.findIndex(({ id }) => id === defaultView.columns[index - 1]?.id) + 1;

      return [...all.slice(0, before), column, ...all.slice(before)];
    }, once);
    const sort = 'sort' in kept && isSort(kept.sort) ? kept.sort : null;

    return sort ? { columns, sort, descending: 'descending' in kept && kept.descending === true } : { ...defaultView, columns };
  } catch {
    return null;
  }
};
