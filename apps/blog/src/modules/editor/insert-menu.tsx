'use client';

import { type Editor, useEditorState } from '@tiptap/react';
import { FloatingMenu } from '@tiptap/react/menus';
import { useTranslations } from 'next-intl';
import { type RefObject, useEffect, useEffectEvent, useId, useImperativeHandle, useState } from 'react';
import { blockIcons } from './block-icons';
import { type Insertable, insertBlock, insertable } from './blocks';
import styles from './insert-menu.module.css';
import { iconSize } from './sheet';
import { ShortcutKeys } from './shortcut-keys';
import { hasShortcut } from './shortcuts';
import { matchItems, slashQuery } from './slash';

export type InsertKeys = { onKeyDown: (event: KeyboardEvent) => boolean };
type Props = { editor: Editor; compact: boolean; say: (words: string) => void; onPhoto: () => void; keys: RefObject<InsertKeys | null> };

const gap = 8;

// Typing "/" lists everything that can be added, with what each is for and its keys. The text keeps the focus the whole time: the arrows and Enter are read by the
// editor (`keys`, which the editor's own key handler asks first). On a line of its own the choice takes that line; after other words, the place under them
export const InsertMenu = ({ editor, compact, say, onPhoto, keys }: Props) => {
  const t = useTranslations('Editor.insert');
  const names = useTranslations('Editor.blocks');
  const hints = useTranslations('Editor.blockHints');
  const words = useTranslations('Editor.blockWords');
  const id = useId();
  const [marked, setMarked] = useState(0);
  // Escape closes it for this "/", whatever is typed after it
  const [closed, setClosed] = useState(false);
  const slash = useEditorState({ editor, selector: ({ editor: current }) => (current.isEditable ? slashQuery(current.state) : null) });
  const items = slash && !closed ? matchItems(insertable, slash.query, names, words) : [];
  if (!slash && (closed || marked > 0)) {
    setClosed(false);
    setMarked(0);
  }
  const at = Math.min(marked, Math.max(0, items.length - 1));
  const open = items.length > 0;

  const pick = (item: Insertable | undefined) => {
    if (!item || !slash) return;
    editor.commands.deleteRange(slash);
    if (item === 'photo') onPhoto();
    else insertBlock(editor, item);
  };

  useImperativeHandle(keys, () => ({
    onKeyDown: (event) => {
      if (!open || event.isComposing) return false;
      if (event.key === 'ArrowDown') setMarked((at + 1) % items.length);
      else if (event.key === 'ArrowUp') setMarked((at - 1 + items.length) % items.length);
      else if (event.key === 'Enter' || event.key === 'Tab') pick(items[at]);
      else if (event.key === 'Escape') setClosed(true);
      else return false;

      return true;
    },
  }));

  // A screen reader follows the marked entry while the focus stays in the text
  useEffect(() => {
    const text = editor.view.dom;
    if (open) {
      text.setAttribute('aria-controls', id);
      text.setAttribute('aria-activedescendant', `${id}-${at}`);
      const list = document.getElementById(id);
      const item = document.getElementById(`${id}-${at}`);
      // The list and nothing else: scrollIntoView would take the page along
      if (list && item) list.scrollTop = Math.min(item.offsetTop, Math.max(list.scrollTop, item.offsetTop + item.offsetHeight - list.clientHeight));
    }

    return () => {
      text.removeAttribute('aria-controls');
      text.removeAttribute('aria-activedescendant');
    };
  }, [editor, open, id, at]);

  // The marked entry is read as the arrows move; how many there are, when it changes
  const announce = useEffectEvent((count: number) => say(t('found', { count })));
  const listed = slash && !closed ? items.length : null;
  useEffect(() => {
    if (listed !== null) announce(listed);
  }, [listed]);

  // The menu was placed before the list was in it. Now that it has its height, it can be put where all of it fits
  useEffect(() => {
    if (items.length > 0) editor.view.dispatch(editor.state.tr.setMeta('insertMenu', 'updatePosition'));
  }, [editor, items.length]);

  return (
    <FloatingMenu editor={editor} pluginKey="insertMenu" className={styles.menu} options={{ placement: 'bottom-start', offset: gap, flip: { padding: gap }, shift: { padding: gap } }} shouldShow={({ editor: current }) => current.isEditable && slashQuery(current.state) !== null}>
      {open && (
        <div id={id} role="listbox" aria-label={t('label')} className={styles.list}>
          {items.map((item, index) => {
            const Icon = blockIcons[item];

            return (
              <div
                key={item}
                id={`${id}-${index}`}
                role="option"
                aria-label={names(item)}
                aria-describedby={`${id}-${index}-hint`}
                aria-selected={index === at}
                className={styles.item}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setMarked(index)}
                onClick={() => pick(item)}
              >
                <Icon size={iconSize} aria-hidden="true" />
                <span className={styles.words}>
                  <span className="t-body-md">{names(item)}</span>
                  <span id={`${id}-${index}-hint`} className={`${styles.hint} t-body-sm`}>
                    {hints(item)}
                  </span>
                </span>
                {!compact && hasShortcut(item) && <ShortcutKeys id={item} />}
              </div>
            );
          })}
        </div>
      )}
    </FloatingMenu>
  );
};
