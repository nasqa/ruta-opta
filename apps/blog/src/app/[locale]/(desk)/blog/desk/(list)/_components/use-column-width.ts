import type { PointerEvent as Press } from 'react';
import { flushSync } from 'react-dom';
import type { SortId } from './columns';
import { setWidth, shownIn, type View, widthFor } from './view';

// As many as table.module.css has between the title and the end of the row
const spare = 24;
// What one press of the menu widens or narrows
export const stride = 24;
const slack = 3;

const headersOf = (table: HTMLElement) => [...table.querySelectorAll<HTMLElement>('[role="columnheader"]')];
const headerOf = (table: HTMLElement, id: SortId) => table.querySelector<HTMLElement>(`[role="columnheader"][data-column="${id}"]`);
const tracks = (title: string, columns: string[], end: string) => `${title} ${columns.join(' ')} repeat(${spare - columns.length}, 0) ${end}`;
// A width set by hand is what the column has, but never under what its header, its states, its figures and its dates need: the grid sees to that
const byHand = (width: number) => `minmax(min-content, ${width}px)`;

// The widths set by hand, on the grid of the table. With none, the stylesheet's own tracks do it all. The title is always at least as wide as what the others leave,
// so there its width is the least it has, and never more than half the window
export const layOut = (table: HTMLElement, view: View) => {
  const columns = shownIn(view);
  const sized = columns.some((id) => view.widths[id]);
  table.style.gridTemplateColumns = sized ? tracks('minmax(auto, 1fr)', columns.map((id) => (view.widths[id] ? byHand(view.widths[id]) : 'minmax(auto, max-content)')), 'max-content') : '';
  headersOf(table).forEach((header) => {
    const width = view.widths[header.dataset.column as SortId];
    header.style.minWidth = width ? `min(${width}px, 50vw)` : '';
  });
};

// What a column has and what it may have. The title takes whatever the others leave, so it is no narrower than that: only what was set by hand over it can be given back
const measure = (table: HTMLElement, id: SortId, view: View) => {
  const own = headerOf(table, id)?.getBoundingClientRect().width ?? 0;
  const byItself = id === 'title' && own > Math.min(view.widths.title ?? 0, window.innerWidth / 2) + 1;

  return { own, least: byItself ? own : 0, cap: (table.parentElement?.clientWidth ?? Infinity) / 2 };
};
const same = (one: number, other: number) => Math.abs(one - other) < 1;

// Whatever changes the widths, the columns that end up elsewhere slide there
const settle = (table: HTMLElement, change: () => void) => {
  const lefts = () => new Map(headersOf(table).map((header) => [header.dataset.column, header.getBoundingClientRect().left]));
  const before = lefts();
  flushSync(change);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const style = getComputedStyle(table);
  const timing = { duration: Number.parseFloat(style.getPropertyValue('--motion-effect')) * 1000, easing: style.getPropertyValue('--motion-easing-enter') };
  lefts().forEach((left, id) => {
    const by = (before.get(id) ?? left) - left;
    if (Math.abs(by) >= 1) table.querySelectorAll(`[role="row"] > [data-column="${id}"]`).forEach((cell) => cell.animate([{ translate: `${by}px` }, { translate: '0px' }], timing));
  });
};

// The edge between two headers, dragged by a mouse or a pen: the column before it is as wide as the pointer says, header and cells together, while the others stay as
// they are. When it is let go, the title takes or gives the difference. Only the grid is written meanwhile, and React hears of it at the end. A double click gives the
// column back to the grid, and the header's menu does all of it for a keyboard and a finger (WCAG 2.5.7)
export const useColumnWidth = (view: View, resize: (id: SortId, width: number | null) => void) => {
  const start = (id: SortId) => (press: Press<HTMLElement>) => {
    // The header under it would take it for the start of a move
    press.stopPropagation();
    const edge = press.currentTarget;
    const table = edge.closest<HTMLElement>('[role="table"]');
    const header = edge.parentElement;
    const scroller = table?.parentElement;
    if (!table || !header || !scroller || press.button !== 0 || press.ctrlKey || press.pointerType === 'touch') return;
    const [from, scrolled] = [press.clientX, scroller.scrollLeft];
    const limits = measure(table, id, view);
    let widths: number[] | null = null;
    const at = headersOf(table).indexOf(header);
    const room = table.querySelector<HTMLElement>(`[data-room="${id}"]`);

    const move = (event: PointerEvent) => {
      // Let go where nobody could tell
      if (event.buttons === 0) return end(false);
      const by = event.clientX - from + scroller.scrollLeft - scrolled;
      if (!widths && Math.abs(by) < slack) return;
      widths ??= headersOf(table).map((each) => each.getBoundingClientRect().width);
      const width = Math.round(widthFor({ ...limits, by }));
      const all = widths.map((each, index) => (index === at ? byHand(width) : `${each}px`));
      table.dataset.sizing = id;
      if (room) room.dataset.sized = '';
      header.style.minWidth = `${width}px`;
      table.style.gridTemplateColumns = tracks(all[0], all.slice(1, -1), all[all.length - 1]);
    };
    const end = (done: boolean) => {
      edge.removeEventListener('pointermove', move);
      edge.removeEventListener('pointerup', release);
      edge.removeEventListener('pointercancel', giveUp);
      window.removeEventListener('keydown', escape, true);
      if (!widths) return;
      widths = null;
      const { width } = header.getBoundingClientRect();
      settle(table, () => {
        delete table.dataset.sizing;
        if (room && !view.widths[id]) delete room.dataset.sized;
        layOut(table, view);
        if (done && !same(width, limits.own)) resize(id, width);
      });
    };
    const release = () => end(true);
    const giveUp = () => end(false);
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !widths) return;
      event.stopPropagation();
      end(false);
    };
    edge.setPointerCapture(press.pointerId);
    edge.addEventListener('pointermove', move);
    edge.addEventListener('pointerup', release);
    edge.addEventListener('pointercancel', giveUp);
    window.addEventListener('keydown', escape, true);
  };

  // Which way a step would do nothing
  const ends = (table: HTMLElement, id: SortId, now = view) => {
    const limits = measure(table, id, now);

    return { wider: same(widthFor({ ...limits, by: stride }), limits.own), narrower: same(widthFor({ ...limits, by: -stride }), limits.own) };
  };
  // From the menu: a step wider or narrower than it is now. What is kept is the width it could take, and nothing when it took none
  const step = (table: HTMLElement, id: SortId, by: number) => {
    const width = () => headerOf(table, id)?.getBoundingClientRect().width ?? 0;
    const limits = measure(table, id, view);
    const wanted = widthFor({ ...limits, by });
    let kept: number | null = wanted;
    const keep = (width: number | null) => {
      kept = width;
      resize(id, width);
    };
    settle(table, () => keep(wanted));
    if (same(width(), limits.own)) flushSync(() => keep(view.widths[id] ?? null));
    else if (id !== 'title' && !same(width(), wanted)) flushSync(() => keep(width()));

    return { width: Math.round(width()), left: ends(table, id, setWidth(view, id, kept)) };
  };
  const free = (table: HTMLElement, id: SortId) => settle(table, () => resize(id, null));

  return { start, step, free, ends };
};
