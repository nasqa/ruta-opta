import { type PointerEvent as Press, useState } from 'react';
import type { ColumnId } from './columns';
import type { Place } from './view';

// A press that travels this far is a drag; under it, it is still a click on what the header holds
const slack = 6;

// A header dragged by a mouse or a pen to its new place. A finger scrolls the table instead, and a keyboard has no pointer: both move a column from its menu
// (WCAG 2.5.7). The browser's own drag is not used: it draws a ghost of its own, does not start on a button in every browser and cannot be given up with Escape
export const useColumnDrag = (drop: (id: ColumnId, to: Place) => void) => {
  const [drag, setDrag] = useState<{ id: ColumnId; to: Place | null } | null>(null);

  const start = (id: ColumnId) => (press: Press<HTMLElement>) => {
    const row = press.currentTarget.parentElement;
    if (!row || press.button !== 0 || press.pointerType === 'touch') return;
    const from = press.clientX;
    let to: Place | null = null;
    let moving = false;

    // The header the pointer is over, and which half of it; past either end, the first or the last one
    const find = (x: number) => {
      const boxes = [...row.querySelectorAll<HTMLElement>('[data-movable]')].map((header) => ({ id: header.dataset.column as ColumnId, box: header.getBoundingClientRect() }));
      const over = boxes.find(({ box }) => x < box.right) ?? boxes.at(-1);

      return over ? { id: over.id, after: x > over.box.left + over.box.width / 2 } : null;
    };
    const move = (event: PointerEvent) => {
      if (!moving && Math.abs(event.clientX - from) < slack) return;
      moving = true;
      const next = find(event.clientX);
      if (next?.id === to?.id && next?.after === to?.after) return;
      to = next;
      setDrag({ id, to });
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
      if (!moving) return;
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, true));
      setDrag(null);
      if (done && to && to.id !== id) drop(id, to);
    };
    const release = () => end(true);
    const giveUp = () => end(false);
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !moving) return;
      event.stopPropagation();
      end(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', giveUp);
    window.addEventListener('keydown', escape, true);
  };

  return { drag, start };
};
