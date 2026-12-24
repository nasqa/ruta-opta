import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');
const load = createRequire(join(blog, 'package.json'));
const { getSchema } = load('@tiptap/core');
// The same copy the module under test imports: a selection of the other one (CommonJS) is not an instance of its classes
const { EditorState, NodeSelection, TextSelection } = await import('@tiptap/pm/state');
const { richTextExtensions } = await import(join(blog, 'src/shared/rich-text/extensions.ts'));
const { parseRichText } = await import(join(blog, 'src/shared/rich-text/validate.ts'));
const { blockAt, blocksOf, deleteBlocks, duplicateBlocks, edgesAt, moveBlocks, moveBlocksTo, whatIs } = await import(join(blog, 'src/modules/editor/block-actions.ts'));
const { inTable, tableNow } = await import(join(blog, 'src/modules/editor/table-actions.ts'));
const { matchItems, slashQuery } = await import(join(blog, 'src/modules/editor/slash.ts'));

const { findPlugin, findWords, foundIn, matchesOf, replaceAll, replaceCurrent, stepTo } = await import(join(blog, 'src/modules/editor/find.ts'));
const { minutesFor, wordsBetween } = await import(join(blog, 'src/modules/editor/text-count.ts'));

const schema = getSchema(richTextExtensions);
const text = (words) => ({ type: 'text', text: words });
const p = (words) => (words ? { type: 'paragraph', content: [text(words)] } : { type: 'paragraph' });
const li = (...content) => ({ type: 'listItem', content });
const ul = (...content) => ({ type: 'bulletList', content });
const photo = { type: 'image', attrs: { mediaId: '018f3c2a-7b1e-7000-8abc-0123456789ab', alt: 'Un camino' } };

// The caret in the middle of the words, and what the document says as a list of its blocks
const stateAt = (blocks, words) => {
  const doc = schema.nodeFromJSON({ type: 'doc', content: blocks });
  let at = 1;
  doc.descendants((node, pos) => {
    if (words && node.isText && node.text === words) at = pos + 1;
  });

  return EditorState.create({ doc, selection: TextSelection.create(doc, at) });
};
const say = (node) => (node.isText ? node.text : node.type.name === 'image' ? '[foto]' : node.type.name === 'bulletList' ? `(${Array.from(node.children, say).join(', ')})` : Array.from(node.children, say).join(' '));
const blocks = (doc) => Array.from(doc.children, say);
const under = (state) => state.selection.$from.parent.textContent;
const stored = (doc) => assert.equal(parseRichText(doc.toJSON()).ok, true);

test('a paragraph goes up and down with the caret in it, stops at the edges, and never jumps the empty last line', () => {
  let state = stateAt([p('uno'), p('dos'), p('tres'), p()], 'dos');
  state = state.apply(moveBlocks(state, blocksOf(state.selection), 'down'));
  assert.deepEqual(blocks(state.doc), ['uno', 'tres', 'dos', '']);
  assert.equal(under(state), 'dos');
  assert.equal(moveBlocks(state, blocksOf(state.selection), 'down'), null);
  state = state.apply(moveBlocks(state, blocksOf(state.selection), 'up'));
  state = state.apply(moveBlocks(state, blocksOf(state.selection), 'up'));
  assert.deepEqual(blocks(state.doc), ['dos', 'uno', 'tres', '']);
  assert.equal(moveBlocks(state, blocksOf(state.selection), 'up'), null);
  assert.equal(state.selection.$from.parentOffset, 1);
  stored(state.doc);
});

test('inside a list the block is the item, with what hangs from it; a list of one is one block', () => {
  let state = stateAt([p('antes'), ul(li(p('uno'), ul(li(p('dentro')))), li(p('dos')))], 'uno');
  state = state.apply(moveBlocks(state, blocksOf(state.selection), 'down'));
  assert.deepEqual(blocks(state.doc), ['antes', '(dos, uno (dentro))']);
  let single = stateAt([p('antes'), ul(li(p('solo')))], 'solo');
  single = single.apply(moveBlocks(single, blocksOf(single.selection), 'up'));
  assert.deepEqual(blocks(single.doc), ['(solo)', 'antes']);
  stored(state.doc);
});

test('several blocks selected move, copy and go together', () => {
  const doc = schema.nodeFromJSON({ type: 'doc', content: [p('uno'), p('dos'), p('tres'), p('cuatro')] });
  const state = EditorState.create({ doc, selection: TextSelection.create(doc, 7, 13) });
  const range = blocksOf(state.selection);
  assert.deepEqual(blocks(state.apply(moveBlocks(state, range, 'up')).doc), ['dos', 'tres', 'uno', 'cuatro']);
  assert.deepEqual(blocks(state.apply(duplicateBlocks(state, range)).doc), ['uno', 'dos', 'tres', 'dos', 'tres', 'cuatro']);
  assert.deepEqual(blocks(state.apply(deleteBlocks(state, range)).doc), ['uno', 'cuatro']);
});

test('a photo is a block: found by its place, moved whole, copied and selected again', () => {
  const start = stateAt([p('uno'), photo, p('dos')]);
  let state = start.apply(start.tr.setSelection(NodeSelection.create(start.doc, 5)));
  assert.equal(blockAt(state.doc, 5).start, 5);
  state = state.apply(moveBlocks(state, blocksOf(state.selection), 'up'));
  assert.deepEqual(blocks(state.doc), ['[foto]', 'uno', 'dos']);
  assert.equal(state.selection.node?.type.name, 'image');
  state = state.apply(duplicateBlocks(state, blocksOf(state.selection)));
  assert.deepEqual(blocks(state.doc), ['[foto]', '[foto]', 'uno', 'dos']);
  assert.equal(state.selection.from, 1);
});

test('deleting everything leaves a line to write on', () => {
  const state = stateAt([p('uno')], 'uno');
  assert.deepEqual(state.apply(deleteBlocks(state, blocksOf(state.selection))).doc.toJSON().content, [p()]);
});

test('let go over another block, it lands over or under it; an item goes between items, or takes its list with it out of there', () => {
  const state = stateAt([p('uno'), p('dos'), ul(li(p('a')), li(p('b')))], 'uno');
  const place = (words) => {
    let at = 0;
    state.doc.descendants((node, pos) => {
      if (node.isText && node.text === words) at = pos - 1;
    });

    return at;
  };
  const drop = (from, over, half) => {
    const range = blockAt(state.doc, place(from));
    const tr = moveBlocksTo(state, range, edgesAt(state.doc, place(over), range)[half]);
    if (tr) stored(tr.doc);

    return tr && blocks(tr.doc);
  };
  assert.deepEqual(drop('uno', 'dos', 'end'), ['dos', 'uno', '(a, b)']);
  assert.equal(drop('uno', 'dos', 'start'), null);
  assert.deepEqual(drop('uno', 'b', 'end'), ['dos', '(a, b)', 'uno']);
  assert.deepEqual(drop('b', 'a', 'start'), ['uno', 'dos', '(b, a)']);
  assert.deepEqual(drop('b', 'uno', 'start'), ['(b)', 'uno', 'dos', '(a)']);
});

test('"/" opens where a word can begin, in a paragraph, and nowhere else', () => {
  const ask = (words, kind = 'paragraph') => {
    const doc = schema.nodeFromJSON({ type: 'doc', content: [{ type: kind, ...(kind === 'heading' && { attrs: { level: 2 } }), content: [text(words)] }] });

    return slashQuery(EditorState.create({ doc, selection: TextSelection.create(doc, words.length + 1) }))?.query ?? null;
  };
  assert.equal(ask('/sub'), 'sub');
  assert.equal(ask('Una frase /fo'), 'fo');
  assert.equal(ask('y/o'), null);
  assert.equal(ask('/foto y'), null);
  assert.equal(ask('/sub', 'heading'), null);
  const items = ['h2', 'photo'];
  const names = { h2: 'Subtítulo', photo: 'Foto' };
  const words = { h2: 'título, encabezado', photo: 'imagen' };
  const find = (query) => matchItems(items, query, (item) => names[item], (item) => words[item]);
  assert.deepEqual([find('subti'), find('imagen'), find('zzz'), find('')], [['h2'], ['photo'], [], items]);
});

test('an item of a checklist moves and is copied with its tick, and one that leaves its list stays an item of a checklist', () => {
  const task = (checked, words) => ({ type: 'taskItem', attrs: { checked }, content: [p(words)] });
  const list = { type: 'taskList', content: [task(true, 'uno'), task(false, 'dos')] };
  const state = stateAt([p('antes'), list], 'uno');
  const ticks = (doc) => Array.from(doc.child(1).children, (item) => `${item.attrs.checked ? 'x' : '-'}${item.textContent}`);
  assert.deepEqual(ticks(moveBlocks(state, blocksOf(state.selection), 'down').doc), ['-dos', 'xuno']);
  assert.deepEqual(ticks(duplicateBlocks(state, blocksOf(state.selection)).doc), ['xuno', 'xuno', '-dos']);
  const out = moveBlocksTo(state, blocksOf(state.selection), 0).doc;
  assert.deepEqual([out.child(0).type.name, out.child(0).firstChild.attrs.checked], ['taskList', true]);
  stored(out);
});

test('the count agrees with the reader: 200 words a minute, never less than one, words joined across bold and apart across blocks', () => {
  const doc = (content) => schema.nodeFromJSON({ type: 'doc', content });
  const bold = { type: 'text', text: 'mos', marks: [{ type: 'bold' }] };
  assert.equal(wordsBetween(doc([{ type: 'paragraph', content: [text('camina'), bold, text(' juntos'), { type: 'hardBreak' }, text('siempre')] }, photo, ul(li(p('uno')), li(p('dos')))])), 5);
  assert.deepEqual([0, 200, 299, 300, 500].map(minutesFor), [1, 1, 1, 2, 3]);
});

test('find and replace: capitals do not matter and accents do, "$5.000" is just words, and the link and the bold stay', () => {
  const link = { type: 'link', attrs: { href: 'https://example.org' } };
  const doc = schema.nodeFromJSON({
    type: 'doc',
    content: [{ type: 'paragraph', content: [text('Un precio, '), { ...text('precio'), marks: [link] }, text(' y PRE'), { type: 'text', text: 'CIO', marks: [{ type: 'bold' }] }] }, photo, p('préció (precio.)')],
  });
  assert.equal(matchesOf(doc, 'precio').length, 4);
  assert.equal(matchesOf(doc, '(precio.)').length, 1);
  assert.equal(matchesOf(doc, '').length, 0);
  let state = EditorState.create({ doc, plugins: [findPlugin({ match: 'm', current: 'c' })] });
  state = state.apply(findWords(state, 'precio', 14));
  assert.equal(foundIn(state).at, 2, 'the first after the caret');
  state = state.apply(stepTo(state, 1)).apply(stepTo(state, 1));
  const changed = state.apply(replaceAll(state, '$5.000')).doc;
  assert.equal(changed.textBetween(0, changed.content.size, '|', '*'), 'Un $5.000, $5.000 y $5.000|*|préció ($5.000.)');
  assert.deepEqual(changed.firstChild.child(1).toJSON(), { ...text('$5.000'), marks: [{ type: 'link', attrs: changed.firstChild.child(1).marks[0].attrs }] });
  stored(changed);
  // One by one, never twice over what was just written
  let one = EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content: [p('guía y guía')] }), plugins: [findPlugin({ match: 'm', current: 'c' })] });
  one = one.apply(findWords(one, 'guía', 0));
  one = one.apply(replaceCurrent(one, 'guía nueva'));
  one = one.apply(replaceCurrent(one, 'guía nueva'));
  assert.deepEqual(blocks(one.doc), ['guía nueva y guía nueva']);
});

test('what a block is called, and what a table can lose', () => {
  const list = (type, item, ...words) => ({ type, content: words.map((each) => ({ type: item, content: [p(each)] })) });
  const cells = (...words) => ({ type: 'tableRow', content: words.map((each) => ({ type: 'tableCell', content: [p(each)] })) });
  const doc = schema.nodeFromJSON({
    type: 'doc',
    content: [p('suelto'), list('bulletList', 'listItem', 'punto', 'otro'), list('taskList', 'taskItem', 'tarea', 'segunda'), list('bulletList', 'listItem', 'sola'), { type: 'table', content: [cells('celda', 'vecina')] }, { type: 'table', content: [cells('alta'), cells('baja')] }, p('final')],
  });
  const placeOf = (words) => {
    let found = 0;
    doc.descendants((node, pos) => void (node.isText && node.text === words && (found = pos + 1)));
    return found;
  };
  const at = (from, to = from) => EditorState.create({ doc, selection: TextSelection.create(doc, placeOf(from), placeOf(to)) });
  const names = { suelto: 'paragraph', punto: 'item', tarea: 'task', sola: 'list', celda: 'table' };
  for (const [words, name] of Object.entries(names)) assert.equal(whatIs(blocksOf(at(words).selection)), name, words);
  assert.equal(whatIs(blocksOf(at('suelto', 'tarea').selection)), 'several');
  assert.deepEqual(tableNow(at('celda')), { deleteRow: false, deleteColumn: true });
  assert.deepEqual(tableNow(at('alta')), { deleteRow: true, deleteColumn: false });
  assert.equal(tableNow(at('suelto')), null);
  assert.equal(inTable(at('alta', 'final')), false, 'a selection that leaves the table is not in it');
});
