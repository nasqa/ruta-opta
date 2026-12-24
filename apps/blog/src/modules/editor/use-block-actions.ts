'use client';

import { IconArrowDown, IconArrowUp, IconCopy, IconTrash } from '@tabler/icons-react';
import { type Editor, useEditorState } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import type { Action } from './actions-menu';
import { type Direction, type What, blocksOf, deleteBlocks, duplicateBlocks, moveBlocks, whatIs } from './block-actions';

type Props = { editor: Editor | null; say: (words: string) => void };

// Moving, duplicating and deleting the block the caret is in, for the keys, the menu of the handle and the phone's sheet. Each says what it did: whoever cannot see the
// text move hears where it is now
export const useBlockActions = ({ editor, say }: Props) => {
  const t = useTranslations('Editor.block');
  const what = useEditorState({ editor, selector: ({ editor: current }) => (current ? whatIs(blocksOf(current.state.selection)) : 'paragraph') }) ?? 'paragraph';
  const here = () => editor && blocksOf(editor.state.selection);
  const move = (direction: Direction) => {
    const range = here();
    if (!editor || !range) return;
    const tr = moveBlocks(editor.state, range, direction);
    if (tr) editor.view.dispatch(tr);
    say(tr ? t('moved', { direction, at: range.startIndex + (direction === 'up' ? 0 : 2), total: range.parent.childCount }) : t('edge'));
    editor.view.focus();
  };
  const duplicate = () => {
    const range = here();
    if (!editor || !range) return;
    editor.view.dispatch(duplicateBlocks(editor.state, range));
    say(t('duplicated'));
    editor.view.focus();
  };
  const remove = () => {
    const range = here();
    if (!editor || !range) return;
    editor.view.dispatch(deleteBlocks(editor.state, range));
    say(t('deleted'));
    editor.view.focus();
  };
  // Each label names what it acts on
  const actionsOn = (each: What): Action[] => [
    { id: 'moveUp', icon: IconArrowUp, label: t('moveUp', { what: t(`what.${each}`) }), shortcut: 'moveUp', run: () => move('up') },
    { id: 'moveDown', icon: IconArrowDown, label: t('moveDown', { what: t(`what.${each}`) }), shortcut: 'moveDown', run: () => move('down') },
    { id: 'duplicate', icon: IconCopy, label: t('duplicate', { what: t(`what.${each}`) }), shortcut: 'duplicate', run: duplicate },
    { id: 'delete', icon: IconTrash, label: t('delete', { what: t(`what.${each}`) }), danger: true, run: remove },
  ];

  return { move, duplicate, actions: actionsOn(what), onPhoto: actionsOn('image') };
};
