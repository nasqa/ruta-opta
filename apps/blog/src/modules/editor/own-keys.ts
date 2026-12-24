import { keydownHandler } from '@tiptap/pm/keymap';
import type { EditorView } from '@tiptap/pm/view';
import { shortcuts } from './shortcuts';

// The keys Tiptap does not answer by itself, and the ones of a kind of text: its own would put a list inside a quote, and here a kind takes the place of the one before,
// as in the toolbar. Google Docs' own for a list's levels are here too: Tab does the same and exists on every keyboard, so that is the one the
// list of shortcuts names
const own = {
  text: shortcuts.text,
  h2: shortcuts.h2,
  h3: shortcuts.h3,
  bullets: shortcuts.bullets,
  numbers: shortcuts.numbers,
  tasks: shortcuts.tasks,
  quote: shortcuts.quote,
  strike: shortcuts.strike,
  link: shortcuts.link,
  clear: shortcuts.clear,
  toolbar: shortcuts.toolbar,
  moveUp: shortcuts.moveUp,
  moveDown: shortcuts.moveDown,
  duplicate: shortcuts.duplicate,
  block: shortcuts.block,
  find: shortcuts.find,
  help: shortcuts.help,
  indent: 'Mod-]',
  outdent: 'Mod-[',
} as const;
export type OwnKey = keyof typeof own;

// Always answered, even when there is nothing to do: Cmd+[ is the browser's "back", and it must not take the writer out of the page
export const ownKeys = (actions: Record<OwnKey, () => void>) => {
  const answer = keydownHandler(
    Object.fromEntries(
      (Object.keys(own) as OwnKey[]).map((id) => [
        own[id],
        () => {
          actions[id]();

          return true;
        },
      ]),
    ),
  );

  // On a Spanish keyboard "/" is Shift+7, and with Ctrl that is the numbered list: the list of shortcuts leaves it alone (it is in the "…" too)
  return (view: EditorView, event: KeyboardEvent) => !(event.key === '/' && event.shiftKey) && answer(view, event);
};
