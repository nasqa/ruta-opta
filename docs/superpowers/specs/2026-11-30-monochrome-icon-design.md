# Monochrome mark in the header and the browser icons

Date: 2026-11-30. Size: small change. Approved by Santiago (option A).

## Intent
The site has no favicon of its own: `src/app/favicon.ico` is still the Next.js template's, added with the scaffold (`e106264`), and browser tabs show it. Give Ruta Opta its own favicon and switch the header's ring to the monochrome mark.

## Goals
- The header lockup is one colour: the ring takes the ink of the wordmark (`color.text.primary`, the fill of the brand's `opta-mono.svg`).
- `favicon.ico`, `icon.png` and `apple-icon.png` show the ink ring on the paper canvas (`color.surface.canvas`).
- `public/brand/opta-icon-512.png`, the JSON-LD logo, stays a byte copy of `icon.png`.
- Every browser icon comes out of one script, so no template file can sit unnoticed again.

## Non-goals
The footer lockup, the Open Graph cards, the e-mail logo, the ring on the flow pages' success card and the hero sun stay in colour.

## Anti-goals
- An icon that disappears on a dark tab strip.
- A changed Open Graph card: a new card needs a new version (see `scripts/brand-images.mjs`).

## Approaches
| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | Ink ring on a paper tile | One design in every browser, matches the header. The tile shows on dark tabs and the ring is smaller than in C. |
| B | Paper ring on an ink tile | Stands out more on light tabs, inverts the header's colours. |
| C | No tile, SVG that swaps colour with `prefers-color-scheme` | Cleanest and largest ring, but Safari ignores the media query inside SVG favicons ([WebKit 309949](https://bugs.webkit.org/show_bug.cgi?id=309949)), so the ink ring nearly vanishes there in dark mode. |

## Design
- **Tab icons** (`favicon.ico` with 16, 32 and 48 px frames, and `icon.png` at 512 px): a rounded square, corner radius 22 % of its side, transparent outside the corners; the ring is centred and its longer side is 80 % of the tile's.
- **Touch icon** (`apple-icon.png`, 180 px): opaque, paper to the edges because iOS rounds the corners itself, with the margin it has today (the ring is 300 of 420 units).
- **Ring geometry:** read from `modules/site-shell/assets/opta-icon.svg` and repainted. It is not redrawn.
- **Header:** a new `opta-horizontal-mono.svg` with the viewBox of `opta-horizontal.svg`, so the header's size does not move. The colour files stay: the success card, the footer and the cards still use them.

## Left to the builder
Script layout and test shape.
