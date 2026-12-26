# Blog infrastructure: the consoles, the secrets, the backups

What is in the repository and what is not. In the repository: `apps/blog/netlify.toml`, the R2 files in `apps/blog/infra/`, the three workflows (`check.yml`'s `blog` jobs, `blog-migrate.yml`, `blog-backup.yml`) and this runbook. In the consoles, by hand and only by the owner: everything below. Nothing here has been created yet: each section is a checklist, and the workflows stay inert (green, with a notice) until their secrets exist.

Decision record: `docs/decisions/0007-blog-app.md`. The restore drill is `docs/runbooks/blog-restore-drill.md`. Media for the landing is `docs/media.md` and shares nothing with this.

Conventions: `<angle brackets>` are values you choose or copy from a console; a secret is never pasted into a command line, a chat or a commit (use `read -rs VAR` or the console's own field); every check is something you can run or see.

## Inventory

| Service | What for | Who creates it | Where its secrets live |
|---|---|---|---|
| GitHub (`nasqa/ruta-opta`) | CI, migrations, nightly backup | exists | Settings, Secrets and variables, Actions |
| Netlify, a second site for `apps/blog` | serves the blog behind the landing's rewrite | owner | the site's environment variables |
| Neon, project in `aws-us-east-2` | Postgres | owner | Netlify (pooled) and GitHub (direct) |
| Cloudflare R2 | a public media bucket (only the copies a published post shows, behind a custom domain), a private media bucket (uploads and their variants, no public address) and a private backup bucket | owner | Netlify (media), GitHub (backup) |
| Cloudflare, the media host's zone | the cache purge that follows a deletion | owner | Netlify (`CLOUDFLARE_PURGE_TOKEN`) |
| Cloudflare Turnstile | captcha on the sign-in sheet | owner | Netlify |
| Google Cloud, OAuth client | "Sign in with Google" | owner | Netlify |
| Zoho ZeptoMail | the e-mailed one-time code and invitations (optional: with `MAIL_ADAPTER=off` the blog runs on Google alone) | owner | Netlify |
| ElevenLabs | illustrations (later) | owner | Netlify |

Writing down who pays and who can recover each account (billing owner, recovery e-mail, expiry dates of tokens) belongs in the owner's password manager, not here.

## Environment: one owner per key

The contract is `apps/blog/src/shared/env.ts` (the app stops at boot and lists every missing or malformed name, never a value) and `apps/blog/.env.example`. Production values live **only** in Netlify (the blog site), except the seven GitHub secrets at the end. The same key must not exist in both stores.

Netlify, blog site, **Production context only** (see "Netlify" for why previews are off):

| Variable | Secret | Value |
|---|---|---|
| `NASQA_PACKAGES_TOKEN` | yes | read-only GitHub Packages token, scope Builds, as on the landing's site |
| `DATABASE_URL` | yes | Neon pooled URL of the runtime role (host contains `-pooler`) |
| `SITE_URL` | no | `https://www.rutaopta.org`. Scope Builds, and **Production context only**: set for all contexts, a preview would name production in its canonical links and Better Auth's base URL, and sign-in on it would fail. The build stops without it in production. Inlined at build: changing it needs a rebuild |
| `BETTER_AUTH_SECRET` | yes | at least 32 characters: `openssl rand -base64 48` |
| `AUTH_ALLOWLIST` | no | required while `AUTH_OPEN_SIGNUP` is off: the only addresses that may create an account. With `on` it is ignored entirely (not read, not merged): leave it unset |
| `AUTH_OPEN_SIGNUP` | no | `on` lets anyone create a **reader** account (the public launch); publishers still come only from an invitation or `grant-role.mjs`. Only with the owner's yes and the policy published |
| `AUTH_GOOGLE_CLIENT_ID`, `AUTH_GOOGLE_CLIENT_SECRET` | secret | both or neither; **required** when `MAIL_ADAPTER=off` (the app does not boot without them, in any context: with neither there is no way in) |
| `MAIL_ADAPTER` | no | `zeptomail`, or `off` until ZeptoMail's domain verifies. `off`: the e-mailed code does not exist (its plugin is not registered, its routes answer 404, the sheet shows Google only) and an invitation's link is shown to the inviter instead of mailed. Switching to `zeptomail` later is these three variables and a redeploy, plus the policy's mail paragraph |
| `ZEPTOMAIL_TOKEN` | yes | ZeptoMail send-mail token (only with `zeptomail`) |
| `MAIL_FROM_ADDRESS` | no | an address on the verified domain (only with `zeptomail`) |
| `CAPTCHA_ADAPTER` | no | `turnstile` |
| `TURNSTILE_SECRET_KEY` | yes | the widget's secret |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | no | the widget's site key. Inlined at build: scope Builds |
| `STORAGE_ADAPTER` | no | `r2` |
| `R2_ACCOUNT_ID` | no | the Cloudflare account id |
| `R2_BUCKET` | no | the **public** media bucket: `media/` and `og/` only, the one the custom domain serves |
| `R2_PRIVATE_BUCKET` | no | the **private** media bucket: `uploads/` and `staged/`, no custom domain, no public development URL. Must differ from `R2_BUCKET` (the app refuses one bucket for both) |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | yes | the upload token's S3 key pair, Object Read & Write on those two buckets only (see "R2") |
| `MEDIA_PUBLIC_BASE_URL` | no | the public bucket's custom domain, e.g. `https://img.rutaopta.org` |
| `CACHE_PURGE_ADAPTER` | no | `cloudflare`. No default: unset, the app does not start |
| `CLOUDFLARE_ZONE_ID` | no | the zone that serves the media host |
| `CLOUDFLARE_PURGE_TOKEN` | yes | an API token with only **Zone, Cache Purge, Purge**, limited to that zone (see "Deleting media") |
| `MEDIA_CLEANUP_TOKEN` | yes | at least 32 characters: `openssl rand -base64 48`. Scope **Functions** as well as Runtime (see "Deleting media") |
| `ILLUSTRATION_ADAPTER` | no | `off` (also the default) until ElevenLabs is bought and the privacy actions close. Off, every illustration use case refuses (reads included), the desk shows no panel and the publish gate passes a post with no illustration |
| `ELEVENLABS_API_KEY` | yes | only with `ILLUSTRATION_ADAPTER=elevenlabs` |

Leave **unset** in production: `ART_DIRECTOR_ADAPTER` (its only value is `stand-in`, a function that calls no service; the production build refuses every other `*_ADAPTER=stand-in` but exempts this one by name, and it runs only when `ILLUSTRATION_ADAPTER` is live), `STANDIN_DIR`, `BETTER_AUTH_URL`, `BETTER_AUTH_TRUSTED_ORIGINS`, `AUTH_RATE_LIMIT` (on), `BLOG_LOCAL_RUN` (only `.env.example` sets it: never here), `BLOG_INDEXING` (off until launch; flipping it needs a rebuild), `DATABASE_POOL_MAX` (1).

What the production context refuses: the build stops on a stand-in adapter (any `*_ADAPTER`, by name: mail, captcha, storage, cache purge, illustrations; except the art director's) or `AUTH_RATE_LIMIT=off`, and the function refuses to boot on those or on `BETTER_AUTH_SECRET` equal to the value published in `.env.example`, listing the variable names. `CACHE_PURGE_ADAPTER` has no default: unset, the function does not boot either. Netlify names the context only while building, so the build inlines it for the running function (`BLOG_DEPLOY_CONTEXT`); a variable that exists at runtime but not at build still stops the boot. Deploy previews are not guarded (they may run stand-ins), which is one more reason to keep them off until the per-context check above.

Scopes on Netlify's free tier and per-context secrets are unresolved (research note `infra-iac.md`, 2026-12-20): look at the variable form once. If a secret can be pinned to the Production context, do that. If not, deploy previews would build with production secrets: keep them off (below).

GitHub, repository secrets (the workflows read them by these names and nothing else; each workflow ends green with a notice while its secrets are missing, and the backup fails loudly if only some are set):

| Secret | Used by | Value |
|---|---|---|
| `BLOG_DATABASE_URL_UNPOOLED` | migrate, backup | Neon direct URL (no `-pooler`) of a role that owns the schema |
| `BLOG_BACKUP_AGE_RECIPIENT` | backup | an age **public** key (starts `age1`) |
| `BLOG_BACKUP_R2_ACCOUNT_ID` | backup | Cloudflare account id |
| `BLOG_BACKUP_R2_BUCKET` | backup | the private backup bucket's name |
| `BLOG_BACKUP_R2_ACCESS_KEY_ID`, `BLOG_BACKUP_R2_SECRET_ACCESS_KEY` | backup | S3 key pair of a token limited to that bucket |

## GitHub

- [ ] Repository secrets above, added as the consoles below produce them. The workflows run on the default branch only for `schedule`; add and merge them first.
- [ ] Settings, Code security: secret scanning and push protection on (this repository is public; they are the net, not the plan).
- [ ] Actions, General: "Require approval for first-time contributors" or stricter. A fork's pull request never receives secrets, and `blog-migrate.yml` and `blog-backup.yml` run only on `main`.
- [ ] If the branch ruleset lists required checks, add the new job's name `blog` beside `check`.
- [ ] **Schedules stop after 60 days without repository activity** in a public repository. Put a recurring reminder every month: open Actions, `blog-backup`, and confirm the last run is under 36 hours old. A paused schedule is re-enabled with one click.

Verify: `gh secret list` shows names only. Run `blog-backup` once with "Run workflow" after the secrets exist, and `blog-migrate` too.

## Netlify

The blog is its own site, in the same team as the landing (a rewrite between sites only works inside one team).

- [ ] Add new site, import `nasqa/ruta-opta`, **package directory `apps/blog`** (the dashboard field; it has no file or API equivalent). Site name of your choice: it becomes the rewrite target `https://<blog-site>.netlify.app`.
- [ ] Build settings come from `apps/blog/netlify.toml` (command `npm run build -w apps/blog`; `ignore` rebuilds only when `apps/blog`, the root `package.json` or `package-lock.json` change). `.npmrc` installs `@nasqa/*` from GitHub Packages with `NASQA_PACKAGES_TOKEN`: set the same variable (a read-only packages token, scope Builds) on this site as on the landing's.
- [ ] Site configuration, Build and deploy: **Deploy Previews: none**, and Branch deploys off. On the Free and Personal plans a variable has one value for every deploy context and every scope (per-context values and scope limits are Pro features, Netlify's pricing page, read 2026-12-20), so a preview would build and run with production's database and keys.
- [ ] Build and deploy, "Deploy requests from forks": **Require approval**. Never "Build without restrictions" (the repository is public).
- [ ] Environment variables from the table above. `netlify env:import` sets every variable in a `.env` file for all scopes (the build needs the database too) and all contexts, and **prints a table of every key and value** (its source, `src/commands/env/env-import.ts`): send its output to `/dev/null`, import a copy of the file without `DATABASE_URL_UNPOOLED` (the owner's direct URL never goes to Netlify), and list the keys back with `netlify env:list --json` piped to a one-liner that prints only `Object.keys`. `env:set` asks before overwriting unless `--force`, and echoes the value unless `--secret`. Do not set `URL`, `CONTEXT` or `DEPLOY_PRIME_URL`: Netlify owns them.
- [ ] Project configuration, General, Visitor access, **Project visibility: Public** for production deploys (previews stay private). A private project answers with Netlify's login page, which would break the landing's rewrite and Google's callback. Teams created on or after 2026-07-28 make new projects private by default, and the setting can change only after one successful production deploy.
- [ ] Do not add a domain. The blog answers on `https://<blog-site>.netlify.app` only for the landing's rewrite and for you; `www.rutaopta.org` stays the landing's.
- [ ] After the first deploy, Functions on the dashboard lists `media-cleanup` with the schedule `*/15 * * * *` (see "Deleting media: the cleanup queue"); `apps/blog/netlify.toml` points the site at `apps/blog/netlify/functions`, because the base directory is the repository root.
- [ ] The first production deploy is a smoke test on the blog's own host: `SITE_URL=https://<blog-site>.netlify.app` (Better Auth's origin and Google's redirect URI follow it), `AUTH_OPEN_SIGNUP=off` with `AUTH_ALLOWLIST` naming the testers (nobody else may create an account before the policy that covers accounts is published) and `BLOG_INDEXING=off`. The launch deploy sets `SITE_URL=https://www.rutaopta.org`, and `AUTH_OPEN_SIGNUP` and `BLOG_INDEXING` to `on`, right before the landing's rewrite goes live. Each production deploy costs 15 credits on the credit-based plans; deploy previews, branch deploys, failed deploys and rollbacks cost none (Netlify, "How credits work", updated 2026-12-10).
- [ ] **First admin:** sign in once with Google, then run `node --env-file=<prod env file> apps/blog/scripts/grant-role.mjs <address> admin` from a laptop (it reads `DATABASE_URL_UNPOOLED` and prints the host, never the URL). The script stops for an address with no account: with `MAIL_ADAPTER=off` a row it created would be an unconfirmed address, and Better Auth refuses to link Google to one. `--precreate` is only for runs with the e-mailed code.

Verify: Deploys shows the last build; `curl -sI https://<blog-site>.netlify.app/es/blog | grep -i x-robots-tag` says `noindex`.

## Mounting under the landing (spike 6)

`www.rutaopta.org/es/blog/*`, `/blog-static/*` and `/api/auth/*` belong to the blog through the landing's `netlify.toml`. Measured on 2026-12-20 with two local servers behind an edge-first proxy that imitates Netlify: every page and asset the blog serves today (179 requests over 8 pages) came from the right app, with no subresource error, and cross-zone links are full document loads. The landing's pull request that publishes the blog needs these, none of which exists yet:

1. **Six rewrites** in `apps/landing/netlify.toml`, each `status = 200`, `force = true`, placed above the landing's own rules: `/es/blog` and `/es/blog/*` to `https://<blog-site>.netlify.app/es/blog` and `/es/blog/:splat`, and the same two for `/en/blog` (in a release the blog deploys first: until it serves English, these answer 404); `/blog-static/*` to `.../blog-static/:splat`; `/api/auth/*` to `.../api/auth/:splat`. The bare `/es/blog` is its own rule because splat matching of it is not documented.
2. **The landing's proxy must leave the blog's paths alone.** Netlify runs the proxy before the rewrites. Today `/blog-static/x` and `/blog-static/_next/image` answer `307` to `/es/blog-static/...` with `Set-Cookie: NEXT_LOCALE=es`, and `/es/blog*` picks up that cookie: a cookie on readers of a page that promises none. The matcher in `apps/landing/src/proxy.ts` gains `es/blog(?:/|$)|blog-static(?:/|$)` in its negative lookahead, with a test beside the existing matcher test in `tests/analytics-wiring.test.mjs`. A ready patch is in the working notes of this build; it is not committed because it changes the landing, which needs its own review.
3. **Blog configuration the mount needs** (blog side): `images: { path: '/blog-static/_next/image' }`, already in `next.config.ts` since the footer's horizon is the first raster `next/image` (without it the page asks for `/_next/image`, which the landing answers with a 404; `e2e/smoke.spec.ts` fails on any `/_next/` request; the blog's own server answers the prefixed path, checked with `next start`), files under `public/` placed in `public/blog-static/` (none exist today; `tests/blog-config.test.mjs` fails on a file anywhere else in `public/` and on a root metadata file in `src/app`), `experimental.serverActions.allowedOrigins`, the host of `SITE_URL` (`www.rutaopta.org`: a Server Action behind a rewrite sees a different host than the browser's Origin, and Next rejects the mismatch), and Better Auth's base URL and its one trusted origin, also `SITE_URL`. All three come from the same variable, so there is nothing else to set; `BETTER_AUTH_URL` and `BETTER_AUTH_TRUSTED_ORIGINS` stay unset (Better Auth would add whatever they hold). The blog site's own `*.netlify.app` host is therefore not an origin sign-in or a Server Action accepts: use it only through the rewrite.
4. **The landing keeps `robots.txt` and `sitemap.xml`.** The blog's sitemap is referenced from the landing's, not served at the root.
5. **Do not copy the landing's `*.netlify.app` to www redirect** into `apps/blog/netlify.toml`: it would send the landing's rewrite to www and loop.
6. **`/api/media-cleanup` is not mounted on the landing** and must not be: the scheduled function calls it on the blog site's own address (`context.site.url`), with a bearer token, and a route handler is not subject to the Server Action origin check. Only `/api/auth/*` is rewritten.

**Owner item before the first real sign-in: check `x-nf-client-connection-ip` behind the rewrite on a deploy preview.** The blog limits sign-in attempts per client address, and reads that address only from this header (`ipAddress.ipAddressHeaders` in `src/shared/auth/server.ts`). Nothing local can say what the blog's function receives when the request came through the landing's rewrite. With the preview of both sites up, send four POSTs to `/api/auth/sign-in/social` from one device, then one from another network (a phone on mobile data), and read `select key from auth_rate_limits order by last_request desc limit 10;` in Neon:

- Each device's own public address as the start of its key (`203.0.113.20|/sign-in/social`): correct, nothing to do.
- No row for these requests, and `auth: no client address on /sign-in/social` in the function's log: the header does not arrive. The three sign-in paths are then not rate limited at all (deliberate: see below), and guessing is bounded only by the captcha on every code sent and 3 attempts per code. Fix the topology or point `ipAddressHeaders` at the header that does carry the reader's address.
- Both devices under the same key: the header carries the landing's edge address, so all readers share one limit (10 codes a minute for everyone). Same fix, and until then raise nothing: this fails closed for readers, not open.

Why the three sign-in paths (`/email-otp/send-verification-otp`, `/sign-in/email-otp`, `/sign-in/social`) skip the limit when the address is unknown: Better Auth counts a request before our captcha check runs, and with no address it puts every client in one bucket per path, so one anonymous client could lock every reader out without solving a captcha. Every other path keeps the shared bucket as its floor. The skip is logged once per path and instance.

Not measured locally, to check on the first real deploy: Netlify's edge function before the rewrites, the Netlify runtime serving `/blog-static/_next/static/*` and the image path, `x-forwarded-host` on a rewrite, the 26-second timeout and the one-hop limit.

## Neon

- [ ] Create the project, region **aws-us-east-2** (the rest of the stack and the privacy register assume it), a current Postgres major (Neon offers 14 to 19 and defaults to 18 on 2026-12-20; the backup job installs `pg_dump` 19, set by `PG_CLIENT_MAJOR` in `blog-backup.yml`, and the project must not be newer than that).
- [ ] From the console, copy the **pooled** and the **direct** connection strings (the pooled host contains `-pooler`).
- [ ] The default role (`neondb_owner`) owns the schema and runs migrations. Roles made in the console or the API are administrators, so make the runtime role by SQL as the owner, then use its password in the pooled URL:

  ```sql
  CREATE ROLE blog_app LOGIN PASSWORD '<generated, 32+ characters>';
  GRANT CONNECT ON DATABASE neondb TO blog_app;
  GRANT USAGE ON SCHEMA public TO blog_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO blog_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO blog_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO blog_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO blog_app;
  ```

  Run it after the first migration, then load the app against that role (sign in, publish a test post). If a table the app needs is missing a grant, the error names it. The database name may differ from `neondb`.
- [ ] `BLOG_DATABASE_URL_UNPOOLED` is the owner's **direct** URL, and both the migrate and the backup job read it. A read-only role for the backup alone (`pg_read_all_data`, or `SELECT` on all tables) needs its own secret name and a change to `blog-backup.yml`; until someone makes it, the nightly dump runs with the owner's rights.
- [ ] Autoscaling and scale-to-zero stay at the defaults; the free plan allows 10 branches including the root (the restore drill uses one at a time).
- [ ] Settings, Data protection: note the project's point-in-time restore window. It is a convenience, not the backup: the nightly dump is.

Verify: `psql "$DIRECT_URL" -c 'select 1'` (set the variable in your shell without echoing it) and, from a laptop with the pooled URL, `node apps/blog/scripts/migrate.mjs` is **not** run against production by hand: let the workflow do it.

## Migrations and deploys

`blog-migrate.yml` runs `apps/blog/scripts/migrate.mjs` over the direct URL, under a Postgres advisory lock and a GitHub `concurrency` group that queues instead of cancelling, on every push to `main` that touches `apps/blog/drizzle/`, or by hand ("Run workflow"). It never runs inside the Netlify build.

Netlify deploys on push while the migration job runs beside it, so a deploy can go live a minute before its migration. Therefore: **expand first**. A migration that only adds tables or nullable columns ships in its own pull request, merges, and is confirmed applied (the workflow is green) before the pull request that reads it. A destructive change (drop, rename, type change) is a second pull request after the code stopped using the old shape.

If you want a human gate on migrations, move the secret to a GitHub environment with a required reviewer and add `environment:` to the job. The nightly backup must not use that environment: it would wait for a reviewer every night.

## Cloudflare R2

Three buckets, so personal data never shares a bucket with a public host (a custom domain serves a whole bucket, whatever the key):

- **Public media bucket** (`<blog-media>`, `R2_BUCKET`): only `media/` and `og/`, the copies that exist while a published post shows a picture, and the share cards. The only bucket with a custom domain.
- **Private media bucket** (`<blog-private>`, `R2_PRIVATE_BUCKET`): `uploads/` (what a browser sent, deleted once processed) and `staged/` (the processed variants of every upload, published or not). No custom domain, no public development URL. The app routes every key by its prefix (`src/shared/adapters/storage-r2.ts`) and refuses to boot with one bucket for both.
- **Backup bucket** (`<blog-backups>`): private, no custom domain, no public development URL. Only the backup job writes it.

The landing's `rutaopta-media` bucket and `media.rutaopta.org` host stay as they are (`docs/media.md`); do not reuse them.

- [ ] Create the three buckets with the location hint for Eastern North America (`--location enam`, as `rutaopta-media`; Netlify's functions and Neon run in us-east-2), and disable the public development URL on each: `npx wrangler@4 r2 bucket dev-url disable <bucket>`.
- [ ] Custom domain for the public media bucket only, on a host you choose (for example `img.rutaopta.org`): `npx wrangler@4 r2 bucket domain add <blog-media> --domain <media-host> --zone-id "$ZONE_ID" --min-tls 1.2`. DNS: the proxied record it adds; `@` and `www` stay DNS-only.
- [ ] Recommended second lock (no longer the only one): a **WAF custom rule, Block**, on that host, allowing only the public prefixes, so a key written to the wrong bucket by a future bug would still not be served:

  ```
  (http.host eq "<media-host>") and not (
    http.request.uri.path wildcard "/media/*" or http.request.uri.path wildcard "/og/*" or http.request.uri.path eq "/robots.txt"
  )
  ```

  Same response headers and no-cookie rules as `docs/media.md` (Transform rule for `X-Robots-Tag`, `nosniff`; Bot Fight Mode off, no challenge on this host: a Cloudflare cookie would be a new one for the privacy workbook, case 4).
- [ ] Tokens (Manage account, API tokens, R2). R2 shows each token's Access Key ID and Secret Access Key once, when you create it.
  - Upload token: Object Read & Write, limited to the two media buckets. Its key pair goes to Netlify (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`).
  - Backup token: Object Read & Write, limited to the backup bucket. Its key pair goes to GitHub (`BLOG_BACKUP_R2_*`).
  - Configuration changes below use `wrangler login` (OAuth in the browser, nothing on disk); no account-wide token is stored anywhere.
- [ ] Apply CORS and lifecycle from the repository. Both belong to the **private** bucket, where the browser uploads (each `set` replaces the whole configuration, so re-running one is harmless; `-y` skips the confirmation):

  ```sh
  npx wrangler@4 r2 bucket cors set <blog-private> --file apps/blog/infra/r2-cors.json -y
  npx wrangler@4 r2 bucket lifecycle set <blog-private> --file apps/blog/infra/r2-lifecycle.json -y
  npx wrangler@4 r2 bucket lifecycle set <blog-backups> --file apps/blog/infra/r2-backups-lifecycle.json -y
  ```

  - CORS is bucket-wide: it lets `https://www.rutaopta.org` `PUT` with `Content-Type`, which is what a presigned upload from the sign-in-protected editor sends. The `uploads/` limit comes from the presigned key, not from CORS. The public bucket needs no CORS: readers only `GET` through the custom domain. To test from the blog's own `*.netlify.app` host, apply a temporary copy of the file with that origin added, and re-apply the repository's file afterwards: the file is the record.
  - Uploads expire after one day, backups after 35. `set` also replaces the rule every new bucket comes with, which aborts incomplete multipart uploads after 7 days, so both files carry it: `lifecycle list` shows two rules on each bucket.
  - Optional: lock the backups against deletion by a leaked token for 30 days (lock rules take precedence over the 35-day lifecycle): `npx wrangler@4 r2 bucket lock add <blog-backups> keep-30-days backups/ --retention-days 30 -y`. A locked backup cannot be deleted early, even by you; remove the rule (`lock remove`) before tearing the bucket down.
- [ ] Billing: R2 has no spending limit. A budget alert at $1, as for the landing's bucket (Billing, Billable Usage).

Verify:

```sh
npx wrangler@4 r2 bucket cors list <blog-private>
npx wrangler@4 r2 bucket lifecycle list <blog-private>
npx wrangler@4 r2 bucket lifecycle list <blog-backups>
npx wrangler@4 r2 bucket dev-url get <blog-private>   # disabled
curl -sI https://<media-host>/uploads/x | head -1    # 404 (not in this bucket), or 403 from the WAF rule
curl -sI https://<media-host>/ | head -1             # 403 or 404, never a listing
```

## Deleting media: the cleanup queue

An image has three kinds of copy: the private upload (`uploads/`, deleted when it has been processed), the private variants (`staged/<id>/`, kept so a post can be published again), and the public copies (`media/<id>/`, which exist only while a published revision shows the picture), plus the share card of a post (`og/`). Nothing is public from upload: `staged/` and `uploads/` live in the private media bucket, which has no public address (and the WAF rule above, if you add it, serves only `/media/*` and `/og/*` on the public one). Publishing copies the variants to `media/`; unpublishing, or publishing a revision without the picture, deletes the copies.

**Every deletion is written down first.** The table `media_cleanup` holds one row per cleanup (the storage keys to delete, the public keys to purge from the CDN, a reason, the number of attempts and the last error, which is an error name and a status code, never a message). The row is written in the same transaction as the change that made the objects unwanted: a post unpublished, an image withdrawn, an account deleted. After the commit the app deletes the objects, then purges the CDN, and removes the row only when both worked. A row that is left is retried with a growing delay (2 minutes, doubling, up to 6 hours), and an object a published post shows again by then is not deleted.

- **Retry.** A Netlify scheduled function, `apps/blog/netlify/functions/media-cleanup.mjs`, calls `POST /api/media-cleanup` every 15 minutes (UTC) with `MEDIA_CLEANUP_TOKEN` as a bearer token, and the route runs the due rows, 25 at a time. Why not a GitHub workflow: the credentials it needs (database, R2, Cloudflare) are already in the Netlify site and would otherwise be copied to GitHub; the app code is `server-only` and cannot run from a script; and GitHub switches scheduled workflows off in a public repository after 60 days without activity. Netlify runs scheduled functions on the published deploy only, they cannot be invoked by URL, and they have 30 seconds.
- **Inert without the token.** Without `MEDIA_CLEANUP_TOKEN` the function logs that and stops, and the route answers 404. Set it in the blog site's environment variables with the scope **Functions** (a variable limited to Builds or Runtime is not visible to a function) and it cannot be declared in `netlify.toml`. Check the function's log on the Netlify dashboard (Logs, Functions): a healthy line is `media-cleanup: 200 {"rows":0,"settled":true}`. The site's package directory is `apps/blog` and its base directory is the repository root, and a functions path is relative to the base directory, so `apps/blog/netlify.toml` sets `[functions] directory = "apps/blog/netlify/functions"` (Netlify's default, `netlify/functions`, would look at the root). After the first deploy: [ ] Functions on the dashboard lists `media-cleanup` with the schedule `*/15 * * * *`; if it is missing, the retry is not running and failed deletions stay queued.
- **Cloudflare token.** My profile, API tokens, create a custom token: permission Zone, Cache Purge, Purge; resource: the one zone. It goes to Netlify as `CLOUDFLARE_PURGE_TOKEN`, with the zone's id in `CLOUDFLARE_ZONE_ID`. The app never calls the real API from tests.
- **Looking at the queue** (the Neon SQL editor, read only): `select reason, attempts, last_error, next_attempt_at, created_at, cardinality(object_keys) as objects from media_cleanup order by created_at;`. A row that keeps failing with `purge:CachePurgeError:403` is the token (rotate it, below); `storage:n` is R2. A `publish_guard` row is the note of a publish, or of an upload being processed, in progress (not due for 15 minutes; the transaction that finishes the work deletes it); one that stays is one that died, and the retry removes the objects it names unless a published post shows them. Rows hold no personal data. Do not delete rows by hand unless you have deleted their objects.
- **What this does not cover.** A browser that already has an image keeps it for as long as it was told (a year, `immutable`): the CDN purge cannot reach it. Backups keep the database for 35 days, including the rows of a deleted account and the variants lists of withdrawn pictures (keys, not bytes). The private variants of a draft that was abandoned are never deleted by a timer: only a withdrawal, an account deletion or the owner removes them (open question for the owner: an expiry on `staged/`). **Unpublishing is not erasing**: the post's private variants stay. A picture that must go for good is withdrawn from the post's screen (editors only: "Retirar"), which deletes every copy, takes it out of every draft, deletes the share card drawn over it, writes an audit row with the reason code and the post ids (no name, no text) and asks for the post to be published again.

## Cloudflare Turnstile

- [ ] Widget, mode Managed, hostname `www.rutaopta.org`, plus `<blog-site>.netlify.app` only while the smoke deploy runs there (remove it after the launch deploy). A hostname also covers its subdomains, wildcards are not accepted, and the free plan allows 10 per widget. Site key to `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, secret to `TURNSTILE_SECRET_KEY`.
- [ ] Local and e2e use the stand-in adapter or Cloudflare's published dummy keys, never the production widget.
- [ ] Rotating the secret keeps the old one valid for two hours: update Netlify inside that window.
- [ ] Turnstile runs in the reader's browser and may store something there: check in a real browser (Application tab, cookies and local storage) and record the result in the privacy workbook before sign-in goes live.

## Google OAuth

- [ ] Google Cloud project, Google Auth Platform: audience External, scopes `openid`, `userinfo.email` and `userinfo.profile` only, then **Publish app** (In production) for open reader sign-up. With only these non-sensitive scopes the app needs no verification; who may sign in is decided by the blog (`AUTH_ALLOWLIST` while `AUTH_OPEN_SIGNUP=off`), not by Google's test-user list.
- [ ] Branding: app name, home page `https://www.rutaopta.org`, privacy policy link to the published policy, authorized domain `rutaopta.org`. Brand verification is optional: it only lets the consent screen show the name and logo, takes minutes when automated or 2 to 3 business days by hand, and requires Search Console verification of every authorized domain, which a `*.netlify.app` host cannot have. **The policy and consent wording are Santiago's to approve** (`docs/privacy/workbook.md`); do not press "Verify branding" before he has and before the smoke-test URIs are gone.
- [ ] Client, type Web application. Authorized JavaScript origin `https://www.rutaopta.org`. Authorized redirect URI **exactly** `https://www.rutaopta.org/api/auth/callback/google` (no wildcards; add `http://localhost:3200/api/auth/callback/google` only if you test Google locally). For the smoke deploy add `https://<blog-site>.netlify.app` and its `/api/auth/callback/google`, and remove both after the launch deploy: Google's policy asks that a production client hold no test URIs. Changes can take from 5 minutes to a few hours.
- The app asks Google for sign-in only and keeps none of what comes back: no access, refresh or ID token is stored (a database hook nulls them on every create and update of an `accounts` row, and every Better Auth route the app does not call is closed, among them `/link-social`, `/unlink-account`, `/list-accounts`, `/get-access-token`, `/refresh-token` and `/account-info`; `tests/blog-auth.test.mjs` fails when the library serves a route that is neither open on purpose nor closed), so there is nothing to encrypt or rotate in that table. `tests/blog-auth.test.mjs` runs Better Auth's own callback code against a real database to prove it.
- [ ] The client secret is shown once: straight into Netlify as `AUTH_GOOGLE_CLIENT_SECRET`, then the id as `AUTH_GOOGLE_CLIENT_ID`. Rotation: add a second secret, update Netlify, disable the old, delete it.
- [ ] Before real readers: `AUTH_OPEN_SIGNUP=on` only after the owner approves the policy text and it is published.

## Zoho ZeptoMail

Optional at launch. With `MAIL_ADAPTER=off` there is no e-mailed code (Google is the only way in and is then required) and an invitation's link is shown to the inviter instead of mailed. Switch to `zeptomail` once the domain is verified and the policy names the provider: set `ZEPTOMAIL_TOKEN` and `MAIL_FROM_ADDRESS`, then deploy.

- [ ] Sign up (mobile verification), add the domain `rutaopta.org`, create a mail agent and a send-mail token.
- [ ] DNS in Cloudflare, **DNS only (proxy off)**: the DKIM TXT at the selector ZeptoMail shows and the bounce CNAME it gives. Use a host for the bounce CNAME that no Zoho Campaigns return path uses. **Add no second SPF record**: the apex already has one (`v=spf1 include:zohomail.com include:zcsend.net ~all`); if ZeptoMail ever asks for an include, merge it into that record. DMARC stays at `p=none`.
- [ ] Verification takes 24 to 48 hours; mail is blocked until then. Start it first.
- [ ] Token to `ZEPTOMAIL_TOKEN`, a sender address on the verified domain to `MAIL_FROM_ADDRESS`.
- [ ] Note the data centre the account was created in and the log retention in the privacy workbook (the repository records neither).

Verify: `dig +short TXT <selector>._domainkey.rutaopta.org` returns the key, and the ZeptoMail dashboard shows the domain verified.

## ElevenLabs

Only when illustrations go live, and only after the privacy actions about AI processors close (`docs/privacy/register.json`). A plan that includes the Image and Video API, a restricted key with only that permission and a credit quota, to `ELEVENLABS_API_KEY`; then `ILLUSTRATION_ADAPTER=elevenlabs`. Stable outbound addresses for Netlify Functions were not confirmed (research of 2026-12-20): do not IP-allowlist the key unless Netlify documents them for this plan.

## Backups

`blog-backup.yml` runs every night at 02:23 Bogotá time (and by hand): `pg_dump --format=custom` over the direct URL, piped straight into `age` (no plaintext ever touches disk), the encrypted file uploaded to `backups/blog-<UTC timestamp>.dump.age` in the backup bucket and its size checked against what R2 reports.

Why `age` and a public key: encryption needs only a public key, so a leaked GitHub secret cannot decrypt a backup; there is one small binary, no keyring and no trust database to keep alive on a runner (gpg needs both); the private key stays offline with the owner. The job installs `age` from its own release by version and SHA-256 (Ubuntu 24.04's package is too old for the post-quantum keys `age-keygen` makes by default), and `pg_dump` from the PostgreSQL apt repository at a major at least the server's (the version is printed in the log).

- [ ] On your laptop, once: `age-keygen -o ~/blog-backup.key` (add `-pq=false` for a classic key; both work). **The private key never leaves your control: not GitHub, not Netlify, not this repository.** Print it or store it in two offline places; without it every backup is unreadable. Put the line it prints as "Public key" in `BLOG_BACKUP_AGE_RECIPIENT`. The job refuses anything that is not a one-line `age1...` key, and never echoes it.
- [ ] Create the backup bucket, token and lifecycle (R2 above), then add the secrets (GitHub above).
- [ ] Run the workflow by hand and read its log: the `pg_dump` version, the encrypted size, the uploaded object. Then do the **restore drill** (`docs/runbooks/blog-restore-drill.md`). A backup that was never restored is not a backup; do the drill before real content or real readers exist, and again every quarter.
- [ ] Retention is 35 days by lifecycle. **An account a reader deleted stays in the backups until they expire**; after any restore, apply again every deletion made after the dump's date (the privacy workbook's requests log, and the live database's audit table before you replace it).
- [ ] The backup lives in the same Cloudflare account as the media: it survives losing Neon, not losing the account. Once a month copy the newest object to storage that belongs to you (`aws s3 cp` with the backup token, to a disk or another provider); until that exists, say so when someone asks how safe the data is.
- [ ] GitHub sends the failure notice of a scheduled run to whoever last edited the schedule line: check that person's notification settings. The 60-day schedule rule above is the silent failure: keep the monthly reminder.

## Rotation and leaks

Rotate on any leak, any change of who operates this, and every 90 days for tokens (a suggestion). Treat a secret that ever reached git, a build log or a fork-visible workflow as leaked: rotate first, clean history second.

| Secret | Rotate | Downtime |
|---|---|---|
| `BETTER_AUTH_SECRET` | new value in Netlify, redeploy; every session ends | everyone signs in again |
| Google client secret | add a second, update Netlify, disable the old, delete it | none |
| Turnstile secret | rotate in the dashboard, update Netlify inside the two-hour overlap | none |
| R2 upload token | new token on the same bucket, update Netlify, redeploy, revoke the old | none |
| R2 backup token | new token, update the GitHub secrets, run the job once, revoke the old | none |
| `age` key | new pair offline, change `BLOG_BACKUP_AGE_RECIPIENT`; keep the old private key for the backups already made | none |
| ZeptoMail token | new token, update Netlify, revoke the old | none |
| ElevenLabs key | new key with the same permissions, update Netlify, delete the old | none |
| Neon runtime password | reset in the console, update `DATABASE_URL`, redeploy | brief |
| Neon owner password | reset, update `BLOG_DATABASE_URL_UNPOOLED` | none |

If the backup bucket's token leaks, the files are still encrypted, but revoke it and check the bucket for objects you did not write.

## Known gaps

- Everything marked "to check on the first real deploy" under mounting, whether the plan lets secrets be flagged (they need explicit contexts, which Free and Personal do not split), Neon's exact role behaviour, ZeptoMail's data centre and retention, and R2's bucket location (Automatic unless set at creation) are unverified until someone looks at the consoles.
- No uptime or error monitoring exists yet.
- Revisit Terraform or OpenTofu when the platform arrives or a second operator joins: Cloudflare's provider has had breaking minor releases, Neon's is beta, and Netlify cannot create a site or set a package directory by code, so the gain today is small.
