import 'server-only';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, addOAuthServerContext, createAuthMiddleware, getIP, getOAuthState } from 'better-auth/api';
import { type Locale, hasLocale } from 'next-intl';
import { nextCookies } from 'better-auth/next-js';
import { emailOTP } from 'better-auth/plugins';
import { captcha } from '../adapters/captcha';
import { mail } from '../adapters/mail';
import { db } from '../db/client';
import { accounts, authRateLimits, sessions, users, verifications } from '../db/schema';
import { env, siteUrl } from '../env';
import { paths } from '../paths';
import { mayCreateAccount, providerEmailVerified } from './allowlist';
import { inviteHeader, inviteIsOpen, openInviteOf } from './invite-gate';
import { buildSignInMail } from './otp-mail';
import { roles } from './policy';
import { routing } from '@/i18n/routing';

const { SITE_URL, BETTER_AUTH_SECRET, AUTH_ALLOWLIST, AUTH_OPEN_SIGNUP, AUTH_RATE_LIMIT, AUTH_GOOGLE_CLIENT_ID, AUTH_GOOGLE_CLIENT_SECRET, MAIL_ADAPTER } = env();
const signUpPolicy = { allowlist: AUTH_ALLOWLIST, open: AUTH_OPEN_SIGNUP === 'on' };
const googleEnabled = Boolean(AUTH_GOOGLE_CLIENT_ID && AUTH_GOOGLE_CLIENT_SECRET);
// With MAIL_ADAPTER=off the e-mailed code does not exist: its plugin is not registered, so its routes answer 404 and no code row is ever written
// (env.ts then requires Google, the only way left in)
const emailCodeEnabled = MAIL_ADAPTER !== 'off';

// The two requests that make us do something for a stranger: mail a code to an address, or send them to Google. Both take a captcha token the
// sign-in sheet sends in x-captcha-response. A before hook on ctx.path, not Better Auth's captcha plugin or an onRequest check: the hook matches
// the endpoint the router resolved, so no spelling of the URL gets around it, and it calls our CaptchaPort, which the stand-in answers in
// dev and e2e with no outside request and no fake siteverify route in production. /sign-in/email-otp needs none: the code is the proof, and
// the rate limit and the OTP's attempt limit bound the guesses (a Turnstile token is single use, so a second check would only fail a retry)
const captchaPaths = new Set(['/email-otp/send-verification-otp', '/sign-in/social']);
const requireCaptcha = createAuthMiddleware(async (ctx) => {
  // A call from our own server code has no browser to challenge; every HTTP request has a request
  if (!ctx.request || !captchaPaths.has(ctx.path)) return;
  if (!(await captcha().verify(ctx.headers?.get('x-captcha-response')))) throw new APIError('FORBIDDEN', { message: 'Captcha verification failed', code: 'CAPTCHA_FAILED' });
  // Someone signing in from an invitation: the state Google brings back says which one, and only the server can write there (additionalData, which
  // the browser sends, is never read)
  const inviteId = ctx.path === '/sign-in/social' ? await openInviteOf(ctx.headers?.get(inviteHeader)) : null;
  if (inviteId) await addOAuthServerContext({ inviteId });
});

// Who may create an account: an allowlisted address (or anyone, with open sign-up), or whoever holds the link of an invitation that is still open
const invited = async (headers: Headers | undefined, method: string) =>
  method === 'oauth' ? inviteIsOpen((await getOAuthState())?.serverContext?.inviteId) : (await openInviteOf(headers?.get(inviteHeader))) !== null;

// The client address as Netlify's edge reports it (its own x-nf-client-connection-ip: the connecting IP, one value). A client cannot choose it;
// X-Forwarded-For can be forged and is not read. Behind the landing's 200 rewrite the blog may see the landing's edge instead, or nothing: the
// mount check on a deploy preview must echo this header (docs/runbooks/blog-infra.md)
const ipAddress = { ipAddressHeaders: ['x-nf-client-connection-ip'] };

// Better Auth counts a request against the rate limit before any plugin or our captcha hook runs, and a request with no usable client address
// shares one bucket per path ("no-trusted-ip"). So with the header missing, one anonymous client could use that bucket up without a captcha
// and nobody could ask for a code, enter one or start Google again. On the three sign-in paths a request with no address is therefore not
// counted at all: guessing stays bounded without it (every code sent needs a fresh captcha, and a code allows 3 attempts in 5 minutes).
// Everything else keeps the shared bucket as its floor
const warnedPaths = new Set<string>();
const unlessAddressUnknown = (path: string) => async (request: Request, rule: { window: number; max: number }) => {
  if (getIP(request, { advanced: { ipAddress } })) return rule;
  if (!warnedPaths.has(path)) {
    warnedPaths.add(path);
    console.warn(`auth: no client address on ${path}, so it is not rate limited; check that x-nf-client-connection-ip reaches the blog`);
  }
  return false as const;
};
const signInPaths = ['/email-otp/send-verification-otp', '/sign-in/email-otp', '/sign-in/social'];

// What this app does not use stays closed (a route answers 404; our own server code calls auth.api directly and is not affected). Open are
// the four calls the sign-in sheet makes, Google's return, and the read-only /get-session, /ok and /error. Closed:
// - Account linking and the tokens (see noTokens): nothing here links another account or calls Google after sign-in
// - The e-mail OTP flows other than sign-in, the password and e-mail-and-password routes (not enabled: they only answer errors), the session
//   management routes (no screen uses them), and the profile and deletion routes. Account deletion is one action of ours, because it also
//   settles the byline, the invitations and the audit trail
// tests/blog-auth.test.mjs fails when Better Auth serves a route that is in neither list
const disabledPaths = [
  '/link-social',
  '/unlink-account',
  '/list-accounts',
  '/get-access-token',
  '/refresh-token',
  '/account-info',
  '/list-sessions',
  '/revoke-session',
  '/revoke-sessions',
  '/revoke-other-sessions',
  '/update-session',
  '/sign-in/email',
  '/sign-up/email',
  '/change-password',
  '/verify-password',
  '/request-password-reset',
  '/reset-password',
  '/send-verification-email',
  '/verify-email',
  '/change-email',
  '/email-otp/check-verification-otp',
  '/email-otp/verify-email',
  '/email-otp/request-password-reset',
  '/forget-password/email-otp',
  '/email-otp/reset-password',
  '/email-otp/request-email-change',
  '/email-otp/change-email',
  '/update-user',
  '/delete-user',
  '/delete-user/callback',
];

// We call no Google API after sign-in, so a stored access, refresh or ID token would only be a credential (and the ID token a copy of the
// profile) at rest in the accounts table for nothing. Every write to an account row (a new user, an existing user linking Google, a later
// update) goes through these hooks, which Better Auth merges over the data it is about to write; the token columns stay null
const noTokens = { accessToken: null, refreshToken: null, idToken: null, accessTokenExpiresAt: null, refreshTokenExpiresAt: null };

// A request for a code takes this long for every address. Only an address that may sign in gets a mail, and a mail is a round trip to the
// provider, so without a floor the time of an answer that says "sent" to everyone would say which addresses are allowlisted or have an account.
// The send starts at once and is not awaited past the floor: Next documents after() as best-effort and says to use a background job for mail, and
// the provider's own timeout (4 s) is longer than a floor a reader can bear. A send that outlives it (a slow provider) may be cut off with the
// function, which a reader meets by asking again; a failure is logged and changes neither the answer nor the time
const codeRequestMs = 1500;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
// The language of the page that asked, which the sign-in sheet sends (/api/auth has none in its address)
const pageLanguage = (headers: Headers | undefined) => {
  const language = headers?.get('x-page-language');

  return hasLocale(routing.locales, language) ? language : routing.defaultLocale;
};
const deliverCode = (email: string, otp: string, locale: Locale) =>
  buildSignInMail(otp, locale)
    .then((message) => mail().send({ to: email, ...message }))
    .catch((error: unknown) => console.error(`auth: the sign-in code was not sent (${error instanceof Error ? error.message : 'unknown'})`));

// The e-mailed six-digit code, registered only while emailCodeEnabled
const emailCode = emailOTP({
  otpLength: 6,
  expiresIn: 300,
  allowedAttempts: 3,
  // The code is stored as a hash; the clear one exists only in the e-mail
  storeOTP: 'hashed',
  // 10 a minute per address of origin (the default 3 would lock out a workshop on one Wi-Fi); the captcha guards the sending
  rateLimit: { window: 60, max: 10 },
  // Only a sign-in code is ever sent. An address that may not create an account and has none gets nothing, and the answer is the same
  // "sent" the others get. The time is the same too: the send starts at once and the request waits out codeRequestMs, whether or not a mail
  // went out (see there)
  sendVerificationOTP: async ({ email, otp, type }, ctx) => {
    if (type !== 'sign-in') return;
    const floor = pause(codeRequestMs);
    const known = ctx ? await ctx.context.internalAdapter.findUserByEmail(email) : null;
    if (known || mayCreateAccount(email, signUpPolicy) || (await invited(ctx?.headers, type))) void deliverCode(email, otp, pageLanguage(ctx?.headers));
    await floor;
  },
});

// Better Auth's bridge to Next's cookies, minus one thing: reading a session that is over must not delete its cookie. A cookie written in a Server Action
// makes Next render the page again with the answer, and the page of someone with no session is a redirect to the sign-in page: a writer whose session
// ended would lose the screen, and the text on it, on the next autosave. A cookie that opens nothing can wait for the next sign-in
const actionCookies = () => {
  const bridge = nextCookies();

  return { ...bridge, hooks: { ...bridge.hooks, after: bridge.hooks.after.map((hook) => ({ ...hook, matcher: (ctx: Parameters<typeof hook.matcher>[0]) => !(ctx.path === '/get-session' && !ctx.context.returned) && hook.matcher(ctx) })) } };
};

export const auth = betterAuth({
  // The public address. Its origin is also Better Auth's one trusted origin (checked on every cookie-bearing POST), the Google redirect URI's host,
  // and the host next.config.ts hands Server Actions: all three move together (tests/blog-auth.test.mjs)
  baseURL: SITE_URL,
  basePath: '/api/auth',
  secret: BETTER_AUTH_SECRET,
  // Explicit model map (never usePlural): our tables are plural and the rate-limit table is auth_rate_limits
  database: drizzleAdapter(db(), { provider: 'pg', schema: { user: users, session: sessions, account: accounts, verification: verifications, rateLimit: authRateLimits } }),
  // No usage data leaves for the library's authors
  telemetry: { enabled: false },
  disabledPaths,
  hooks: { before: requireCaptcha },
  user: {
    // role is set by the server only: input: false keeps it out of anything a client sends (sign-up body, update-user)
    additionalFields: { role: { type: [...roles], required: false, defaultValue: 'reader', input: false } },
    // Gates every way an identity can arrive. Creating an account needs an allowlisted address (or open sign-up) or an open invitation; a provider that
    // does not vouch for the address is refused. Existing accounts keep signing in whatever the allowlist says
    validateUserInfo: async ({ user, source }, ctx) => {
      if (source.oauth && !providerEmailVerified(source.oauth.profile)) return { error: 'email_not_verified' };
      if (source.action === 'create-user' && !mayCreateAccount(user.email ?? '', signUpPolicy) && !(await invited(ctx.headers, source.method))) return { error: 'not_allowed' };
    },
  },
  socialProviders: googleEnabled && AUTH_GOOGLE_CLIENT_ID && AUTH_GOOGLE_CLIENT_SECRET
    ? { google: { clientId: AUTH_GOOGLE_CLIENT_ID, clientSecret: AUTH_GOOGLE_CLIENT_SECRET, prompt: 'select_account' } }
    : {},
  account: {
    // Not rewriting the account row on every sign-in is one less write; the tokens would be dropped by the hooks below either way
    updateAccountOnSignIn: false,
    accountLinking: { enabled: true, trustedProviders: ['google'] },
  },
  // Where a return from Google that lost its state ends. Every other one goes back to the page it came from, in its language (errorCallbackURL): this one
  // no longer knows it
  onAPIError: { errorURL: new URL(paths.signIn(routing.defaultLocale), siteUrl()).href },
  databaseHooks: {
    // Addresses are lowercase everywhere (invites compare against this column); the profile picture is not used, so it is not kept
    user: { create: { before: async (user) => ({ data: { ...user, email: user.email.toLowerCase(), image: null } }) } },
    // No IP address and no user agent are stored with a session
    session: { create: { before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }) } },
    account: {
      create: { before: async () => ({ data: noTokens }) },
      update: { before: async () => ({ data: noTokens }) },
    },
  },
  // Counters live in Postgres (serverless instances share nothing) and key on the client IP; off only for e2e, whose traffic is all 127.0.0.1
  rateLimit: {
    enabled: AUTH_RATE_LIMIT === 'on',
    storage: 'database',
    window: 10,
    max: 100,
    customRules: Object.fromEntries(signInPaths.map((path) => [path, unlessAddressUnknown(path)])),
  },
  advanced: {
    // Renaming the cookie prefix signs everyone out, so it is fixed now: ruta-opta.session_token (__Secure- on https)
    cookiePrefix: 'ruta-opta',
    // 'uuid', not a custom generator: Better Auth then leaves row ids to the schema's own default (uuid v7, db/schema.ts) and shapes the ids it
    // derives from a digest (the lock it takes the first time an unverified user signs in) as UUIDs, which the uuid columns accept. A function
    // makes those ids base64url and that sign-in fails with a 500
    database: { generateId: 'uuid' },
    ipAddress,
  },
  verification: {
    // The e-mail address is part of an OTP's identifier ("sign-in-otp-<email>"); stored hashed, it is not readable from the table
    storeIdentifier: 'hashed',
  },
  plugins: [
    ...(emailCodeEnabled ? [emailCode] : []),
    // Must be last: it lets Server Actions set the session cookie
    actionCookies(),
  ],
});
