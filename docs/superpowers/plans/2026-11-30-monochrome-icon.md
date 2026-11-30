# Monochrome Mark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The header's ring turns monochrome, and the browser icons become Ruta Opta's own, replacing the Next.js template's favicon.

**Architecture:** One new SVG for the header. One new script, `scripts/brand-icons.mjs`, renders every browser icon from the ring in `opta-icon.svg`; the icon block leaves `brand-images.mjs`, so rendering icons never rewrites the Open Graph cards.

**Tech Stack:** Next.js 16.4.6 file-based icons, Playwright's Chromium (already installed for e2e), `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-30-monochrome-icon-design.md`

## Global Constraints
- Everything in the repo is English. Colours come from `@nasqa/trama-theme-opta/tokens.resolved.json` (`light['color.text.primary']` is `#2b2521`, `light['color.surface.canvas']` is `#f8f8f7`); an SVG asset carries the ink as a literal, as `opta-horizontal.svg` does.
- No new dependency. Never raise the JS budget.
- Do not run `scripts/brand-images.mjs`: it rewrites the Open Graph cards. `apps/landing/public/og/` must not change.
- Unchanged: `opta-icon.svg`, `opta-horizontal.svg`, `opta-horizontal-light.svg`, `sun.svg`, `public/email/`.
- e2e never touches a real service; it starts its own server on port 3100.
- Commit messages carry no attribution lines.

## Review Focus
- A dark tab strip (`#35363a`): the 16 px frame must keep an opaque paper tile around the ink ring.
- A production build with Turbopack must decode `favicon.ico`: its PNG frames must be RGBA ([next.js#69330](https://github.com/vercel/next.js/issues/69330)).
- A second run of `brand-icons.mjs` on the same machine leaves the tree clean.
- `brand-images.mjs` still parses after losing its icon block.

---

### Task 1: Monochrome header lockup and scripted browser icons

**Files:**
- Create: `apps/landing/src/modules/site-shell/assets/opta-horizontal-mono.svg`
- Create: `apps/landing/scripts/brand-icons.mjs`
- Modify: `apps/landing/src/modules/site-shell/site-header.tsx` (the logo import)
- Modify: `apps/landing/scripts/brand-images.mjs` (remove the apple-touch-icon block at the end and its mention in the header comment)
- Regenerate: `apps/landing/src/app/{favicon.ico,icon.png,apple-icon.png}`, `apps/landing/public/brand/opta-icon-512.png`
- Test: `tests/icons.test.mjs`, `apps/landing/e2e/shell.spec.ts`
- Modify: `.claude/stack.md` (icons section)

**Interfaces:**
- Produces: `node apps/landing/scripts/brand-icons.mjs`, no arguments, writes the four icon files and prints their paths.

- [ ] **Step 1:** `npm ci` at the worktree root.

- [ ] **Step 2: Write the failing tests** in `tests/icons.test.mjs` (`pngHeader` is reused on the ICO's frames, so make it take bytes):
  - `favicon.ico holds our 16, 32 and 48 px frames, each a PNG with alpha`: parse the ICO directory (reserved 0 and type 1 as UInt16LE, then the count; 16-byte entries from byte 6: width at 0, byte length UInt32LE at 8, offset UInt32LE at 12). Each frame is a PNG with colour type 6, and `{ size, width, height }` equals 16, 32, 48 in order. Say in a comment that the template's frames are bitmaps.
  - `the JSON-LD logo is a byte copy of icon.png`: the two buffers are deeply equal (guards a property that holds today).
  - `the header lockup is one ink and keeps the colour lockup's viewBox`: in `opta-horizontal-mono.svg`, the set of lower-cased `fill="…"` values is exactly the `color.text.primary` token, and its `viewBox` equals that of `opta-horizontal.svg`. Import tokens as `tests/waitlist-email.test.mjs` does.

  In `e2e/shell.spec.ts`, inside the per-page "has the shell header" test: the banner's image has a `src` matching `/opta-horizontal-mono/`.

- [ ] **Step 3:** Run `node --test tests/icons.test.mjs`. Expected: the ICO test and the header test FAIL (bitmap frames; missing file); the other three pass. Commit the tests alone: `test(landing): pin our own browser icons and the one-ink header lockup`.

- [ ] **Step 4: Header.** `opta-horizontal-mono.svg` is `opta-horizontal.svg` with its four ring paths (same `d`, filled with gradients) replaced by one of them filled `#2B2521`, and `<defs>` removed. Wordmark and viewBox stay. Point the import in `site-header.tsx` at it.

- [ ] **Step 5: `brand-icons.mjs`.** Ring `d` and `transform` come from the first `<path>` of `opta-icon.svg`; fail loudly if it is not there. Render with Chromium, one viewport per size, `omitBackground: true`:
  - Tab tile: take the ring's box in the SVG's units with `getBBox()` on a `<g>` around the path. The tile is a square centred on that box, side = `max(width, height) / 0.8`, `rx` = 22 % of the side, filled with the canvas token; ring in the ink token. Sizes 16, 32, 48 and 512.
  - Touch icon: 180 px, viewBox `0 0 420 420`, canvas to every edge, ring in ink. Screenshot opaque (no `omitBackground`), so the PNG has no alpha.
  - `favicon.ico`: an ICO directory (planes 1, 32 bits per pixel) followed by the 16, 32 and 48 PNGs as they are.
  - `icon.png` and `public/brand/opta-icon-512.png`: the same 512 buffer.

  Remove the icon block from `brand-images.mjs` and the unused names it leaves. Check with `node --check apps/landing/scripts/brand-images.mjs`.

- [ ] **Step 6:** Run `node apps/landing/scripts/brand-icons.mjs` twice; the second run changes nothing. Then `node --test tests/icons.test.mjs`: 5 pass. Composite the 16, 32 and 48 px frames and `icon.png` on `#ffffff` and `#35363a` with `magick` into your scratch folder and look at them.

- [ ] **Step 7:** Add to the icons section of `.claude/stack.md`: `favicon.ico` was the Next.js template's until this change (the old note that it "worked the same way" never checked its pixels); every browser icon now comes from `scripts/brand-icons.mjs`; Turbopack decodes `favicon.ico` only with RGBA PNG frames.

- [ ] **Step 8:** `npm run check`, then `npm run build -w apps/landing`, `npm run e2e -w apps/landing`, `npm run budget -w apps/landing`. Expected: all pass. `git diff --stat origin/main -- apps/landing/public/og apps/landing/public/email` is empty.

- [ ] **Step 9: Commit** `feat(landing): the header and the browser icons take the monochrome mark`.
