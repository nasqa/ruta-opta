'use client';

import { IconArrowDown, IconArrowLeft, IconArrowRight, IconArrowsSort, IconArrowUp, IconEye, IconEyeOff, IconGripVertical, IconPlus, IconRestore } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { ActionsMenu } from '@/modules/editor';
import styles from './table.module.css';
import { byId, type ColumnId, type SortId } from './columns';
import { useColumnDrag } from './use-column-drag';
import { defaultView, hiddenIn, hideColumn, type Place, placeColumn, sameView, shiftColumn, showColumn, shownIn, sortBy, type View } from './view';

type Props = { view: View; onChange: (view: View) => void; cell: string };

// Everything about a column is in its own header and in sight: the arrows say that it sorts and which way, the grip that it moves (drag it) and that there is more to
// do with it (press it: sort either way, one place to the left or to the right, hide). The title has no grip, as it stays where it is. A hidden column comes back from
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
  const { drag, start } = useColumnDrag((id: ColumnId, to: Place) => place(placeColumn(view, id, to), id));

  const sort = (id: SortId) => {
    const active = view.sort === id;
    const Arrow = active ? (view.descending ? IconArrowDown : IconArrowUp) : IconArrowsSort;

    return (
      <button type="button" className={`${styles.sort} t-label`} data-active={active || undefined} onClick={() => onChange(sortBy(view, id))}>
        {t(`columns.${id}`)}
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
    <div ref={row} role="row" className={styles.row} data-dragging={drag ? '' : undefined}>
      {/* A header is named by its column alone: with the grip's name in it, a screen reader would say that too before every cell under it */}
      <div role="columnheader" aria-label={t('columns.title')} aria-sort={orderOf('title')} className={`${cell} ${styles.header}`} data-column="title">
        {sort('title')}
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
            data-width={byId[id].width}
            data-end={byId[id].order === 'numbers' || undefined}
            data-movable=""
            data-dragged={drag?.id === id || undefined}
            data-target={drag?.to?.id === id && drag.id !== id ? (drag.to.after ? 'after' : 'before') : undefined}
            onPointerDown={start(id)}
          >
            {sort(id)}
            <ActionsMenu
              small
              icon={IconGripVertical}
              className={styles.grip}
              name={t('column', { name })}
              groups={[
                ways(id),
                [
                  { id: 'left', icon: IconArrowLeft, label: t('left'), off: index === 0, run: () => place(shiftColumn(view, id, -1), id) },
                  { id: 'right', icon: IconArrowRight, label: t('right'), off: index === shown.length - 1, run: () => place(shiftColumn(view, id, 1), id) },
                ],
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
