import type { Node } from '@tiptap/pm/model';

// How long the text is. A photo counts for nothing, and the minutes are the ones the reader is told (modules/reader works them out from the published body): 200 words
// each, never less than one. Change both
const wordsAMinute = 200;

export const wordsBetween = (doc: Node, from = 0, to = doc.content.size) => doc.textBetween(from, to, ' ', ' ').split(/\s+/).filter(Boolean).length;
export const charactersOf = (doc: Node) => doc.textBetween(0, doc.content.size, '', ' ').length;
export const minutesFor = (words: number) => Math.max(1, Math.round(words / wordsAMinute));
