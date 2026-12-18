#!/usr/bin/env bash
# Uploads the baked media (scripts/media/build.mjs) to the R2 bucket behind media.rutaopta.org, one object at a time, with its type and an
# immutable cache header: names are content-hashed, so an object never changes. Prints the commands unless --apply is given (docs/media.md).
# Needs `npx wrangler login` first. Wrangler v4 writes to local storage unless --remote is passed, so every command carries it
set -euo pipefail

bucket="${MEDIA_BUCKET:-rutaopta-media}"
dist="${MEDIA_DIST_DIR:-$HOME/Downloads/ruta-opta-media/dist}"
apply=false
[[ "${1:-}" == "--apply" ]] && apply=true

repo="$(cd "$(dirname "$0")/../.." && pwd)"
case "$(cd "$dist" && pwd)/" in "$repo"/*) echo "$dist is inside the repository: refusing" >&2; exit 1 ;; esac

cache='public, max-age=31536000, immutable'
cd "$dist"
find p -type f | sort | while read -r key; do
  case "$key" in
    *.avif) type=image/avif ;;
    *.webp) type=image/webp ;;
    *.jpg) type=image/jpeg ;;
    *) echo "skip $key" >&2; continue ;;
  esac
  command=(npx wrangler@4 r2 object put "$bucket/$key" --file "$key" --content-type "$type" --cache-control "$cache" --remote)
  if $apply; then "${command[@]}"; else printf '%q ' "${command[@]}"; echo; fi
done

# Crawlers that honour robots.txt never fetch the photos; X-Robots-Tag (a transform rule, docs/media.md) covers the rest
robots="$(mktemp)"
printf 'User-agent: *\nDisallow: /\n' > "$robots"
command=(npx wrangler@4 r2 object put "$bucket/robots.txt" --file "$robots" --content-type 'text/plain; charset=utf-8' --cache-control 'public, max-age=86400' --remote)
if $apply; then "${command[@]}"; else printf '%q ' "${command[@]}"; echo; echo "Dry run: nothing was uploaded. Run again with --apply to upload."; fi
rm -f "$robots"
