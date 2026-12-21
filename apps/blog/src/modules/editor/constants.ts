// Client-safe: limits the editor shows and the server enforces again
export const formats = ['story', 'news', 'opinion', 'report', 'guide'] as const;
export type Format = (typeof formats)[number];

export const limits = { title: 140, summary: 300, authors: 6, terms: 12, bodyBytes: 400_000 };
// Typing waits this long before it is saved; a snapshot revision is kept at most this often
export const autosaveDelayMs = 1500;
export const snapshotEveryMs = 10 * 60 * 1000;
