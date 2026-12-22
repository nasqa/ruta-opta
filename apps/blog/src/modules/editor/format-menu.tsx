'use client';

import { Button } from '@mantine/core';
import { type Editor, useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { useTranslations } from 'next-intl';
import styles from './format-menu.module.css';
import { useKeyboardInset } from './use-keyboard-inset';

type Props = { editor: Editor; onLink: () => void; onPhoto: () => void };

const useFormats = ({ editor, onLink }: Omit<Props, 'onPhoto'>) => {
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
  const formats = [
    ['bold', on.bold, () => run().toggleBold().run()],
    ['italic', on.italic, () => run().toggleItalic().run()],
    ['link', on.link, onLink],
    ['h2', on.h2, () => run().toggleHeading({ level: 2 }).run()],
    ['h3', on.h3, () => run().toggleHeading({ level: 3 }).run()],
    ['bullets', on.bullets, () => run().toggleBulletList().run()],
    ['numbers', on.numbers, () => run().toggleOrderedList().run()],
    ['quote', on.quote, () => run().toggleBlockquote().run()],
  ] as const;

  return { on, run, formats };
};

// Pressing a button must not take the focus from the text: on a phone that would close the keyboard on every press
const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

// Over the selection, on a screen with room for it
export const SelectionMenu = ({ editor, onLink }: Omit<Props, 'onPhoto'>) => {
  const t = useTranslations('Editor.toolbar');
  const { formats } = useFormats({ editor, onLink });

  return (
    <BubbleMenu editor={editor} className={styles.selection} role="toolbar" aria-label={t('label')} updateDelay={100} shouldShow={({ state, editor: current, element }) => !state.selection.empty && !current.isActive('image') && current.isEditable && (current.isFocused || element.contains(document.activeElement))}>
      {formats.map(([key, active, action]) => (
        <Button key={key} type="button" size="compact-sm" variant={active ? 'filled' : 'subtle'} aria-pressed={active} onMouseDown={keepFocus} onClick={action}>
          {t(key)}
        </Button>
      ))}
    </BubbleMenu>
  );
};

// Docked above the keyboard on a small screen: the system's selection menu owns the text a person selects there, so a menu over it would fight it
export const DockedToolbar = ({ editor, onLink, onPhoto }: Props) => {
  const t = useTranslations('Editor.toolbar');
  const dock = useKeyboardInset();
  const { on, run, formats } = useFormats({ editor, onLink });

  return (
    <div ref={dock} className={styles.docked} role="toolbar" aria-label={t('label')}>
      <Button type="button" size="compact-md" variant="default" onMouseDown={keepFocus} onClick={onPhoto}>
        {t('photo')}
      </Button>
      {formats.map(([key, active, action]) => (
        <Button key={key} type="button" size="compact-md" variant={active ? 'filled' : 'default'} aria-pressed={active} onMouseDown={keepFocus} onClick={action}>
          {t(key)}
        </Button>
      ))}
      <Button type="button" size="compact-md" variant="default" disabled={!on.undo} onMouseDown={keepFocus} onClick={() => run().undo().run()}>
        {t('undo')}
      </Button>
      <Button type="button" size="compact-md" variant="default" disabled={!on.redo} onMouseDown={keepFocus} onClick={() => run().redo().run()}>
        {t('redo')}
      </Button>
    </div>
  );
};
