import { z } from 'zod';
import { isHandle } from '@/shared/slug';

// An invitation needs an address, to know who it is for, and a role. The address is stored lowercase. How the person signs is theirs to say (bylineInput)
export const inviteInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: z.enum(['contributor', 'editor', 'admin']),
});
export type InviteInput = z.infer<typeof inviteInput>;

// How a person signs: the public name, and the @ the screen showed them (derived from the name, handle.ts). The @ is permanent, so the server never
// gives another one than the one that was on the screen
export const bylineInput = z.object({
  displayName: z.string().trim().min(2).max(80).refine((value) => ![...value].some((char) => char.charCodeAt(0) < 32)),
  handle: z.string().refine(isHandle),
});
export type BylineInput = z.infer<typeof bylineInput>;
