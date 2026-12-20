import { z } from 'zod';
import { isHandle } from '@/shared/slug';

// The team form. The address is stored lowercase (users.email is), the handle without the @ people tend to type; the handle is the public
// name in /es/blog/@handle and never changes once the profile exists, so it must be a valid slug and not a reserved one
export const inviteInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: z.enum(['contributor', 'editor', 'admin']),
  handle: z.string().trim().toLowerCase().transform((value) => value.replace(/^@/, '')).refine(isHandle),
  displayName: z.string().trim().min(2).max(80).refine((value) => ![...value].some((char) => char.charCodeAt(0) < 32)),
});
export type InviteInput = z.infer<typeof inviteInput>;
