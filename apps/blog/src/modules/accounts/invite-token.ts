import { createHash, randomBytes } from 'node:crypto';

// 32 random bytes as base64url: 43 characters, unguessable. Only its SHA-256 is stored, so a copy of the database cannot accept an invitation
export const newInviteToken = () => randomBytes(32).toString('base64url');
export const hashInviteToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const isInviteToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);

// The invitation tells a person which address it is for without handing the address to whoever holds the link: "a***@example.test"
export const maskEmail = (email: string) => {
  const [local = '', domain = ''] = email.split('@');

  return `${local.slice(0, 1)}***@${domain}`;
};
