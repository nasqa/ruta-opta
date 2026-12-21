// Until the privacy policy is approved only the addresses in AUTH_ALLOWLIST may create an account (AUTH_OPEN_SIGNUP=on lifts it). Pure, so the
// rule has a test; server.ts applies it where Better Auth creates a user and where it would mail a code
export type SignUpPolicy = { allowlist: string | undefined; open: boolean };

const normalize = (email: string) => email.trim().toLowerCase();

export const mayCreateAccount = (email: string, { allowlist, open }: SignUpPolicy) =>
  open || (allowlist ?? '').split(',').map(normalize).filter(Boolean).includes(normalize(email));

// Google reports whether it verified the address; an unverified one is never trusted as an identity
export const providerEmailVerified = (profile: Record<string, unknown> | undefined) => profile?.email_verified !== false;
