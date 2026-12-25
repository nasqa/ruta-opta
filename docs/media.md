# Media: the home's photos

Three photos (beside how the work is understood, Turismo Vivo, Infancia) come from a media host, never from this repository, which is public (decision 0006). Git holds only `apps/landing/src/modules/site-shell/media-manifest.json`: hashes, sizes, widths and the message keys of the alt texts.

## The switch

`NEXT_PUBLIC_MEDIA_BASE_URL` is read at build time (`apps/landing/src/modules/site-shell/media.ts`).

- **Unset or empty:** the home renders exactly as it did without media. CI builds and tests this way.
- **`/media-dev`:** synthetic stand-ins, for local work, e2e, Lighthouse and staging. The media host serves the real files to www only, so staging's build command (`[context.branch-deploy]` in `apps/landing/netlify.toml`) writes the stand-ins and sets this value itself.
- **`https://media.rutaopta.org`:** the real files. Set it in Netlify (Production context) only when every action that names it in `docs/privacy/register.json` is done: `media-policy-photos-section`, `media-host-provider`, `media-ai-processors`, `media-authorizations-record`. Then redeploy.

The build and the e2e run must use the same value: the e2e reads it to know what to expect.

## Working without the real media

```sh
npm run media:placeholders                       # writes apps/landing/public/media-dev (gitignored)
NEXT_PUBLIC_MEDIA_BASE_URL=/media-dev npm run build -w apps/landing
NEXT_PUBLIC_MEDIA_BASE_URL=/media-dev npm run e2e -w apps/landing
```

The stand-ins are drawn scenes with the real photos' sizes; the alt texts still describe the real photos. Never run the placeholders in a production build.

## Baking the real files (owner's machine)

The masters live in `~/Downloads/ruta-opta-media/masters` (`MEDIA_SOURCE_DIR` overrides it). Never copy them into the repository or upload them anywhere.

```sh
npm run media:build                              # writes ~/Downloads/ruta-opta-media/dist and the manifest
```

- Photos: AVIF, WebP and JPEG at 480, 768, 1080 and 1600 px wide and the crop's own width, never upscaled. No EXIF, ICC or XMP is kept (the script checks).
- Every name carries a hash of the master, the recipe and the encoder's version, so a new bake gets new URLs and nothing cached goes stale. The bake empties `dist/p` first: upload.sh sends everything under it.

Commit the new manifest with the change that needs it. Upload before the deploy that uses it.

## One-time Cloudflare setup (owner)

R2 asks for a payment method at checkout, even inside the free tier. Wrangler v4 writes to local storage unless `--remote` is passed.

```sh
npx wrangler@4 login                             # OAuth in the browser; no API key on disk
npx wrangler@4 r2 bucket create rutaopta-media --location enam
npx wrangler@4 r2 bucket domain add rutaopta-media --domain media.rutaopta.org --zone-id "$ZONE_ID" --min-tls 1.2
npx wrangler@4 r2 bucket dev-url disable rutaopta-media
```

- **DNS.** Connecting the domain adds a proxied `media` record. The `@` and `www` records stay DNS-only, pointing at Netlify.
- **No CORS.** `<img>` loads without it.
- **Transform rule** (Modify Response Header, `http.host eq "media.rutaopta.org"`): set `X-Robots-Tag: noindex`, `Cross-Origin-Resource-Policy: same-site`, `X-Content-Type-Options: nosniff`.
- **WAF custom rule, action Block** (not the Hotlink Protection toggle, which skips AVIF and WebP):

  ```
  (http.host eq "media.rutaopta.org") and (
    (http.referer ne "" and not starts_with(http.referer, "https://www.rutaopta.org/"))
    or http.request.uri.query ne ""
    or not (http.request.uri.path wildcard "/p/*" or http.request.uri.path eq "/robots.txt")
  )
  ```

  An empty Referer stays allowed: the site sends none (`Referrer-Policy`).
- **No cookies.** Keep Bot Fight Mode off and never use a challenge on `media`: any Cloudflare cookie would be a new one for the privacy workbook (case 4).
- **Budget alert** at $1 (Billing, Billable Usage). It only warns; R2 has no spending limit.

## Uploading

```sh
scripts/media/upload.sh                          # dry run: prints every command, uploads nothing
scripts/media/upload.sh --apply                  # uploads dist with its type and an immutable cache header, and robots.txt
```

`MEDIA_BUCKET` and `MEDIA_DIST_DIR` override the bucket and the folder.

## Checks after uploading, before setting the switch

```sh
curl -sI https://media.rutaopta.org/p/<id>.<hash>/3x2-768.avif | grep -iE '^(http|content-type|cache-control|x-robots-tag|cross-origin-resource-policy|set-cookie)'
curl -sI https://media.rutaopta.org/ | head -1
curl -sI -e https://example.com/ https://media.rutaopta.org/p/<id>.<hash>/3x2-480.webp | head -1
```

Expect 200 with the right type, the immutable header, `noindex` and no `Set-Cookie`; 404 at the root; 403 for the foreign Referer. Then open the home on a real phone.

## Removing a photo

When a person or a family asks: unset the switch and redeploy to take every photo down at once, or take that one slot off the page (its component in `apps/landing/src/app/[locale]/(site)/_components/home/`) and drop its entry from the manifest; then delete its folder in the bucket and purge the cache for `media.rutaopta.org`. Who does it and how fast: `media-removal-on-request`.
