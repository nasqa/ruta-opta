import 'server-only';
import { z } from 'zod';

// The only place (with a module's server.ts) that reads process.env. Parsed once at boot (instrumentation.ts): a missing or malformed
// variable stops the server with every problem listed, never a half-configured app. Production also refuses, here at runtime, what must
// never serve real readers: a stand-in adapter (except the art director's, which calls nothing), AUTH_RATE_LIMIT=off, and the secret that is
// public in .env.example. next.config.ts refuses the stand-ins at build too, but a variable scoped to the runtime only would pass the build
const adapter = <T extends [string, ...string[]]>(values: T) => z.enum(values);
const blankToUndefined = (value: unknown) => (value === '' ? undefined : value);
const optional = z.preprocess(blankToUndefined, z.string().min(1).optional());

// The secret in .env.example, which this repository publishes: it signs cookies and OAuth state and keys the stand-in upload signatures
export const publicExampleSecret = 'local-development-secret-not-for-use-0123456789';
// The one stand-in production may run (see ART_DIRECTOR_ADAPTER below); next.config.ts keeps the same list for the build
const callsNothing = new Set(['ART_DIRECTOR_ADAPTER']);

const schema = z
  .object({
    SITE_URL: z.url().default('http://localhost:3200'),
    DATABASE_URL: z.string().startsWith('postgres'),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(1),
    BETTER_AUTH_SECRET: z.string().min(32),
    // With AUTH_OPEN_SIGNUP=off only these addresses (comma-separated) may create an account, and it is required. With on, anyone may create a
    // reader account and the list is ignored (not read, not merged): publishers still come only from an invitation or grant-role.mjs. People who
    // already have an account keep signing in whatever it says
    AUTH_ALLOWLIST: z.preprocess(blankToUndefined, z.string().optional()),
    AUTH_OPEN_SIGNUP: z.enum(['on', 'off']).default('off'),
    // Better Auth's rate limits key on the client IP; e2e traffic all comes from 127.0.0.1 and turns them off here, never through NODE_ENV.
    // Production refuses 'off'
    AUTH_RATE_LIMIT: z.enum(['on', 'off']).default('on'),
    AUTH_GOOGLE_CLIENT_ID: optional,
    AUTH_GOOGLE_CLIENT_SECRET: optional,
    // off: no e-mail at all. The one-time code does not exist (its plugin is not registered, its routes answer 404, the sheet shows Google
    // only) and an invitation's link is shown once to the inviter instead of mailed. Google is then the only way in, so it is required
    MAIL_ADAPTER: adapter(['zeptomail', 'stand-in', 'off']),
    ZEPTOMAIL_TOKEN: optional,
    MAIL_FROM_ADDRESS: optional,
    CAPTCHA_ADAPTER: adapter(['turnstile', 'stand-in']),
    TURNSTILE_SECRET_KEY: optional,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: optional,
    STORAGE_ADAPTER: adapter(['r2', 'stand-in']),
    R2_ACCOUNT_ID: optional,
    R2_ACCESS_KEY_ID: optional,
    R2_SECRET_ACCESS_KEY: optional,
    // Two buckets: R2_BUCKET holds only the public prefixes (media/, og/) and is the one MEDIA_PUBLIC_BASE_URL's custom domain serves;
    // R2_PRIVATE_BUCKET holds uploads/ and staged/ and has no public address. A custom domain serves a whole bucket, so they must differ
    R2_BUCKET: optional,
    R2_PRIVATE_BUCKET: optional,
    MEDIA_PUBLIC_BASE_URL: z.preprocess(blankToUndefined, z.url().optional()),
    // No default, on purpose: an unset adapter must stop the boot, not become a purge that does nothing (a default would also slip past the
    // production build's refusal of *_ADAPTER=stand-in). The token carries the Cache Purge permission on the media zone and nothing else
    CACHE_PURGE_ADAPTER: adapter(['cloudflare', 'stand-in']),
    CLOUDFLARE_ZONE_ID: optional,
    CLOUDFLARE_PURGE_TOKEN: optional,
    // The bearer token of the retry for media_cleanup rows (POST /api/media-cleanup, called by a Netlify scheduled function). Unset, the route does not
    // exist (404) and the retry is inert; at least 32 characters when set
    MEDIA_CLEANUP_TOKEN: z.preprocess(blankToUndefined, z.string().min(32).optional()),
    ILLUSTRATION_ADAPTER: adapter(['elevenlabs', 'stand-in', 'off']).default('off'),
    ELEVENLABS_API_KEY: optional,
    // Proposes the three concepts a picture is made from. Its stand-in is a deterministic function that calls nothing and reads no secret, so
    // unlike every other stand-in it is allowed in production (next.config.ts exempts it by name), and it only runs when ILLUSTRATION_ADAPTER is
    // live: with 'off' the use cases refuse before they reach it. Add a value here, and drop the exemption, when a real art director exists
    ART_DIRECTOR_ADAPTER: adapter(['stand-in']).default('stand-in'),
    ILLUSTRATION_MONTHLY_CAP: z.coerce.number().int().min(0).default(60),
    ILLUSTRATION_AUTHOR_MONTHLY_CAP: z.coerce.number().int().min(0).default(12),
    // Folder for stand-in adapters (mail outbox, stored objects); e2e points it at a temp folder it reads
    STANDIN_DIR: z.string().default('.standin'),
    // Off until launch: every page answers X-Robots-Tag noindex and the sitemap is empty
    BLOG_INDEXING: z.enum(['on', 'off']).default('off'),
    // Where this code is known to run. Netlify sets CONTEXT only while building, so next.config.ts inlines it as BLOG_DEPLOY_CONTEXT and the
    // running function still knows it. Both are read by name in env() (Next inlines only member reads), as is NODE_ENV
    CONTEXT: optional,
    BLOG_DEPLOY_CONTEXT: optional,
    NODE_ENV: optional,
    // "This process is a local or CI run": stand-ins, no rate limit and the public secret are fine in a `next start` of a build (e2e, the budget,
    // a demo). It is in .env.example and nowhere else, and it cannot unlock a production context
    BLOG_LOCAL_RUN: z.enum(['on', 'off']).default('off'),
  })
  .superRefine((env, ctx) => {
    const need = (when: boolean, names: (keyof typeof env)[]) =>
      when && names.filter((name) => !env[name]).forEach((name) => ctx.addIssue({ code: 'custom', path: [name], message: 'required by the selected adapter' }));
    need(env.MAIL_ADAPTER === 'zeptomail', ['ZEPTOMAIL_TOKEN', 'MAIL_FROM_ADDRESS']);
    need(env.CAPTCHA_ADAPTER === 'turnstile', ['TURNSTILE_SECRET_KEY', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY']);
    need(env.STORAGE_ADAPTER === 'r2', ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PRIVATE_BUCKET', 'MEDIA_PUBLIC_BASE_URL']);
    if (env.STORAGE_ADAPTER === 'r2' && env.R2_BUCKET && env.R2_BUCKET === env.R2_PRIVATE_BUCKET) {
      ctx.addIssue({ code: 'custom', path: ['R2_PRIVATE_BUCKET'], message: 'must be another bucket than R2_BUCKET, whose custom domain would serve every private object' });
    }
    need(env.CACHE_PURGE_ADAPTER === 'cloudflare', ['CLOUDFLARE_ZONE_ID', 'CLOUDFLARE_PURGE_TOKEN', 'MEDIA_PUBLIC_BASE_URL']);
    need(env.ILLUSTRATION_ADAPTER === 'elevenlabs', ['ELEVENLABS_API_KEY']);
    need(Boolean(env.AUTH_GOOGLE_CLIENT_ID) !== Boolean(env.AUTH_GOOGLE_CLIENT_SECRET), ['AUTH_GOOGLE_CLIENT_ID', 'AUTH_GOOGLE_CLIENT_SECRET']);
    // With mail off and no Google nobody could sign in, publishers included: refused in every context, not only production
    if (env.MAIL_ADAPTER === 'off') {
      (['AUTH_GOOGLE_CLIENT_ID', 'AUTH_GOOGLE_CLIENT_SECRET'] as const)
        .filter((name) => !env[name])
        .forEach((name) => ctx.addIssue({ code: 'custom', path: [name], message: 'required when MAIL_ADAPTER=off: Google is then the only way to sign in' }));
    }
    need(env.AUTH_OPEN_SIGNUP === 'off', ['AUTH_ALLOWLIST']);

    // Production is the Netlify production context, named at build (CONTEXT) or by the build for the running function (BLOG_DEPLOY_CONTEXT). A
    // context that is known and not production (a deploy preview, development) is left alone; with none known, NODE_ENV=production is treated
    // as production unless the run says it is local. The messages name variables, never values
    const contexts = [env.CONTEXT, env.BLOG_DEPLOY_CONTEXT];
    const production = contexts.includes('production') || (!contexts.some(Boolean) && env.NODE_ENV === 'production' && env.BLOG_LOCAL_RUN !== 'on');
    if (!production) return;
    const refuse = (name: string, message: string) => ctx.addIssue({ code: 'custom', path: [name], message });
    Object.entries(env)
      .filter(([name, value]) => name.endsWith('_ADAPTER') && value === 'stand-in' && !callsNothing.has(name))
      .forEach(([name]) => refuse(name, 'a stand-in adapter is refused in production'));
    if (env.AUTH_RATE_LIMIT === 'off') refuse('AUTH_RATE_LIMIT', 'off is refused in production');
    if (env.BETTER_AUTH_SECRET === publicExampleSecret) refuse('BETTER_AUTH_SECRET', 'the secret published in .env.example is refused in production');
  });

export type Env = z.infer<typeof schema>;

// Lists variable names only, never their values
export const parseEnv = (source: Record<string, string | undefined>): Env => {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('\n  ');
  throw new Error(`Blog environment is incomplete or malformed:\n  ${problems}`);
};

let cached: Env | undefined;
// SITE_URL and BLOG_DEPLOY_CONTEXT are inlined by next.config at build, and NODE_ENV by Next; Next replaces only member reads, so they are read by
// name here, not through the spread
export const env = (): Env => (cached ??= parseEnv({ ...process.env, SITE_URL: process.env.SITE_URL, BLOG_DEPLOY_CONTEXT: process.env.BLOG_DEPLOY_CONTEXT, NODE_ENV: process.env.NODE_ENV }));
export const siteUrl = () => new URL(env().SITE_URL);
// Staging is the branch deploy of dev
export const isStaging = () => env().BLOG_DEPLOY_CONTEXT === 'branch-deploy';
