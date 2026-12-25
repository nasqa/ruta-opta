'use client';

import { IconArrowBackUp, IconArrowForwardUp, IconBold, IconClearFormatting, IconHighlight, IconIndentDecrease, IconIndentIncrease, IconItalic, IconLink, IconPhoto, IconStrikethrough } from '@tabler/icons-react';
import { type Editor, useEditorState } from '@tiptap/react';
import { blockIcons } from './block-icons';
import { tableActions, tableNow } from './table-actions';
import { type TextBlock, clearFormatting, inText, itemAt, textBlockAt, toggleKind, turnInto } from './blocks';

// Something a toolbar does. `pressed` is there only for what is on or off in the text; `off` is a button that would do nothing now
export type ToolId = 'undo' | 'redo' | 'bold' | 'italic' | 'strike' | 'highlight' | 'link' | 'bullets' | 'numbers' | 'tasks' | 'outdent' | 'indent' | 'photo' | 'clear';
export type Tool = { id: ToolId; icon: typeof IconBold; pressed?: boolean; off?: boolean; run: () => void };

type Props = { editor: Editor; onLink: () => void; onPhoto: () => void };

// Every command of the toolbars, with what the text at the caret says of it. The desktop bar and the phone's take the ones they show
export const useTools = ({ editor, onLink, onPhoto }: Props) => {
  const now = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      block: textBlockAt(current.state),
      table: tableNow(current.state),
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      strike: current.isActive('strike'),
      highlight: current.isActive('highlight'),
      link: current.isActive('link'),
      marks: current.can().toggleBold(),
      indent: current.can().sinkListItem(itemAt(current.state)),
      outdent: current.can().liftListItem(itemAt(current.state)),
      undo: current.can().undo(),
      redo: current.can().redo(),
    }),
  });
  const run = () => inText(editor);

  const tools: Record<ToolId, Tool> = {
    undo: { id: 'undo', icon: IconArrowBackUp, off: !now.undo, run: () => run().undo().run() },
    redo: { id: 'redo', icon: IconArrowForwardUp, off: !now.redo, run: () => run().redo().run() },
    bold: { id: 'bold', icon: IconBold, pressed: now.bold, off: !now.marks, run: () => run().toggleBold().run() },
    italic: { id: 'italic', icon: IconItalic, pressed: now.italic, off: !now.marks, run: () => run().toggleItalic().run() },
    strike: { id: 'strike', icon: IconStrikethrough, pressed: now.strike, off: !now.marks, run: () => run().toggleStrike().run() },
    highlight: { id: 'highlight', icon: IconHighlight, pressed: now.highlight, off: !now.marks, run: () => run().toggleHighlight().run() },
    link: { id: 'link', icon: IconLink, pressed: now.link, off: !now.marks, run: onLink },
    bullets: { id: 'bullets', icon: blockIcons.bullets, pressed: now.block === 'bullets', off: !now.block, run: () => toggleKind(editor, 'bullets') },
    numbers: { id: 'numbers', icon: blockIcons.numbers, pressed: now.block === 'numbers', off: !now.block, run: () => toggleKind(editor, 'numbers') },
    tasks: { id: 'tasks', icon: blockIcons.tasks, pressed: now.block === 'tasks', off: !now.block, run: () => toggleKind(editor, 'tasks') },
    outdent: { id: 'outdent', icon: IconIndentDecrease, off: !now.outdent, run: () => run().liftListItem(itemAt(editor.state)).run() },
    indent: { id: 'indent', icon: IconIndentIncrease, off: !now.indent, run: () => run().sinkListItem(itemAt(editor.state)).run() },
    photo: { id: 'photo', icon: IconPhoto, run: onPhoto },
    clear: { id: 'clear', icon: IconClearFormatting, off: !now.block && !now.table, run: () => clearFormatting(editor) },
  };

  return { tools, block: now.block, table: now.table && tableActions(editor, now.table), turnInto: (to: TextBlock) => turnInto(editor, to) };
};
