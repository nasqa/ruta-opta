# 0007. The blog is its own app, `apps/blog`

Status: proposed (owner review in the `feat/blog` pull request); built on `feat/blog` as described here, with what turned out differently under "Built differently from the first design". Supporting research: "Arquitectura del blog multiautor" (2026-12-20, outside the repo).

## Decision

A multi-author blog for Ruta Opta lives in a second workspace app, `apps/blog`, on the Trama Opta theme (the landing's), Next.js 16.5 with Cache Components, served later under `www.rutaopta.org/es/blog/*` by a Netlify 200 rewrite from the landing. That rewrite publishes the blog, so it ships in its own pull request.

- **Data:** Neon Postgres (aws-us-east-2) through Drizzle and the `pg` driver. Locally, dev, e2e and CI run PGlite behind `pglite-socket` (`npm run db:local -w apps/blog`): the same wire protocol and driver, no install, a fresh in-memory database per e2e run.
- **Identity:** Better Auth (pinned 1.7.31, which is above the 1.7.7 floor of the research) in our database: Google plus an e-mailed one-time code (no magic links), roles `reader`, `contributor`, `editor`, `admin`, publishers by invitation only, Turnstile on the sign-in sheet. Authorization is checked in the data layer and actions (`can(actor, action, resource)` in `src/shared/auth/policy.ts`), never in `proxy.ts`. Google's access, refresh and ID tokens are never stored: the app calls no Google API after sign-in, so `databaseHooks.account.{create,update}.before` null them on every write and the three routes that read them are closed (`tests/blog-auth.test.mjs` runs Better Auth's own callback code against a real database and reads the `accounts` rows).
- **Content:** Tiptap v3 MIT packages, stored as JSON, rendered on the server with `@tiptap/static-renderer` (readers get no editor JavaScript). Images upload to a private R2 prefix through a presigned URL; a server step re-encodes them without metadata and only processed variants are public. The OG card (1200×630, a baseline JPEG under 560 KB) is made at publish time (Satori through `next/og` with `renderer: 'sharp'`, sharp for the art and the encoding) and stored under a content-hashed key on the media host.
- **Publishing never deploys:** cached reads use `'use cache'` with `cacheTag`; publishing calls `updateTag` / `revalidateTag(tag, 'max')`.

## Why a separate app

- Cache Components is an app-wide switch; the landing does not use it and passes its e2e and JS budget as it is.
- The architecture note says each app loads one Trama theme and the landing never imports the platform's auth or data. The blog must look like the landing (Opta theme), not the platform.
- What cannot be undone is the identity (users keyed by an internal id, Better Auth tables, a cookie on `www.rutaopta.org`), not the folder. When the platform arrives it reuses the same database and session by moving the auth setup to `packages/auth` (needs Santiago's approval).

## One-way doors (reviewed before any parallel work)

- **Ids:** every row has an internal UUIDv7 (`src/shared/db/ids.ts`), also for Better Auth's tables (`advanced.database.generateId`). Identity is keyed on `users.id`; a provider's id lives only in `accounts.account_id`.
- **Authors are not users:** `authors` is the public byline with an immutable `handle` (a database trigger rejects any change) and a nullable, unique `user_id`. Deleting an account sets it null: published posts keep their byline. Co-authors are ordered (`post_authors.position`, unique per post and deferrable).
- **Slugs:** ASCII-folded, `^[a-z0-9]+(-[a-z0-9]+)*$` (a CHECK), a reserved list (`src/shared/slug.ts`), unique per locale. `slug_history` registers every slug an entity ever had, its current one included, keyed by `(entity_type, locale, slug)`: an old slug never goes to another entity and answers one 308 to the current URL. A published slug is locked.
- **Taxonomy:** one `terms` table with `kind` (`topic`, `territory`), translations in `term_translations`, territories keyed by DANE DIVIPOLA code (Chocó 27, Quindío 63, Valle del Cauca 76), `posts.primary_topic_id`, merge instead of delete. Format is a post column. No date archives and no dates in URLs.
- **Revisions:** a post holds its working draft (title, summary, body, `draft_taxonomy`); readers see `published_revision_id`. `post_authors`, `post_terms` and `posts.primary_topic_id` are the published state: only the publish and unpublish actions write them, in one transaction with the revision (which also snapshots them). Editing a published post changes nothing public until it is published again.
- **Slug registry writes:** a post's slug enters `slug_history` at first publish only (drafts never burn slugs), in the publish transaction; every term slug enters it in the same transaction that writes `term_translations`. `slug_history`'s key is the uniqueness authority.
- **Session and auth path:** Better Auth answers at `/api/auth/*`, outside `[locale]` and blog-neutral, so Google's redirect URI and the cookie survive the platform's arrival. The cookie prefix is `ruta-opta` (`advanced.cookiePrefix`), set now because renaming it signs everyone out. Better Auth gets an explicit model map, `{ user: users, session: sessions, account: accounts, verification: verifications, rateLimit: authRateLimits }`, never `usePlural`. E-mail addresses are stored lowercase everywhere.
- **Translations:** a post is in one locale; `posts.translation_group_id` (null for now) will link its versions for hreflang.

## URLs and route map

Pages (Spanish external paths; folders use English names, mapped in `src/i18n/routing.ts` like the landing):

| URL | Folder under `src/app/[locale]/blog/` | What |
|---|---|---|
| `/es/blog`, `/es/blog/pagina/{n}` | `page.tsx`, `page/[page]` | Index |
| `/es/blog/{slug}` | `[slug]` | A post, or an author when the segment starts with `@` (`%40`) |
| `/es/blog/{slug}/pagina/{n}`, `/es/blog/@{handle}/pagina/{n}` | `[slug]/page/[page]` | Author, next pages (a post has none: 404) |
| `/es/blog/tema/{slug}`, `/pagina/{n}` | `topic/[slug]` | Topic |
| `/es/blog/territorio/{slug}`, `/pagina/{n}` | `territory/[slug]` | Territory |
| `/es/blog/feed.xml`, `/es/blog/sitemap.xml` | route handlers | RSS (summaries), sitemap (empty until `BLOG_INDEXING=on`; not prerendered) |
| `/es/blog/entrar` | `sign-in` | Sign-in sheet (Google, e-mailed code) |
| `/es/blog/cuenta` | `account` | The reader's account; delete it |
| `/es/blog/invitacion/{token}` | `invite/[token]` | Accept an invitation (Referrer-Policy: no-referrer) |
| `/es/blog/escritorio` | `desk` | The publisher's posts |
| `/es/blog/escritorio/nuevo` | `desk/new` | Start a post |
| `/es/blog/escritorio/{id}` | `desk/[id]` | The editor (phone first, autosave, details, submit, publish, unpublish) |
| `/es/blog/escritorio/{id}/vista-previa` | `desk/[id]/preview` | Preview of the working draft |
| `/es/blog/escritorio/{id}/ilustraciones` | `desk/[id]/illustrations` | Illustration candidates, choose, review |
| `/es/blog/desk/{id}/illustrations/preview/{generation}.webp` | `desk/[id]/illustrations/preview/[file]` | Private candidate image: a route handler, so no Spanish name, and the `.webp` keeps the proxy off it |
| `/es/blog/escritorio/equipo` | `desk/team` | Roles and invitations |
| `/api/auth/*` | `src/app/api/auth/[...all]/route.ts` (outside `[locale]`) | Better Auth; `/api/auth/sign-in-options` tells the sheet which providers are on |
| `/blog-static/standin-media/*`, `/api/standin-storage/*` | `src/app/blog-static/standin-media`, `src/app/api/standin-storage` | The stand-in object store's two faces (dev and e2e only; both answer 404 with any other `STORAGE_ADAPTER`) |
| anything else under a locale | `[locale]/[...rest]` | The localized 404 page |

There is no topics or territories screen yet: taxonomy is picked in the editor and managed in the database. "Review" is a state of the post (`in_review`) handled in the editor, not a route.

Static assets are served under `/blog-static` (`assetPrefix` for `/_next/static`, `images.path: '/blog-static/_next/image'` for the optimizer, which `assetPrefix` does not move: without it the footer's `next/image` asked the landing for `/_next/image`), so the landing's rewrites of `/es/blog/*`, `/blog-static/*` and `/api/auth/*` cannot collide with its own `/_next/`. Nothing else may sit at the site root: `apps/blog` has no `public/` folder and no root metadata file, a file added to `public/` must live in `public/blog-static/`, and `tests/blog-config.test.mjs` fails otherwise (spike 6, 2026-12-20: 179 requests over 8 pages came from the right app behind an edge-first imitation of Netlify). Term pages with fewer than 3 posts are `noindex`. Until launch every page answers `X-Robots-Tag: noindex` (`BLOG_INDEXING=off`). All URLs are built by one helper (`src/shared/paths.ts`), so the `@` shape can fall back to `/es/blog/autor/{handle}` in one place if the routing spike fails (Santiago decides).

## Code layout

`src/shared/` holds the infrastructure every module needs and no domain logic: `env.ts` (fail-closed environment schema), `db/` (Drizzle client, schema, ids), `auth/` (the Better Auth instance and `getActor()`), `adapters/ports.ts` (mail, captcha, storage seams with live and stand-in adapters), `slug.ts`, `cache-tags.ts`, `paths.ts`, `rich-text/` (the one Tiptap extension list both the editor and the server renderer use). Because modules may not import each other, authorization and the database must sit below them. **This is new shared code in a new app, not a promotion; Santiago confirms it in review.**

Modules (`src/modules/<name>`, entry points `index.ts`, `server.ts`, `actions.ts`):

| Module | Owns | Workstream |
|---|---|---|
| `reader` | public queries and DTOs behind `'use cache'`, the Tiptap static rendering and its closed validator use, JSON-LD, feed, sitemap, share links, the slug-history 308s | A |
| `accounts` | sign-in sheet, invitations, roles and the team page, the account page, account deletion | B |
| `editor` | drafts and autosave, revisions, slug choice, taxonomy picker, readiness, submit/publish/unpublish in one transaction, the OG card | C |
| `media` | presigned uploads, re-encoding without metadata (EXIF, GPS, XMP, ICC stripped; the original deleted), variants, the image dialog | C |
| `illustrations` | `IllustrationProvider` and art-director ports, the ElevenLabs adapter (never called without a key) and the deterministic stand-ins, style presets and `style_versions`, generations, caps, the review gate, the desk panel | D |
| `reactions` | "Apoyo": cached public count, the reader's own state, toggle | E |
| `site-shell` | the blog's header and footer, duplicated from the landing for now | A |

Scripts (`apps/blog/scripts`): `local-db.mjs` (PGlite behind pglite-socket), `migrate.mjs` (advisory lock, then `sync-styles.mjs`), `seed.mjs`, `grant-role.mjs`, `test-server.mjs` (the e2e and budget server), `e2e-data.mjs`.

## Migrations

`drizzle-kit generate` writes them; `scripts/migrate.mjs` applies them. Never `push`.

| File | What |
|---|---|
| `0000_init.sql` | Every table (20): Better Auth's (`users`, `sessions`, `accounts`, `verifications`, `auth_rate_limits`), `invites`, `authors`, `terms` and `term_translations`, `media_assets`, `posts`, `post_revisions`, `slug_history`, `post_terms`, `post_authors`, `reactions`, `style_versions`, `generations`, `action_limits`, `audit_events`; the CHECKs (slug shape and others) |
| `0001_guards.sql` | What Drizzle cannot express: the immutable-handle and immutable-slug-history triggers and the deferrable unique on `post_authors.position` |
| `0002_illustration_draft_alt.sql` | `generations.draft_alt`: the alt text an illustration is chosen with stays a draft until an editor's review copies it |
| `0003_revision_cover_alt.sql` | `post_revisions.cover_alt`: a published page shows the cover's alt from its revision, never live from `media_assets` |

## Environment and adapters

`src/shared/env.ts` parses every variable at boot and lists every problem by name. Each outside service has an adapter switch: `MAIL_ADAPTER` (`zeptomail`, `stand-in`, `off`), `CAPTCHA_ADAPTER` (`turnstile`, `stand-in`), `STORAGE_ADAPTER` (`r2`, `stand-in`), `ILLUSTRATION_ADAPTER` (`elevenlabs`, `stand-in`, `off`), `ART_DIRECTOR_ADAPTER` (`stand-in` until a provider is chosen). Ports with live and stand-in adapters live in `src/shared/adapters` (mail, captcha, storage); the illustration provider and art director are ports of their module. Google sign-in is on only when both its variables are set. `AUTH_ALLOWLIST` limits sign-in to test identities until the policy is approved (enforced in a user-create hook, so Google is covered too). `AUTH_RATE_LIMIT=off` exists only for e2e, whose traffic all comes from 127.0.0.1 (production refuses it, see "After the security review"). Netlify's production context refuses any `stand-in` at build, except `ART_DIRECTOR_ADAPTER`: its only value is the stand-in, a deterministic function that calls no service, so production may run it until a real art director exists, and it runs only when `ILLUSTRATION_ADAPTER` is live (the use cases answer `disabled` before they reach it). e2e runs every stand-in, on its own port, with blank live keys.

## The public address, origins and the landing's rewrite

`SITE_URL` is the one public address: canonical links, the sitemap and feed, Open Graph URLs, Better Auth's `baseURL` (so Google's redirect URI is `https://www.rutaopta.org/api/auth/callback/google`) and its one trusted origin, and `experimental.serverActions.allowedOrigins` (the host of `SITE_URL`, port included) all read it, and a test fails if any source file takes the address from anywhere else. `next.config.ts` resolves it at build and inlines it: an explicit `SITE_URL` wins; without one a deploy preview or branch deploy uses `DEPLOY_PRIME_URL` and a local build uses `URL`; a production build without one stops, because Netlify's `URL` on the blog site is its own `*.netlify.app` host. Production sets `SITE_URL=https://www.rutaopta.org` in the Production context only (a preview that inherited it would name production). Next rejects a Server Action whose `Origin` host differs from the host it sees, which is what happens behind a rewrite, hence `allowedOrigins`; the blog site's own host is therefore not an origin sign-in or an action accepts, and the blog is used through the landing's rewrite. The landing's rewrite pull request (separate, never merged here) must also keep its proxy off `/es/blog`, `/blog-static` and `/api/auth`: see `docs/runbooks/blog-infra.md`.

## Built differently from the first design

- **Ids:** Better Auth runs with `advanced.database.generateId: 'uuid'`, not a function. A function made the ids it derives from a digest (the lock it takes the first time an unverified user signs in) base64url, and that sign-in failed with a 500. Row ids are still UUIDv7, from each column's `$defaultFn(newId)` in the schema, so the rule above holds for every table.
- **Captcha:** a `hooks.before` middleware on the resolved endpoint (`/email-otp/send-verification-otp`, `/sign-in/social`) calls our `CaptchaPort`, not Better Auth's captcha plugin: the stand-in answers in dev and e2e with no outside request and no fake `siteverify` route in production. `/sign-in/email-otp` needs none (the code is the proof; Turnstile tokens are single use).
- **The reader's own state** ("did I support this post") is a Server Action called after hydration, not read while rendering: `ensureStatic = 'navigation'` forbids `cookies()` in the route, which is what keeps real 404s and a cached page for every reader.
- **What a published page shows comes from the revision.** Cover and alt text are read from `posts.published_revision_id`'s revision (`post_revisions.cover_media_id`, `cover_alt`, migration 0003), not live from the media record, so a contributor changing an alt changes nothing public until an editor publishes.
- **Illustrations keep a draft alt** (`generations.draft_alt`, migration 0002): choosing a candidate and writing its alt is a draft, and only the editor-gated review copies it; the review is bound to the alt and version the editor saw, and an empty alt means "alt required".
- **Art director:** its stand-in is allowed in production (see Environment and adapters).
- **Editors and admins edit and submit any draft**, not only their own, so they can review and correct what contributors write.
- **No `"type": "module"`** in `apps/blog/package.json`: it breaks the e2e (`__dirname`, JSON imports without attributes), so `MODULE_TYPELESS_PACKAGE_JSON` warnings remain for the scripts that import TypeScript.

## After the security review of 2026-12-20

- **Sign-in rate limits and an unknown client address.** Better Auth counts a request before our captcha hook runs, and a request with no usable address shares one bucket per path, so anonymous requests could lock every reader out of signing in. `rateLimit.customRules` on the three sign-in paths returns `false` (not counted, logged once) when `x-nf-client-connection-ip` does not carry a single valid IP, and the library's own rule otherwise. Guessing stays bounded by the captcha on every code sent and 3 attempts per code. Whether the header survives the landing's rewrite is an owner check on a deploy preview (runbook, "Mounting under the landing"); `tests/blog-auth.test.mjs` drives the real router for both cases.

- **Google's tokens and the routes nobody calls.** The token hooks cover every write path, but `/link-social` on an already-linked account was a route a signed-in person could call that writes through the update path, and `/refresh-token` would keep a stored token fresh. So the app closes every Better Auth route it does not call (account linking and listing, the tokens, the session management, the password and e-mail-and-password family, the profile and deletion routes) and keeps open the sheet's four calls, Google's return, and the read-only `/get-session`, `/ok` and `/error`. Server code calls `auth.api` directly and is unaffected. `/reset-password/:token` cannot be closed (`disabledPaths` matches whole paths); it only redirects, to a trusted origin, when a `reset-password:` row exists, which nothing writes. A test lists the library's routes, so an upgrade that adds one has to be classified.

- **The production guard also runs when the function boots.** The build refused stand-ins only in Netlify's production context, and a variable scoped to the runtime and not to the build would have passed it, as would `AUTH_RATE_LIMIT=off` (not guarded at all) or the secret published in `.env.example` (which signs cookies and keys the stand-in upload signatures). `src/shared/env.ts` now refuses all three when the context is `production`, named at build and inlined for the function as `BLOG_DEPLOY_CONTEXT` because Netlify's `CONTEXT` is a build-time variable, or when no context is known and `NODE_ENV=production` without `BLOG_LOCAL_RUN=on`. `.env.example` carries that flag, so e2e, the budget, CI and a demo `next start` run as before, and it cannot unlock a known production context. A preview or development with a known non-production context keeps its stand-ins. The art director's stand-in stays exempt (see above).

- **Asking for a code takes the same time for every address.** The answer was already `{"success":true}` for all of them, but only an address that may sign in got a mail, and Better Auth awaits the send, so the round trip to the provider (about 400 ms in the test, against about 30 ms for a stranger) said which addresses were allowlisted or had an account. The send now starts at once and the request waits out a floor of 1.5 s (`codeRequestMs`) whether or not a mail went out. Not `after()`: the installed Next docs call it best-effort and send mail to a background job. A send that outlives the floor may be cut off with the function and a reader asks again; a failed send is logged and changes neither the answer nor the time (it used to be swallowed by Better Auth, with the same effect). `tests/blog-auth.test.mjs` measures both over a stand-in provider network, including a failing and a slower-than-the-floor provider.

- **The migrate workflow's database URL is a step-level secret.** It was the job's `env`, so `npm ci` (which runs the install scripts of the whole dependency tree and the root `prepare`) and every action saw the Neon owner credential. It is now set only on the guard step and on the migration step; the backup workflow already scoped its own. `tests/blog-infra.test.mjs` fails when the job-level env holds it or a third step reads it.

## Measured on Next 16.5.3

- **A malformed percent-escape in the path** (`/es/blog/%zz`, `/es/%zz`, `/blog-static/%zz`, `/api/auth/%zz`, `/_next/%zz`) answered 500 text/plain "Internal Server Error" before any page ran: Next's router raises a `DecodeError`, asks for a `/400` page that an app-router app does not have, and falls back to a bare 500. A rewrite from the proxy does not avoid it, because Next decodes the original path again to apply the rewrite. The blog's `src/proxy.ts` now answers 404 itself, with no body, for every path its matcher covers (pages and the locale root), tested on the built server. The auth API, the assets and `/_next/` are outside the matcher on purpose and stay a 500 from Next; that is Next's behaviour, not ours to change, and nothing links to such an address. A `%25zz` reaches the page as `%zz` and `parseSegment` makes it a 404. The landing's own paths behave the same way (untested there).
- **`generateStaticParams` and `sitemap.xml`:** a file named `sitemap.xml` is Next's metadata convention and ignores `generateStaticParams`, so it is the one reader route that runs per request, over a cached read.
- **Before `ensureStatic = 'navigation'`,** the first request for an unprerendered slug answered 200 with the App Shell and streamed the 404 after the headers; with it the status is real.

## Infrastructure as code (no Terraform or Pulumi yet)

`apps/blog/netlify.toml` with an `ignore` rule like the landing's; Drizzle migrations applied by `scripts/migrate.mjs` under an advisory lock, from a CI job with a concurrency group; R2 CORS and lifecycle as JSON applied with wrangler; a nightly encrypted `pg_dump` to a private bucket with a restore drill; `docs/runbooks/blog-infra.md` for the consoles. Reopen Terraform when the platform arrives.

## Second-app consequences

dependency-cruiser (`npm-no-pkg`) adopted; boundaries config covers `apps/blog`; the blog's own Lighthouse budget (`apps/blog/lighthouserc.json`, 199,680 bytes of script per reader route, the landing's; measured 172 KB on lists and 176 KB on posts and authors on 2026-12-21; it only goes down); a `blog` job in `check.yml` that builds, runs the e2e (4 projects: desktop and phone, light and dark, plus two editor projects) and the budget on PGlite with every adapter a stand-in; `.claude/stack.md` updated.
