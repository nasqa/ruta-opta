import type { JSONContent } from '@tiptap/core';
import { textOf } from './body-images';

const blocks = new Set(['paragraph', 'heading']);

// A version as lines to read side by side: a line per paragraph or heading, and one for each picture (its description, or nothing but the mark)
export const linesOf = (doc: JSONContent): string[] => {
  if (doc.type === 'image') return [`▣ ${String(doc.attrs?.alt ?? '')}`.trim()];
  // Done or not is part of what it says
  if (doc.type === 'taskItem') return (doc.content ?? []).flatMap(linesOf).map((line, index) => (index === 0 ? `${doc.attrs?.checked ? '☑' : '☐'} ${line}` : line));
  // A row is read across
  if (doc.type === 'tableRow') return [(doc.content ?? []).map((cell) => linesOf(cell).join(' ')).join(' | ')];
  if (blocks.has(doc.type ?? '')) return [textOf(doc).replace(/\s+/g, ' ').trim()].filter(Boolean);

  return (doc.content ?? []).flatMap(linesOf);
};
