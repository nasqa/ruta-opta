import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const dir = join(import.meta.dirname, '../apps/blog/src/modules/illustrations');
const { stylePresets, activeStyle, stylePresetSchema } = await import(join(dir, 'style-preset.ts'));
const { checksumOf } = await import(join(dir, 'style-sync.ts'));
const { lintConcept, lintPrompt, renderPrompt } = await import(join(dir, 'prompt.ts'));
const { createStandInArtDirector } = await import(join(dir, 'art-director-stand-in.ts'));
const { conceptCount, conceptSchema } = await import(join(dir, 'types.ts'));

const style = activeStyle.preset;

// A style version is immutable once it ships: changing what is pinned here means copying the file to the next version, not editing it
const pins = { 'opta-paper-relief@1': '299947c27888cc186e5429cc96394529fd721f38caf7213034f379dd6fd1945e' };

test('every preset file parses, is named after its key and version, and matches its pin', () => {
  const files = readdirSync(join(dir, 'styles')).filter((file) => file.endsWith('.json')).sort();
  assert.deepEqual(files, stylePresets.map(({ preset }) => `${preset.key}.v${preset.version}.json`).sort());
  for (const { file, preset, checksum } of stylePresets) {
    assert.deepEqual(stylePresetSchema.parse(file), preset);
    assert.equal(checksum, pins[`${preset.key}@${preset.version}`], `${preset.key}@${preset.version}: ${checksum}`);
  }
});

test('the checksum ignores key order and notices any other change', () => {
  assert.equal(checksumOf({ a: 1, b: { c: [1, 2], d: 'x' } }), checksumOf({ b: { d: 'x', c: [1, 2] }, a: 1 }));
  assert.notEqual(checksumOf({ a: 1 }), checksumOf({ a: 2 }));
  assert.notEqual(checksumOf({ a: [1, 2] }), checksumOf({ a: [2, 1] }));
});

test('the preset carries the hard negative constraints: no artist names, no real people, no children, no faces', () => {
  const negative = style.negative.join(' | ');
  for (const rule of ['artist names', 'identifiable real people', 'children or minors', 'faces', 'text, letters', 'rings, circles']) assert.match(negative, new RegExp(rule));
  assert.match(style.blocks.medium, /PAPER RELIEF/i);
});

test('the preset text names no artist and points at no style of anyone', () => {
  const everything = [style.blocks.medium, style.blocks.palette, style.blocks.constraints, ...Object.values(style.placements).map((p) => p.framing)].join(' ');
  assert.deepEqual(lintPrompt(style, everything), []);
  assert.deepEqual(lintPrompt(style, renderPrompt(style, createConcept(), 'cover')), []);
});

function createConcept(overrides = {}) {
  return { subject: 'wax palms rising out of a layered misty ridge', metaphor: 'a path that keeps opening ahead', composition: style.compositions[0].text, ...overrides };
}

test('the lint catches artist names, "in the style of" and cues for children or real people, with or without accents', () => {
  for (const bad of [
    { subject: 'wax palms in the style of a famous painter' },
    { subject: 'a coffee farm, Matisse cut-outs' },
    { metaphor: 'a path inspired by Studio Ghibli' },
    { subject: 'a niño walking on the road' },
    { subject: 'a NIÑA at the market' },
    { subject: 'children playing in the river' },
    { subject: 'a portrait of the mayor' },
    { composition: 'close-up of the face of a real person' },
    { subject: 'al estilo de un pintor famoso' },
  ]) {
    assert.notDeepEqual(lintConcept(style, createConcept(bad)), [], JSON.stringify(bad));
  }
  assert.deepEqual(lintConcept(style, createConcept()), []);
});

test('the prompt is the medium, the scene, the subject, the idea, the palette and the constraints, with every hard negative', () => {
  const prompt = renderPrompt(style, createConcept(), 'cover');
  const order = [style.blocks.medium, 'Scene:', 'Subject:', 'Idea to convey:', 'Palette:', 'Constraints:'].map((part) => prompt.indexOf(part));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), order.join());
  for (const rule of style.negative) assert.ok(prompt.includes(rule), rule);
  assert.match(prompt, /upper 45 percent is an empty warm off-white sky/);
  assert.match(renderPrompt(style, createConcept(), 'section'), /fills the frame/);
});

const artDirector = createStandInArtDirector(style);
const brief = { title: 'Learning paths in the coffee region', summary: 'How three towns built a route for their young people.', purpose: 'cover', round: 0 };

test('the stand-in art director gives exactly three distinct, valid, lint-clean concepts', async () => {
  const concepts = await artDirector.propose(brief);
  assert.equal(concepts.length, conceptCount);
  assert.equal(conceptCount, 3);
  for (const concept of concepts) {
    assert.deepEqual(conceptSchema.parse(concept), concept);
    assert.deepEqual(lintConcept(style, concept), []);
  }
  for (const field of ['subject', 'metaphor', 'composition']) assert.equal(new Set(concepts.map((c) => c[field])).size, 3, field);
});

test('the stand-in art director is deterministic, and every round brings other ideas', async () => {
  assert.deepEqual(await artDirector.propose(brief), await artDirector.propose({ ...brief }));
  const rounds = await Promise.all([0, 1, 2, 3].map((round) => artDirector.propose({ ...brief, round })));
  const subjects = rounds.flatMap((concepts) => concepts.map((concept) => concept.subject));
  assert.equal(new Set(subjects).size, 12, 'no subject repeats in four rounds');
  assert.notDeepEqual(rounds[0], rounds[1]);
  assert.notDeepEqual(await artDirector.propose({ ...brief, purpose: 'section' }), rounds[0]);
});

test('whatever the title and summary say, none of it reaches a concept or a prompt', async () => {
  const sentinel = { title: 'Maria Fernanda Gomez Quintero and her farm', summary: 'ZXQ-NAME portrait of Maria, age 9' };
  const concepts = await artDirector.propose({ ...brief, ...sentinel });
  const everything = [...concepts.flatMap(Object.values), ...concepts.map((concept) => renderPrompt(style, concept, 'cover'))].join(' ').toLowerCase();
  for (const word of ['maria', 'gomez', 'quintero', 'zxq', 'age 9']) assert.ok(!everything.includes(word), word);
  assert.ok(!concepts.flatMap(Object.values).join(' ').includes('portrait'));
});
