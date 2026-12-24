'use client';

import { ActionIcon, Tooltip } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { iconSize } from './sheet';
import { ShortcutKeys, useMac } from './shortcut-keys';
import { ariaKeys, hasShortcut } from './shortcuts';
import styles from './toolbar.module.css';
import type { Tool } from './use-tools';

// Pressing a tool must not take the focus from the text: on a phone that would close the keyboard on every press
export const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

// One icon of a toolbar: its name for whoever cannot see it, and on a mouse or a Tab the name with its shortcut. A tool that would do nothing stays focusable, or the
// focus would be lost the moment the last undo is used
export const ToolButton = ({ tool: { id, icon: Icon, pressed, off, run }, withTip = false }: { tool: Tool; withTip?: boolean }) => {
  const t = useTranslations('Editor.tools');
  const mac = useMac();
  const name = t(id);
  const button = (
    <ActionIcon
      type="button"
      className={styles.tool}
      variant={pressed ? 'light' : 'subtle'}
      color={pressed ? undefined : 'gray'}
      aria-label={name}
      aria-pressed={pressed}
      aria-disabled={off || undefined}
      aria-keyshortcuts={hasShortcut(id) ? ariaKeys(id, mac) : undefined}
      data-disabled={off || undefined}
      data-tool={id}
      onMouseDown={keepFocus}
      onClick={() => !off && run()}
    >
      <Icon size={iconSize} aria-hidden="true" />
    </ActionIcon>
  );

  return withTip ? (
    <Tooltip
      events={{ hover: true, focus: true, touch: false }}
      openDelay={400}
      label={
        <span className={styles.tip}>
          {name}
          {hasShortcut(id) && <ShortcutKeys id={id} />}
        </span>
      }
    >
      {button}
    </Tooltip>
  ) : (
    button
  );
};
