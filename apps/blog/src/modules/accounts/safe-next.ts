const origin = 'http://same-origin.invalid';

const hasControlOrBackslash = (value: string) => [...value].some((char) => char === '\\' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
const encodedSeparator = /%2f|%5c/i;

// Where to send someone after signing in: a path on this site and nothing else. A value that names another origin ("//evil.test",
// "/\evil.test", "https://evil.test"), carries a control character, hides a separator as %2f or %5c, or points into the API falls back, so
// the sign-in cannot be used to bounce a person to a lookalike page. The test runs on the normalized path too: "/.//evil.test" starts with
// one slash but normalizes to "//evil.test", which the browser reads as another site
export const safeNextPath = (raw: string | null | undefined, fallback: string) => {
  if (!raw || raw.length > 512 || !raw.startsWith('/') || raw.startsWith('//') || hasControlOrBackslash(raw)) return fallback;
  if (!URL.canParse(raw, origin)) return fallback;
  const { origin: resolved, pathname, search, hash } = new URL(raw, origin);
  const rawPath = raw.split(/[?#]/)[0] ?? '';

  return resolved === origin && !pathname.startsWith('//') && !pathname.startsWith('/api/') && !encodedSeparator.test(rawPath) ? `${pathname}${search}${hash}` : fallback;
};
