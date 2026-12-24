import { closeHistory } from '@tiptap/pm/history';
import type { Node } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

// Find and replace. Written here and not taken from prosemirror-search 1.1.2 (AGENTS.md says why): what is typed is always the words themselves, "$5.000" too, and what
// replaces them keeps their link and their bold
export type Match = { from: number; to: number };

const escaped = (words: string) => words.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');

// Capitals do not matter and accents do: "si" and "sí" are two words, and "replace all" must not mix them. A match never goes over a photo or from one block to another
export const matchesOf = (doc: Node, words: string): Match[] => {
  if (!words) return [];
  const wanted = new RegExp(escaped(words), 'giu');
  const found: Match[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, '\ufffc');
    for (const { index, 0: match } of text.matchAll(wanted)) found.push({ from: pos + 1 + index, to: pos + 1 + index + match.length });

    return false;
  });

  return found;
};

type Found = { words: string; matches: Match[]; at: number };
type Change = { words: string; from: number } | { at: number } | { after: number };
const key = new PluginKey<Found>('find');
const nothing: Found = { words: '', matches: [], at: 0 };

export const foundIn = (state: EditorState) => key.getState(state) ?? nothing;
// The first one from a place on, or the first of all
const nextFrom = (matches: Match[], place: number) => Math.max(0, matches.findIndex(({ from }) => from >= place));

export const findPlugin = (classes: { match: string; current: string }) =>
  new Plugin<Found>({
    key,
    state: {
      init: () => nothing,
      apply: (tr, before) => {
        const change = tr.getMeta(key) as Change | undefined;
        if (!change && !tr.docChanged) return before;
        if (change && 'words' in change) {
          const matches = matchesOf(tr.doc, change.words);

          return { words: change.words, matches, at: nextFrom(matches, change.from) };
        }
        const matches = tr.docChanged ? matchesOf(tr.doc, before.words) : before.matches;
        if (change && 'after' in change) return { ...before, matches, at: nextFrom(matches, change.after) };

        return { ...before, matches, at: change ? change.at : Math.min(before.at, Math.max(0, matches.length - 1)) };
      },
    },
    props: {
      decorations: (state) => {
        const { matches, at } = foundIn(state);

        return DecorationSet.create(
          state.doc,
          matches.map(({ from, to }, index) => Decoration.inline(from, to, { class: index === at ? classes.current : classes.match, ...(index === at && { 'data-current-match': '' }) })),
        );
      },
    },
  });

export const findWords = (state: EditorState, words: string, from: number): Transaction => state.tr.setMeta(key, { words, from } satisfies Change);
export const stepTo = (state: EditorState, by: 1 | -1): Transaction => {
  const { matches, at } = foundIn(state);

  return state.tr.setMeta(key, { at: (at + by + matches.length) % Math.max(1, matches.length) } satisfies Change);
};

const put = (tr: Transaction, { from, to }: Match, words: string) => {
  const marks = tr.doc.nodeAt(from)?.marks ?? [];

  return words ? tr.replaceWith(from, to, tr.doc.type.schema.text(words, marks)) : tr.delete(from, to);
};
// The current one, and on to the next: past what was just written, which may hold the same words
export const replaceCurrent = (state: EditorState, words: string): Transaction | null => {
  const { matches, at } = foundIn(state);
  const match = matches[at];

  return match ? put(closeHistory(state.tr), match, words).setMeta(key, { after: match.from + words.length } satisfies Change) : null;
};
// All in one step of undo, from the last to the first so that no place moves before its turn
export const replaceAll = (state: EditorState, words: string): Transaction => foundIn(state).matches.reduceRight((tr, match) => put(tr, match, words), closeHistory(state.tr));

// Where the writer goes on when the search closes: on the word it was at
export const selectCurrent = (state: EditorState): Transaction | null => {
  const { matches, at } = foundIn(state);
  const match = matches[at];

  return match ? state.tr.setSelection(TextSelection.create(state.doc, match.from, match.to)) : null;
};
