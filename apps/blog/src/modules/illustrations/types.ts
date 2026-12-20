import { z } from 'zod';
import type { StylePreset } from './style-preset';

export const purposes = ['cover', 'section'] as const;
export type Purpose = (typeof purposes)[number];
export type AspectRatio = '16:9' | '3:2';

export type Role = 'reader' | 'contributor' | 'editor' | 'admin';
export type Actor = { userId: string; role: Role };

// What the art director returns, and all a prompt is made of besides the preset
export const conceptSchema = z.strictObject({
  metaphor: z.string().trim().min(3).max(240),
  subject: z.string().trim().min(3).max(240),
  composition: z.string().trim().min(3).max(240),
});
export type Concept = z.infer<typeof conceptSchema>;
export const conceptCount = 3;
// What generations.concept holds: the concept, the request it came from and its place in it
export const storedConceptSchema = conceptSchema.extend({ batch: z.string().min(1), position: z.number().int().min(0) });
export type StoredConcept = z.infer<typeof storedConceptSchema>;

// The art director sees the title and the summary and nothing else: the draft's body never leaves the database. round counts the earlier
// batches for the same post and purpose, so "generate more" asks for different ideas
export type ArtDirectorBrief = { title: string; summary: string; purpose: Purpose; round: number };
export interface ArtDirector {
  readonly id: string;
  propose(brief: ArtDirectorBrief): Promise<Concept[]>;
}

export type RenderRequest = { prompt: string; aspectRatio: AspectRatio; style: StylePreset };
// costCredits is the provider's own unit; an estimate where the provider reports none
export type RenderedImage = { bytes: Uint8Array; mime: string; model: string; costCredits: number };
export interface IllustrationProvider {
  readonly id: 'elevenlabs' | 'stand-in';
  render(request: RenderRequest): Promise<RenderedImage>;
}

// The provider cannot serve the request until something changes on its side (the plan): the generation is deferred, not failed
export class ProviderUnavailableError extends Error {
  reason: string;
  constructor(reason: string) {
    super(`The illustration provider is not available yet: ${reason}`);
    this.name = 'ProviderUnavailableError';
    this.reason = reason;
  }
}

export type ProviderFailure = 'timeout' | 'moderated' | 'rejected' | 'transient' | 'unauthorized' | 'unknown';
export class ProviderError extends Error {
  reason: ProviderFailure;
  constructor(reason: ProviderFailure, detail?: string) {
    super(detail ? `The illustration provider failed (${reason}): ${detail}` : `The illustration provider failed (${reason})`);
    this.name = 'ProviderError';
    this.reason = reason;
  }
}

export type IllustrationErrorCode =
  | 'disabled'
  | 'forbidden'
  | 'not-found'
  | 'rate-limited'
  | 'cap-reached'
  | 'bad-concepts'
  | 'not-choosable'
  | 'alt-required'
  | 'not-synced';
export class IllustrationError extends Error {
  code: IllustrationErrorCode;
  constructor(code: IllustrationErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'IllustrationError';
    this.code = code;
  }
}

export type GenerationStatus = 'pending' | 'succeeded' | 'failed' | 'deferred';

// What the editor's panel receives: never a storage key, a prompt or a raw row
export type IllustrationCandidate = {
  id: string;
  batch: string;
  position: number;
  purpose: Purpose;
  status: GenerationStatus;
  concept: Concept;
  chosen: boolean;
  reviewed: boolean;
  alt: string;
  hasImage: boolean;
  // Set once the image is chosen and public; before that the image is read through readCandidateImage
  publicUrl: string | null;
  // A short code (paid_plan_required, moderated, timeout...), never a provider's message
  error: string | null;
  createdAt: Date;
};

export type IllustrationUsage = { author: { used: number; cap: number }; globalExhausted: boolean };
export type ReviewCheck = { ok: boolean; unreviewed: string[] };
