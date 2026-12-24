import { IconColumnInsertLeft, IconColumnInsertRight, IconColumnRemove, IconRowInsertBottom, IconRowInsertTop, IconRowRemove, IconTableOff, IconTableRow } from '@tabler/icons-react';
import type { ChainedCommands, Editor } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import { inText } from './blocks';

export const inTable = ({ selection: { $from } }: Pick<EditorState, 'selection'>) => Array.from({ length: $from.depth }, (_, index) => $from.node(index + 1)).some((node) => node.type.name === 'table');

// What can be done to the table the caret is in, in the order both toolbars show it
const actions = [
  { id: 'rowBelow', icon: IconRowInsertBottom, run: (chain: ChainedCommands) => chain.addRowAfter() },
  { id: 'rowAbove', icon: IconRowInsertTop, run: (chain: ChainedCommands) => chain.addRowBefore() },
  { id: 'columnRight', icon: IconColumnInsertRight, run: (chain: ChainedCommands) => chain.addColumnAfter() },
  { id: 'columnLeft', icon: IconColumnInsertLeft, run: (chain: ChainedCommands) => chain.addColumnBefore() },
  { id: 'header', icon: IconTableRow, run: (chain: ChainedCommands) => chain.toggleHeaderRow() },
  { id: 'deleteRow', icon: IconRowRemove, danger: true, run: (chain: ChainedCommands) => chain.deleteRow() },
  { id: 'deleteColumn', icon: IconColumnRemove, danger: true, run: (chain: ChainedCommands) => chain.deleteColumn() },
  { id: 'deleteTable', icon: IconTableOff, danger: true, run: (chain: ChainedCommands) => chain.deleteTable() },
] as const;

export const tableActions = (editor: Editor) => actions.map((action) => ({ danger: false, ...action, run: () => action.run(inText(editor)).run() }));
