const origin = 'http://same-origin.invalid';

export const supportIntentParam = 'apoyo';
export const supportAnchor = 'apoyo';

// Where someone who tapped "Apoyo" without an account comes back to. Signing in ends in a full page load (Google's redirect included), so the
// marker lives in the URL alone, with no cookie and no storage; the anchor brings the reader back to the button, not to the top of the post
export const withSupportIntent = (path: string) => {
  const url = new URL(path, origin);
  url.searchParams.set(supportIntentParam, '1');

  return `${url.pathname}${url.search}#${supportAnchor}`;
};

// Reads the marker off the page's address and gives the address back without it, to put in the history in its place
export const takeSupportIntent = (href: string) => {
  const url = new URL(href);
  const intent = url.searchParams.get(supportIntentParam) === '1';
  url.searchParams.delete(supportIntentParam);

  return { intent, clean: `${url.pathname}${url.search}${url.hash}` };
};
