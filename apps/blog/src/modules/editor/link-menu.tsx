'use client';

import { Button } from '@mantine/core';
import { type Editor, useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { useTranslations } from 'next-intl';
import { inText } from './blocks';
import styles from './link-menu.module.css';
import { keepFocus } from './tool-button';

// Under a link the caret is in: where it leads, and what can be done with it. The one menu over the text, because the toolbar cannot show an address
export const LinkMenu = ({ editor, onEdit }: { editor: Editor; onEdit: () => void }) => {
  const t = useTranslations('Editor.link');
  const href = useEditorState({ editor, selector: ({ editor: current }) => String(current.getAttributes('link').href ?? '') });

  return (
    <BubbleMenu editor={editor} pluginKey="linkMenu" className={styles.menu} role="group" aria-label={t('title')} updateDelay={100} options={{ placement: 'bottom-start', offset: 8, flip: true }} shouldShow={({ editor: current }) => current.isEditable && current.isFocused && current.isActive('link')}>
      {/* The text of a mailto: or a tel: without its scheme, as it was typed */}
      <a className={`${styles.address} t-body-sm`} href={href || undefined} target="_blank" rel="noopener noreferrer">
        {href.replace(/^(https:\/\/|mailto:|tel:)/, '')}
      </a>
      <Button type="button" size="compact-sm" variant="subtle" onMouseDown={keepFocus} onClick={onEdit}>
        {t('edit')}
      </Button>
      <Button type="button" size="compact-sm" variant="subtle" onMouseDown={keepFocus} onClick={() => inText(editor).extendMarkRange('link').unsetLink().run()}>
        {t('remove')}
      </Button>
    </BubbleMenu>
  );
};
