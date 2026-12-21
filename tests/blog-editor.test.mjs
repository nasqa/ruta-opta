import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');
const sharp = createRequire(join(blog, 'package.json'))('sharp');
const editor = (file) => import(join(blog, 'src/modules/editor', file));

const { chooseSlug } = await editor('slug-choice.ts');
const { checkTaxonomy } = await editor('taxonomy.ts');
const { missingFor } = await editor('readiness.ts');
const { mediaIdsOf, normalizeImages, plainBody, strayImages, textOf } = await editor('body-images.ts');
const { revisionColumns } = await editor('revision-columns.ts');
const { bodyPicture, coverPicture } = await import(join(blog, 'src/modules/reader/cover.ts'));

const none = new Set();

test('a first slug is the title without accents, symbols or capitals', () => {
  assert.equal(chooseSlug('Niñez y territorio: rutas de paz en el Quindío', 'p', none), 'ninez-y-territorio-rutas-de-paz-en-el-quindio');
  assert.equal(chooseSlug('  ¡Hola, mundo!  ', 'p', none), 'hola-mundo');
});

test('a taken slug gets the next number, a reserved one is never used, and a title with no letters falls back to a word', () => {
  assert.equal(chooseSlug('Cuenta', 'p', none), 'cuenta-2');
  assert.equal(chooseSlug('Escritorio', 'p', none), 'escritorio-2');
  assert.equal(chooseSlug('Mi historia', 'p', new Set(['mi-historia', 'mi-historia-2'])), 'mi-historia-3');
  assert.equal(chooseSlug('???', 'p', none), 'entrada');
  assert.equal(chooseSlug('???', 'p', new Set(['entrada'])), 'entrada-2');
});

test('twenty namesakes end in the post id, which is unique', () => {
  const taken = new Set(['hola', ...Array.from({ length: 19 }, (_, index) => `hola-${index + 2}`)]);
  const slug = chooseSlug('Hola', '018f3c2a-7b1e-7000-8abc-0123456789ab', taken);
  assert.equal(slug, 'hola-456789ab');
  assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

const facts = { topicIds: new Set(['t1', 't2']), territoryIds: new Set(['r1']), authorIds: new Set(['a1', 'a2']) };
const contributor = { role: 'contributor', authorId: 'a1' };
const editorActor = { role: 'editor', authorId: null };

test('a draft keeps to active authors and terms, with the primary topic among them and no repeats', () => {
  const ok = checkTaxonomy({ authorIds: ['a1', 'a1', 'a2'], termIds: ['r1', 'r1'], primaryTopicId: 't1' }, facts, contributor);
  assert.deepEqual(ok, { ok: true, taxonomy: { authorIds: ['a1', 'a2'], termIds: ['r1', 't1'], primaryTopicId: 't1' } });
  assert.deepEqual(checkTaxonomy({ authorIds: ['a1', 'zz'], termIds: [], primaryTopicId: null }, facts, contributor), { ok: false, problem: 'authors' });
  assert.deepEqual(checkTaxonomy({ authorIds: ['a1'], termIds: ['zz'], primaryTopicId: null }, facts, contributor), { ok: false, problem: 'terms' });
  assert.deepEqual(checkTaxonomy({ authorIds: ['a1'], termIds: [], primaryTopicId: 'r1' }, facts, contributor), { ok: false, problem: 'primary' });
  assert.deepEqual(checkTaxonomy({ authorIds: ['a1'], termIds: Array.from({ length: 13 }, (_, index) => `x${index}`), primaryTopicId: null }, facts, contributor), { ok: false, problem: 'terms' });
});

test('a contributor cannot sign a post without their own byline, an editor can sign it as anyone', () => {
  assert.deepEqual(checkTaxonomy({ authorIds: ['a2'], termIds: [], primaryTopicId: null }, facts, contributor), { ok: false, problem: 'byline' });
  assert.equal(checkTaxonomy({ authorIds: ['a2'], termIds: [], primaryTopicId: null }, facts, editorActor).ok, true);
  assert.equal(checkTaxonomy({ authorIds: [], termIds: [], primaryTopicId: null }, facts, editorActor).ok, true);
});

const paragraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...content) => ({ type: 'doc', content });
const longText = 'Una historia contada con calma, desde el territorio y con las voces de quienes la viven cada día.';
const ready = { title: 'Rutas de paz', summary: 'Cómo una vereda tejió su ruta de regreso a la escuela.', body: doc(paragraph(longText)), taxonomy: { authorIds: ['a1'], termIds: ['t1'], primaryTopicId: 't1' } };

test('a post is ready with a title, a summary, enough body, a primary topic and a byline; territory is optional', () => {
  assert.deepEqual(missingFor(ready), []);
  assert.deepEqual(missingFor({ ...ready, title: ' ab ', summary: 'corto', body: doc(paragraph('hola')), taxonomy: { authorIds: [], termIds: [], primaryTopicId: null } }), ['title', 'summary', 'body', 'topic', 'authors']);
});

test('body images are references: the stored node is the media id with the asset facts, whatever the client sent', () => {
  const body = doc(paragraph('antes'), { type: 'image', attrs: { mediaId: 'm1', src: 'http://evil.example/x.png', alt: 'lo que sea', width: 1, height: 1, title: 'x' } }, paragraph('después'));
  assert.deepEqual(mediaIdsOf(body), ['m1']);
  assert.equal(strayImages(body), 0);
  const stored = normalizeImages(body, new Map([['m1', { alt: 'Un río al amanecer', width: 1600, height: 900 }]]));
  assert.deepEqual(stored.content[1], { type: 'image', attrs: { mediaId: 'm1', alt: 'Un río al amanecer', width: 1600, height: 900 } });
  assert.deepEqual(stored.content[0], body.content[0]);
  assert.equal(strayImages(doc({ type: 'image', attrs: { src: 'https://x.example/a.png' } })), 1);
  assert.throws(() => normalizeImages(body, new Map()), /without a known asset/);
  assert.equal(textOf(body).includes('antes'), true);
});

// What the share card may draw: read the cmap of both static fonts and prove the safe set is a subset of what each has
const cmapOf = (path) => {
  const woff = readFileSync(path);
  const tables = new Map(Array.from({ length: woff.readUInt16BE(12) }, (_, index) => {
    const at = 44 + index * 20;
    const [offset, compressed, original] = [woff.readUInt32BE(at + 4), woff.readUInt32BE(at + 8), woff.readUInt32BE(at + 12)];
    const raw = woff.subarray(offset, offset + compressed);
    return [woff.toString('latin1', at, at + 4), compressed === original ? raw : inflateSync(raw)];
  }));
  const cmap = tables.get('cmap');
  const covered = new Set();
  for (let index = 0; index < cmap.readUInt16BE(2); index++) {
    const start = cmap.readUInt32BE(4 + index * 8 + 4);
    const format = cmap.readUInt16BE(start);
    if (format === 4) {
      const segments = cmap.readUInt16BE(start + 6) / 2;
      const ends = start + 14;
      const starts = ends + segments * 2 + 2;
      for (let segment = 0; segment < segments; segment++) {
        for (let code = cmap.readUInt16BE(starts + segment * 2); code <= cmap.readUInt16BE(ends + segment * 2); code++) if (code !== 0xffff) covered.add(code);
      }
    } else if (format === 12) {
      for (let group = 0; group < cmap.readUInt32BE(start + 12); group++) {
        const at = start + 16 + group * 12;
        for (let code = cmap.readUInt32BE(at); code <= cmap.readUInt32BE(at + 4); code++) covered.add(code);
      }
    }
  }
  return covered;
};

process.chdir(blog);
const { ogSafeText, previewDataUrl, renderOgCard } = await editor('og-card.ts');

test('the share card only draws characters both of its fonts have', () => {
  const display = cmapOf(join(blog, 'assets/og/opta-display-bold.woff'));
  const text = cmapOf(join(blog, 'assets/og/inter-semibold-opsz28.woff'));
  const alphabet = [...Array(0x7e - 0x20 + 1).keys()].map((index) => 0x20 + index).concat([...Array(0xff - 0xa1 + 1).keys()].map((index) => 0xa1 + index).filter((code) => code !== 0xad), [0x2018, 0x2019, 0x201c, 0x201d, 0x2013, 0x2014, 0x2026, 0x2022, 0x20ac, 0x2122]);
  const missing = alphabet.filter((code) => !display.has(code) || !text.has(code));
  assert.deepEqual(missing.map((code) => code.toString(16)), []);
});

test('text for the card is cut to that coverage, with whitespace tidied', () => {
  assert.equal(ogSafeText('Niñez y paz: “cómo” se teje 🌎 – 日本語\n\n  hoy'), 'Niñez y paz: “cómo” se teje – hoy');
  assert.equal(ogSafeText('🌎🌎'), '');
  assert.equal(ogSafeText('so\u00adft'), 'soft', 'a soft hyphen is not in either font');
});

const noise = (width, height, sigma) => sharp({ create: { width, height, channels: 3, noise: { type: 'gaussian', mean: 128, sigma } } }).jpeg({ quality: 95 }).toBuffer();

test('a share card is a 1200x630 baseline JPEG under 560 KB with a key that holds its own hash', async () => {
  const input = { postId: 'p1', title: 'Niñez y territorio: cómo el Quindío teje rutas de paz', byline: 'Por Ana Muñoz y Jorge Peña', brand: 'Ruta Opta', art: await noise(1600, 900, 70) };
  const card = await renderOgCard(input);
  const meta = await sharp(card.jpeg).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.isProgressive], ['jpeg', 1200, 630, false]);
  assert.ok(card.jpeg.length <= 560_000, `${card.jpeg.length} bytes`);
  assert.match(card.key, /^og\/p1\/[0-9a-f]{16}\.jpg$/);
  assert.equal(card.cacheControl, 'public, max-age=31536000, immutable');
  assert.equal((await renderOgCard({ ...input, title: 'Otro título' })).key === card.key, false);
  assert.match(await previewDataUrl(card), /^data:image\/jpeg;base64,/);
});

test('a card with no art, a broken art file, or a title that cannot be drawn is still a card', async () => {
  const base = { postId: 'p2', byline: '', brand: 'Ruta Opta' };
  for (const input of [
    { ...base, title: 'Sin imagen', art: null },
    { ...base, title: 'Arte roto', art: Buffer.from('not an image') },
    { ...base, title: '🌎🌎 日本語', art: null },
    { ...base, title: 'palabra '.repeat(80), art: null },
  ]) {
    const meta = await sharp((await renderOgCard(input)).jpeg).metadata();
    assert.deepEqual([meta.width, meta.height], [1200, 630]);
  }
});

const { createAutosave } = await editor('autosave.ts');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const make = (save, overrides = {}) => {
  const reports = [];
  const saver = createAutosave({ save, initialVersion: 'v0', delay: 10, retryDelay: 30, report: (change) => reports.push(change), ...overrides });
  return { saver, reports, states: () => reports.flatMap((report) => report.state ?? []) };
};

test('typing is saved once after a pause, with the version the last save returned', async () => {
  const sent = [];
  const { saver, states } = make(async (draft, version) => (sent.push([draft, version]), { status: 'ok', version: `v${sent.length}`, missing: [] }));
  saver.schedule('a');
  saver.schedule('ab');
  saver.schedule('abc');
  await wait(60);
  assert.deepEqual(sent, [['abc', 'v0']]);
  saver.schedule('abcd');
  await wait(60);
  assert.deepEqual(sent, [['abc', 'v0'], ['abcd', 'v1']]);
  assert.deepEqual(states().filter((state, index, all) => state !== all[index - 1]), ['unsaved', 'saving', 'saved', 'unsaved', 'saving', 'saved']);
});

test('what is typed while a save is in flight goes in the next round, in order and never in parallel', async () => {
  let inFlight = 0;
  let overlapped = false;
  const sent = [];
  const { saver } = make(async (draft, version) => {
    overlapped ||= ++inFlight > 1;
    await wait(40);
    inFlight--;
    sent.push([draft, version]);
    return { status: 'ok', version: `v${sent.length}`, missing: [] };
  });
  saver.schedule('one');
  await wait(25);
  saver.schedule('two');
  assert.equal(await saver.flush(), true);
  assert.deepEqual(sent, [['one', 'v0'], ['two', 'v1']]);
  assert.equal(overlapped, false);
});

test('a refused save keeps the draft and tries again; a conflict stops everything', async () => {
  let calls = 0;
  const { saver, states } = make(async () => (++calls === 1 ? { status: 'error', error: 'unavailable' } : { status: 'ok', version: 'v1', missing: [] }));
  saver.schedule('a');
  await wait(25);
  assert.equal(saver.isDirty(), true);
  await wait(80);
  assert.equal(calls, 2);
  assert.equal(saver.isDirty(), false);
  assert.ok(states().includes('failed'));

  let stopped = 0;
  const { saver: other, states: otherStates } = make(async () => (stopped++, { status: 'error', error: 'conflict' }));
  other.schedule('x');
  await wait(30);
  other.schedule('y');
  await wait(60);
  assert.equal(stopped, 1, 'no second attempt after a conflict');
  assert.equal(otherStates().at(-1), 'conflict');
  assert.equal(await other.flush(), false);
});

test('flush saves at once and reports whether everything arrived; adopt moves the version on', async () => {
  const sent = [];
  const { saver } = make(async (draft, version) => (sent.push([draft, version]), { status: 'ok', version: 'v-next', missing: ['title'] }), { delay: 5000 });
  saver.schedule('late');
  assert.equal(await saver.flush(), true);
  saver.adopt('v-published');
  saver.schedule('after');
  assert.equal(await saver.flush(), true);
  assert.deepEqual(sent, [['late', 'v0'], ['after', 'v-published']]);
  assert.equal(await saver.flush(), true, 'nothing to save is saved');
});

// A contributor must never change what a published post shows without an editor. The reader reads the published revision, so the cover's alt
// text has to be kept in it, and the pictures a page draws must take their alt from there and from the body, never from the media record
const draft = { title: 'T', summary: 'S', body: { type: 'doc', content: [] }, format: 'story', coverMediaId: '018f3c2a-7b1e-7000-8abc-0123456789ab' };
const taxonomy = { authorIds: [], termIds: [], primaryTopicId: null };

test('every revision keeps the cover with the alt text it had then, and no alt without a cover', () => {
  assert.deepEqual(revisionColumns(draft, taxonomy, 'Two children on a path').coverAlt, 'Two children on a path');
  assert.equal(revisionColumns(draft, taxonomy, 'Two children on a path').coverMediaId, draft.coverMediaId);
  assert.equal(revisionColumns({ ...draft, coverMediaId: null }, taxonomy, 'left over').coverAlt, null);
});

const variants = [{ key: 'a-960.jpg', width: 960, height: 540, format: 'jpeg', bytes: 1 }];
const urlOf = (key) => `https://media.example.org/${key}`;

test('a cover page draws the alt text of the published revision, whatever the media record says now', () => {
  const record = { alt: 'Changed by someone after it was published', variants };
  assert.equal(coverPicture('Two children on a path', record, urlOf).alt, 'Two children on a path');
  // A revision with no alt kept draws a decorative picture: it never falls back to the record
  assert.equal(coverPicture(null, record, urlOf).alt, '');
  assert.equal(coverPicture('Two children on a path', { variants: [] }, urlOf), null);
});

test('a body picture draws the alt text of the body, whatever the media record says now', () => {
  const fromRecord = coverPicture(null, { alt: 'Changed by someone after it was published', variants }, urlOf);
  assert.equal(bodyPicture(fromRecord, 'Two children on a path').alt, 'Two children on a path');
  assert.equal(bodyPicture({ ...fromRecord, alt: 'from the record' }, undefined).alt, '');
  assert.equal(bodyPicture({ ...fromRecord, alt: 'from the record' }, 42).alt, '');
});

test('the body that leaves the editor is plain data, because ProseMirror attributes have no prototype and a Server Action will not encode them', () => {
  const attrs = Object.assign(Object.create(null), { level: 2 });
  const sent = plainBody({ type: 'doc', content: [{ type: 'heading', attrs, content: [{ type: 'text', text: 'Hola' }] }] });
  assert.equal(Object.getPrototypeOf(sent.content[0].attrs), Object.prototype);
  assert.deepEqual(sent.content[0].attrs, { level: 2 });
  assert.equal(sent.content[0].content[0].text, 'Hola');
});
