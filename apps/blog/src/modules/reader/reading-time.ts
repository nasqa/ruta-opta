// Minutes to read a stored body, from its words: 200 a minute, a calm pace for Spanish on a phone, and never less than one. Nobody types it, and the list
// and the post work it out from the same published revision. The body is read as it comes, valid or not: only its text counts
const wordsAMinute = 200;

type Node = { type?: unknown; text?: unknown; content?: unknown };

const textOf = (value: unknown): string => {
  const { type, text, content } = (value ?? {}) as Node;
  if (typeof text === 'string') return text;
  const parts = Array.isArray(content) ? content : [];
  // The pieces of a line join as they are written ("rhy" + "thm" in bold); blocks are apart
  return type === 'hardBreak' ? ' ' : parts.map(textOf).join(parts.some((part) => (part as Node | null)?.type === 'text') ? '' : ' ');
};

export const readingMinutes = (body: unknown) => Math.max(1, Math.round(textOf(body).split(/\s+/).filter(Boolean).length / wordsAMinute));
