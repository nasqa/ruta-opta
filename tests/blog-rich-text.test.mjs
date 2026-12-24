import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');
const { parseRichText } = await import(join(blog, 'src/shared/rich-text/validate.ts'));
const { isAllowedImageSrc, isAllowedLinkHref } = await import(join(blog, 'src/shared/rich-text/uri.ts'));

const { richTextExtensions } = await import(join(blog, 'src/shared/rich-text/extensions.ts'));
const { renderToHTMLString } = await import(join(blog, '../../node_modules/@tiptap/static-renderer/dist/pm/html-string/index.js'));
const draw = (content) => renderToHTMLString({ extensions: richTextExtensions, content });

const text = (value, ...marks) => ({ type: 'text', text: value, ...(marks.length > 0 && { marks }) });
const paragraph = (...content) => ({ type: 'paragraph', content });
const doc = (...content) => ({ type: 'doc', content });
const link = (href, extra = {}) => ({ type: 'link', attrs: { href, ...extra } });
const image = (attrs) => ({ type: 'image', attrs });

const refused = (input, reason) => {
  const result = parseRichText(input);
  assert.equal(result.ok, false, `expected a refusal: ${JSON.stringify(input)}`);
  if (reason) assert.match(result.reason, reason);
};

test('a document of the schema passes and comes back as it was', () => {
  const body = doc(
    { type: 'heading', attrs: { level: 2 }, content: [text('Title')] },
    paragraph(text('Hello '), text('world', { type: 'bold' }), text(' and '), text('more', link('https://example.org/a?b=1'))),
    { type: 'blockquote', content: [paragraph(text('quoted', { type: 'italic' }))] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('one'))] }] },
    { type: 'orderedList', attrs: { start: 1 }, content: [{ type: 'listItem', content: [paragraph(text('one'))] }] },
    { type: 'horizontalRule' },
    image({ src: 'https://media.example.org/a.jpg', alt: 'A river', width: 640, height: 480 }),
    paragraph(text('mail', link('mailto:hola@example.org')), { type: 'hardBreak' }, text('call', link('tel:+573001234567'))),
  );
  const result = parseRichText(body);
  assert.ok(result.ok, JSON.stringify(result));
  assert.deepEqual(result.doc, body);
});

// A post is stored once and drawn for years: what the schema makes of a body written before a format was added must stay letter by letter
test('a body of the first schema is drawn as it always was', () => {
  const body = doc(
    { type: 'heading', attrs: { level: 2 }, content: [text('Title')] },
    paragraph(text('Hello '), text('world', { type: 'bold' }), text(' and '), text('more', { type: 'italic' }), { type: 'hardBreak' }, text('here')),
    { type: 'blockquote', content: [paragraph(text('quoted'))] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('one')), { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [paragraph(text('two'))] }] }] }] },
    { type: 'horizontalRule' },
  );
  assert.equal(
    draw(body),
    '<h2>Title</h2><p>Hello <strong>world</strong> and <em>more</em><br/>here</p><blockquote><p>quoted</p></blockquote><ul><li><p>one</p><ol start="3"><li><p>two</p></li></ol></li></ul><hr/>',
  );
});

test('struck text is said to no longer hold, not only drawn with a line', () => {
  const body = doc(paragraph(text('Son '), text('tres', { type: 'strike' }), text(' cuatro')));
  assert.ok(parseRichText(body).ok);
  assert.equal(draw(body), '<p>Son <s>tres</s> cuatro</p>');
  refused(doc(paragraph(text('x', { type: 'strike', attrs: { color: 'red' } }))), /unknown attribute on mark "strike"/);
});

test('highlighted text has one colour, so it carries nothing', () => {
  const body = doc(paragraph(text('Son '), text('tres', { type: 'bold' }, { type: 'highlight' })));
  assert.ok(parseRichText(body).ok);
  assert.match(draw(body), /<mark>.*tres.*<\/mark>/);
  refused(doc(paragraph(text('x', { type: 'highlight', attrs: { color: 'red' } }))), /unknown attribute on mark "highlight"/);
});

test('a callout is a note of paragraphs and lists, and nothing larger', () => {
  const callout = (...content) => ({ type: 'callout', content });
  const list = { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('one'))] }] };
  assert.ok(parseRichText(doc(callout(paragraph(text('x')), list))).ok);
  assert.equal(draw(doc(callout(paragraph(text('x'))))), '<div data-callout="" role="note"><p>x</p></div>');
  refused(doc(callout()));
  refused(doc(callout({ type: 'heading', attrs: { level: 2 }, content: [text('x')] })));
  refused(doc(callout(callout(paragraph(text('x'))))));
  refused(doc({ ...callout(paragraph(text('x'))), attrs: { color: 'red' } }), /unknown attribute on node "callout"/);
});

test('an item of a checklist is done or not, and nothing else', () => {
  const task = (checked, ...content) => ({ type: 'taskItem', attrs: { checked }, content });
  const list = (...content) => ({ type: 'taskList', content });
  assert.ok(parseRichText(doc(list(task(true, paragraph(text('x'))), task(false, paragraph(text('y')), list(task(false, paragraph(text('z')))))))).ok);
  refused(doc(list(task('yes', paragraph(text('x'))))), /neither true nor false/);
  refused(doc(list({ type: 'listItem', content: [paragraph(text('x'))] })));
  refused(doc({ type: 'bulletList', content: [task(true, paragraph(text('x')))] }));
});

test('a table is rows of cells that hold paragraphs, with no width and no nesting', () => {
  const cell = (words, attrs) => ({ type: 'tableCell', ...(attrs && { attrs }), content: [paragraph(text(words))] });
  const table = (...cells) => ({ type: 'table', content: [{ type: 'tableRow', content: cells }] });
  assert.ok(parseRichText(doc(table({ ...cell('a', { colspan: 2, rowspan: 1 }), type: 'tableHeader' }, cell('b')))).ok);
  refused(doc(table(cell('a', { colspan: 0 }))), /cell span/);
  refused(doc(table(cell('a', { rowspan: 5000 }))), /cell span/);
  refused(doc(table(cell('a', { colwidth: [900] }))), /unknown attribute on node "tableCell"/);
  refused(doc(table(cell('a', { style: 'x' }))), /unknown attribute on node "tableCell"/);
  refused(doc(table({ type: 'tableCell', content: [table(cell('a'))] })));
  refused(doc(table({ type: 'tableCell', content: [{ type: 'heading', attrs: { level: 2 }, content: [text('x')] }] })));
  refused(doc({ type: 'tableRow', content: [cell('a')] }));
});

test('what the editor serializes for a link (target, rel and class declared) passes', () => {
  assert.ok(parseRichText(doc(paragraph(text('x', link('https://example.org', { target: null, rel: 'noopener noreferrer', class: null }))))).ok);
});

test('an unknown node, mark or attribute is refused, never repaired', () => {
  refused(doc({ type: 'iframe', attrs: { src: 'https://example.org' } }), /unknown node "iframe"/);
  refused(doc({ type: 'codeBlock', content: [text('x')] }), /unknown node "codeBlock"/);
  refused(doc(paragraph(text('x', { type: 'underline' }))), /unknown mark "underline"/);
  refused(doc({ type: 'paragraph', attrs: { onclick: 'x' }, content: [text('x')] }), /unknown attribute on node "paragraph"/);
  refused(doc(paragraph(text('x', { type: 'bold', attrs: { style: 'x' } }))), /unknown attribute on mark "bold"/);
  refused(doc({ ...paragraph(text('x')), html: '<b>x</b>' }), /not an object/);
});

test('names that exist on every object are not node or mark types', () => {
  refused(doc({ type: '__proto__' }), /unknown node/);
  refused(doc({ type: 'constructor' }), /unknown node/);
  refused(doc(paragraph(text('x', { type: 'toString' }))), /unknown mark/);
});

test('only https:, mailto: and tel: addresses are links', () => {
  const bad = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', 'http://example.org', '/relative', '//example.org', 'https:example.org', 'data:text/html,x', 'ftp://example.org', 'https://user:pw@example.org', 'https://exa mple.org', ' https://example.org', 'https://example.org/\u0000', ''];
  bad.forEach((href) => {
    assert.equal(isAllowedLinkHref(href), false, href);
    refused(doc(paragraph(text('x', link(href)))), /link href/);
  });
  ['https://example.org', 'HTTPS://EXAMPLE.ORG/x', 'mailto:a@example.org', 'tel:+573001234567'].forEach((href) => assert.ok(isAllowedLinkHref(href), href));
  refused(doc(paragraph(text('x', link('https://example.org', { target: '_blank' })))), /link attributes/);
  refused(doc(paragraph(text('x', link('https://example.org', { class: 'big' })))), /link attributes/);
});

test('an image is an https: address, never inline data', () => {
  ['data:image/png;base64,AAAA', 'http://example.org/a.jpg', '/a.jpg', '//example.org/a.jpg', 'javascript:alert(1)', 'https://u:p@example.org/a.jpg'].forEach((src) => {
    assert.equal(isAllowedImageSrc(src), false, src);
    refused(doc(image({ src })), /image src/);
  });
  refused(doc(image({ src: 'https://example.org/a.jpg', width: -1 })), /image attributes/);
  refused(doc(image({ src: 'https://example.org/a.jpg', width: 1.5 })), /image attributes/);
});

test('an image of the media module is its id with alt and size and no address; an id beside an address, or a bad id, is refused', () => {
  const mediaId = '018f3c2a-7b1e-7000-8abc-0123456789ab';
  const stored = doc(image({ mediaId, alt: 'A river at dawn', width: 1600, height: 900 }));
  assert.deepEqual(parseRichText(stored), { ok: true, doc: stored });
  refused(doc(image({ mediaId, src: 'https://example.org/a.jpg', alt: 'x', width: 10, height: 10 })), /image media id/);
  refused(doc(image({ mediaId: 'not-a-uuid', alt: 'x' })), /image media id/);
  refused(doc(image({ mediaId: '../../etc/passwd' })), /image media id/);
  refused(doc(image({ mediaId, alt: 'x', width: -1 })), /image attributes/);
  refused(doc(image({ mediaId, alt: 'x', onerror: 'alert(1)' })), /unknown attribute on node "image"/);
});

test('a heading is a section of the page, never a second title', () => {
  refused(doc({ type: 'heading', attrs: { level: 1 }, content: [text('Title')] }), /heading level 1/);
  refused(doc({ type: 'heading', attrs: { level: 4 }, content: [text('Title')] }), /heading level 4/);
  assert.ok(parseRichText(doc({ type: 'heading', attrs: { level: 3 }, content: [text('Title')] })).ok);
});

test('a node in the wrong place, or a document that is not one, is refused', () => {
  refused(doc({ type: 'listItem', content: [paragraph(text('x'))] }));
  refused(doc(text('loose text')));
  refused({ type: 'paragraph', content: [text('x')] }, /doc is the root/);
  refused(doc(doc(paragraph(text('x')))), /doc is the root/);
  refused(doc(), /./);
  refused(null);
  refused('{"type":"doc"}');
  refused([]);
});

test('marks sit on text, and text is never empty', () => {
  refused(doc({ ...paragraph(text('x')), marks: [{ type: 'bold' }] }), /marks outside a text node/);
  refused(doc(paragraph({ type: 'text', text: '' })), /malformed text/);
});

test('a document that is too deep or too large is refused before ProseMirror sees it', () => {
  const nested = (levels) => (levels === 0 ? paragraph(text('x')) : { type: 'blockquote', content: [nested(levels - 1)] });
  refused(doc(nested(30)), /too deep/);
  refused(doc(...Array.from({ length: 21_000 }, () => paragraph(text('x')))), /too many nodes/);
});
