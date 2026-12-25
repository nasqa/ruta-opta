'use client';

import { Button, MultiSelect, Select, TagsInput, Textarea } from '@mantine/core';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { type Format, formats, limits } from './constants';
import type { AuthorOption, DeskPost, TaxonomyOptions, TermOption } from './dto';
import styles from './properties-panel.module.css';
import { useCompact } from './use-compact';

export type Details = { format: Format; labels: TermOption[]; territoryIds: string[]; authorIds: string[] };

type Props = {
  details: Details;
  // Every label there is, the ones made here included
  labels: TermOption[];
  options: TaxonomyOptions;
  viewer: DeskPost['viewer'];
  // How long the text is
  facts: ReactNode;
  summary: string;
  derivedSummary: string;
  disabled: boolean;
  labelProblem: string | null;
  onChange: (patch: Partial<Details>) => void;
  onLabels: (names: string[]) => void;
  onSummary: (summary: string) => void;
};

export const PropertiesPanel = ({ details, labels, options, viewer, facts, summary, derivedSummary, disabled, labelProblem, onChange, onLabels, onSummary }: Props) => {
  const t = useTranslations('Editor.details');
  // On a phone the options belong to the sheet: over the page, their first frame is wider than the screen, and Chrome on Android would widen everything to fit it
  const comboboxProps = { withinPortal: !useCompact() };
  const byId = new Map<string, AuthorOption>(options.authors.map((author) => [author.id, author]));
  const free = options.authors.filter((author) => !details.authorIds.includes(author.id));
  const move = (index: number, by: -1 | 1) => {
    const next = [...details.authorIds];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(index + by, 0, moved);
    onChange({ authorIds: next });
  };

  return (
    <div className={styles.panel}>
      {facts}
      <TagsInput
        comboboxProps={comboboxProps}
        label={t('labels')}
        placeholder={details.labels.length === 0 ? t('labelsPlaceholder') : undefined}
        data={[...new Set(labels.map((label) => label.name))]}
        value={details.labels.map((label) => label.name)}
        maxTags={limits.terms}
        maxLength={limits.label}
        disabled={disabled}
        error={labelProblem}
        clearable
        onChange={onLabels}
        data-testid="labels"
      />
      <MultiSelect comboboxProps={comboboxProps} label={t('territories')} data={options.territories.map(({ id, name }) => ({ value: id, label: name }))} value={details.territoryIds} disabled={disabled} searchable onChange={(territoryIds) => onChange({ territoryIds })} />
      <Select comboboxProps={comboboxProps} label={t('format')} data={formats.map((format) => ({ value: format, label: t(`formats.${format}`) }))} value={details.format} allowDeselect={false} disabled={disabled} onChange={(value) => value && onChange({ format: value as Format })} />
      <fieldset className={styles.authors} data-authors="">
        <legend className="t-label">{t('authors')}</legend>
        <ol className={styles.list}>
          {details.authorIds.map((id, index) => {
            const own = id === viewer.authorId;
            const name = byId.get(id)?.name ?? t('gone');
            return (
              <li key={id} className={styles.author}>
                <span className="t-body-md">{own ? t('you', { name }) : name}</span>
                <span className={styles.row}>
                  {details.authorIds.length > 1 && (
                    <>
                      <Button type="button" size="compact-sm" variant="default" disabled={disabled || index === 0} aria-label={t('moveUpLabel', { name })} onClick={() => move(index, -1)}>
                        {t('moveUp')}
                      </Button>
                      <Button type="button" size="compact-sm" variant="default" disabled={disabled || index === details.authorIds.length - 1} aria-label={t('moveDownLabel', { name })} onClick={() => move(index, 1)}>
                        {t('moveDown')}
                      </Button>
                    </>
                  )}
                  {(!own || viewer.editorial) && (
                    <Button type="button" size="compact-sm" variant="default" disabled={disabled} aria-label={t('removeLabel', { name })} onClick={() => onChange({ authorIds: details.authorIds.filter((other) => other !== id) })}>
                      {t('remove')}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
        {free.length > 0 && details.authorIds.length < limits.authors && (
          <Select
            comboboxProps={comboboxProps}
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
      <Textarea label={t('summary')} placeholder={derivedSummary || t('summaryPlaceholder')} autosize minRows={2} maxRows={6} maxLength={limits.summary} value={summary} disabled={disabled} onChange={(event) => onSummary(event.currentTarget.value)} />
    </div>
  );
};
