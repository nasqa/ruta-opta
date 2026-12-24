import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { browserPlace, viewFrom, viewText, type ViewPlace } from './view-store';
import { type View, withView } from './view';

// The server cannot read a browser's storage: it renders what the address says, and `undefined` here is "not known yet"
const unknown = () => undefined;

// How the list is looked at, and how to change it. The address wins: a link shows what it says. When the address says nothing about the view, it is the one this
// browser kept, if any. Whatever is shown is written to the address, so a reload and a link sent to somebody find the same list, and what the writer changes is kept
// for the next visit. `known` is false only while a page that came from the server waits to learn what the browser kept (post-table.tsx hides the list meanwhile)
export const useView = (fromAddress: View, addressed: boolean, place: ViewPlace = browserPlace) => {
  const [chosen, setChosen] = useState<View | null>(null);
  const text = useSyncExternalStore(place.watch, place.read, unknown);
  const kept = useMemo(() => (text === undefined ? null : viewFrom(text)), [text]);
  const view = chosen ?? (addressed ? fromAddress : (kept ?? fromAddress));
  useEffect(() => {
    const address = `${window.location.pathname}${withView(window.location.search, view)}`;
    if (address !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', address);
  }, [view]);
  const look = (next: View) => {
    setChosen(next);
    place.write(viewText(next));
  };

  return { view, look, known: text !== undefined };
};
