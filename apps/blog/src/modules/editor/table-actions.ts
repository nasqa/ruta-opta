import { IconColumnInsertLeft, IconColumnInsertRight, IconColumnRemove, IconRowInsertBottom, IconRowInsertTop, IconRowRemove, IconTableOff, IconTableRow } from '@tabler/icons-react';
import type { ChainedCommands, Editor } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import { selectedRect } from '@tiptap/pm/tables';
import { inText } from './blocks';

// The whole selection in one table: from a cell to the text after it, there is no table to change
export const inTable = ({ selection: { $from, $to } }: Pick<EditorState, 'selection'>) => Array.from({ length: $from.sharedDepth($to.pos) }, (_, index) => $from.node(index + 1)).some((node) => node.type.name === 'table');

// The last row and the last column stay: without them there is no table, and that is another button
export const tableNow = (state: EditorState) => {
  if (!inTable(state)) return null;
  const { top, bottom, left, right, map } = selectedRect(state);

  return { deleteRow: bottom - top < map.height, deleteColumn: right - left < map.width };
};

export const tableGroups = ['row', 'column', 'table'] as const;
// What can be done to the table the caret is in, in the order both toolbars show it
const actions = [
  { id: 'rowBelow', group: 'row', icon: IconRowInsertBottom, run: (chain: ChainedCommands) => chain.addRowAfter() },
  { id: 'rowAbove', group: 'row', icon: IconRowInsertTop, run: (chain: ChainedCommands) => chain.addRowBefore() },
  { id: 'deleteRow', group: 'row', icon: IconRowRemove, danger: true, run: (chain: ChainedCommands) => chain.deleteRow() },
  { id: 'columnRight', group: 'column', icon: IconColumnInsertRight, run: (chain: ChainedCommands) => chain.addColumnAfter() },
  { id: 'columnLeft', group: 'column', icon: IconColumnInsertLeft, run: (chain: ChainedCommands) => chain.addColumnBefore() },
  { id: 'deleteColumn', group: 'column', icon: IconColumnRemove, danger: true, run: (chain: ChainedCommands) => chain.deleteColumn() },
  { id: 'header', group: 'table', icon: IconTableRow, run: (chain: ChainedCommands) => chain.toggleHeaderRow() },
  { id: 'deleteTable', group: 'table', icon: IconTableOff, danger: true, run: (chain: ChainedCommands) => chain.deleteTable() },
] as const;

export const tableActions = (editor: Editor, now: NonNullable<ReturnType<typeof tableNow>>) =>
  actions.map((action) => ({ danger: false, ...action, off: (action.id === 'deleteRow' || action.id === 'deleteColumn') && !now[action.id], run: () => action.run(inText(editor)).run() }));
