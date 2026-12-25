import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

import es from '../apps/blog/messages/es.json' with { type: 'json' };

const list = join(import.meta.dirname, '../apps/blog/src/app/[locale]/(desk)/blog/desk/(list)/_components');
const { cardFields, defaultView, hiddenIn, hideColumn, landing, moveColumn, parseView, placeAt, placeColumn, sameView, saysView, setSort, setWidth, shiftColumn, shownIn, sizes, sortBy, sorted, toggleColumn, widthFor, withView } = await import(join(list, 'view.ts'));
const { countOf, filters, pageOf, passes, silence, spotOf, startsOver, viewIn, withoutUndo, withSpot } = await import(join(list, 'spot.ts'));
const { sayer } = await import(join(list, 'dates.ts'));
const { columns, title } = await import(join(list, 'columns.ts'));
const { browserPlace, viewFrom, viewKey, viewText } = await import(join(list, 'view-store.ts'));

const item = (id, overrides = {}) => ({ id, title: id, status: 'draft', words: 0, changed: false, bylines: [], label: null, createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z', submittedAt: null, publishedAt: null, republishedAt: null, unpublishedAt: null, returned: false, support: null, ...overrides });
const order = (items, sort, descending = false) => sorted(items, { sort, descending }, 'es').map(({ id }) => id);
const shown = shownIn;
// The columns the list has always come with. The others wait until somebody asks for them
const usual = ['status', 'words', 'reading', 'updated', 'author', 'label', 'published', 'support'];

test('the list as it comes writes nothing in the address, and any other view comes back from it as it was', () => {
  assert.equal(withView('', defaultView), '');
  const view = { ...sortBy(moveColumn(toggleColumn(defaultView, 'support'), 'words', 0), 'words'), size: 50 };
  const search = withView('?deshacer=1', view);
  assert.match(search, /deshacer=1/);
  assert.match(search, /filas=50/);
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
  assert.deepEqual(order([item('out', { status: 'published' }), item('draft'), item('waits', { status: 'in_review' }), item('changed', { status: 'published', changed: true }), item('back', { returned: true }), item('down', { status: 'unpublished' })], 'status'), ['waits', 'back', 'draft', 'changed', 'out', 'down']);
});

test('a post without the figure is last both ways round, and two alike stay with the last one edited first', () => {
  const items = [item('none'), item('few', { support: 1 }), item('many', { support: 9 })];
  assert.deepEqual(order(items, 'support'), ['few', 'many', 'none']);
  assert.deepEqual(order(items, 'support', true), ['many', 'few', 'none']);
  assert.deepEqual(order([item('old'), item('new', { updatedAt: '2026-12-09T10:00:00Z' })], 'words', true), ['new', 'old']);
});

test('a column is one entry: it has a name on the screen, and the name it has in the address is the one saved links carry', () => {
  assert.deepEqual([title, ...columns].map(({ name }) => name), ['titulo', 'estado', 'palabras', 'lectura', 'editada', 'creada', 'enviada', 'autoria', 'etiqueta', 'publicada', 'republicada', 'despublicada', 'apoyos']);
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

test('a hidden column comes back to its place, and hiding the one the list is sorted by leaves the list as it comes', () => {
  const hidden = hideColumn(sortBy(defaultView, 'words'), 'words');
  assert.deepEqual(hiddenIn(hidden).includes('words'), true);
  assert.deepEqual([hidden.sort, hidden.descending, hidden.usualSort], [defaultView.sort, defaultView.descending, true]);
  assert.equal(hideColumn(sortBy(defaultView, 'words'), 'author').sort, 'words');
  const back = toggleColumn(hidden, 'words');
  assert.deepEqual(shown(back), usual);
  // Its place is the one it was left in, not the one it came with
  const elsewhere = moveColumn(defaultView, 'words', 0);
  assert.deepEqual(shown(toggleColumn(hideColumn(elsewhere, 'words'), 'words')), shown(elsewhere));
  assert.equal(new Set(back.columns.map(({ id }) => id)).size, defaultView.columns.length);
});

test('three hundred posts are sorted in a few milliseconds', () => {
  const many = Array.from({ length: 300 }, (_, index) => item(`Entrada número ${(index * 7919) % 300} con un título de largo corriente`, { words: (index * 131) % 4000, updatedAt: new Date(Date.UTC(2026, 0, 1 + (index % 300))).toISOString() }));
  const started = performance.now();
  for (const sort of ['title', 'words', 'updated', 'status']) sorted(many, { sort, descending: false }, 'es');
  assert.ok(performance.now() - started < 50, 'four sorts of 300 posts took over 50 ms');
});

test('what the browser keeps is the columns, their order, which are in sight, the sort and the rows of a page, and nothing else; the list as it comes keeps nothing', () => {
  assert.equal(viewText(defaultView), null);
  const view = sortBy(moveColumn(toggleColumn(defaultView, 'support'), 'words', 0), 'words');
  const kept = JSON.parse(viewText(view));
  assert.deepEqual(Object.keys(kept).toSorted(), ['columns', 'descending', 'size', 'sort', 'v']);
  assert.equal(kept.v, 2);
  assert.deepEqual(kept.columns.map(([id]) => id).toSorted(), columns.map(({ id }) => id).toSorted());
  assert.ok(kept.columns.every((entry) => entry.length === 2 && typeof entry[1] === 'boolean'));
  assert.deepEqual(viewFrom(viewText(view)), view);
});

test('what was kept is read with care: a column the list no longer has is left out, a new one takes the place it comes with, and a broken text is nothing', () => {
  const text = (kept) => JSON.stringify({ v: 1, ...kept });
  // Kept before "reading" and "label" existed, with a column that is gone and one named twice
  const old = viewFrom(text({ columns: [['words', true], ['gone', true], ['status', false], ['words', false], ['updated', true], ['author', true], ['published', true], ['support', false]], sort: 'words', descending: false }));
  assert.deepEqual(old.columns.map(({ id }) => id), ['words', 'reading', 'status', 'updated', 'created', 'submitted', 'author', 'label', 'published', 'republished', 'unpublished', 'support']);
  assert.deepEqual(shown(old), ['words', 'reading', 'updated', 'author', 'label', 'published']);
  assert.equal(old.sort, 'words');
  // A sort the list does not know leaves it sorted as it comes, with the columns as they were kept
  const lost = viewFrom(text({ columns: [['support', true]], sort: 'gone', descending: false }));
  assert.deepEqual([lost.sort, lost.descending], [defaultView.sort, defaultView.descending]);
  assert.ok(shown(lost).includes('support'));
  assert.equal(lost.columns.length, defaultView.columns.length);
  // The title is not a column to place or hide, though the list can be sorted by it
  assert.ok(!viewFrom(text({ columns: [['title', false]], sort: 'title' })).columns.some(({ id }) => id === 'title'));
  assert.equal(viewFrom(text({ columns: [], sort: 'title' })).sort, 'title');
  for (const broken of [null, '', 'nada', '{', '[]', 'null', '7', '{"v":3,"columns":[]}', '{"v":2,"columns":"status"}', '{"v":1}', '{"v":1,"columns":"status"}', '{"columns":[]}']) assert.equal(viewFrom(broken), null, String(broken));
  assert.deepEqual(viewFrom(text({ columns: [7, null, {}, ['status'], [null, true]], sort: 5, descending: 'yes' })), { ...defaultView, usual: false, columns: defaultView.columns.map((column) => (column.id === 'status' ? { ...column, shown: false } : column)) });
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
  assert.ok(!shown(viewFrom(browserPlace.read())).includes('support'));
  browserPlace.write(viewText(defaultView));
  assert.equal(held.size, 0);
});

test('the address wins when it says anything about the view, right or wrong', () => {
  assert.equal(saysView({}), false);
  assert.equal(saysView({ deshacer: '1' }), false);
  assert.equal(saysView({ orden: 'nada' }), true);
  assert.equal(saysView({ columnas: '' }), true);
});

test('the columns the list has always come with are in sight until somebody hides one, the others wait to be asked for, and a link or a view saved when some came hidden still says what it said', () => {
  assert.deepEqual(shown(defaultView), usual);
  assert.deepEqual(hiddenIn(defaultView), ['created', 'submitted', 'republished', 'unpublished']);
  const before = '{"v":1,"columns":[["status",true],["reading",true],["words",true],["updated",true],["author",false],["label",false],["published",false],["support",false]],"sort":"words","descending":true}';
  assert.deepEqual(shown(viewFrom(before)), ['status', 'reading', 'words', 'updated']);
  assert.deepEqual([viewFrom(before).sort, viewFrom(before).size], ['words', defaultView.size]);
  assert.deepEqual(shown(parseView({ columnas: 'estado,palabras,-apoyos' })), ['status', 'words']);
  assert.deepEqual(shown(parseView({ orden: 'titulo' })), shown(defaultView));
});

test('a dragged column passes another when its leading edge is over the middle of it, and before that it lands where it was', () => {
  const boxes = [192, 120, 120, 150].reduce((all, width) => [...all, { left: all.reduce((sum, box) => sum + box.width, 300), width }], []);
  // The case the owner saw: 80 px to the left, onto the right half of a wide neighbour, is still its own place
  assert.equal(landing(boxes, 1, -80), 1);
  assert.equal(landing(boxes, 1, -97), 0);
  assert.equal(landing(boxes, 1, 0), 1);
  assert.equal(landing(boxes, 1, 59), 1);
  assert.equal(landing(boxes, 1, 61), 2);
  assert.equal(landing(boxes, 1, 5000), 3);
  assert.equal(landing(boxes, 3, -5000), 0);
  const view = parseView({ columnas: 'estado,-etiqueta,palabras,-apoyos,editada' });
  assert.deepEqual(shown(placeAt(view, 'updated', 0)), ['updated', 'status', 'words']);
  assert.deepEqual(shown(placeAt(view, 'status', 1)), ['words', 'status', 'updated']);
  assert.deepEqual(shown(placeAt(view, 'status', 2)), ['words', 'updated', 'status']);
});

test('the rows of a page are one of the sizes offered, whatever an address or a browser says', () => {
  for (const size of sizes) assert.equal(parseView({ filas: String(size) }).size, size);
  for (const wrong of ['0', '-25', '26', '1e9', 'nada', '', ['25', '50']]) assert.equal(parseView({ filas: wrong }).size, defaultView.size);
  assert.equal(saysView({ filas: '50' }), true);
  assert.equal(viewFrom('{"v":1,"columns":[],"sort":"title","size":50}').size, 50);
  assert.equal(viewFrom('{"v":1,"columns":[],"sort":"title","size":7}').size, defaultView.size);
});

test('a page says which posts it shows and of how many, and one past the end is the last', () => {
  const posts = Array.from({ length: 132 }, (_, index) => index + 1);
  const seen = ({ from, to, total, page, pages }) => [from, to, total, page, pages];
  assert.deepEqual(seen(pageOf(posts, 1, 25)), [1, 25, 132, 1, 6]);
  assert.deepEqual(seen(pageOf(posts, 6, 25)), [126, 132, 132, 6, 6]);
  assert.deepEqual(pageOf(posts, 6, 25).rows, [126, 127, 128, 129, 130, 131, 132]);
  assert.deepEqual(seen(pageOf(posts, 99, 25)), [126, 132, 132, 6, 6]);
  assert.deepEqual(seen(pageOf(posts.slice(0, 25), 2, 25)), [1, 25, 25, 1, 1]);
  assert.deepEqual(seen(pageOf([], 3, 25)), [0, 0, 0, 1, 1]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].flatMap((page) => pageOf(posts, page, 25).rows), posts);
});

test('the filter and the page are in the address, a first page is not written, and what is wrong is the first page of everything', () => {
  assert.equal(withSpot('?orden=titulo', { filter: 'drafts', page: 3 }), '?orden=titulo&mostrar=borradores&pagina=3');
  assert.equal(withSpot('?orden=titulo&mostrar=borradores&pagina=3', { filter: 'all', page: 1 }), '?orden=titulo');
  assert.equal(withSpot('?columnas=estado,palabras', { filter: 'all', page: 2 }), '?columnas=estado,palabras&pagina=2');
  for (const filter of Object.keys(filters)) assert.deepEqual(spotOf(Object.fromEntries(new URLSearchParams(withSpot('', { filter, page: 2 })))), { filter, page: 2 });
  for (const pagina of ['0', '-1', '1.5', 'nada', '1e3', '', ['2', '3'], undefined]) assert.equal(spotOf({ pagina }).page, 1);
  assert.equal(spotOf({ mostrar: 'nada' }).filter, 'all');
});

test('another order or another size of page starts over; a column that moves or hides leaves the page where it is', () => {
  assert.equal(startsOver(defaultView, sortBy(defaultView, 'words')), true);
  assert.equal(startsOver(defaultView, { ...defaultView, descending: false }), true);
  assert.equal(startsOver(defaultView, { ...defaultView, size: 50 }), true);
  assert.equal(startsOver(defaultView, moveColumn(defaultView, 'words', 0)), false);
  assert.equal(startsOver(defaultView, hideColumn(defaultView, 'words')), false);
});

test('a date is said in relative words while it is recent, then by its day, and with its year only when it is another one, in Bogota whatever the clock of the machine', (t) => {
  const zone = 'America/Bogota';
  const say = (now, at) => sayer(new Date(now), zone)(new Date(at));
  const noon = '2026-12-24T12:00:00-05:00';
  assert.deepEqual(say(noon, '2026-12-24T11:59:40-05:00'), { unit: 'second', ago: 0 });
  assert.deepEqual(say(noon, '2026-12-24T11:55:00-05:00'), { unit: 'minute', ago: 5 });
  assert.deepEqual(say(noon, '2026-12-24T08:30:00-05:00'), { unit: 'hour', ago: 3 });
  assert.deepEqual(say(noon, '2026-12-23T00:05:00-05:00'), { unit: 'day', ago: 1 });
  assert.deepEqual(say(noon, '2026-12-22T23:59:00-05:00'), { year: false });
  assert.deepEqual(say(noon, '2026-01-01T00:00:00-05:00'), { year: false });
  assert.deepEqual(say(noon, '2025-12-31T23:59:00-05:00'), { year: true });
  // When a post was published is a day, however near
  assert.deepEqual(sayer(new Date(noon), zone)(new Date('2026-12-24T11:59:40-05:00'), true), { year: false });
  // Twenty minutes ago is that, though midnight went by
  assert.deepEqual(say('2026-12-24T00:10:00-05:00', '2026-12-23T23:50:00-05:00'), { unit: 'minute', ago: 20 });
  // A clock that is a little behind the server's
  assert.deepEqual(say(noon, '2026-12-24T12:00:30-05:00'), { unit: 'second', ago: 0 });
  // 31 December, 21:00 in Bogota, is already the next year in UTC and in most of the world
  const eve = '2026-12-31T21:00:00-05:00';
  const before = process.env.TZ;
  t.after(() => (before === undefined ? delete process.env.TZ : (process.env.TZ = before)));
  for (const machine of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles', 'America/Bogota']) {
    process.env.TZ = machine;
    assert.deepEqual(say(eve, '2026-03-05T10:00:00-05:00'), { year: false }, machine);
    assert.deepEqual(say(eve, '2026-12-31T18:00:00-05:00'), { unit: 'hour', ago: 3 }, machine);
    assert.deepEqual(say('2027-01-01T00:30:00-05:00', eve), { unit: 'day', ago: 1 }, machine);
    assert.deepEqual(say('2027-01-02T09:00:00-05:00', eve), { year: true }, machine);
  }
});

test('columns nobody chose are not kept nor written, whatever else is, so the list goes on coming with all of them', () => {
  const view = { ...sortBy(defaultView, 'words'), size: 50 };
  assert.deepEqual(JSON.parse(viewText(view)), { v: 2, sort: 'words', descending: true, size: 50 });
  assert.deepEqual(viewFrom(viewText(view)), view);
  assert.doesNotMatch(withView('', view), /columnas/);
  // Moved there and back, they are chosen: the same list, that says so until the view is put back as it comes
  const chosen = shiftColumn(shiftColumn(defaultView, 'words', 1), 'words', -1);
  assert.deepEqual(shown(chosen), shown(defaultView));
  assert.match(withView('', chosen), /columnas=/);
  assert.deepEqual(viewFrom(viewText(chosen)), chosen);
  // The first version kept them always. As the list came then, they were nobody's choice; any other way, they were
  const first = (...columns) => viewFrom(JSON.stringify({ v: 1, columns, sort: 'title', descending: false }));
  const came = [['status', true], ['words', true], ['reading', true], ['updated', true], ['author', true], ['label', false], ['published', false], ['support', false]];
  assert.deepEqual(first(...came), { ...defaultView, usualSort: false, sort: 'title', descending: false });
  assert.deepEqual(shown(first(came[1], came[0], ...came.slice(2))), ['words', 'status', 'reading', 'updated', 'author']);
  assert.deepEqual(shown(viewFrom(JSON.stringify({ v: 2, columns: came, sort: 'title' }))), ['status', 'words', 'reading', 'updated', 'author']);
});

test('a phone\'s card starts without the extra fields, and shows all of them to whoever asks for them', () => {
  assert.deepEqual(shown(cardFields(defaultView)), ['status', 'words', 'reading', 'updated', 'author']);
  const all = ['label', 'published', 'support'].reduce((view, id) => toggleColumn(cardFields(view), id), defaultView);
  assert.deepEqual(shown(cardFields(all)), usual);
  // Its one date is the one the list is sorted by, when that is a date in the list
  assert.deepEqual(shown(cardFields(sortBy(defaultView, 'published'))), ['status', 'words', 'reading', 'author', 'published']);
  assert.deepEqual(shown(cardFields(sortBy(defaultView, 'words'))), ['status', 'words', 'reading', 'updated', 'author']);
  assert.deepEqual(shown(cardFields(viewIn(defaultView, 'review'))), ['status', 'words', 'reading', 'submitted', 'author']);
});

test('a width set by hand is kept in the browser, only for that column and only if it can be one, and never in the address', () => {
  const wide = setWidth(setWidth(defaultView, 'author', 240.4), 'title', 500);
  assert.deepEqual(wide.widths, { author: 240, title: 500 });
  assert.equal(wide.usual, true, 'a width chooses no columns');
  assert.equal(withView('', wide), '');
  assert.deepEqual(JSON.parse(viewText(wide)), { v: 2, size: 25, widths: { author: 240, title: 500 } });
  assert.deepEqual(viewFrom(viewText(wide)), wide);
  assert.ok(!sameView(wide, defaultView) && sameView(wide, setWidth(setWidth(defaultView, 'title', 500), 'author', 240)));
  // Given back, the list is as it comes and nothing is kept
  assert.equal(viewText(setWidth(setWidth(wide, 'author', null), 'title', null)), null);
  const read = (widths) => viewFrom(JSON.stringify({ v: 2, sort: 'updated', descending: true, size: 25, widths })).widths;
  assert.deepEqual(read({ author: 200, words: '200', label: -5, status: 1e9, reading: null, color: 200, constructor: 200 }), { author: 200 });
  for (const broken of [null, 'x', 7, undefined]) assert.deepEqual(read(broken), {});
  assert.deepEqual(read([200, 300]), {});
});

test('a column grows up to half the list and never jumps: one that is wider already stays as it is, and shrinks from there', () => {
  assert.equal(widthFor({ own: 200, by: 24, least: 0, cap: 690 }), 224);
  assert.equal(widthFor({ own: 200, by: 900, least: 0, cap: 690 }), 690);
  assert.equal(widthFor({ own: 900, by: 3, least: 900, cap: 690 }), 900, 'a title alone in the window');
  assert.equal(widthFor({ own: 900, by: 3, least: 0, cap: 690 }), 900, 'a width kept from a larger window');
  assert.equal(widthFor({ own: 900, by: -24, least: 0, cap: 690 }), 876);
  assert.equal(widthFor({ own: 900, by: -24, least: 900, cap: 690 }), 900, 'the title is never under what the others leave');
  assert.equal(widthFor({ own: 20, by: -400, least: 0, cap: 690 }), 1);
});

test('a list with no rows says why: there is nothing, nothing matches, or what there is was not brought', () => {
  const beyond = [{ status: 'in_review', count: 2 }];
  assert.equal(silence({ loaded: 0, beyond: [], filter: 'all', searched: false }), 'empty');
  assert.equal(silence({ loaded: 9, beyond: [], filter: 'review', searched: false }), 'nothing');
  assert.equal(silence({ loaded: 9, beyond, filter: 'review', searched: false }), 'notHere');
  assert.equal(silence({ loaded: 0, beyond, filter: 'all', searched: false }), 'notHere', 'everything that came was deleted');
  assert.equal(silence({ loaded: 9, beyond, filter: 'all', searched: true }), 'notSearched');
  assert.equal(silence({ loaded: 9, beyond, filter: 'published', searched: true }), 'nothing', 'all the published ones are here');
});

test('what brings a post back leaves the address as it was, but for the offer to undo', () => {
  assert.equal(withoutUndo('?mostrar=borradores&pagina=2&columnas=autoria,estado&deshacer=x'), '?mostrar=borradores&pagina=2&columnas=autoria,estado');
  assert.equal(withoutUndo('?deshacer=x'), '');
  assert.equal(withoutUndo(''), '');
});

test('what the list did not bring is counted by the filter it would be under', () => {
  const beyond = [{ status: 'draft', count: 3 }, { status: 'unpublished', count: 2 }, { status: 'published', count: 10 }];
  assert.deepEqual(['all', 'drafts', 'review', 'published', 'unpublished'].map((filter) => countOf(beyond, filter)), [15, 3, 0, 10, 2]);
});

test('a filter shows the date it is about and is ordered by it, until somebody chooses otherwise', () => {
  const as = (view, filter) => {
    const { sort, descending } = viewIn(view, filter);

    return [sort, descending];
  };
  assert.deepEqual(viewIn(defaultView, 'all'), defaultView);
  assert.deepEqual(viewIn(defaultView, 'drafts'), defaultView);
  assert.deepEqual(as(defaultView, 'review'), ['submitted', false], 'who has waited longest is first');
  assert.deepEqual(as(defaultView, 'published'), ['published', true]);
  assert.deepEqual(as(defaultView, 'unpublished'), ['unpublished', true]);
  assert.deepEqual(shown(viewIn(defaultView, 'published')), usual);
  for (const [filter, id] of [['review', 'submitted'], ['unpublished', 'unpublished']]) assert.ok(shown(viewIn(defaultView, filter)).includes(id), filter);
  // Nothing of that is somebody's choice: neither the address nor the browser says it, and another filter does not inherit it
  for (const filter of Object.keys(filters)) {
    const view = viewIn(defaultView, filter);
    assert.equal(withView('', view), '', filter);
    assert.equal(viewText(view), null, filter);
    assert.deepEqual(viewIn(view, 'all'), defaultView, filter);
    assert.ok(sameView(view, defaultView), filter);
  }
  // A width or a size chooses neither the columns nor the order
  const wide = setWidth({ ...viewIn(defaultView, 'review'), size: 50 }, 'author', 240);
  assert.deepEqual(viewFrom(viewText(wide)), viewIn(wide, 'all'));
  assert.deepEqual(as(viewFrom(viewText(wide)), 'review'), ['submitted', false]);
});

test('what a person chose is so in every filter, the order the list comes with too', () => {
  for (const chosen of [sortBy(defaultView, 'words'), setSort(viewIn(defaultView, 'review'), 'updated', true)]) {
    for (const filter of Object.keys(filters)) {
      const { sort, descending } = viewIn(chosen, filter);
      assert.deepEqual([sort, descending], [chosen.sort, chosen.descending], filter);
    }
    // And after a reload, and in the next visit
    assert.deepEqual(viewIn(parseView(Object.fromEntries(new URLSearchParams(withView('', chosen)))), 'review'), viewIn(chosen, 'review'));
    assert.deepEqual(viewIn(viewFrom(viewText(chosen)), 'review'), viewIn(chosen, 'review'));
  }
  assert.equal(withView('', setSort(defaultView, 'updated', true)), '?orden=-editada');
  // Columns hidden in one filter are the person's columns in all of them, and its order stays while its date is in sight
  const less = hideColumn(viewIn(defaultView, 'review'), 'label');
  assert.deepEqual([less.usual, less.usualSort], [false, true]);
  assert.deepEqual(shown(viewIn(less, 'published')), shown(less));
  assert.equal(viewIn(less, 'review').sort, 'submitted');
  assert.doesNotMatch(withView('', less), /orden/);
  // Without it, nothing in the headers would say what the list is sorted by
  assert.equal(viewIn(hideColumn(viewIn(defaultView, 'review'), 'submitted'), 'review').sort, 'updated');
});

test('in review, the first one sent stays first, whatever its writer goes on changing', () => {
  const a = item('A', { status: 'in_review', submittedAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' });
  const b = item('B', { status: 'in_review', submittedAt: '2026-12-02T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z' });
  const inReview = (...items) => sorted(items, viewIn(defaultView, 'review'), 'es').map(({ id }) => id);
  assert.deepEqual(inReview(b, a), ['A', 'B']);
  assert.deepEqual(inReview({ ...a, updatedAt: '2026-12-03T10:00:00Z' }, b), ['A', 'B']);
});

test('what was taken down is a filter of its own, and leaves the drafts', () => {
  const filtersOf = (status) => Object.keys(filters).filter((filter) => passes({ status }, filter));
  assert.deepEqual(filtersOf('unpublished'), ['all', 'unpublished']);
  assert.deepEqual(filtersOf('draft'), ['all', 'drafts']);
  assert.equal(spotOf({ mostrar: 'despublicadas' }).filter, 'unpublished');
});

test('a date that should be there and was not written down is said to be unknown, and no other date stands in for it', () => {
  const cell = (id, overrides) => columns.find((column) => column.id === id).cell(item('x', overrides));
  const value = (id, overrides) => columns.find((column) => column.id === id).value(item('x', overrides));
  for (const [id, status] of [['submitted', 'in_review'], ['published', 'published'], ['republished', 'published'], ['unpublished', 'unpublished']]) {
    assert.equal(cell(id, { status }).kind, 'unknown', id);
    assert.equal(value(id, { status }), null, id);
    assert.equal(cell(id, {}), null, `a draft has no ${id}`);
  }
  assert.equal(cell('created', {}).at, '2026-11-01T10:00:00Z');
  assert.equal(cell('submitted', { submittedAt: '2026-11-02T10:00:00Z' }).at, '2026-11-02T10:00:00Z');
  assert.ok(es.Desk.unknownDate);
});
