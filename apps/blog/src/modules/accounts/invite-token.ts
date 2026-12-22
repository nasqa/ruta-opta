import { createHash, randomBytes } from 'node:crypto';

// 32 random bytes as base64url: 43 characters, unguessable. Only its SHA-256 is stored, so a copy of the database cannot accept an invitation
export const newInviteToken = () => randomBytes(32).toString('base64url');
export const hashInviteToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const isInviteToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);
