import { byId, type ColumnId, type SortId } from './columns';
import { defaultView, isSize, sameView, type View } from './view';

// The view a writer left the list in is remembered in their browser (the owner's yes of 2026-12-24; docs/privacy/workbook.md, "What we hold and where"): one key,
// never sent, that holds which columns, in what order, which are in sight, what the list is sorted by, how many posts a page has and how wide a column
// is when somebody set it by hand. Never what was searched, a filter, a title or a name
export const viewKey = 'ruta-opta.desk-view';
// The shape of what the key holds: another number is read as nothing. The second one says the columns only when somebody chose them, and the size of a page. The first
// one always said them, so one that says them as the list came then (`before`) is of somebody who chose none. The order is said only when somebody chose it, too: a text
// from before that always has one, and it is read as chosen, so the list is as it was left
const version = 2;
const before = 'status,words,reading,updated,author,-label,-published,-support';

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
  sameView(view, defaultView) ? null : JSON.stringify({ v: version, ...(!view.usual && { columns: view.columns.map(({ id, shown }) => [id, shown]) }), ...(!view.usualSort && { sort: view.sort, descending: view.descending }), size: view.size, ...(Object.keys(view.widths).length > 0 && { widths: view.widths }) });

const isColumn = (id: unknown): id is ColumnId => typeof id === 'string' && id !== 'title' && Object.hasOwn(byId, id);
// Wider than any screen gives a column, or narrower than a letter, nobody left it
const isWidth = (value: unknown): value is number => typeof value === 'number' && value >= 24 && value <= 2000;
const isSort = (id: unknown): id is SortId => typeof id === 'string' && Object.hasOwn(byId, id);

// What was kept is read as if anybody could have written it. A column that no longer exists is left out, one that did not exist then takes the place and the
// visibility it comes with, and a text that is broken or of another version is nothing
export const viewFrom = (text: string | null): View | null => {
  if (!text) return null;
  try {
    const kept: unknown = JSON.parse(text);
    if (typeof kept !== 'object' || kept === null || !('v' in kept) || (kept.v !== 1 && kept.v !== version)) return null;
    const said: unknown = 'columns' in kept ? kept.columns : undefined;
    if (!Array.isArray(said) && (said !== undefined || kept.v === 1)) return null;
    const named = (said ?? []).flatMap((entry: unknown) => (Array.isArray(entry) && isColumn(entry[0]) ? [{ id: entry[0], shown: entry[1] === true }] : []));
    const once = named.filter(({ id }, index) => named.findIndex((other) => other.id === id) === index);
    const usual = said === undefined || (kept.v === 1 && once.map(({ id, shown }) => `${shown ? '' : '-'}${id}`).join() === before);
    const columns = usual ? defaultView.columns : defaultView.columns.reduce((all, column, index) => {
      if (all.some(({ id }) => id === column.id)) return all;
      const before = all.findIndex(({ id }) => id === defaultView.columns[index - 1]?.id) + 1;

      return [...all.slice(0, before), column, ...all.slice(before)];
    }, once);
    const sort = 'sort' in kept && isSort(kept.sort) ? kept.sort : null;

    const widths = 'widths' in kept && typeof kept.widths === 'object' && kept.widths !== null ? Object.fromEntries(Object.entries(kept.widths).filter(([id, width]) => isSort(id) && isWidth(width))) : {};
    const size = 'size' in kept && isSize(kept.size) ? kept.size : defaultView.size;

    return { ...defaultView, usual, columns, size, widths, ...(sort && { usualSort: false, sort, descending: 'descending' in kept && kept.descending === true }) };
  } catch {
    return null;
  }
};
