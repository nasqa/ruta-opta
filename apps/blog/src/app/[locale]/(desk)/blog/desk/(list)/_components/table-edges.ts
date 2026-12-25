// What the list has out of sight at its sides, for table.module.css: `data-before` and `data-after` on the table are columns beyond that edge, which has a shadow then, and
// `data-behind` is a header that is partly under the title or under the actions, whose controls are out of the way until it is whole. Nothing is drawn again for it, and
// nothing is written that has not changed
const mark = (element: HTMLElement, name: string, on: boolean) => {
  if (on !== name in element.dataset) element.toggleAttribute(`data-${name}`, on);
};

export const markEdges = (table: HTMLElement) => {
  const scroller = table.parentElement;
  const headers = [...table.querySelectorAll<HTMLElement>('[role="columnheader"]')];
  const [first, ...rest] = headers.map((header) => ({ header, box: header.getBoundingClientRect() }));
  const last = rest.pop();
  // A phone has no headers
  if (!scroller || !first || !last || first.box.width === 0) return;
  const gone = Math.abs(scroller.scrollLeft);
  mark(table, 'before', gone > 1);
  mark(table, 'after', scroller.scrollWidth - scroller.clientWidth - gone > 1);
  const [start, end] = [Math.min(first.box.right, last.box.right), Math.max(first.box.left, last.box.left)];
  rest.forEach(({ header, box }) => mark(header, 'behind', box.left < start - 1 || box.right > end + 1));
};

export const watchEdges = (scroller: HTMLElement) => {
  const look = () => {
    const table = scroller.querySelector<HTMLElement>('[role="table"]');
    if (table) markEdges(table);
  };
  const sizes = new ResizeObserver(look);
  [scroller, ...scroller.children].forEach((element) => sizes.observe(element));
  scroller.addEventListener('scroll', look, { passive: true });

  return () => {
    sizes.disconnect();
    scroller.removeEventListener('scroll', look);
  };
};
