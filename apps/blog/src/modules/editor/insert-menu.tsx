'use client';

import { Button } from '@mantine/core';
import { type Editor, useEditorState } from '@tiptap/react';
import { FloatingMenu } from '@tiptap/react/menus';
import { useTranslations } from 'next-intl';
import { type RefObject, useEffect, useId, useImperativeHandle, useState } from 'react';
import styles from './insert-menu.module.css';
import { type InsertItem, matchItems, slashQuery } from './slash';

export type InsertKeys = { onKeyDown: (event: KeyboardEvent) => boolean };
type Props = { editor: Editor; onPhoto: () => void; keys: RefObject<InsertKeys | null> };

const isEmptyLine = (editor: Editor) => {
  const { $from, empty } = editor.state.selection;

  return editor.isEditable && empty && $from.depth === 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
};

// Adding something to the text. An empty line shows a "+", which types the "/" that opens the menu; typing "/" by hand is the same thing. The text keeps the
// focus the whole time: the arrows and Enter are read by the editor (`keys`, which the editor's own key handler asks first)
export const InsertMenu = ({ editor, onPhoto, keys }: Props) => {
  const t = useTranslations('Editor.insert');
  const id = useId();
  const [marked, setMarked] = useState(0);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const query = useEditorState({ editor, selector: ({ editor: current }) => (current.isEditable ? slashQuery(current.state) : null) });
  const items = query === null || query === closedFor ? [] : matchItems(query, (item) => t(item));
  if (query === null && closedFor !== null) setClosedFor(null);
  const at = Math.min(marked, Math.max(0, items.length - 1));
  const open = items.length > 0;

  const pick = (item: InsertItem | undefined) => {
    if (!item) return;
    setMarked(0);
    const { $from } = editor.state.selection;
    const line = editor.chain().focus().deleteRange({ from: $from.start(), to: $from.end() });
    if (item === 'photo') {
      line.run();
      onPhoto();
    } else if (item === 'heading') line.setHeading({ level: 2 }).run();
    else if (item === 'list') line.toggleBulletList().run();
    else if (item === 'quote') line.toggleBlockquote().run();
    else line.setHorizontalRule().run();
  };

  useImperativeHandle(keys, () => ({
    onKeyDown: (event) => {
      if (!open) return false;
      if (event.key === 'ArrowDown') setMarked((at + 1) % items.length);
      else if (event.key === 'ArrowUp') setMarked((at - 1 + items.length) % items.length);
      else if (event.key === 'Enter') pick(items[at]);
      else if (event.key === 'Escape') setClosedFor(query);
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
    }

    return () => {
      text.removeAttribute('aria-controls');
      text.removeAttribute('aria-activedescendant');
    };
  }, [editor, open, id, at]);

  return (
    <>
      <FloatingMenu editor={editor} pluginKey="insertButton" className={styles.plus} options={{ placement: 'left', offset: 8 }} shouldShow={({ editor: current }) => isEmptyLine(current)}>
        <Button type="button" size="compact-sm" variant="default" aria-label={t('open')} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().insertContent('/').run()}>
          {t('plus')}
        </Button>
      </FloatingMenu>
      <FloatingMenu editor={editor} pluginKey="insertMenu" className={styles.menu} options={{ placement: 'bottom-start', offset: 4, flip: true }} shouldShow={({ editor: current }) => current.isEditable && slashQuery(current.state) !== null}>
        {open && (
          <div id={id} role="listbox" aria-label={t('label')} className={styles.list}>
            {items.map((item, index) => (
              <div key={item} id={`${id}-${index}`} role="option" aria-selected={index === at} className={`${styles.item} t-body-md`} onMouseDown={(event) => event.preventDefault()} onMouseMove={() => setMarked(index)} onClick={() => pick(item)}>
                {t(item)}
              </div>
            ))}
          </div>
        )}
      </FloatingMenu>
    </>
  );
};
