import { Placeholder } from '@tiptap/extensions';
import { richTextExtensions } from '@/shared/rich-text/extensions';

// The reader's own extension list plus what only an editing screen needs. Placeholder adds no node, mark or attribute, so the schema is the reader's
export const editorExtensions = (placeholder: string) => [...richTextExtensions, Placeholder.configure({ placeholder })];
