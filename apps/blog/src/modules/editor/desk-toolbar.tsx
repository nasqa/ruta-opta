'use client';

import { ActionIcon, Button, Menu } from '@mantine/core';
import { useMergedRef } from '@mantine/hooks';
import { IconChevronDown, IconDots, IconPlus } from '@tabler/icons-react';
import type { Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { Fragment, useCallback, useState } from 'react';
import { blockIcons } from './block-icons';
import { type Insertable, insertBlock, insertable, textBlocks } from './blocks';
import { iconSize } from './sheet';
import { ShortcutKeys } from './shortcut-keys';
import { tableGroups } from './table-actions';
import { hasShortcut } from './shortcuts';
import { ToolButton, keepFocus } from './tool-button';
import styles from './toolbar.module.css';
import { useToolbarKeys } from './toolbar-keys';
import { type ToolId, useTools } from './use-tools';

type Props = { editor: Editor; onLink: () => void; onPhoto: () => void };

// In reading order. When the room runs out the last ones go into "Más formato" first; the style picker and the button that adds something always stay
const groups: { id: string; tools: ToolId[] }[] = [
  { id: 'history', tools: ['undo', 'redo'] },
  { id: 'marks', tools: ['bold', 'italic', 'strike', 'highlight', 'link'] },
  { id: 'lists', tools: ['bullets', 'numbers', 'tasks', 'outdent', 'indent'] },
  { id: 'extras', tools: ['photo', 'clear'] },
];

// How many groups fit, counted in tools: every one is as wide as the button that adds something, and the picker is as wide as it is
const groupsThatFit = (bar: HTMLElement) => {
  const unit = bar.querySelector<HTMLElement>('[data-tool="add"]')?.offsetWidth;
  const picker = bar.querySelector<HTMLElement>('[data-tool="style"]')?.offsetWidth;
  if (!unit || !picker) return groups.length;
  const room = (bar.clientWidth - picker) / unit;
  const needs = (count: number) => groups.slice(0, count).reduce((sum, { tools }) => sum + tools.length + 1, 0) + 1 + (count < groups.length ? 1 : 0);

  return Math.max(1, groups.findLastIndex((_, index) => needs(index + 1) <= room) + 1);
};

// The commands of a word processor, always in view over the sheet. Which ones are out of it depends on the room beside the properties, not on the window
export const DeskToolbar = ({ editor, onLink, onPhoto }: Props) => {
  const t = useTranslations('Editor.tools');
  const names = useTranslations('Editor.blocks');
  const tableNames = useTranslations('Editor.table');

  const { tools, block, table, turnInto } = useTools({ editor, onLink, onPhoto });
  const [fit, setFit] = useState(groups.length);
  const measured = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(() => setFit(groupsThatFit(element)));
    observer.observe(element);

    return () => observer.disconnect();
  }, []);
  const { ref: bar, ...keys } = useToolbarKeys(() => editor.view.focus());
  const root = useMergedRef(measured, bar);
  const hidden = groups.slice(fit).flatMap((group) => group.tools);
  const style = table ? names('table') : block ? names(block) : t('noStyle');
  // A menu that closes without doing anything gives the focus back to its button; one that did something left it in the text
  const back = (tool: string) => () => !editor.view.hasFocus() && document.querySelector<HTMLElement>(`[data-tool="${tool}"]`)?.focus();
  const insert = (kind: Insertable) => (kind === 'photo' ? onPhoto() : insertBlock(editor, kind));

  return (
    <div ref={root} className={styles.bar} role="toolbar" aria-label={t('label')} aria-controls="post-body" {...keys}>
      {groups.slice(0, fit).map((group, index) => (
        <Fragment key={group.id}>
          <span className={styles.group}>
            {group.tools.map((id) => (
              <ToolButton key={id} tool={tools[id]} withTip />
            ))}
          </span>
          {index === 0 && (
            <Menu returnFocus={false} onClose={back('style')} position="bottom-start">
              <Menu.Target>
                <Button type="button" className={styles.picker} variant="subtle" color="gray" size="sm" justify="space-between" rightSection={<IconChevronDown size={iconSize} aria-hidden="true" />} data-tool="style" aria-label={table ? tableNames('label') : t('style', { name: style })} onMouseDown={keepFocus}>
                  {style}
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                {/* In a cell there are no styles to choose: what is useful there is the table's own */}
                {table &&
                  tableGroups.map((group) => (
                    <Fragment key={group}>
                      <Menu.Label>{tableNames(`groups.${group}`)}</Menu.Label>
                      {table
                        .filter((action) => action.group === group)
                        .map(({ id, icon: Icon, danger, off, run }) => (
                          <Menu.Item key={id} leftSection={<Icon size={iconSize} aria-hidden="true" />} color={danger ? 'red' : undefined} disabled={off} onClick={run}>
                            {tableNames(id)}
                          </Menu.Item>
                        ))}
                    </Fragment>
                  ))}
                {!table && <Menu.RadioGroup value={block ?? ''}>
                  {textBlocks.map((kind) => (
                    <Menu.RadioItem key={kind} value={kind} closeMenuOnClick rightSection={hasShortcut(kind) && <ShortcutKeys id={kind} />} onClick={() => turnInto(kind)}>
                      {names(kind)}
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>}
              </Menu.Dropdown>
            </Menu>
          )}
        </Fragment>
      ))}
      <Menu returnFocus={false} onClose={back('add')} position="bottom-start">
        <Menu.Target>
          <ActionIcon type="button" className={styles.tool} variant="subtle" color="gray" aria-label={t('add')} title={t('add')} data-tool="add" onMouseDown={keepFocus}>
            <IconPlus size={iconSize} aria-hidden="true" />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {insertable.map((kind) => {
            const Icon = blockIcons[kind];

            return (
              <Menu.Item key={kind} leftSection={<Icon size={iconSize} aria-hidden="true" />} onClick={() => insert(kind)}>
                {names(kind)}
              </Menu.Item>
            );
          })}
        </Menu.Dropdown>
      </Menu>
      {hidden.length > 0 && (
        <Menu returnFocus={false} onClose={back('more')} position="bottom-end">
          <Menu.Target>
            <ActionIcon type="button" className={styles.tool} variant="subtle" color="gray" aria-label={t('more')} title={t('more')} data-tool="more" onMouseDown={keepFocus}>
              <IconDots size={iconSize} aria-hidden="true" />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            {hidden.map((id) => {
              const { icon: Icon, off, pressed, run } = tools[id];

              return (
                <Menu.Item key={id} leftSection={<Icon size={iconSize} aria-hidden="true" />} rightSection={hasShortcut(id) && <ShortcutKeys id={id} />} disabled={off} aria-current={pressed || undefined} onClick={run}>
                  {t(id)}
                </Menu.Item>
              );
            })}
          </Menu.Dropdown>
        </Menu>
      )}
    </div>
  );
};
