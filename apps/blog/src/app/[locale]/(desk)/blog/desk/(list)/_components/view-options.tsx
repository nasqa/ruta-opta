'use client';

import { ActionIcon, Button, Checkbox, Popover, Select } from '@mantine/core';
import { IconAdjustmentsHorizontal, IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Sheet, useCompact } from '@/modules/editor';
import { type ColumnId, dates, defaultView, moveColumn, numeric, sameView, type SortId, sortBy, toggleColumn, type View } from './view';
import styles from './view-options.module.css';

type Props = { view: View; onChange: (view: View) => void };

// Which columns the list has and in what order. Every move is a button as well as a drag of the header (WCAG 2.5.7), and the list changes at once. On a phone,
// where there are no headers to press, the order of the posts is here too
export const ViewOptions = ({ view, onChange }: Props) => {
  const t = useTranslations('Desk.look');
  const compact = useCompact();
  const [opened, setOpened] = useState(false);
  const [said, setSaid] = useState('');
  // Moving a row in the document takes the focus off its button: it goes back to the same one, or to the other when there is no further to go
  const list = useRef<HTMLOListElement>(null);
  const [moved, setMoved] = useState<{ id: ColumnId; by: -1 | 1 } | null>(null);
  useEffect(() => {
    if (!moved) return;
    const buttons = [moved.by, -moved.by].map((by) => list.current?.querySelector<HTMLButtonElement>(`[data-move="${moved.id}:${by}"]`));
    buttons.find((button) => button && !button.disabled)?.focus();
  }, [moved]);

  const move = (id: ColumnId, index: number, by: -1 | 1) => {
    onChange(moveColumn(view, id, index + by));
    setMoved({ id, by });
    setSaid(t('moved', { name: t(`columns.${id}`), place: index + by + 1, total: view.columns.length }));
  };
  const sorts: SortId[] = ['title', ...defaultView.columns.map(({ id }) => id)];

  const button = (
    <Button className={styles.open} type="button" variant="default" aria-expanded={opened} aria-haspopup="dialog" leftSection={<IconAdjustmentsHorizontal size={20} aria-hidden="true" />} onClick={() => setOpened((before) => !before)}>
      {t('open')}
    </Button>
  );
  const panel = (
    <div className={styles.panel}>
      {compact && (
        <div className={styles.sort}>
          <Select label={t('sort')} comboboxProps={{ withinPortal: false }} data={sorts.map((id) => ({ value: id, label: t(`columns.${id}`) }))} value={view.sort} allowDeselect={false} onChange={(id) => id && id !== view.sort && onChange(sortBy(view, id as SortId))} />
          <Button type="button" variant="default" leftSection={view.descending ? <IconArrowDown size={20} aria-hidden="true" /> : <IconArrowUp size={20} aria-hidden="true" />} onClick={() => onChange({ ...view, descending: !view.descending })}>
            {t(`${dates.has(view.sort) ? 'dates' : numeric.has(view.sort) ? 'numbers' : view.sort === 'status' ? 'states' : 'words'}.${view.descending ? 'descending' : 'ascending'}`)}
          </Button>
        </div>
      )}
      <p className="t-label" id="view-columns">
        {t('list')}
      </p>
      <ol ref={list} className={styles.columns} aria-labelledby="view-columns">
        {view.columns.map(({ id, shown }, index) => {
          const name = t(`columns.${id}`);

          return (
            <li key={id} className={styles.column}>
              <Checkbox label={name} checked={shown} onChange={() => onChange(toggleColumn(view, id))} />
              <ActionIcon type="button" variant="subtle" color="gray" data-move={`${id}:-1`} disabled={index === 0} aria-label={t('before', { name })} title={t('before', { name })} onClick={() => move(id, index, -1)}>
                <IconArrowUp size={16} aria-hidden="true" />
              </ActionIcon>
              <ActionIcon type="button" variant="subtle" color="gray" data-move={`${id}:1`} disabled={index === view.columns.length - 1} aria-label={t('after', { name })} title={t('after', { name })} onClick={() => move(id, index, 1)}>
                <IconArrowDown size={16} aria-hidden="true" />
              </ActionIcon>
            </li>
          );
        })}
      </ol>
      <Button type="button" variant="subtle" disabled={sameView(view, defaultView)} onClick={() => onChange(defaultView)}>
        {t('reset')}
      </Button>
      <span role="status" className={styles.said}>
        {said}
      </span>
    </div>
  );

  return compact ? (
    <>
      {button}
      <Sheet opened={opened} onClose={() => setOpened(false)} title={t('title')}>
        {panel}
      </Sheet>
    </>
  ) : (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" trapFocus returnFocus withinPortal={false}>
      <Popover.Target>{button}</Popover.Target>
      <Popover.Dropdown aria-label={t('title')}>{panel}</Popover.Dropdown>
    </Popover>
  );
};
