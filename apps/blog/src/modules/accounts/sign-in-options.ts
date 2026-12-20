// What the sign-in sheet needs from the server: whether Google is on and which captcha to show. Read at request time, since NEXT_PUBLIC_* values
// are inlined at build and the stand-in's token must not ship to the reader's bundle. A stand-in is the dev and e2e adapter, never production
export type SignInOptions = {
  google: boolean;
  captcha: { kind: 'turnstile'; siteKey: string } | { kind: 'stand-in'; token: string };
};
