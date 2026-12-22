import { isAllowedLinkHref } from '@/shared/rich-text/uri';

// What a person types or pastes as a link, as an address the body may carry: "rutaopta.org/x" gets its https://, an e-mail address its mailto: and a phone
// number its tel:. An http:// address goes up to https://. Null when nothing safe can be made of it
export const linkAddress = (typed: string): string | null => {
  const value = typed.trim();
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(value)) return `mailto:${value}`;
  if (/^\+?[\d\s().-]{7,20}$/.test(value)) return `tel:${value.replace(/[^\d+]/g, '')}`;
  const address = /^https?:\/\//i.test(value) ? value.replace(/^http:/i, 'https:') : /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value) ? value : `https://${value}`;
  if (!isAllowedLinkHref(address)) return null;

  return address.startsWith('https:') && !new URL(address).hostname.includes('.') ? null : address;
};
