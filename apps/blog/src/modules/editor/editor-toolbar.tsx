'use client';

import { Button } from '@mantine/core';
import { type Editor, useEditorState } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import styles from './post-editor.module.css';
import { useKeyboardInset } from './use-keyboard-inset';

type Props = { editor: Editor; onLink: () => void; onImage: () => void };

// Docked above the keyboard: the system's selection menu owns the text a person selects on a phone, so a bubble menu would fight it
export const EditorToolbar = ({ editor, onLink, onImage }: Props) => {
  const t = useTranslations('Editor.toolbar');
  const dock = useKeyboardInset();
  const on = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      h2: current.isActive('heading', { level: 2 }),
      h3: current.isActive('heading', { level: 3 }),
      bullets: current.isActive('bulletList'),
      numbers: current.isActive('orderedList'),
      quote: current.isActive('blockquote'),
      link: current.isActive('link'),
      undo: current.can().undo(),
      redo: current.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  // Tapping a button must not take focus from the text: that would close the keyboard on every press
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();
  const items = [
    ['bold', on.bold, () => run().toggleBold().run()],
    ['italic', on.italic, () => run().toggleItalic().run()],
    ['h2', on.h2, () => run().toggleHeading({ level: 2 }).run()],
    ['h3', on.h3, () => run().toggleHeading({ level: 3 }).run()],
    ['bullets', on.bullets, () => run().toggleBulletList().run()],
    ['numbers', on.numbers, () => run().toggleOrderedList().run()],
    ['quote', on.quote, () => run().toggleBlockquote().run()],
    ['link', on.link, onLink],
    ['image', false, onImage],
    ['undo', false, () => run().undo().run(), !on.undo],
    ['redo', false, () => run().redo().run(), !on.redo],
  ] as const;

  return (
    <div ref={dock} className={styles.toolbar} role="toolbar" aria-label={t('label')}>
      {items.map(([key, active, action, disabled]) => (
        <Button key={key} type="button" size="compact-md" variant={active ? 'filled' : 'default'} aria-pressed={active} disabled={disabled} onMouseDown={keepFocus} onClick={action}>
          {t(key)}
        </Button>
      ))}
    </div>
  );
};
