import type { JSONContent } from '@tiptap/core';
import { textOf } from './body-images';

const target = 200;
const paragraphsOf = (doc: JSONContent): string[] => (doc.content ?? []).flatMap((node) => (node.type === 'paragraph' ? [textOf(node).replace(/\s+/g, ' ').trim()] : [])).filter(Boolean);

// The summary nobody was asked to write: the first sentences of the text, up to about two lines of a list. A first sentence longer than that is cut at a word
export const deriveSummary = (body: JSONContent) => {
  const text = paragraphsOf(body).join(' ');
  if (text.length <= target) return text;
  const sentences = text.match(/[^.!?…]+[.!?…]+["”»)]*\s*/g) ?? [];
  let summary = '';
  for (const sentence of sentences) {
    if ((summary + sentence).trim().length > target) break;
    summary += sentence;
  }

  return summary.trim() || `${text.slice(0, target).replace(/\s+\S*$/, '')}…`;
};

export const summaryOf = (draft: { summary: string; body: JSONContent }) => draft.summary.trim() || deriveSummary(draft.body);
