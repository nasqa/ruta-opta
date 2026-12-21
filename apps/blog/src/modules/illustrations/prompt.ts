import type { StylePreset } from './style-preset';
import type { Concept, Purpose } from './types';

// Lowercase, no accents, words separated by single spaces: "Niño" and "nino" are the same word, "in  the Style-of" is "in the style of"
const normalize = (value: string) =>
  ` ${value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

const mentions = (haystack: string, terms: string[]) => terms.filter((term) => haystack.includes(normalize(term)));

// What the preset forbids anywhere in a prompt: artist names and "in the style of" phrasings
export const lintPrompt = (preset: StylePreset, value: string) => {
  const text = normalize(value);
  return [...mentions(text, preset.forbid.artists), ...mentions(text, preset.forbid.styleCues)];
};

// A concept is the one part of a prompt that does not come from the preset, so it also may not point at real people or children
export const lintConcept = (preset: StylePreset, concept: Concept) => {
  const text = normalize(Object.values(concept).join(' . '));
  return [...mentions(text, preset.forbid.artists), ...mentions(text, preset.forbid.styleCues), ...mentions(text, preset.forbid.people)];
};

// [medium and scene] > [subject] > [key details] > [constraints]: the order the image model's guide recommends. The prompt is made of the
// preset and the concept only: no title, no summary and no draft text ever reach it
export const renderPrompt = (preset: StylePreset, concept: Concept, purpose: Purpose) =>
  [
    preset.blocks.medium,
    `Scene: ${concept.composition}. ${preset.placements[purpose].framing}`,
    `Subject: ${concept.subject}.`,
    `Idea to convey: ${concept.metaphor}.`,
    `Palette: ${preset.blocks.palette}`,
    `Constraints: ${preset.blocks.constraints} Never include: ${preset.negative.join('; ')}.`,
  ].join('\n\n');
