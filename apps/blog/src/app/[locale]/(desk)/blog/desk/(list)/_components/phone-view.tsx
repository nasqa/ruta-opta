'use client';

import { Button, Select } from '@mantine/core';
import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Sheet } from '@/modules/editor';
import { byId, columns, type SortId, title } from './columns';
import { ColumnList } from './columns-panel';
import styles from './phone-view.module.css';
import { cardFields, setSort, sortBy, toggleColumn, type View } from './view';

type Props = { view: View; onChange: (view: View) => void; tell: (text: string) => void };

// A phone has no headers to press, so one button holds what they do there: how the posts are ordered, which it says on its face, and which fields each one shows, and
// in which order.
// The list changes at once, behind the sheet
export const PhoneView = ({ view, onChange, tell }: Props) => {
  const t = useTranslations('Desk.look');
  const [opened, setOpened] = useState(false);
  const Arrow = view.descending ? IconArrowDown : IconArrowUp;
  const way = t(`${byId[view.sort].order}.${view.descending ? 'descending' : 'ascending'}`);
  const sort = t(`columns.${view.sort}`);
  const card = cardFields(view);

  return (
    <>
      <Button className={styles.open} type="button" variant="default" aria-haspopup="dialog" aria-label={t('open', { sort, way })} leftSection={<Arrow size={20} aria-hidden="true" />} onClick={() => setOpened(true)}>
        {sort}
      </Button>
      <Sheet opened={opened} onClose={() => setOpened(false)} title={t('title')}>
        <div className={styles.panel}>
          <div className={styles.sort}>
            <Select
              label={t('sort')}
              comboboxProps={{ withinPortal: false }}
              data={[title, ...columns].map(({ id }) => ({ value: id, label: t(`columns.${id}`) }))}
              value={view.sort}
              allowDeselect={false}
              onChange={(id) => id && id !== view.sort && onChange(sortBy(view, id as SortId))}
            />
            <Button type="button" variant="default" leftSection={<Arrow size={20} aria-hidden="true" />} onClick={() => onChange(setSort(view, view.sort, !view.descending))}>
              {way}
            </Button>
          </div>
          <ColumnList view={card} onChange={onChange} tell={tell} name={t('list')} toggle={(id) => toggleColumn(card, id)} />
        </div>
      </Sheet>
    </>
  );
};
