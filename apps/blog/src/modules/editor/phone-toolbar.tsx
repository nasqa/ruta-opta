'use client';

import { ActionIcon } from '@mantine/core';
import { useMergedRef } from '@mantine/hooks';
import { IconLetterCase, IconPlus } from '@tabler/icons-react';
import type { Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { Action } from './actions-menu';
import { blockIcons } from './block-icons';
import { type Insertable, insertBlock, insertable, textBlocks } from './blocks';
import { Sheet, SheetItem, iconSize } from './sheet';
import sheet from './sheet.module.css';
import { ToolButton } from './tool-button';
import styles from './toolbar.module.css';
import { useToolbarKeys } from './toolbar-keys';
import { useKeyboardInset } from './use-keyboard-inset';
import { type ToolId, useTools } from './use-tools';

type Props = { editor: Editor; actions: Action[]; onLink: () => void; onPhoto: () => void };

const inRow: ToolId[] = ['bold', 'italic', 'link', 'undo', 'redo'];
const inSheet: ToolId[] = ['strike', 'highlight', 'outdent', 'indent', 'clear'];

// Docked above the keyboard on a small screen: the system's selection menu owns the text a person selects there, so a menu over it would fight it. Seven buttons,
// what 320 px hold at a thumb's size: nothing is off the edge, and the two sheets have everything else with its name
export const PhoneToolbar = ({ editor, actions, onLink, onPhoto }: Props) => {
  const t = useTranslations('Editor.tools');
  const names = useTranslations('Editor.blocks');
  const tableNames = useTranslations('Editor.table');
  const { tools, block, table, turnInto } = useTools({ editor, onLink, onPhoto });
  const { ref, ...keys } = useToolbarKeys(() => editor.view.focus());
  const bar = useMergedRef(useKeyboardInset(), ref);
  const [open, setOpen] = useState<'style' | 'add' | null>(null);
  // Dismissed with nothing chosen: back to the text, as it was
  const dismiss = () => {
    setOpen(null);
    editor.view.focus();
  };
  const choose = (action: () => void) => () => {
    setOpen(null);
    action();
  };
  const insert = (kind: Insertable) => (kind === 'photo' ? onPhoto() : insertBlock(editor, kind));

  return (
    <>
      <div ref={bar} className={styles.docked} role="toolbar" aria-label={t('label')} aria-controls="post-body" {...keys}>
        <ActionIcon type="button" className={styles.tool} variant="subtle" color="gray" aria-label={t('add')} aria-haspopup="dialog" data-tool="add" onClick={() => setOpen('add')}>
          <IconPlus size={iconSize} aria-hidden="true" />
        </ActionIcon>
        <ActionIcon type="button" className={styles.tool} variant="subtle" color="gray" aria-label={table ? tableNames('label') : t('style', { name: block ? names(block) : t('noStyle') })} aria-haspopup="dialog" data-tool="style" onClick={() => setOpen('style')}>
          <IconLetterCase size={iconSize} aria-hidden="true" />
        </ActionIcon>
        {inRow.map((id) => (
          <ToolButton key={id} tool={tools[id]} />
        ))}
      </div>
      <Sheet opened={open === 'add'} onClose={dismiss} title={t('add')} returnFocus={false}>
        <div className={sheet.grid}>
          {insertable.map((kind) => (
            <SheetItem key={kind} icon={blockIcons[kind]} label={names(kind)} onClick={choose(() => insert(kind))} />
          ))}
        </div>
      </Sheet>
      <Sheet opened={open === 'style'} onClose={dismiss} title={table ? tableNames('label') : t('styleTitle')} returnFocus={false}>
        <div className={sheet.grid}>
          {/* In a cell there are no styles to choose: what is useful there is the table's own */}
          {table?.map(({ id, icon, danger, run }) => (
            <SheetItem key={id} icon={icon} label={tableNames(id)} danger={danger} onClick={choose(run)} />
          ))}
          {!table && textBlocks.map((kind) => (
            <SheetItem key={kind} icon={blockIcons[kind]} label={names(kind)} pressed={kind === block} onClick={choose(() => turnInto(kind))} />
          ))}
        </div>
        <div className={`${sheet.grid} ${sheet.divided}`}>
          {inSheet.map((id) => (
            <SheetItem key={id} icon={tools[id].icon} label={t(id)} pressed={tools[id].pressed} off={tools[id].off} onClick={choose(tools[id].run)} />
          ))}
        </div>
        <div className={`${sheet.grid} ${sheet.divided}`}>
          {actions.map(({ id, icon, label, danger, run }) => (
            <SheetItem key={id} icon={icon} label={label} danger={danger} onClick={choose(run)} />
          ))}
        </div>
      </Sheet>
    </>
  );
};
