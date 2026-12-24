'use client';

import { ActionIcon, Menu } from '@mantine/core';
import { IconGripVertical, IconPlus } from '@tabler/icons-react';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { type Editor, useEditorState } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { type DragEvent, type RefObject, useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from 'react';
import type { Action } from './actions-menu';
import { blockAt, blocksOf, edgesAt, moveBlocksTo } from './block-actions';
import styles from './block-handle.module.css';
import { blockIcons } from './block-icons';
import { inText, spotBelow, textBlockAt, textBlocks, turnInto } from './blocks';
import { iconSize, smallIcon } from './sheet';
import sheet from './sheet.module.css';
import { ShortcutKeys } from './shortcut-keys';
import { hasShortcut } from './shortcuts';

export type HandleKeys = { open: () => void };
type Props = { editor: Editor; area: RefObject<HTMLElement | null>; actions: Action[]; keys: RefObject<HandleKeys | null> };

// What is at a height of the text. Asked in the middle of the column, wherever the mouse is: at the side of an item there is only the list
const placeAt = (editor: Editor, y: number) => {
  const { left, width } = editor.view.dom.getBoundingClientRect();
  const found = editor.view.posAtCoords({ left: left + width / 2, top: y });

  return found && found.inside >= 0 ? found.inside : null;
};

// Beside the block under the mouse, or the one the caret is in: "+" adds something under it, and the grip drags it or opens what can be done with it. It is over the text
// and not in it, so nothing of it can be copied, saved or typed on. On a phone the same actions are in the toolbar's sheet
export const BlockHandle = ({ editor, area, actions, keys }: Props) => {
  const t = useTranslations('Editor.block');
  const names = useTranslations('Editor.blocks');
  const insert = useTranslations('Editor.insert');
  const handle = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState<number | null>(null);
  const line = useRef<HTMLDivElement>(null);
  // Where the block being dragged starts
  const [moving, setMoving] = useState<number | null>(null);
  const [opened, setOpened] = useState(false);
  const caret = useEditorState({ editor, selector: ({ editor: current }) => ({ start: blocksOf(current.state.selection)?.start ?? null, kind: textBlockAt(current.state), doc: current.state.doc }) });
  const at = opened ? caret.start : (under ?? caret.start);

  // At the height of the block's first line. Written on the element and not in state: it follows the mouse
  const place = useEffectEvent(() => {
    const [element, box] = [handle.current, area.current];
    const dom = at === null || at > editor.state.doc.content.size ? null : editor.view.nodeDOM(at);
    if (!element || !box || !(dom instanceof HTMLElement)) return element?.setAttribute('hidden', '');
    element.removeAttribute('hidden');
    const block = dom.getBoundingClientRect();
    const line = Number.parseFloat(getComputedStyle(dom).lineHeight) || block.height;
    element.style.insetBlockStart = `${block.top - box.getBoundingClientRect().top + Math.max(0, (Math.min(line, block.height) - element.offsetHeight) / 2)}px`;
  });

  // `caret` changes with every edit, and the text changes height when a photo arrives
  useEffect(() => place(), [at, caret]);
  useEffect(() => {
    const observer = new ResizeObserver(() => place());
    observer.observe(editor.view.dom);

    return () => observer.disconnect();
  }, [editor]);

  useEffect(() => {
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.buttons > 0) return;
      const text = editor.view.dom.getBoundingClientRect();
      const box = area.current?.getBoundingClientRect();
      if (!box || event.clientY < text.top || event.clientY > text.bottom || event.clientX > box.right || event.clientX < box.left - (handle.current?.offsetWidth ?? 0) * 2) return setUnder(null);
      const found = placeAt(editor, event.clientY);
      if (found !== null) setUnder(blockAt(editor.state.doc, found)?.start ?? null);
    };
    document.addEventListener('pointermove', over);
    const typed = () => setUnder(null);
    editor.on('update', typed);

    return () => {
      document.removeEventListener('pointermove', over);
      editor.off('update', typed);
    };
  }, [editor, area]);

  // What is done from here is done to the block the handle is on, so the selection goes there first, unless it is already inside
  const select = () => {
    const range = at === null ? null : blockAt(editor.state.doc, at);
    if (!range) return;
    const { selection, doc, tr } = editor.state;
    if (selection.from >= range.start && selection.to <= range.end) return;
    const node = doc.nodeAt(range.start);
    editor.view.dispatch(tr.setSelection(node?.isAtom ? NodeSelection.create(doc, range.start) : TextSelection.near(doc.resolve(range.start + 1))));
  };
  useImperativeHandle(keys, () => ({
    open: () => {
      setUnder(null);
      setOpened(true);
    },
  }));

  const add = () => {
    select();
    const { from, to } = spotBelow(editor.state);
    const chain = inText(editor);
    // On an empty line, that line; if not, a new one under the block. The "/" opens the list of what can be added
    if (from === to) chain.insertContentAt(to, { type: 'paragraph' }).setTextSelection(to + 1);
    chain.insertContent('/').run();
  };
  const drag = (event: DragEvent) => {
    const range = at === null ? null : blockAt(editor.state.doc, at);
    const dom = range && editor.view.nodeDOM(range.start);
    if (!range || !(dom instanceof HTMLElement)) return event.preventDefault();
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dom.textContent);
    event.dataTransfer.setDragImage(dom, 0, 0);
    setMoving(range.start);
  };

  // The way to the text is cut while a block is on the move: ProseMirror would choose before or after by the letter under the mouse, and here it is the half of the block.
  // The line is drawn where the block will land, by the same sum
  useEffect(() => {
    const box = area.current;
    if (!box || moving === null) return;
    let to: number | null = null;
    const over = (event: globalThis.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const range = blockAt(editor.state.doc, moving);
      const found = placeAt(editor, event.clientY);
      const edges = range && found !== null ? edgesAt(editor.state.doc, found, range) : null;
      const dom = edges && editor.view.nodeDOM(edges.start);
      if (!edges || !line.current || !(dom instanceof HTMLElement)) return;
      const block = dom.getBoundingClientRect();
      const above = event.clientY < block.top + block.height / 2;
      to = above ? edges.start : edges.end;
      line.current.removeAttribute('hidden');
      line.current.style.insetBlockStart = `${(above ? block.top : block.bottom) - box.getBoundingClientRect().top}px`;
    };
    const drop = (event: globalThis.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const range = blockAt(editor.state.doc, moving);
      const tr = range && to !== null ? moveBlocksTo(editor.state, range, to) : null;
      if (tr) editor.view.dispatch(tr);
      setMoving(null);
      editor.view.focus();
    };
    box.addEventListener('dragover', over, true);
    box.addEventListener('drop', drop, true);

    return () => {
      box.removeEventListener('dragover', over, true);
      box.removeEventListener('drop', drop, true);
    };
  }, [editor, area, moving]);

  return (
    <>
    {moving !== null && <div ref={line} className={styles.line} hidden aria-hidden="true" />}
    <div ref={handle} className={styles.handle} hidden data-testid="block-handle">
      <ActionIcon type="button" className={styles.add} size="sm" variant="subtle" color="gray" aria-label={insert('open')} title={insert('open')} tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={add}>
        <IconPlus size={smallIcon} aria-hidden="true" />
      </ActionIcon>
      <Menu
        opened={opened}
        onChange={(next) => {
          if (next) select();
          setOpened(next);
          if (!next) editor.view.focus();
        }}
        returnFocus={false}
        position="bottom-start"
      >
        <Menu.Target>
          <ActionIcon type="button" className={styles.grip} size="sm" variant="subtle" color="gray" aria-label={t('menu')} title={t('menu')} tabIndex={-1} draggable onDragStart={drag} onDragEnd={() => setMoving(null)}>
            <IconGripVertical size={smallIcon} aria-hidden="true" />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {actions.map(({ id, icon: Icon, label, shortcut, danger, run }) => (
            <Menu.Item key={id} leftSection={<Icon size={iconSize} aria-hidden="true" />} rightSection={shortcut && <ShortcutKeys id={shortcut} />} color={danger ? 'red' : undefined} onClick={run}>
              {label}
            </Menu.Item>
          ))}
          {caret.kind && (
            <>
              <Menu.Label className={sheet.apart}>{t('turnInto')}</Menu.Label>
              {textBlocks
                .filter((kind) => kind !== caret.kind)
                .map((kind) => {
                  const Icon = blockIcons[kind];

                  return (
                    <Menu.Item key={kind} leftSection={<Icon size={iconSize} aria-hidden="true" />} rightSection={hasShortcut(kind) && <ShortcutKeys id={kind} />} onClick={() => turnInto(editor, kind)}>
                      {names(kind)}
                    </Menu.Item>
                  );
                })}
            </>
          )}
        </Menu.Dropdown>
      </Menu>
    </div>
    </>
  );
};
