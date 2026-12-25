'use client';

import { ActionIcon, Button, Checkbox, Popover } from '@mantine/core';
import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { type Ref, useEffect, useId, useRef, useState } from 'react';
import type { ColumnId } from './columns';
import styles from './columns-panel.module.css';
import { defaultView, hiddenIn, hideColumn, moveColumn, sameView, toggleColumn, type View } from './view';

type Props = { view: View; onChange: (view: View) => void; tell: (text: string) => void };

// Every column in the order of the list, ticked while it is in sight, with two buttons that move it one place: hidden or not, it keeps its place. A phone's sheet has the
// same (phone-view.tsx, where `view` is its card's), and there the order is said elsewhere, so what the list is sorted by may be hidden (`toggle`)
export const ColumnList = ({ view, onChange, tell, name, toggle }: Props & { name: string; toggle: (id: ColumnId) => View }) => {
  const t = useTranslations('Desk.look');
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  // The row that moved loses the focus on its way
  const pressed = useRef<string | null>(null);
  useEffect(() => {
    if (pressed.current) list.current?.querySelector<HTMLElement>(pressed.current)?.focus();
    pressed.current = null;
  }, [view]);
  const last = view.columns.length - 1;
  const same = sameView(view, defaultView);

  return (
    <div className={styles.panel}>
      <div className={styles.top}>
        <p className="t-label" id={id}>
          {name}
        </p>
        <p className={`${styles.quiet} t-body-sm`}>{t('hidden', { count: hiddenIn(view).length })}</p>
      </div>
      <ul ref={list} className={styles.list} aria-labelledby={id}>
        {view.columns.map(({ id: column, shown }, index) => {
          const label = t(`columns.${column}`);
          const move = (way: 'before' | 'after', to: number) => {
            // At either end it does nothing but keeps the focus, which a disabled button would drop
            const off = to < 0 || to > last;
            const Icon = way === 'before' ? IconArrowUp : IconArrowDown;

            return (
              <ActionIcon
                className={styles.move}
                type="button"
                variant="subtle"
                color="gray"
                aria-label={t(way, { name: label })}
                title={t(way, { name: label })}
                aria-disabled={off || undefined}
                data-disabled={off || undefined}
                data-move={`${column}-${way}`}
                onClick={() => {
                  if (off) return;
                  pressed.current = `[data-move="${column}-${way}"]`;
                  onChange(moveColumn(view, column, to));
                  tell(t('moved', { name: label, place: to + 1, total: last + 1 }));
                }}
              >
                <Icon size={16} aria-hidden="true" />
              </ActionIcon>
            );
          };

          return (
            <li key={column} className={styles.item}>
              <Checkbox
                classNames={{ root: styles.check, body: styles.field, labelWrapper: styles.words, label: styles.name }}
                label={label}
                checked={shown}
                onChange={() => {
                  onChange(toggle(column));
                  tell(t(shown ? 'hid' : 'showed', { name: label }));
                }}
              />
              {move('before', index - 1)}
              {move('after', index + 1)}
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        variant="subtle"
        aria-disabled={same || undefined}
        data-disabled={same || undefined}
        onClick={() => {
          if (same) return;
          onChange(defaultView);
          tell(t('restored'));
        }}
      >
        {t('reset')}
      </Button>
    </div>
  );
};

// What a desktop has over the list for its columns. Its name says how many are hidden, and so does its face where there is room
export const ColumnsButton = ({ view, onChange, tell, ref }: Props & { ref: Ref<HTMLButtonElement> }) => {
  const t = useTranslations('Desk.look');
  const [opened, setOpened] = useState(false);
  const count = hiddenIn(view).length;

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" trapFocus returnFocus>
      <Popover.Target>
        <Button ref={ref} type="button" variant="default" aria-label={t('button', { count })} onClick={() => setOpened((before) => !before)}>
          {t.rich('face', { count, quiet: (text) => <span className={styles.count}>{text}</span> })}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <ColumnList view={view} onChange={onChange} tell={tell} name={t('panel')} toggle={(id) => (hiddenIn(view).includes(id) ? toggleColumn(view, id) : hideColumn(view, id))} />
      </Popover.Dropdown>
    </Popover>
  );
};
