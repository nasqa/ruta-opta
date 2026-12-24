import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const { defaultView, moveColumn, parseView, sortBy, sorted, toggleColumn, withView } = await import(join(import.meta.dirname, '../apps/blog/src/app/[locale]/(desk)/blog/desk/(list)/_components/view.ts'));

const item = (id, overrides = {}) => ({ id, title: id, status: 'draft', words: 0, changed: false, bylines: [], label: null, updatedAt: '2026-12-01T10:00:00Z', publishedAt: null, support: null, ...overrides });
const order = (items, sort, descending = false) => sorted(items, { sort, descending }, 'es').map(({ id }) => id);
const shown = ({ columns }) => columns.filter((column) => column.shown).map(({ id }) => id);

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
