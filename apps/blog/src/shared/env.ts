import 'server-only';
import { z } from 'zod';

// The only place (with a module's server.ts) that reads process.env. Parsed once at boot (instrumentation.ts): a missing or malformed
// variable stops the server with every problem listed, never a half-configured app. Stand-ins are refused in Netlify's production
// context by next.config.ts, which sees CONTEXT at build.
const adapter = <T extends [string, ...string[]]>(values: T) => z.enum(values);
const blankToUndefined = (value: unknown) => (value === '' ? undefined : value);
const optional = z.preprocess(blankToUndefined, z.string().min(1).optional());

const schema = z
  .object({
    SITE_URL: z.url().default('http://localhost:3200'),
    DATABASE_URL: z.string().startsWith('postgres'),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(1),
    BETTER_AUTH_SECRET: z.string().min(32),
    // Until the privacy policy is approved only these addresses (comma-separated) may sign in; AUTH_OPEN_SIGNUP=on lifts it
    AUTH_ALLOWLIST: z.preprocess(blankToUndefined, z.string().optional()),
    AUTH_OPEN_SIGNUP: z.enum(['on', 'off']).default('off'),
    // Better Auth's rate limits key on the client IP; e2e traffic all comes from 127.0.0.1 and turns them off here, never through NODE_ENV
    AUTH_RATE_LIMIT: z.enum(['on', 'off']).default('on'),
    AUTH_GOOGLE_CLIENT_ID: optional,
    AUTH_GOOGLE_CLIENT_SECRET: optional,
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
    R2_BUCKET: optional,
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
    ART_DIRECTOR_ADAPTER: adapter(['stand-in']).default('stand-in'),
    ILLUSTRATION_MONTHLY_CAP: z.coerce.number().int().min(0).default(60),
    ILLUSTRATION_AUTHOR_MONTHLY_CAP: z.coerce.number().int().min(0).default(12),
    // Folder for stand-in adapters (mail outbox, stored objects); e2e points it at a temp folder it reads
    STANDIN_DIR: z.string().default('.standin'),
    // Off until launch: every page answers X-Robots-Tag noindex and the sitemap is empty
    BLOG_INDEXING: z.enum(['on', 'off']).default('off'),
  })
  .superRefine((env, ctx) => {
    const need = (when: boolean, names: (keyof typeof env)[]) =>
      when && names.filter((name) => !env[name]).forEach((name) => ctx.addIssue({ code: 'custom', path: [name], message: 'required by the selected adapter' }));
    need(env.MAIL_ADAPTER === 'zeptomail', ['ZEPTOMAIL_TOKEN', 'MAIL_FROM_ADDRESS']);
    need(env.CAPTCHA_ADAPTER === 'turnstile', ['TURNSTILE_SECRET_KEY', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY']);
    need(env.STORAGE_ADAPTER === 'r2', ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'MEDIA_PUBLIC_BASE_URL']);
    need(env.CACHE_PURGE_ADAPTER === 'cloudflare', ['CLOUDFLARE_ZONE_ID', 'CLOUDFLARE_PURGE_TOKEN', 'MEDIA_PUBLIC_BASE_URL']);
    need(env.ILLUSTRATION_ADAPTER === 'elevenlabs', ['ELEVENLABS_API_KEY']);
    need(Boolean(env.AUTH_GOOGLE_CLIENT_ID) !== Boolean(env.AUTH_GOOGLE_CLIENT_SECRET), ['AUTH_GOOGLE_CLIENT_ID', 'AUTH_GOOGLE_CLIENT_SECRET']);
    need(env.AUTH_OPEN_SIGNUP === 'off', ['AUTH_ALLOWLIST']);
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
// SITE_URL is inlined by next.config at build; Next replaces only member reads, so it is read by name here, not through the spread
export const env = (): Env => (cached ??= parseEnv({ ...process.env, SITE_URL: process.env.SITE_URL }));
export const siteUrl = () => new URL(env().SITE_URL);
