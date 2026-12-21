// The addresses a body may carry. Everything else (relative, http:, javascript:, data:, anything with a space or a control character) is refused
const linkProtocols = new Set(['https:', 'mailto:', 'tel:']);
const unsafeCharacters = /[\u0000-\u0020\u007f-\u009f]/;
const maxLength = 2048;

const parse = (value: unknown) => {
  if (typeof value !== 'string' || value.length > maxLength || unsafeCharacters.test(value)) return null;
  try {
    const url = new URL(value);
    // A login in the address is how a link to one site is made to look like another
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
};

// https: needs its two slashes as written: "https:example.org" parses, but nobody typed an address like that on purpose
export const isAllowedLinkHref = (value: unknown) => {
  const url = parse(value);
  return url !== null && linkProtocols.has(url.protocol) && (url.protocol !== 'https:' || /^https:\/\//i.test(String(value)));
};

export const isAllowedImageSrc = (value: unknown) => /^https:\/\//i.test(String(value)) && parse(value)?.protocol === 'https:';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isMediaId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
