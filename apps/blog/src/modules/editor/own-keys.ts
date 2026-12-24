import { keydownHandler } from '@tiptap/pm/keymap';
import { shortcuts } from './shortcuts';

// The keys Tiptap does not answer by itself. Google Docs' own for a list's levels are here too: Tab does the same and exists on every keyboard, so that is the one the
// list of shortcuts names
const own = {
  link: shortcuts.link,
  clear: shortcuts.clear,
  toolbar: shortcuts.toolbar,
  moveUp: shortcuts.moveUp,
  moveDown: shortcuts.moveDown,
  duplicate: shortcuts.duplicate,
  block: shortcuts.block,
  indent: 'Mod-]',
  outdent: 'Mod-[',
} as const;
export type OwnKey = keyof typeof own;

// Always answered, even when there is nothing to do: Cmd+[ is the browser's "back", and it must not take the writer out of the page
export const ownKeys = (actions: Record<OwnKey, () => void>) =>
  keydownHandler(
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
