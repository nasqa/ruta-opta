import type { PointerEvent as Press } from 'react';
import type { ColumnId } from './columns';
import { landing } from './view';

// A press that travels this far is a drag; under it, it is still a click on what the header holds
const slack = 6;
// This near an edge of the list, the columns beyond it come into sight, this much in each frame
const edge = 32;
const pace = 10;

// A header dragged by a mouse or a pen: its whole column goes with the pointer as one block, and the others make room where it would land (`landing` in view.ts). A
// finger scrolls the table instead, and a keyboard has no pointer: both move a column from its menu (WCAG 2.5.7). The browser's own drag is not used: it draws a
// ghost of its own, does not start on a button in every browser and cannot be given up with Escape.
// The cells are moved here, by hand, and not by React: nothing is drawn again until the column is dropped, however many rows there are. `data-moving` on the table and
// `data-dragged` on the cells are for table.module.css
export const useColumnDrag = (drop: (id: ColumnId, to: number) => void) => (id: ColumnId) => (press: Press<HTMLElement>) => {
  const table = press.currentTarget.closest<HTMLElement>('[role="table"]');
  const scroller = table?.parentElement;
  if (!table || !scroller || press.button !== 0 || press.ctrlKey || press.pointerType === 'touch') return;
  // The header's menu is drawn elsewhere, and React says its presses here too
  if (!press.currentTarget.contains(press.target as Node)) return;
  const from = press.clientX;
  let x = from;
  let lift: ReturnType<typeof pick> | null = null;

  // Everything is measured once, when the column is picked up
  const pick = () => {
    const columns = [...table.querySelectorAll<HTMLElement>('[data-movable]')].map((header) => {
      const { left, width } = header.getBoundingClientRect();

      return { id: header.dataset.column, left, width, by: 0, cells: [...table.querySelectorAll<HTMLElement>(`[role="row"] > [data-column="${header.dataset.column}"]`)] };
    });
    const at = columns.findIndex((column) => column.id === id);
    const sides = (name: string) => table.querySelector(`[role="columnheader"][data-column="${name}"]`)?.getBoundingClientRect();
    table.dataset.moving = '';
    columns[at].cells.forEach((cell) => (cell.dataset.dragged = ''));

    return { columns, at, to: at, scrolled: scroller.scrollLeft, start: (sides('title')?.right ?? 0) + edge, end: (sides('end')?.left ?? window.innerWidth) - edge, frame: 0 };
  };
  const shift = (column: { by: number; cells: HTMLElement[] }, by: number) => {
    if (column.by === by) return;
    column.by = by;
    column.cells.forEach((cell) => (cell.style.translate = by === 0 ? '' : `${by}px`));
  };
  const follow = () => {
    if (!lift) return;
    const { columns, at, scrolled } = lift;
    const [first, own, last] = [columns[0], columns[at], columns[columns.length - 1]];
    const by = Math.min(Math.max(x - from + scroller.scrollLeft - scrolled, first.left - own.left), last.left + last.width - own.left - own.width);
    const to = landing(columns, at, by);
    lift.to = to;
    columns.forEach((column, index) => shift(column, index === at ? by : index > at && index <= to ? -own.width : index < at && index >= to ? own.width : 0));
  };
  const step = () => {
    if (!lift) return;
    if (x < lift.start || x > lift.end) scroller.scrollLeft += x < lift.start ? -pace : pace;
    follow();
    lift.frame = requestAnimationFrame(step);
  };

  const move = (event: PointerEvent) => {
    // Let go where nobody could tell (a menu of the system, another window)
    if (event.buttons === 0) return end(false);
    x = event.clientX;
    if (lift || Math.abs(x - from) < slack) return;
    lift = pick();
    step();
  };
  // The click that follows the release would sort the list or open the menu of whatever the pointer is over
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  const end = (done: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', giveUp);
    window.removeEventListener('keydown', escape, true);
    if (!lift) return;
    follow();
    const { columns, at, to, frame } = lift;
    lift = null;
    cancelAnimationFrame(frame);
    columns.forEach((column) => shift(column, 0));
    columns[at].cells.forEach((cell) => delete cell.dataset.dragged);
    delete table.dataset.moving;
    window.addEventListener('click', swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', swallow, true));
    if (done && to !== at) drop(id, to);
  };
  const release = (event: PointerEvent) => {
    x = event.clientX;
    end(true);
  };
  const giveUp = () => end(false);
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !lift) return;
    event.stopPropagation();
    end(false);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', giveUp);
  window.addEventListener('keydown', escape, true);
};
