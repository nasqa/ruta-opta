import { z } from 'zod';
import opta from './styles/opta-paper-relief.v1.json';
import { checksumOf } from './style-sync';

const text = z.string().trim().min(1);
const hex = z.string().regex(/^#[\da-f]{6}$/i);
const placement = z.strictObject({ aspectRatio: z.enum(['16:9', '3:2']), framing: text });

const composition = <Key extends string>(key: Key) => z.strictObject({ key: z.literal(key), text });

export const stylePresetSchema = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9-]*$/),
  version: z.number().int().min(1),
  name: text,
  // params are sent as they are next to model_id, prompt and aspect_ratio: each model family accepts its own fields
  model: z.strictObject({
    provider: z.literal('elevenlabs'),
    modelId: text,
    params: z.record(z.string(), z.string()),
    estimatedCredits: z.number().int().min(0),
    estimatedCreditsNote: text,
  }),
  placements: z.strictObject({ cover: placement, section: placement }),
  blocks: z.strictObject({ medium: text, palette: text, constraints: text }),
  // One per concept, in this order: the three options of a cover differ by composition before they differ by idea
  compositions: z.tuple([composition('wide-landscape'), composition('close-detail'), composition('symbolic-still-life')]),
  vocabulary: z.strictObject({
    subjects: z.array(z.strictObject({ territory: z.enum(['quindio', 'risaralda', 'caldas', 'valle', 'choco']), text })).min(9),
    metaphors: z.array(text).min(9),
  }),
  palette: z.strictObject({ paper: hex, ink: hex, accent: hex, layers: z.array(hex).min(3) }),
  // Hard constraints: rendered into every prompt
  negative: z.array(text).min(5),
  // What no concept or prompt may contain: artist names, "in the style of" phrasings, and cues for real people or children
  forbid: z.strictObject({ artists: z.array(text).min(20), styleCues: z.array(text).min(3), people: z.array(text).min(10) }),
});

export type StylePreset = z.infer<typeof stylePresetSchema>;

// What is mirrored into style_versions is the file as written; the parsed copy is what the code reads
const files = [opta];
export const stylePresets = files.map((file) => ({ file, preset: stylePresetSchema.parse(file), checksum: checksumOf(file) }));

// The newest version of the one style v1 ships; a new version is a new file next to this one
export const activeStyle = stylePresets.reduce((newest, entry) => (entry.preset.version > newest.preset.version ? entry : newest));
