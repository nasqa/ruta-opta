'use client';

import { type Editor, useEditorState } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { minutesFor, wordsBetween } from './text-count';

// "420 palabras · 2 min", or how much of it is selected. In view and never announced: it changes with every word
export const CountLine = ({ editor, className = '' }: { editor: Editor; className?: string }) => {
  const t = useTranslations('Editor.count');
  const { words, selected } = useEditorState({
    editor,
    selector: ({ editor: { state } }) => ({ words: wordsBetween(state.doc), selected: state.selection.empty ? 0 : wordsBetween(state.doc, state.selection.from, state.selection.to) }),
  });

  return (
    <span className={`${className} t-body-sm`} data-testid="count">
      {selected > 0 ? t('selected', { selected, words }) : t('all', { words, minutes: minutesFor(words) })}
    </span>
  );
};
