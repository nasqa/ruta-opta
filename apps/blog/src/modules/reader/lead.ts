import type { JSONContent } from '@tiptap/core';

const flat = (value: string) => value.replace(/\s+/g, ' ').trim();
const textOf = (node: JSONContent): string => (node.type === 'text' ? (node.text ?? '') : node.type === 'hardBreak' ? ' ' : (node.content ?? []).map(textOf).join(''));

// A summary nobody wrote is the first sentences of the text (modules/editor/summary.ts). Lists, the feed and the share data use it; over the text itself it
// would say the same thing twice, so the post's page leaves it out. A summary somebody wrote is always shown
export const summaryLeads = (summary: string, body: JSONContent | null) => {
  if (!body) return true;
  const text = flat((body.content ?? []).filter((node) => node.type === 'paragraph').map(textOf).join(' '));

  return !text.startsWith(flat(summary).replace(/…$/, ''));
};
