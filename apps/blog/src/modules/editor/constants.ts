// Client-safe: limits the editor shows and the server enforces again
export const formats = ['story', 'news', 'opinion', 'report', 'guide'] as const;
export type Format = (typeof formats)[number];

export const limits = { title: 140, summary: 300, authors: 6, terms: 12, bodyBytes: 400_000, alt: 300, caption: 300, label: 40, note: 1000 };
// Typing waits this long before it is saved; a snapshot revision is kept at most this often
export const autosaveDelayMs = 1500;
export const snapshotEveryMs = 10 * 60 * 1000;
// How long a post stays in the trash before it is deleted for good (docs/privacy/workbook.md, "What we hold and where")
export const trashDays = 30;
// Why an editor withdraws an image: a code, never a name or a sentence, because it is kept in the audit trail
export const withdrawReasons = ['consent_withdrawn', 'other'] as const;
export type WithdrawReason = (typeof withdrawReasons)[number];
