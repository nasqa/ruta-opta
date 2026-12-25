'use client';

import { type Editor, useEditorState } from '@tiptap/react';
import { useFormatter, useTranslations } from 'next-intl';
import { charactersOf, minutesFor, wordsBetween } from './text-count';
import styles from './text-facts.module.css';

// How long the text is, among its properties. The same words and minutes as the bar, the list of posts and the published page
export const TextFacts = ({ editor }: { editor: Editor }) => {
  const t = useTranslations('Editor.facts');
  const format = useFormatter();
  const { words, characters } = useEditorState({ editor, selector: ({ editor: { state } }) => ({ words: wordsBetween(state.doc), characters: charactersOf(state.doc) }) });
  const facts = [
    { name: t('words'), value: format.number(words) },
    { name: t('characters'), value: format.number(characters) },
    { name: t('reading'), value: t('minutes', { minutes: minutesFor(words) }) },
  ];

  return (
    <dl className={styles.facts} aria-label={t('title')}>
      {facts.map(({ name, value }) => (
        <div key={name}>
          <dt className="t-body-sm">{name}</dt>
          <dd className="t-title">{value}</dd>
        </div>
      ))}
    </dl>
  );
};
