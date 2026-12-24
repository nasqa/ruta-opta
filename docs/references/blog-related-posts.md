# Reference ledger: the related posts of the blog, "Sigue leyendo" (2026-12-24)

Brief: the end of every post; visitor goal: find one more thing worth reading; business goal: readers who know more than one post of Opta's.
Refero calls used: 2 (budget 12), both `search_sections`. Primary sources found with Exa and read as its extracts, not always as the full page.

The problem: a related post without a photo was a white box of words beside photo cards. It had another shape, another start for its words and no picture, so it looked like a card that had failed.

## Decisions

1. **One card for all.** The picture has one place and one size, and the format, the title and the date start at the same points, with a photo or without one, at every width. Three posts are three equal columns from a tablet up, two are halves, one is a row; on a phone the picture is at the right of the words. NN/g: keep the position and layout of the items of a list consistent [1], give cards one visual treatment [2], and put a secondary thumbnail at the right on a phone, so the words keep one left edge [3].
2. **A crop of Opta's mark is the cover of a post without one** (`mark-cover.tsx`). It is sage on sage, from the theme's tokens, so it has a dark version, and it is calmer than a photo: a decorative picture may carry the brand, but must not compete with the content [4]. It is part of the HTML: no request, no client JS, hidden from a screen reader.
3. **Each post keeps its crop** (`mark-crops.ts`): eight windows on the mark, chosen from the post's id. Within one section no two are alike: a post whose crop is taken by the one before it moves on to the next, so its crop can change from one section to another, never from one visit to the next.
4. **The order is what the posts share** (`related-order.ts`): the same primary topic, newest first; then the posts that share the most of the other topics and territories; then the newest. Before, everything after the topic was only the newest. Irrelevance is what readers complain about most in related links [5]; in a study of news sites, related links were clicked 14 % more than popular ones, and links at the end of an article 55 % more than links in its middle [6]. The format does not order anything: nothing found says that a reader of a story wants another story.
5. **A card says the format, the title, the date and the minutes.** The topic would mostly repeat the topic of the post just read. The format is what differs between posts of one topic, and it tells news from opinion, which only 43 % of people find easy on online-only news sites [7]. Labels over a story often go unnoticed [8], so it stays one, and small.
6. **The heading and "Todas las entradas" stay.** Plain headings did slightly better than elaborate ones [6]. Three posts, nothing else: the owner had already turned down a longer end of the post.

The home and the lists do not change: there a post without a photo is still a text set to be one.

## References kept
| # | Refero id | Product and page | What it does | Take | Avoid |
|---|---|---|---|---|---|
| R1 | e0831cda-6a1a-4cc6-9e33-bea734ac91c8 | x.ai, latest news | Equal cards; the ones without a photo have a brand field with the mark | A brand cover in the photo's own place | Its four columns |
| R2 | 921c9e8e-3035-4259-9cba-2418f95ec902 | Krea, related articles | Brand artwork beside photo cards, same shape | The same anatomy for both kinds | Its artwork as loud as the photos |
| R3 | 172cfce4-7e64-494a-9553-b6943ea8401a | Domaine, article list | An abstract cover in the slot of a portrait, with label and date | Abstract covers work in a small slot | None |

## Rejected
- **Crops of the footer's horizon painting** (built in the real section and compared): the same painting is right under the band, in the footer; three crops look like one photo repeated, and could pass for the place the post is about; it has no dark version; it is one more image to download.
- **Paper ridges drawn in SVG:** anybody's hills, and close to the icon of a missing picture.
- **A card of text only beside photo cards** (Refero 73271dec-21fd-4072-897e-2028306ad5b8, Amini): two anatomies in one row, which is the problem itself.
- **The title drawn on the cover, a photo from a bank, a generated picture:** repeated words, or a picture that is not of the post.

## Sources
1. NN/g, on scanning patterns (2017). 2. NN/g, "Cards" (2016). 3. NN/g, "List Thumbnails on Mobile" (2015). 4. NN/g, "Photos as Web Content" and "Imagery in Visual Design".
5. NN/g, "Related Content Boosts Pageviews" (2014), nngroup.com/articles/related-content-pageviews.
6. Center for Media Engagement, "Using Links to Keep Readers on News Sites" (2018).
7. American Press Institute (2018), on telling news from opinion. 8. Center for Media Engagement, "Story Labels Alone Don't Increase Trust" (2019).

## Rules followed
Links and notes only; no Refero images stored; no Refero colours, fonts or radii used.
