import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { type Spot, spotOf, startsOver, viewIn, withSpot } from './spot';
import { browserPlace, viewFrom, viewText, type ViewPlace } from './view-store';
import { type View, withView } from './view';

// The server cannot read a browser's storage: it renders what the address says, and `undefined` here is "not known yet"
const unknown = () => undefined;
const write = (search: string, way: 'pushState' | 'replaceState') => {
  if (search !== window.location.search) window.history[way](null, '', `${window.location.pathname}${search}`);
};

// How the list is looked at (`view`) and where in it a person is (`spot`), and how to change both. The address wins: a link shows what it says. When the address says
// nothing about the view, it is the one this browser kept, if any. Whatever is shown is written to the address, so a reload and a link sent to somebody find the same
// list, and what the writer changes of the view is kept for the next visit. `known` is false only while a page that came from the server waits to learn what the
// browser kept (post-table.tsx hides the list meanwhile)
export const useView = (from: { view: View; addressed: boolean; spot: Spot }, place: ViewPlace = browserPlace) => {
  const [chosen, setChosen] = useState<View | null>(null);
  const [spot, setSpot] = useState(from.spot);
  const text = useSyncExternalStore(place.watch, place.read, unknown);
  const kept = useMemo(() => (text === undefined ? null : viewFrom(text)), [text]);
  // How wide a column was left is this person's, whatever link they came by
  const own = useMemo(() => chosen ?? (from.addressed ? { ...from.view, widths: kept?.widths ?? {} } : (kept ?? from.view)), [chosen, from.addressed, from.view, kept]);
  // What nobody chose is the filter's
  const view = useMemo(() => viewIn(own, spot.filter), [own, spot.filter]);
  // The back button goes to the page or the filter there was before. The columns and the order stay as they are now, and that entry's address is told so
  useEffect(() => write(withView(window.location.search, view), 'replaceState'), [view, spot]);
  useEffect(() => {
    const back = () => setSpot(spotOf(Object.fromEntries(new URLSearchParams(window.location.search))));
    window.addEventListener('popstate', back);

    return () => window.removeEventListener('popstate', back);
  }, []);

  // A page or a filter is a place one goes to, and back from. What only leads there replaces it (each letter of a search is no place), and a page of what was searched is
  // not written (`null`): the address does not say the search, so it would be another page after a reload
  const go = (next: Partial<Spot>, way: 'pushState' | 'replaceState' | null = 'pushState') => {
    const there = { ...spot, page: 1, ...next };
    setSpot(there);
    if (way) write(withSpot(window.location.search, there), way);
  };
  const look = (next: View) => {
    if (startsOver(view, next)) go({}, 'replaceState');
    setChosen(next);
    place.write(viewText(next));
  };

  return { view, look, spot, go, known: text !== undefined };
};
