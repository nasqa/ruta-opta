import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

import es from '../apps/blog/messages/es.json' with { type: 'json' };

const list = join(import.meta.dirname, '../apps/blog/src/app/[locale]/(desk)/blog/desk/(list)/_components');
const { defaultView, hiddenIn, hideColumn, moveColumn, parseView, placeColumn, saysView, shiftColumn, showColumn, shownIn, sortBy, sorted, toggleColumn, withView } = await import(join(list, 'view.ts'));
const { columns, title } = await import(join(list, 'columns.ts'));
const { browserPlace, viewFrom, viewKey, viewText } = await import(join(list, 'view-store.ts'));

const item = (id, overrides = {}) => ({ id, title: id, status: 'draft', words: 0, changed: false, bylines: [], label: null, updatedAt: '2026-12-01T10:00:00Z', publishedAt: null, support: null, ...overrides });
const order = (items, sort, descending = false) => sorted(items, { sort, descending }, 'es').map(({ id }) => id);
const shown = shownIn;

test('the list as it comes writes nothing in the address, and any other view comes back from it as it was', () => {
  assert.equal(withView('', defaultView), '');
  const view = sortBy(moveColumn(toggleColumn(defaultView, 'support'), 'words', 0), 'words');
  const search = withView('?deshacer=1', view);
  assert.match(search, /deshacer=1/);
  assert.deepEqual(parseView(Object.fromEntries(new URLSearchParams(search))), view);
  assert.equal(withView(search, defaultView), '?deshacer=1');
});

test('an address with names the list does not know, or the same one twice, still shows every column once', () => {
  const view = parseView({ columnas: 'palabras,nada,palabras,-estado', orden: 'nada' });
  assert.deepEqual(shown(view), ['words']);
  assert.equal(new Set(view.columns.map(({ id }) => id)).size, defaultView.columns.length);
  assert.equal(view.sort, defaultView.sort);
  assert.deepEqual(parseView({ columnas: ['a', 'b'], orden: ['a', 'b'] }), defaultView);
});

test('a header sorts figures and dates from the most, words from the first letter, and the other way round when it is pressed again', () => {
  assert.equal(sortBy(defaultView, 'words').descending, true);
  assert.equal(sortBy(sortBy(defaultView, 'words'), 'words').descending, false);
  assert.equal(sortBy(defaultView, 'title').descending, false);
});

test('the list sorts by what each column says: accents and capitals do not count, and what waits for a review comes first', () => {
  assert.deepEqual(order([item('Zorro'), item('águila'), item('Árbol 10'), item('árbol 2')], 'title'), ['águila', 'árbol 2', 'Árbol 10', 'Zorro']);
  assert.deepEqual(order([item('a', { words: 90 }), item('b', { words: 1200 })], 'words', true), ['b', 'a']);
  assert.deepEqual(order([item('out', { status: 'published' }), item('draft'), item('waits', { status: 'in_review' }), item('changed', { status: 'published', changed: true })], 'status'), ['waits', 'draft', 'changed', 'out']);
});

test('a post without the figure is last both ways round, and two alike stay with the last one edited first', () => {
  const items = [item('none'), item('few', { support: 1 }), item('many', { support: 9 })];
  assert.deepEqual(order(items, 'support'), ['few', 'many', 'none']);
  assert.deepEqual(order(items, 'support', true), ['many', 'few', 'none']);
  assert.deepEqual(order([item('old'), item('new', { updatedAt: '2026-12-09T10:00:00Z' })], 'words', true), ['new', 'old']);
});

test('a column is one entry: it has a name on the screen, and the name it has in the address is the one saved links carry', () => {
  assert.deepEqual([title, ...columns].map(({ name }) => name), ['titulo', 'estado', 'palabras', 'lectura', 'editada', 'autoria', 'etiqueta', 'publicada', 'apoyos']);
  for (const { id, order } of [title, ...columns]) {
    assert.ok(es.Desk.look.columns[id], `${id} has no name in Desk.look.columns`);
    assert.ok(es.Desk.look[order].ascending && es.Desk.look[order].descending, `${id} is sorted in a way that has no words`);
  }
  // A link saved before the headers had their menus: the same columns, in the same order, sorted the same way
  const old = parseView({ columnas: 'estado,lectura,palabras,editada,-autoria,-etiqueta,-publicada,-apoyos', orden: '-palabras' });
  assert.deepEqual(shown(old), ['status', 'reading', 'words', 'updated']);
  assert.deepEqual([old.sort, old.descending], ['words', true]);
});

test('a header moves one place among the columns in sight, whatever is hidden between them, and stays where it is at either end', () => {
  const view = parseView({ columnas: 'estado,-etiqueta,palabras,-apoyos,editada' });
  assert.deepEqual(shown(shiftColumn(view, 'status', 1)), ['words', 'status', 'updated']);
  assert.deepEqual(shown(shiftColumn(view, 'updated', -1)), ['status', 'updated', 'words']);
  assert.equal(shiftColumn(view, 'status', -1), view);
  assert.equal(shiftColumn(view, 'updated', 1), view);
  assert.equal(shiftColumn(view, 'label', 1), view);
  // A drag leaves it before or after the header it is dropped on
  assert.deepEqual(shown(placeColumn(view, 'updated', { id: 'status', after: false })), ['updated', 'status', 'words']);
  assert.deepEqual(shown(placeColumn(view, 'status', { id: 'updated', after: true })), ['words', 'updated', 'status']);
  assert.equal(placeColumn(view, 'words', { id: 'words', after: true }), view);
});

test('a hidden column comes back as the last one in sight, and hiding the one the list is sorted by leaves the list as it comes', () => {
  const hidden = hideColumn(sortBy(defaultView, 'words'), 'words');
  assert.deepEqual(hiddenIn(hidden).includes('words'), true);
  assert.deepEqual([hidden.sort, hidden.descending], [defaultView.sort, defaultView.descending]);
  assert.equal(hideColumn(sortBy(defaultView, 'words'), 'author').sort, 'words');
  const back = showColumn(hidden, 'words');
  assert.deepEqual(shown(back), ['status', 'reading', 'updated', 'author', 'words']);
  assert.deepEqual(shown(showColumn(defaultView, 'support')), [...shown(defaultView), 'support']);
  const none = defaultView.columns.reduce((view, { id }) => hideColumn(view, id), defaultView);
  assert.deepEqual(shown(showColumn(none, 'label')), ['label']);
  assert.equal(new Set(back.columns.map(({ id }) => id)).size, defaultView.columns.length);
});

test('three hundred posts are sorted in a few milliseconds', () => {
  const many = Array.from({ length: 300 }, (_, index) => item(`Entrada número ${(index * 7919) % 300} con un título de largo corriente`, { words: (index * 131) % 4000, updatedAt: new Date(Date.UTC(2026, 0, 1 + (index % 300))).toISOString() }));
  const started = performance.now();
  for (const sort of ['title', 'words', 'updated', 'status']) sorted(many, { sort, descending: false }, 'es');
  assert.ok(performance.now() - started < 50, 'four sorts of 300 posts took over 50 ms');
});

test('what the browser keeps is the columns, their order, which are in sight and the sort, and nothing else; the list as it comes keeps nothing', () => {
  assert.equal(viewText(defaultView), null);
  const view = sortBy(moveColumn(toggleColumn(defaultView, 'support'), 'words', 0), 'words');
  const kept = JSON.parse(viewText(view));
  assert.deepEqual(Object.keys(kept).toSorted(), ['columns', 'descending', 'sort', 'v']);
  assert.equal(kept.v, 1);
  assert.deepEqual(kept.columns.map(([id]) => id).toSorted(), columns.map(({ id }) => id).toSorted());
  assert.ok(kept.columns.every((entry) => entry.length === 2 && typeof entry[1] === 'boolean'));
  assert.deepEqual(viewFrom(viewText(view)), view);
});

test('what was kept is read with care: a column the list no longer has is left out, a new one takes the place it comes with, and a broken text is nothing', () => {
  const text = (kept) => JSON.stringify({ v: 1, ...kept });
  // Kept before "reading" and "label" existed, with a column that is gone and one named twice
  const old = viewFrom(text({ columns: [['words', true], ['gone', true], ['status', false], ['words', false], ['updated', true], ['author', true], ['published', true], ['support', false]], sort: 'words', descending: false }));
  assert.deepEqual(old.columns.map(({ id }) => id), ['words', 'reading', 'status', 'updated', 'author', 'label', 'published', 'support']);
  assert.deepEqual(shown(old), ['words', 'reading', 'updated', 'author', 'published']);
  assert.equal(old.sort, 'words');
  // A sort the list does not know leaves it sorted as it comes, with the columns as they were kept
  const lost = viewFrom(text({ columns: [['support', true]], sort: 'gone', descending: false }));
  assert.deepEqual([lost.sort, lost.descending], [defaultView.sort, defaultView.descending]);
  assert.ok(shown(lost).includes('support'));
  assert.equal(lost.columns.length, defaultView.columns.length);
  // The title is not a column to place or hide, though the list can be sorted by it
  assert.ok(!viewFrom(text({ columns: [['title', false]], sort: 'title' })).columns.some(({ id }) => id === 'title'));
  assert.equal(viewFrom(text({ columns: [], sort: 'title' })).sort, 'title');
  for (const broken of [null, '', 'nada', '{', '[]', 'null', '7', '{"v":2,"columns":[]}', '{"v":1}', '{"v":1,"columns":"status"}', '{"columns":[]}']) assert.equal(viewFrom(broken), null, String(broken));
  assert.deepEqual(viewFrom(text({ columns: [7, null, {}, ['status'], [null, true]], sort: 5, descending: 'yes' })), { ...defaultView, columns: defaultView.columns.map((column) => (column.id === 'status' ? { ...column, shown: false } : column)) });
});

test('a browser that refuses its storage, or throws, remembers nothing and breaks nothing; the one key is written, and deleted for the list as it comes', (t) => {
  const refuses = () => {
    throw new Error('refused');
  };
  t.after(() => delete globalThis.window);
  globalThis.window = { get localStorage() { return refuses(); } };
  assert.equal(browserPlace.read(), null);
  assert.doesNotThrow(() => browserPlace.write('x'));
  globalThis.window = { localStorage: { getItem: refuses, setItem: refuses, removeItem: refuses } };
  assert.equal(browserPlace.read(), null);
  assert.doesNotThrow(() => browserPlace.write('x'));
  assert.doesNotThrow(() => browserPlace.write(null));
  const held = new Map();
  globalThis.window = { localStorage: { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => held.set(key, value), removeItem: (key) => held.delete(key) } };
  browserPlace.write(viewText(toggleColumn(defaultView, 'support')));
  assert.deepEqual([...held.keys()], [viewKey]);
  assert.ok(shown(viewFrom(browserPlace.read())).includes('support'));
  browserPlace.write(viewText(defaultView));
  assert.equal(held.size, 0);
});

test('the address wins when it says anything about the view, right or wrong', () => {
  assert.equal(saysView({}), false);
  assert.equal(saysView({ deshacer: '1' }), false);
  assert.equal(saysView({ orden: 'nada' }), true);
  assert.equal(saysView({ columnas: '' }), true);
});
