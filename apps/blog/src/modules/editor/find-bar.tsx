'use client';

import { ActionIcon, Button, TextInput } from '@mantine/core';
import { IconChevronDown, IconChevronUp, IconX } from '@tabler/icons-react';
import { type Editor, useEditorState } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useEffect, useEffectEvent, useState } from 'react';
import { findPlugin, findWords, foundIn, replaceAll, replaceCurrent, selectCurrent, stepTo } from './find';
import styles from './find-bar.module.css';
import { iconSize } from './sheet';

type Props = { editor: Editor; onClose: () => void; say: (words: string) => void };

// Under the bars, over the text it searches. Enter goes on, Shift+Enter goes back and Escape returns to the text, on the word it was at. The browser's own search keeps
// its key: this one also changes what it finds
export const FindBar = ({ editor, onClose, say }: Props) => {
  const t = useTranslations('Editor.find');
  const [words, setWords] = useState(() => {
    const { from, to, $from, $to } = editor.state.selection;

    return $from.sameParent($to) ? editor.state.doc.textBetween(from, to) : '';
  });
  const [other, setOther] = useState('');
  const { total, at } = useEditorState({ editor, selector: ({ editor: { state } }) => ({ total: foundIn(state).matches.length, at: foundIn(state).at }) });

  // The page follows the search and the focus stays in the field, so the editor's own scrolling, which follows the caret, does not serve
  const show = () => editor.view.dom.querySelector('[data-current-match]')?.scrollIntoView({ block: 'center' });
  const search = (typed: string) => {
    editor.view.dispatch(findWords(editor.state, typed, editor.state.selection.from));
    show();
  };
  const start = useEffectEvent(() => search(words));
  useEffect(() => {
    const plugin = findPlugin({ match: styles.match ?? '', current: `${styles.match} ${styles.current}` });
    editor.registerPlugin(plugin);
    start();

    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(plugin.spec.key ?? '');
    };
  }, [editor]);

  const step = (by: 1 | -1) => {
    editor.view.dispatch(stepTo(editor.state, by));
    show();
  };
  const change = () => {
    const tr = replaceCurrent(editor.state, other);
    if (tr) editor.view.dispatch(tr);
    show();
  };
  const changeAll = () => {
    const count = foundIn(editor.state).matches.length;
    editor.view.dispatch(replaceAll(editor.state, other));
    say(t('changed', { count }));
  };
  const close = () => {
    const tr = selectCurrent(editor.state);
    if (tr) editor.view.dispatch(tr);
    onClose();
    editor.view.focus();
  };
  const keys = (enter: (event: KeyboardEvent) => void) => (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
    event.preventDefault();
    if (event.key === 'Enter') enter(event);
    else close();
  };

  return (
    <div className={styles.place}>
    <search className={styles.bar} aria-label={t('title')}>
      <div className={styles.row}>
        <TextInput
          className={styles.field}
          size="sm"
          aria-label={t('find')}
          placeholder={t('find')}
          value={words}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setWords(event.currentTarget.value);
            search(event.currentTarget.value);
          }}
          onKeyDown={keys((event) => step(event.shiftKey ? -1 : 1))}
          autoCapitalize="none"
          autoComplete="off"
          enterKeyHint="search"
        />
        <span role="status" className={`${styles.count} t-body-sm`}>
          {words && (total > 0 ? t('count', { at: at + 1, total }) : t('none'))}
        </span>
        <ActionIcon type="button" variant="subtle" color="gray" aria-label={t('previous')} title={t('previous')} disabled={total === 0} onClick={() => step(-1)}>
          <IconChevronUp size={iconSize} aria-hidden="true" />
        </ActionIcon>
        <ActionIcon type="button" variant="subtle" color="gray" aria-label={t('next')} title={t('next')} disabled={total === 0} onClick={() => step(1)}>
          <IconChevronDown size={iconSize} aria-hidden="true" />
        </ActionIcon>
      </div>
      <div className={styles.row}>
        <TextInput className={styles.field} size="sm" aria-label={t('replace')} placeholder={t('replace')} value={other} onChange={(event) => setOther(event.currentTarget.value)} onKeyDown={keys(change)} autoComplete="off" />
        <Button type="button" size="sm" variant="default" disabled={total === 0} onClick={change}>
          {t('change')}
        </Button>
        <Button type="button" size="sm" variant="default" disabled={total === 0} aria-label={t('changeAllSpoken')} onClick={changeAll}>
          {t('changeAll')}
        </Button>
      </div>
      <ActionIcon type="button" variant="subtle" color="gray" aria-label={t('close')} title={t('close')} onClick={close}>
        <IconX size={iconSize} aria-hidden="true" />
      </ActionIcon>
    </search>
    </div>
  );
};
