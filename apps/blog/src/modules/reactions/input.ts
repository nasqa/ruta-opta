import { z } from 'zod';

export const postInput = z.object({ postId: z.uuid() });
export const supportInput = postInput.extend({ supported: z.boolean() });
