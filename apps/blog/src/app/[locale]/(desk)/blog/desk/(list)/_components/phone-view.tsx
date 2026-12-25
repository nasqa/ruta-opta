'use client';

import { Button, Checkbox, Select } from '@mantine/core';
import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Sheet } from '@/modules/editor';
import { byId, columns, type SortId, title } from './columns';
import styles from './phone-view.module.css';
import { cardFields, defaultView, sameView, sortBy, toggleColumn, type View } from './view';

type Props = { view: View; onChange: (view: View) => void };

// A phone has no headers to press, so one button holds what they do there: how the posts are ordered, which it says on its face, and which fields each one shows.
// The list changes at once, behind the sheet
export const PhoneView = ({ view, onChange }: Props) => {
  const t = useTranslations('Desk.look');
  const [opened, setOpened] = useState(false);
  const fields = useId();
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
            <Button type="button" variant="default" leftSection={<Arrow size={20} aria-hidden="true" />} onClick={() => onChange({ ...view, descending: !view.descending })}>
              {way}
            </Button>
          </div>
          <p className="t-label" id={fields}>
            {t('list')}
          </p>
          <ul className={styles.fields} aria-labelledby={fields}>
            {card.columns.map(({ id, shown }) => (
              <li key={id}>
                <Checkbox classNames={{ body: styles.field, label: styles.name }} label={t(`columns.${id}`)} checked={shown} onChange={() => onChange(toggleColumn(card, id))} />
              </li>
            ))}
          </ul>
          <Button type="button" variant="subtle" disabled={sameView(view, defaultView)} onClick={() => onChange(defaultView)}>
            {t('reset')}
          </Button>
        </div>
      </Sheet>
    </>
  );
};
