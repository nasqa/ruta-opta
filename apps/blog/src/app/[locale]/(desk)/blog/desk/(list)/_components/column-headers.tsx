'use client';

import { IconArrowAutofitWidth, IconArrowDown, IconArrowLeft, IconArrowRight, IconArrowUp, IconChevronDown, IconEyeOff, IconViewportNarrow, IconViewportWide } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { type PointerEventHandler, useLayoutEffect, useRef, useState } from 'react';
import { type Action, ActionsMenu, useToolbarKeys } from '@/modules/editor';
import { byId, type ColumnId, type SortId, title } from './columns';
import styles from './table.module.css';
import { markEdges } from './table-edges';
import { useColumnDrag } from './use-column-drag';
import { layOut, stride, useColumnWidth } from './use-column-width';
import { hideColumn, placeAt, sameView, setSort, setWidth, shiftColumn, shownIn, sortBy, type View } from './view';

type HeaderProps = {
  id: SortId;
  view: View;
  cell: string;
  // The name of the button of the menu, and what is in it
  menu: string;
  groups: Action[][];
  onSort: () => void;
  onOpen: () => void;
  onSize: PointerEventHandler;
  onFree: () => void;
  // Only for a column that moves
  onGrab?: PointerEventHandler;
};

const Header = ({ id, view, cell, menu, groups, onSort, onOpen, onSize, onFree, onGrab }: HeaderProps) => {
  const t = useTranslations('Desk.look');
  const active = view.sort === id;
  const Arrow = view.descending ? IconArrowDown : IconArrowUp;
  const end = byId[id].order === 'numbers';
  // The stop of the Tab key is the title's name from the server's own answer on. Then toolbar-keys.ts moves it, in the DOM: what is said here never changes, so React leaves it
  const parts = [
    <button key="name" type="button" data-tool="" tabIndex={id === title.id ? 0 : -1} className={`${styles.sort} t-label`} data-active={active || undefined} onClick={onSort}>
      <span className={styles.name} data-name="">
        {t(`columns.${id}`)}
      </span>
    </button>,
    <ActionsMenu
      key="menu"
      small
      tool
      icon={active ? Arrow : IconChevronDown}
      className={`${styles.slot} ${active ? styles.sorted : ''}`}
      name={menu}
      under={{ selector: '[role="columnheader"]', end }}
      onOpen={onOpen}
      groups={groups}
    />,
  ];

  // Named by its column alone: with the menu's name in it, a screen reader would say that too before every cell under it
  return (
    <div
      role="columnheader"
      aria-label={t(`columns.${id}`)}
      aria-sort={active ? (view.descending ? 'descending' : 'ascending') : undefined}
      className={`${cell} ${styles.header}`}
      data-column={id}
      data-end={end || undefined}
      data-movable={onGrab && ''}
      onPointerDown={onGrab}
      // One that is half out of sight comes into sight
      onClick={({ currentTarget }) => 'behind' in currentTarget.dataset && currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })}
    >
      {/* In the order they are seen in, which is the one the arrow keys follow */}
      <span className={styles.label}>{end ? parts.toReversed() : parts}</span>
      <span className={styles.edge} data-edge="" aria-hidden="true" onPointerDown={onSize} onDoubleClick={onFree} />
    </div>
  );
};

// `tell` is what was just done, for a screen reader. `onHide` is told that the header with the focus is gone
type Props = { view: View; onChange: (view: View) => void; tell: (text: string) => void; onHide: () => void; cell: string };

// A header at rest is its name. Pressed, it sorts, and pressed again, the other way round; dragged, it moves its column. Beside the name is one place, always there so that
// nothing moves, for the button of the column's menu: the arrow of the order on the one that sorts the list, and a chevron on the others while the pointer or the focus is
// on them. Name and button share one surface, so nobody wonders whose button it is. Over figures the button is on the other side, and the name ends where the figures do.
// The menu does without a pointer all that a pointer does, and the edge between two headers makes the first one wider or narrower. The title is first and stays: its menu
// sorts and adjusts. The whole row is one stop of the Tab key, with the arrows inside. A hidden column comes back from "Columnas" (columns-panel.tsx)
export const ColumnHeaders = ({ view, onChange, tell, onHide, cell }: Props) => {
  const t = useTranslations('Desk.look');
  const desk = useTranslations('Desk');
  const { ref: row, ...keys } = useToolbarKeys();
  const shown = shownIn(view);
  const tableOf = () => row.current?.closest<HTMLElement>('[role="table"]') ?? null;
  const headerOf = (id: SortId) => row.current?.querySelector<HTMLElement>(`[role="columnheader"][data-column="${id}"]`);

  // Before anything is painted, and again when a column comes, goes or moves
  const moved = useRef<ColumnId | null>(null);
  useLayoutEffect(() => {
    const table = tableOf();
    if (!table) return;
    layOut(table, view);
    // A column that was moved is followed there, or its open menu would be left without its header
    if (moved.current) headerOf(moved.current)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    moved.current = null;
    markEdges(table);
  });

  const place = (next: View, id: ColumnId) => {
    if (sameView(next, view)) return;
    moved.current = id;
    onChange(next);
    tell(t('moved', { name: t(`columns.${id}`), place: shownIn(next).indexOf(id) + 1, total: shown.length }));
  };
  const start = useColumnDrag((id, to) => place(placeAt(view, id, to), id));

  const { start: size, step, free, ends } = useColumnWidth(view, (id, width) => onChange(setWidth(view, id, width)));
  // What the open menu of a column cannot do, measured as it opens and after each step
  const [stuck, setStuck] = useState<{ id: SortId; wider: boolean; narrower: boolean } | null>(null);
  const look = (id: SortId) => {
    const table = tableOf();
    if (table) setStuck({ id, ...ends(table, id) });
  };
  const adjust = (id: SortId, by: number | null) => {
    const table = tableOf();
    if (!table) return;
    const name = t(`columns.${id}`);
    if (by === null) {
      free(table, id);
      return tell(t('freed', { name }));
    }
    const { width, left } = step(table, id, by);
    setStuck({ id, ...left });
    tell(t('sized', { name, width }));
  };
  const widthsOf = (id: SortId): Action[] => [
    { id: 'wider', icon: IconViewportWide, label: t('wider'), stays: true, off: stuck?.id === id && stuck.wider, run: () => adjust(id, stride) },
    { id: 'narrower', icon: IconViewportNarrow, label: t('narrower'), stays: true, off: stuck?.id === id && stuck.narrower, run: () => adjust(id, -stride) },
    { id: 'free', icon: IconArrowAutofitWidth, label: t('free'), off: !view.widths[id], run: () => adjust(id, null) },
  ];
  const ways = (id: SortId): Action[] =>
    ([false, true] as const).map((descending) => ({
      id: descending ? 'descending' : 'ascending',
      icon: descending ? IconArrowDown : IconArrowUp,
      label: t(`${byId[id].order}.${descending ? 'descending' : 'ascending'}`),
      current: view.sort === id && view.descending === descending,
      run: () => onChange(setSort(view, id, descending)),
    }));
  const placesOf = (id: ColumnId, index: number): Action[][] => [
    [
      { id: 'left', icon: IconArrowLeft, label: t('left'), stays: true, off: index === 0, run: () => place(shiftColumn(view, id, -1), id) },
      { id: 'right', icon: IconArrowRight, label: t('right'), stays: true, off: index === shown.length - 1, run: () => place(shiftColumn(view, id, 1), id) },
    ],
    widthsOf(id),
    [
      {
        id: 'hide',
        icon: IconEyeOff,
        label: t('hide'),
        run: () => {
          onChange(hideColumn(view, id));
          tell(t('hid', { name: t(`columns.${id}`) }));
          onHide();
        },
      },
    ],
  ];

  const header = (id: SortId) => ({
    id,
    view,
    cell,
    onSort: () => onChange(sortBy(view, id)),
    onOpen: () => look(id),
    onSize: size(id),
    onFree: () => view.widths[id] && adjust(id, null),
  });

  return (
    <div ref={row} role="row" className={styles.row} {...keys}>
      <Header {...header(title.id)} menu={t('titleColumn')} groups={[ways(title.id), widthsOf(title.id)]} />
      {shown.map((id, index) => (
        <Header key={id} {...header(id)} menu={t('column', { name: t(`columns.${id}`) })} groups={[ways(id), ...placesOf(id, index)]} onGrab={start(id)} />
      ))}
      <div role="columnheader" aria-label={desk('actions')} className={`${cell} ${styles.header}`} data-column="end" />
    </div>
  );
};
