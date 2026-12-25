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
const { keepValid } = await editor('taxonomy.ts');
const { missingFor } = await editor('readiness.ts');
const { deriveSummary, summaryOf } = await editor('summary.ts');
const { linkAddress } = await editor('link-address.ts');
const { linesOf } = await editor('version-text.ts');
const { createPhotoStore } = await editor('photo-store.ts');
const { summaryLeads } = await import(join(blog, 'src/modules/reader/lead.ts'));
const { mediaIdsOf, normalizeImages, plainBody, textOf, withLastLine, withoutLastLines } = await editor('body-images.ts');
const { differs, revisionColumns } = await editor('revision-columns.ts');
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

test('a draft keeps to active authors and terms, with the first label leading and no repeats: it corrects and never refuses', () => {
  assert.deepEqual(keepValid({ authorIds: ['a1', 'a1', 'a2'], termIds: ['r1', 'r1'], primaryTopicId: 't1' }, facts, contributor), { authorIds: ['a1', 'a2'], termIds: ['t1', 'r1'], primaryTopicId: 't1' });
  assert.deepEqual(keepValid({ authorIds: ['a1', 'gone'], termIds: ['retired', 't2'], primaryTopicId: 'retired' }, facts, contributor), { authorIds: ['a1'], termIds: ['t2'], primaryTopicId: 't2' });
  assert.deepEqual(keepValid({ authorIds: ['a1'], termIds: ['r1'], primaryTopicId: null }, facts, contributor), { authorIds: ['a1'], termIds: ['r1'], primaryTopicId: null }, 'a territory is not a label');
});

test('a contributor always signs their own post, an editor may sign it as anyone', () => {
  assert.deepEqual(keepValid({ authorIds: ['a2'], termIds: [], primaryTopicId: null }, facts, contributor).authorIds, ['a1', 'a2']);
  assert.deepEqual(keepValid({ authorIds: ['a2'], termIds: [], primaryTopicId: null }, facts, editorActor).authorIds, ['a2']);
  assert.deepEqual(keepValid({ authorIds: [], termIds: [], primaryTopicId: null }, facts, editorActor).authorIds, []);
});

const paragraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...content) => ({ type: 'doc', content });
const picture = (attrs) => ({ type: 'image', attrs: { mediaId: 'm1', ...attrs } });
const ready = { title: 'Paz', body: doc(paragraph('Sí.')), taxonomy: { authorIds: ['a1'], termIds: [], primaryTopicId: null }, coverAlt: null };

test('a post is ready with any title, any text and somebody who signs: no minimum, and labels are never asked for', () => {
  assert.deepEqual(missingFor(ready), []);
  assert.deepEqual(missingFor({ ...ready, title: ' ', body: doc({ type: 'paragraph' }), taxonomy: { ...ready.taxonomy, authorIds: [] } }), ['title', 'body', 'authors']);
});

test('every picture needs its description before the post goes out, the cover too', () => {
  assert.deepEqual(missingFor({ ...ready, body: doc(picture({ alt: ' ' })) }), ['alt']);
  assert.deepEqual(missingFor({ ...ready, body: doc(picture({ alt: 'Un río' })) }), [], 'a picture alone is something to read');
  assert.deepEqual(missingFor({ ...ready, coverAlt: '' }), ['coverAlt']);
});

test('the summary nobody wrote is the first sentences, and the one somebody wrote wins', () => {
  assert.equal(deriveSummary(doc({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Título' }] }, paragraph('Uno.'), paragraph('Dos.'))), 'Uno. Dos.');
  const long = doc(paragraph(`Primera frase corta. ${'palabra '.repeat(40)}final.`));
  assert.equal(deriveSummary(long), 'Primera frase corta.');
  const endless = deriveSummary(doc(paragraph('palabra '.repeat(60))));
  assert.ok(endless.length <= 201 && endless.endsWith('palabra…'));
  assert.equal(summaryOf({ summary: ' Escrito a mano ', body: long }), 'Escrito a mano');
  assert.equal(summaryOf({ summary: '', body: long }), 'Primera frase corta.');
});

test('the page of a post leaves out only the summary that repeats its own first sentences', () => {
  const body = doc(paragraph('Uno. Dos. Tres.'));
  assert.equal(summaryLeads('Uno. Dos.', body), false);
  assert.equal(summaryLeads(deriveSummary(doc(paragraph('palabra '.repeat(60)))), doc(paragraph('palabra '.repeat(60)))), false);
  assert.equal(summaryLeads('Otra cosa.', body), true);
  assert.equal(summaryLeads('Uno.', null), true);
});

test('a link is what a person types: the scheme is added, and nothing unsafe gets one', () => {
  assert.equal(linkAddress(' rutaopta.org/es '), 'https://rutaopta.org/es');
  assert.equal(linkAddress('http://rutaopta.org'), 'https://rutaopta.org');
  assert.equal(linkAddress('hola@example.org'), 'mailto:hola@example.org');
  assert.equal(linkAddress('+57 300 000 0000'), 'tel:+573000000000');
  assert.equal(linkAddress('example.org:8080/x'), 'https://example.org:8080/x');
  for (const bad of ['', 'hola', 'dos palabras', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'https://user:pass@example.org']) assert.equal(linkAddress(bad), null, bad);
});

test('body images are references: the media id, the size of the asset, and what the writer says of it here', () => {
  const body = doc(paragraph('antes'), picture({ src: 'http://evil.example/x.png', alt: ' Un  río ', caption: '', width: 1, height: 1, title: 'x' }), paragraph('después'));
  assert.deepEqual(mediaIdsOf(body), ['m1']);
  const facts1 = new Map([['m1', { width: 1600, height: 900 }]]);
  const stored = normalizeImages(body, facts1);
  assert.deepEqual(stored.body.content[1], { type: 'image', attrs: { mediaId: 'm1', alt: 'Un río', width: 1600, height: 900 } });
  assert.deepEqual(stored.body.content[0], body.content[0]);
  assert.equal(normalizeImages(doc(picture({ caption: 'En marzo' })), facts1).body.content[0].attrs.caption, 'En marzo');
  // A picture that may not be here goes, and the words stay
  assert.deepEqual(normalizeImages(doc(paragraph('antes'), { type: 'image', attrs: { src: 'https://x.example/a.png' } }, picture({})), new Map()), { body: doc(paragraph('antes')), dropped: 2 });
  assert.equal(textOf(body).includes('antes'), true);
});

test('a version reads as lines, a picture by its description', () => {
  assert.deepEqual(linesOf(doc(paragraph('Uno'), { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('Dos')] }] }, picture({ alt: 'Un río' }))), ['Uno', 'Dos', '▣ Un río']);
});

test('a photo is on the sheet at once and reaches the server only when it is up; one that failed can be sent again', async () => {
  const image = { mediaId: 'm9', src: '/x', width: 10, height: 5 };
  let fail = true;
  const store = createPhotoStore({ urlOf: () => 'blob:1', upload: async (_file, onProgress) => (onProgress(40), fail ? { status: 'error', message: 'no' } : { status: 'ok', image }) });
  const sheet = doc(paragraph('a'), { type: 'image', attrs: { src: 'blob:1', alt: 'x' } });
  const { name, done } = store.add({});
  assert.deepEqual(store.get(name), { status: 'uploading', percent: 40 });
  assert.equal(store.uploading(), true);
  assert.deepEqual(store.settle(sheet), doc(paragraph('a')), 'not there yet: left out');
  assert.equal(await done, null);
  assert.deepEqual(store.get(name), { status: 'error', message: 'no' });
  fail = false;
  await store.retry(name);
  assert.deepEqual(store.settle(sheet).content[1].attrs, { src: 'blob:1', alt: 'x', mediaId: 'm9', width: 10, height: 5 });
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
  const { saver, states } = make(async (draft, version) => (sent.push([draft, version]), { status: 'ok', version: `v${sent.length}`, missing: [], droppedImages: 0 }));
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
    return { status: 'ok', version: `v${sent.length}`, missing: [], droppedImages: 0 };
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
  const { saver, states } = make(async () => (++calls === 1 ? { status: 'error', error: 'unavailable' } : { status: 'ok', version: 'v1', missing: [], droppedImages: 0 }));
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

test('after a stop the newest text is still held: the person chooses it over the saved one, or signs in again, and it goes', async () => {
  const sent = [];
  let answer = { status: 'error', error: 'conflict', conflict: { version: 'v7' } };
  const { saver, states } = make(async (draft, version, options) => (sent.push([draft, version, options.overOther]), answer));
  saver.schedule('mine');
  await wait(30);
  saver.schedule('mine, longer');
  answer = { status: 'ok', version: 'v8', missing: [], droppedImages: 0 };
  assert.equal(await saver.resume('v7'), true);
  assert.deepEqual(sent, [['mine', 'v0', false], ['mine, longer', 'v7', true]]);

  answer = { status: 'error', error: 'signIn' };
  saver.schedule('later');
  await wait(30);
  assert.equal(states().at(-1), 'signedOut');
  assert.equal(saver.isDirty(), true);
  answer = { status: 'ok', version: 'v9', missing: [], droppedImages: 0 };
  assert.equal(await saver.resume(), true);
  assert.deepEqual(sent.at(-1), ['later', 'v8', false]);
});

test('the first save of a blank sheet has no version, and says it made the post once', async () => {
  let made = 0;
  const sent = [];
  const { saver } = make(async (_draft, version) => (sent.push(version), { status: 'ok', version: `v${sent.length}`, missing: [], droppedImages: 0 }), { initialVersion: null, onFirstSave: () => (made += 1) });
  saver.schedule('a');
  await saver.flush();
  saver.schedule('ab');
  await saver.flush();
  assert.deepEqual([sent, made], [[null, 'v1'], 1]);
});

test('flush saves at once and reports whether everything arrived; adopt moves the version on', async () => {
  const sent = [];
  const { saver } = make(async (draft, version) => (sent.push([draft, version]), { status: 'ok', version: 'v-next', missing: ['title'], droppedImages: 0 }), { delay: 5000 });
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

test('a draft differs from a version by what it says, not by when it was saved or how its summary came to be', () => {
  const kept = { ...draft, body: doc(paragraph('Uno.')), summary: 'Uno.', taxonomy: { authorIds: ['a'], termIds: ['t', 'r'], primaryTopicId: 't' }, coverAlt: 'x' };
  assert.equal(differs({ ...kept, summary: '', taxonomy: { ...kept.taxonomy, termIds: ['r', 't'] } }, kept), false);
  for (const change of [{ title: 'Otro' }, { summary: 'Otro' }, { body: doc(paragraph('Dos.')) }, { coverAlt: 'y' }, { coverMediaId: null }, { taxonomy: { ...kept.taxonomy, authorIds: ['b'] } }]) assert.equal(differs({ ...kept, ...change }, kept), true, JSON.stringify(change));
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

test('each save says which draft arrived, so what goes only once is not sent again', async () => {
  const arrived = [];
  let answer = { status: 'error', error: 'unavailable' };
  const { saver } = make(async () => answer, { onSaved: (each) => arrived.push(each) });
  saver.schedule('with a cover');
  await wait(20);
  assert.deepEqual(arrived, []);
  answer = { status: 'ok', version: 'v1', missing: [], droppedImages: 0 };
  assert.equal(await saver.flush(), true);
  assert.deepEqual(arrived, ['with a cover']);
});

test('the line the editor keeps at the end is not the text, and a default attribute is not a change', () => {
  const line = { type: 'paragraph' };
  const quote = { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Fin' }] }] };
  const of = (...content) => ({ type: 'doc', content });
  assert.deepEqual(withLastLine(of(quote)), of(quote, line));
  assert.deepEqual(withLastLine(of(quote, line)), of(quote, line));
  assert.deepEqual(withoutLastLines(of(quote, line, line)), of(quote));
  assert.deepEqual(withoutLastLines(of(line, quote)), of(line, quote), 'only at the end');
  assert.deepEqual(withoutLastLines(of(line, line)), of(line), 'a text is never without a line');
  const kept = { title: 'Uno', summary: 'Sí', format: 'story', coverMediaId: null, coverAlt: null, taxonomy: { authorIds: [], termIds: [], primaryTopicId: null } };
  const linked = (attrs) => ({ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'link', attrs: { href: 'https://example.org', ...attrs } }] }] });
  assert.equal(differs({ ...kept, body: of(quote, line) }, { ...kept, body: of(quote) }), false);
  assert.equal(differs({ ...kept, body: of(linked({ title: null })) }, { ...kept, body: of(linked({})) }), false);
  assert.equal(differs({ ...kept, body: of(linked({ href: 'https://example.com' })) }, { ...kept, body: of(linked({})) }), true);
});
