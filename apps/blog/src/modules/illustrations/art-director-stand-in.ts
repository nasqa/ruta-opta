import { createHash } from 'node:crypto';
import type { StylePreset } from './style-preset';
import { type ArtDirector, type ArtDirectorBrief, type Concept, conceptCount } from './types';

// Deterministic: the same title, summary and round give the same three concepts, with no network. It reads the brief only to seed a
// shuffle of the preset's own vocabulary and never copies a word of it, so a name in a title cannot reach a prompt
const seeded = (seed: string) => {
  let state = createHash('sha256').update(seed).digest().readUInt32LE(0) || 1;
  // xorshift32
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
};

const shuffled = <T>(items: T[], random: () => number) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

// The order depends on the post and the purpose, not on the round: each round takes the next window of it, so "generate more" walks through
// new ideas and repeats none until the vocabulary is used up
const window = <T>(order: T[], round: number) => Array.from({ length: conceptCount }, (_, i) => order[(round * conceptCount + i) % order.length]);

export const createStandInArtDirector = (style: StylePreset): ArtDirector => ({
  id: 'stand-in',
  propose: async ({ title, summary, purpose, round }: ArtDirectorBrief): Promise<Concept[]> => {
    const random = seeded(`${title}\n${summary}\n${purpose}`);
    const subjects = window(shuffled(style.vocabulary.subjects, random), round);
    const metaphors = window(shuffled(style.vocabulary.metaphors, random), round);
    return subjects.map((subject, i) => ({
      subject: subject.text,
      metaphor: metaphors[i],
      composition: style.compositions[(i + round) % conceptCount].text,
    }));
  },
});
