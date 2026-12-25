import { getSchema, type JSONContent } from '@tiptap/core';
import { Node as ProseNode, type Schema } from '@tiptap/pm/model';
import { headingLevels, richTextExtensions } from './extensions';
import { isAllowedImageSrc, isAllowedLinkHref, isMediaId } from './uri';

// Checks a stored body against the closed schema before anything renders it or saves it. Fail closed: a node or mark the schema does not know,
// an attribute it does not declare, an address that is not https:, mailto: or tel:, or a shape ProseMirror would not build is a refusal with a
// reason, never a repaired document. The editor's save action calls it too (validation lives inside the action).
// ProseMirror alone throws on an unknown node or mark but silently drops an undeclared attribute (measured on 3.35), so the walk below is what
// makes the schema closed for attributes too.
export type RichTextResult = { ok: true; doc: JSONContent } | { ok: false; reason: string };

const limits = { depth: 12, nodes: 20_000, textLength: 100_000 };

let schema: Schema | undefined;
const schemaOf = () => (schema ??= getSchema(richTextExtensions));

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const hasOnly = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).every((key) => allowed.includes(key));
const isDimension = (value: unknown) => value === null || value === undefined || (Number.isInteger(value) && Number(value) > 0 && Number(value) <= 10_000);
const isSpan = (value: unknown) => value === undefined || (Number.isInteger(value) && Number(value) > 0 && Number(value) <= 100);
const isTextOrNull = (value: unknown, max: number) => value === null || value === undefined || (typeof value === 'string' && value.length <= max);

// What each attribute may hold once it is declared. Anything else is an unknown value for a known attribute
const attributeProblem = (kind: 'node' | 'mark', name: string, attrs: Record<string, unknown>): string | null => {
  if (kind === 'node' && name === 'heading') return headingLevels.some((level) => level === Number(attrs.level)) ? null : `heading level ${String(attrs.level)}`;
  if (kind === 'node' && name === 'image') {
    // A picture from the media module is its id alone (the reader looks it up); anything else must be an https: address
    if (attrs.mediaId !== undefined && attrs.mediaId !== null) {
      if (!isMediaId(attrs.mediaId) || attrs.src !== undefined && attrs.src !== null) return 'image media id';
    } else if (!isAllowedImageSrc(attrs.src)) return 'image src is not an https: address';
    return isTextOrNull(attrs.alt, 1000) && isTextOrNull(attrs.caption, 1000) && isTextOrNull(attrs.title, 1000) && isDimension(attrs.width) && isDimension(attrs.height) ? null : 'image attributes';
  }
  if (kind === 'node' && name === 'orderedList') return attrs.start === undefined || Number.isInteger(attrs.start) ? null : 'list start';
  if (kind === 'node' && name === 'taskItem') return attrs.checked === undefined || typeof attrs.checked === 'boolean' ? null : 'a checked that is neither true nor false';
  if (kind === 'node' && (name === 'tableCell' || name === 'tableHeader')) return isSpan(attrs.colspan) && isSpan(attrs.rowspan) ? null : 'cell span';
  if (kind === 'mark' && name === 'link') {
    if (!isAllowedLinkHref(attrs.href)) return 'link href is not https:, mailto: or tel:';
    const { target, rel, class: className, title } = attrs;
    const safeRel = rel == null || (typeof rel === 'string' && /^[a-z ]{0,64}$/.test(rel));
    return (target ?? null) === null && (className ?? null) === null && safeRel && isTextOrNull(title, 1000) ? null : 'link attributes';
  }
  return null;
};

const declared = (spec: { attrs?: object }) => Object.keys(spec.attrs ?? {});

const markProblem = (mark: unknown, marks: Schema['marks']): string | null => {
  if (!isRecord(mark) || !hasOnly(mark, ['type', 'attrs']) || typeof mark.type !== 'string') return 'a mark that is not an object';
  const type = Object.hasOwn(marks, mark.type) ? marks[mark.type] : undefined;
  if (!type) return `unknown mark "${mark.type}"`;
  const attrs = mark.attrs === undefined ? {} : mark.attrs;
  if (!isRecord(attrs) || !hasOnly(attrs, declared(type.spec))) return `unknown attribute on mark "${mark.type}"`;
  return attributeProblem('mark', mark.type, attrs);
};

const nodeProblem = (node: unknown, depth: number, seen: { nodes: number }): string | null => {
  if (depth > limits.depth) return 'nested too deep';
  if (++seen.nodes > limits.nodes) return 'too many nodes';
  if (!isRecord(node) || !hasOnly(node, ['type', 'attrs', 'content', 'marks', 'text']) || typeof node.type !== 'string') return 'a node that is not an object';
  const { nodes, marks } = schemaOf();
  const type = Object.hasOwn(nodes, node.type) ? nodes[node.type] : undefined;
  if (!type) return `unknown node "${node.type}"`;
  if ((depth === 0) !== (node.type === 'doc')) return 'doc is the root and only the root';

  const attrs = node.attrs === undefined ? {} : node.attrs;
  if (!isRecord(attrs) || !hasOnly(attrs, declared(type.spec))) return `unknown attribute on node "${node.type}"`;
  const attrProblem = attributeProblem('node', node.type, attrs);
  if (attrProblem) return attrProblem;

  if (node.type === 'text') {
    if (typeof node.text !== 'string' || node.text.length === 0 || node.text.length > limits.textLength || node.content !== undefined) return 'a malformed text node';
  } else if (node.text !== undefined) return 'text on a node that is not text';

  if (node.marks !== undefined) {
    if (!Array.isArray(node.marks) || node.type !== 'text') return 'marks outside a text node';
    const bad = node.marks.map((mark) => markProblem(mark, marks)).find(Boolean);
    if (bad) return bad;
  }

  if (node.content === undefined) return null;
  if (!Array.isArray(node.content)) return 'content that is not a list';
  return node.content.map((child) => nodeProblem(child, depth + 1, seen)).find(Boolean) ?? null;
};

export const parseRichText = (input: unknown): RichTextResult => {
  const problem = nodeProblem(input, 0, { nodes: 0 });
  if (problem) return { ok: false, reason: problem };
  try {
    // The shape is known: ProseMirror now checks that the nodes may sit where they do (a list item in a list, text in a paragraph)
    ProseNode.fromJSON(schemaOf(), input).check();
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'invalid content' };
  }

  return { ok: true, doc: input as JSONContent };
};

// The body with every attribute the schema gives a default, so two that say the same are the same text. One the schema refuses stays as it is
export const fullBody = (doc: JSONContent): JSONContent => {
  try {
    return ProseNode.fromJSON(schemaOf(), doc).toJSON() as JSONContent;
  } catch {
    return doc;
  }
};
