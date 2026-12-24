'use client';

import { IconArrowDown, IconArrowUp, IconCopy, IconTrash } from '@tabler/icons-react';
import type { Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import type { Action } from './actions-menu';
import { type Direction, blocksOf, deleteBlocks, duplicateBlocks, moveBlocks } from './block-actions';

type Props = { editor: Editor | null; say: (words: string) => void };

// Moving, duplicating and deleting the block the caret is in, for the keys, the menu of the handle and the phone's sheet. Each says what it did: whoever cannot see the
// text move hears where it is now
export const useBlockActions = ({ editor, say }: Props) => {
  const t = useTranslations('Editor.block');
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
  const actions: Action[] = [
    { id: 'moveUp', icon: IconArrowUp, label: t('moveUp'), shortcut: 'moveUp', run: () => move('up') },
    { id: 'moveDown', icon: IconArrowDown, label: t('moveDown'), shortcut: 'moveDown', run: () => move('down') },
    { id: 'duplicate', icon: IconCopy, label: t('duplicate'), shortcut: 'duplicate', run: duplicate },
    { id: 'delete', icon: IconTrash, label: t('delete'), danger: true, run: remove },
  ];

  return { move, duplicate, actions };
};
