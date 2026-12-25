// Every key the editor answers to, once: the tooltips, the list of shortcuts, the handler of the ones that are ours (use-shortcuts.ts) and the test that presses
// each read it. ProseMirror's notation: Mod is Cmd on a Mac and Ctrl anywhere else
export const shortcuts = {
  undo: 'Mod-z',
  redo: 'Mod-Shift-z',
  bold: 'Mod-b',
  italic: 'Mod-i',
  strike: 'Mod-Shift-x',
  link: 'Mod-k',
  clear: 'Mod-\\',
  text: 'Mod-Alt-0',
  h2: 'Mod-Alt-2',
  h3: 'Mod-Alt-3',
  bullets: 'Mod-Shift-8',
  numbers: 'Mod-Shift-7',
  tasks: 'Mod-Shift-9',
  quote: 'Mod-Shift-b',
  indent: 'Tab',
  outdent: 'Shift-Tab',
  moveUp: 'Alt-ArrowUp',
  moveDown: 'Alt-ArrowDown',
  duplicate: 'Mod-d',
  block: 'Alt-Enter',
  toolbar: 'Alt-F10',
  find: 'Mod-Shift-h',
  help: 'Mod-/',
} as const;
export type ShortcutId = keyof typeof shortcuts;
export const hasShortcut = (id: string): id is ShortcutId => id in shortcuts;

export const keysOf = (id: ShortcutId) => shortcuts[id].split('-');
// aria-keyshortcuts has its own names for the keys
export const ariaKeys = (id: ShortcutId, mac: boolean) =>
  keysOf(id)
    .map((key) => (key === 'Mod' ? (mac ? 'Meta' : 'Control') : key.length === 1 ? key.toUpperCase() : key))
    .join('+');
