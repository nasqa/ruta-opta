# The bars at the top of the blog (2026-12-24)

Brief: the header of every route was fixed at the top and took a lot of room (77 px on a desktop, 8.6% of a 900 px window; 68 on a phone). How do good products handle it, and what suits a blog and its writing screens?

## Decision

| Screen | Bar | Behaviour |
|---|---|---|
| Reading (lists, posts, authors, topics, sign-in, account) | 56 px at every width | Leaves while the page goes down, is back after more than 8 px up, from any depth |
| Writing | 48 px, 56 with touch buttons, plus the tools row on a desktop | Stays: it says whether the text is saved and holds what publishes it |
| Preview of a draft | 48 px, 56 with touch buttons | Stays: it says this is not the public page and holds the way back |

At 1440 by 900 the page gets 15 px for each px of header (it was 11), and all of the window while it is read.

## Evidence

**Nielsen Norman Group**, [Sticky Headers: 5 Ways to Make Them Better](https://www.nngroup.com/articles/sticky-headers/) (2021):
- Keep it small: text and targets of a usable size, and little more. It calls 13:1 between content and header reasonable on a phone.
- Opaque, and told apart from the content. Ours has an edge while the page passes under it.
- A partially persistent header can be the best of both, and works "moderately well": some people go up only to read a line again, and the header comes in their way. It should start after a few pixels and then finish by itself, in some 300 to 400 ms.
- Ask whether it needs to stick at all.

**Public pages, measured** with a scripted Chromium at 1440 by 900 and 390 by 844 on 2026-12-24 (going down, then a little up):

| Page | Height, desktop / phone | Going down | Going up |
|---|---|---|---|
| Substack, a post | 72 / 57 | leaves | comes back |
| Stripe, blog post | 76 / 74 | scrolls away with the page | stays away |
| GitHub, repository | 68 / 52 | scrolls away with the page | stays away |
| GitHub blog, post | 80 / 75 | scrolls away; a second bar of 57 / 62 stays | the same |
| Notion, blog post | 64 | stays | stays |
| Linear, changelog | 73 / 65 | stays | stays |
| Medium, a post | 57 / 98 | not known: a dialog stopped the page | not known |

So there is no single convention. The ones that stay are sites that sell a product and keep its button in view. The closest to ours, a publication, does what we chose. Not one bar of a working screen was measured, because they need an account: the captures of Hashnode's and Craft's editors in Refero show one slim row that holds the saved state and the publish or share button (screens `57613360-4574-4e42-b941-add07ce10560` and `bb0c4877-2785-4a08-b8d1-4a11bf1dcc01`; 2 calls used).

**Why not a header that simply scrolls away** (Stripe, GitHub): it costs no script, and it was the serious alternative. Ours holds the way to the list, the theme and the way in, which are wanted in the middle of a long post, and on a phone the way back to the top is long. The price is some 300 bytes of script.

## How it works

- **No scroll-state query.** `@container scroll-state(scrolled: …)` does all of this in CSS, but only Chrome and Edge from 144 and Samsung Internet 31 have it; Safari up to 27.3 and Firefox do not ([Can I use](https://caniuse.com/mdn-css_at-rules_container_scroll-state_queries_scrolled)). It also has no tolerance for a hand that trembles. Look again when Safari on iOS has it.
- **A passive listener read once per frame** writes one attribute, `data-away`, and only when the state changes. React renders nothing. The distance is added up since the page last turned, not taken per frame, so going up slowly works too.
- **What does not count as reading:** the bounce past either end, a change of the window's size (Safari's own bars), and a jump of more than a screen (an anchor, a position restored by the Back button).
- **CSS decides the rest.** The bar is never away while keyboard focus is in it or its menu is open. A pointer leaves the focus on the button it pressed; that alone does not hold the bar, or choosing a theme with a mouse would leave it over the text for the rest of the post. `:focus-visible` cannot tell the two apart by itself: when a menu closes the browser gives the focus back to its button, and WebKit on Linux sometimes shows that focus after a click. So the script marks a focus that a pointer brought in (`data-pointed`) and takes the mark off at the next key.
- **Fixed, not sticky.** With `scroll-padding-top`, which keeps anchors and focused links clear of the bar (WCAG 2.4.11, technique [C43](https://www.w3.org/WAI/WCAG22/Techniques/css/C43)), Chromium and WebKit scroll the page when a link of a *sticky* bar takes the focus: 375 px and 72 px for each Tab, measured. A fixed bar moves nothing. It is also there over the footer, which on a phone is taller than the screen.
- **Movement:** the theme's brand duration and easing (500 ms, most of it done in the first 200). None with reduced motion. Without JavaScript the bar stays.

`apps/blog/e2e/header-scroll.spec.ts` holds each of these. Playwright has no real finger: the bounce is simulated, and momentum and Safari's collapsing bars need an iPhone to be seen.
