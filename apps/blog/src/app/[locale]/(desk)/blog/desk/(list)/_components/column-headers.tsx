'use client';

import { IconArrowAutofitWidth, IconArrowDown, IconArrowLeft, IconArrowRight, IconArrowsSort, IconArrowUp, IconDotsVertical, IconEye, IconEyeOff, IconGripVertical, IconPlus, IconRestore, IconViewportNarrow, IconViewportWide } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionsMenu } from '@/modules/editor';
import styles from './table.module.css';
import { byId, type ColumnId, type SortId } from './columns';
import { useColumnDrag } from './use-column-drag';
import { layOut, stride, useColumnWidth } from './use-column-width';
import { defaultView, hiddenIn, hideColumn, placeAt, sameView, setWidth, shiftColumn, showColumn, shownIn, sortBy, type View } from './view';

type Props = { view: View; onChange: (view: View) => void; cell: string };

// Everything about a column is in its own header and in sight: the arrows say that it sorts and which way, the grip that it moves (drag it) and that there is more to
// do with it (press it: sort either way, one place to the left or to the right, hide). Over figures the two change sides, so that the name ends where the figures do. Between two headers is the edge that makes the first one wider or narrower,
// which the menu does too. The title stays where it is, so its menu has dots and not a grip. A hidden column comes back from
// the "+" that ends the row, which also puts the list back as it comes
export const ColumnHeaders = ({ view, onChange, cell }: Props) => {
  const t = useTranslations('Desk.look');
  const desk = useTranslations('Desk');
  const row = useRef<HTMLDivElement>(null);
  const [shown, hidden] = [shownIn(view), hiddenIn(view)];
  // What has just been done, for a screen reader, and where the focus goes: a header that changes place in the document loses it, and one that is hidden is gone
  const [said, setSaid] = useState('');
  const [focus, setFocus] = useState<{ on: ColumnId | 'end' } | null>(null);
  useEffect(() => {
    if (focus) row.current?.querySelector<HTMLElement>(`[data-column="${focus.on}"] [aria-haspopup]`)?.focus();
  }, [focus]);

  const place = (next: View, id: ColumnId) => {
    if (sameView(next, view)) return;
    onChange(next);
    setFocus({ on: id });
    setSaid(t('moved', { name: t(`columns.${id}`), place: shownIn(next).indexOf(id) + 1, total: shown.length }));
  };
  const start = useColumnDrag((id, to) => place(placeAt(view, id, to), id));

  const tableOf = () => row.current?.closest<HTMLElement>('[role="table"]') ?? null;
  const { start: size, step, free, ends } = useColumnWidth(view, (id, width) => onChange(setWidth(view, id, width)));
  // Before anything is painted, and again when a column comes, goes or moves
  useLayoutEffect(() => {
    const table = tableOf();
    if (table) layOut(table, view);
  }, [view]);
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
      return setSaid(t('freed', { name }));
    }
    const { width, left } = step(table, id, by);
    setStuck({ id, ...left });
    setSaid(t('sized', { name, width }));
  };
  const widthsOf = (id: SortId) => [
    { id: 'wider', icon: IconViewportWide, label: t('wider'), stays: true, off: stuck?.id === id && stuck.wider, run: () => adjust(id, stride) },
    { id: 'narrower', icon: IconViewportNarrow, label: t('narrower'), stays: true, off: stuck?.id === id && stuck.narrower, run: () => adjust(id, -stride) },
    { id: 'free', icon: IconArrowAutofitWidth, label: t('free'), off: !view.widths[id], run: () => adjust(id, null) },
  ];
  const edge = (id: SortId) => (
    <span
      className={styles.edge}
      data-edge=""
      aria-hidden="true"
      onPointerDown={size(id)}
      onDoubleClick={(event) => {
        const table = event.currentTarget.closest<HTMLElement>('[role="table"]');
        if (table && view.widths[id]) free(table, id);
      }}
    />
  );

  const sort = (id: SortId) => {
    const active = view.sort === id;
    const Arrow = active ? (view.descending ? IconArrowDown : IconArrowUp) : IconArrowsSort;

    return (
      <button type="button" className={`${styles.sort} t-label`} data-active={active || undefined} onClick={() => onChange(sortBy(view, id))}>
        <span className={styles.name}>{t(`columns.${id}`)}</span>
        <Arrow size={16} aria-hidden="true" />
      </button>
    );
  };
  const ways = (id: SortId) =>
    ([false, true] as const).map((descending) => ({
      id: descending ? 'descending' : 'ascending',
      icon: descending ? IconArrowDown : IconArrowUp,
      label: t(`${byId[id].order}.${descending ? 'descending' : 'ascending'}`),
      current: view.sort === id && view.descending === descending,
      run: () => onChange({ ...view, sort: id, descending }),
    }));
  const orderOf = (id: SortId) => (view.sort === id ? (view.descending ? 'descending' : 'ascending') : undefined);

  return (
    <div ref={row} role="row" className={styles.row}>
      {/* A header is named by its column alone: with the grip's name in it, a screen reader would say that too before every cell under it */}
      <div role="columnheader" aria-label={t('columns.title')} aria-sort={orderOf('title')} className={`${cell} ${styles.header}`} data-column="title">
        {sort('title')}
        <ActionsMenu small icon={IconDotsVertical} className={styles.grip} name={t('titleColumn')} onOpen={() => look('title')} groups={[ways('title'), widthsOf('title')]} />
        {edge('title')}
      </div>
      {shown.map((id, index) => {
        const name = t(`columns.${id}`);

        return (
          <div
            key={id}
            role="columnheader"
            aria-label={name}
            aria-sort={orderOf(id)}
            className={`${cell} ${styles.header}`}
            data-column={id}
            data-end={byId[id].order === 'numbers' || undefined}
            data-movable=""
            onPointerDown={start(id)}
          >
            {sort(id)}
            <ActionsMenu
              small
              icon={IconGripVertical}
              className={styles.grip}
              name={t('column', { name })}
              onOpen={() => look(id)}
              groups={[
                ways(id),
                [
                  { id: 'left', icon: IconArrowLeft, label: t('left'), off: index === 0, run: () => place(shiftColumn(view, id, -1), id) },
                  { id: 'right', icon: IconArrowRight, label: t('right'), off: index === shown.length - 1, run: () => place(shiftColumn(view, id, 1), id) },
                ],
                widthsOf(id),
                [
                  {
                    id: 'hide',
                    icon: IconEyeOff,
                    label: t('hide'),
                    run: () => {
                      onChange(hideColumn(view, id));
                      setFocus({ on: 'end' });
                      setSaid(t('hid', { name }));
                    },
                  },
                ],
              ]}
            />
            {edge(id)}
          </div>
        );
      })}
      <div role="columnheader" aria-label={desk('actions')} className={`${cell} ${styles.header}`} data-column="end">
        <ActionsMenu
          icon={IconPlus}
          className={styles.more}
          name={t('add', { count: hidden.length })}
          about={hidden.length === 0 && t('all')}
          groups={[
            hidden.map((id) => ({
              id,
              icon: IconEye,
              label: t('show', { name: t(`columns.${id}`) }),
              run: () => {
                onChange(showColumn(view, id));
                setSaid(t('showed', { name: t(`columns.${id}`) }));
              },
            })),
            [
              {
                id: 'reset',
                icon: IconRestore,
                label: t('reset'),
                off: sameView(view, defaultView),
                run: () => {
                  onChange(defaultView);
                  setSaid('');
                },
              },
            ],
          ]}
        >
          {hidden.length > 0 && <span className="t-label">{hidden.length}</span>}
        </ActionsMenu>
        <span role="status" className={styles.said}>
          {said}
        </span>
      </div>
    </div>
  );
};
