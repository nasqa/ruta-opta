'use client';

import { Button, MultiSelect, Select } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { type Format, formats } from './constants';
import type { AuthorOption, DeskPost, TaxonomyOptions } from './dto';
import styles from './post-editor.module.css';

export type Details = { format: Format; primaryTopicId: string | null; topicIds: string[]; territoryIds: string[]; authorIds: string[] };

type Props = { details: Details; options: TaxonomyOptions; viewer: DeskPost['viewer']; disabled: boolean; onChange: (patch: Partial<Details>) => void };

const toData = (items: { id: string; name: string }[]) => items.map(({ id, name }) => ({ value: id, label: name }));

export const DetailsPanel = ({ details, options, viewer, disabled, onChange }: Props) => {
  const t = useTranslations('Editor.details');
  const byId = new Map<string, AuthorOption>(options.authors.map((author) => [author.id, author]));
  const free = options.authors.filter((author) => !details.authorIds.includes(author.id));
  const move = (index: number, by: -1 | 1) => {
    const next = [...details.authorIds];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(index + by, 0, moved);
    onChange({ authorIds: next });
  };

  return (
    <section className={styles.details} aria-labelledby="details-title">
      <h2 id="details-title" className="t-heading-sm">
        {t('title')}
      </h2>
      <Select label={t('format')} data={formats.map((format) => ({ value: format, label: t(`formats.${format}`) }))} value={details.format} allowDeselect={false} disabled={disabled} onChange={(value) => value && onChange({ format: value as Format })} />
      <Select
        label={t('primary')}
        data={toData(options.topics)}
        value={details.primaryTopicId}
        clearable
        searchable
        disabled={disabled}
        onChange={(value) => onChange({ primaryTopicId: value, topicIds: details.topicIds.filter((id) => id !== value) })}
      />
      <MultiSelect label={t('topics')} data={toData(options.topics.filter((topic) => topic.id !== details.primaryTopicId))} value={details.topicIds} disabled={disabled} searchable onChange={(value) => onChange({ topicIds: value })} />
      <MultiSelect label={t('territories')} description={t('territoriesHint')} data={toData(options.territories)} value={details.territoryIds} disabled={disabled} searchable onChange={(value) => onChange({ territoryIds: value })} />
      <fieldset className={styles.authors}>
        <legend className="t-title">{t('authors')}</legend>
        <p className="t-body-sm">{t('authorsHint')}</p>
        <ol className={styles.authorList}>
          {details.authorIds.map((id, index) => {
            const author = byId.get(id);
            const own = id === viewer.authorId;
            const name = author?.name ?? id;
            return (
              <li key={id} className={styles.authorRow}>
                <span className="t-body-md">{own ? t('you', { name }) : name}</span>
                <span className={styles.rowActions}>
                  <Button type="button" size="compact-sm" variant="default" disabled={disabled || index === 0} onClick={() => move(index, -1)}>
                    {t('moveUp')}
                  </Button>
                  <Button type="button" size="compact-sm" variant="default" disabled={disabled || index === details.authorIds.length - 1} onClick={() => move(index, 1)}>
                    {t('moveDown')}
                  </Button>
                  <Button type="button" size="compact-sm" variant="default" disabled={disabled || (own && !viewer.editorial)} onClick={() => onChange({ authorIds: details.authorIds.filter((other) => other !== id) })}>
                    {t('remove')}
                  </Button>
                </span>
              </li>
            );
          })}
        </ol>
        {free.length > 0 && (
          <Select
            aria-label={t('addAuthor')}
            placeholder={t('addAuthor')}
            data={free.map((author) => ({ value: author.id, label: author.name }))}
            value={null}
            searchable
            disabled={disabled}
            onChange={(value) => value && onChange({ authorIds: [...details.authorIds, value] })}
          />
        )}
      </fieldset>
    </section>
  );
};
