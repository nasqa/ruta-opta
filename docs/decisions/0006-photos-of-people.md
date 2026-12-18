# 0006. Photos of people on the home, served from a media host

Status: proposed (Claude, 2026-12-17). Accepted when Santiago merges the branch. The media stay off until the privacy actions below are done.

## Context

The home design of 2026-11-24 ruled out "photos of people or children" (`docs/superpowers/specs/2026-11-24-home-design.md`, anti-goals), and the Infancia band was built with no image at all: a child's photo is personal data and the repository is public. On 2026-12-17 the owner chose three photos from the route's sessions (one for the "Por qué existe Ruta Opta" band, one for Turismo Vivo, one for Infancia) and said that every identifiable person in them, and a parent or representative for each child, signed a written authorization, held offline. An opening video was also designed and then dropped by the owner the same day: the hero keeps its illustration.

## Decision

- **The earlier rule is reversed** for these three files. Infancia's is the only image in its band.
- **No pixel enters the repository.** The masters stay offline with the owner. `scripts/media/build.mjs` bakes content-hashed variants outside the repository; git holds only `media-manifest.json` (hashes, sizes, widths, alt keys). The files are served from Cloudflare R2 at `media.rutaopta.org` (`docs/media.md`).
- **Dark launch.** `NEXT_PUBLIC_MEDIA_BASE_URL` switches them on at build time. Unset, the home renders exactly as before; CI builds and tests that way. It is set in Netlify only after `media-policy-photos-section`, `media-host-provider`, `media-ai-processors` and `media-authorizations-record` are done (`docs/privacy/register.json`).
- **Removal on request.** A person or a family can ask for a photo to come down; the steps are `media-removal-on-request`.

## Consequences

- The privacy policy needs a section on photographs in a published version before the switch is set (growth-opta, rule 2); its wording is the owner's to approve.
- `e2e/home.spec.ts` asserts the Infancia band has no image when the media are off, and exactly one photo from the media host, described in the messages, when they are on.
- The alt texts in `Prelaunch.media` are proposed copy, to be approved with the rest of the page.
