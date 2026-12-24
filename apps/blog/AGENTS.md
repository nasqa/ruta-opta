# Blog conventions

The blog is `apps/blog`, served later under `www.rutaopta.org/es/blog/*` (decision 0007 in `docs/decisions/`). It is its own app: Next.js with Cache Components, the Opta theme, Drizzle on Postgres. The root `AGENTS.md` rules (where code goes, lint, i18n, UI) apply here too; this file holds what is specific to the blog.

## Run it locally

Everything runs on stand-ins: no outside service, no secret. From the repo root:

```sh
npm run db:local -w apps/blog              # PGlite on postgres://postgres@127.0.0.1:5433/postgres (add -- --memory for a throwaway one)
set -a; . apps/blog/.env.example; set +a   # the stand-in environment; .env.example is not loaded by Next
npm run db:migrate -w apps/blog            # drizzle/ migrations under an advisory lock
npm run db:seed -w apps/blog               # 2 authors, 3 topics, 3 territories, 4 published posts; safe to repeat
npm run dev -w apps/blog                   # http://localhost:3200/es/blog
```

- `LOCAL_DB_PORT=5441` moves the database; point `DATABASE_URL` at it. The seed refuses a database that is not local unless `--allow-remote`.
- `npm run db:seed -w apps/blog -- --content demo.json` loads an outside file of the same shape as `sample` in `scripts/seed.mjs` (a Spanish demo kept out of the repo). Sample content in the repo is English.
- `next build` and `next start` need the database and the whole environment, like the server: `instrumentation.ts` parses it at boot and `generateStaticParams` reads the posts. Build, then `npm run start -w apps/blog`. Stop `next start` before rebuilding: a running server writes pages it renders on demand into `.next` and can leave the new build with stale ones.
- Port 3100 belongs to the landing's e2e and 3200 to this app's dev and start. A boot with a broken environment does not exit: every request answers 500 and the log lists each variable by name.

## End to end and the budget

- `npm run e2e -w apps/blog` and `npm run budget -w apps/blog` both start `scripts/test-server.mjs`: a throwaway in-memory PGlite on `BLOG_E2E_DB_PORT` (5540 by default), the schema, the seed's tables loaded with `scripts/e2e-data.mjs` (16 posts, a thin topic and territory, an author without a post, a cover and an OG key, a body with every node, a body the reader must refuse, old slugs), then `next build` and `next start` on `BLOG_E2E_PORT` (3400 by default). The pages are prerendered from that data, so the build must read it: never point the specs at an older build (`E2E_SKIP_BUILD=1` is for iterating only). Every adapter is a stand-in and every live key is blank.
- The app and the database take their own variable, `BLOG_E2E_PORT` and `BLOG_E2E_DB_PORT`; a worktree picks both (the database is not the app's port + 2000). `e2e/support.ts`, `playwright.config.ts` and `scripts/test-server.mjs` read the same pair. `lighthouserc.json` hardcodes 3400: run it on another port with a copy of the file whose URLs say so.
- The accounts specs sign in through the stand-in mailer: `playwright.config.ts` hands the server the allowlist (one set of addresses per project that runs them, `e2e/support.ts`) and a `STANDIN_DIR` of its own, and the specs read the codes from that outbox. They, `reactions.spec.ts` (which checks both schemes itself) and `smoke.spec.ts` run on the two light projects; the page specs run on all four.
- The object store's address in the fixtures (`https://media.example.test/`) never resolves, and the specs answer it from the browser's side (`e2e/support.ts`). It is https because the reader refuses any other image source, so a stand-in storage on `http://localhost` would make every post with an image show the "text unavailable" notice: serve stand-in media over https or store a media key and let the reader build the URL.
- A spec that only reads a status, a header or markup calls `onceOnly()` and runs on `desktop-light`; the page specs run on desktop and phone, light and dark, with axe.

## Reads and the cache

- Public reads live in a module's `server.ts` behind `'use cache'`, an explicit `cacheLife` and `cacheTag` with the tags of `src/shared/cache-tags.ts`. A miss is cached too (under `tags.slugs`), so whatever creates a slug, or publishes a post that makes a handle public, must invalidate that tag. Readers get the published revision (`posts.published_revision_id`), never the working draft on the post row.
- An author is public only through a post: `getAuthorByHandle` and `listAuthorHandles` return authors with at least one published, non-deleted post in the locale (`hasPublishedPost`, an EXISTS on the same `published()` predicate as the post queries). An invited writer's name and handle stay private until then. A hit is tagged `authorPosts`, which a publish or an unpublish invalidates; any other handle is a cached miss. A new public query that returns an author must go through the same predicate.
- A page that reads only through the cache exports `ensureStatic = 'navigation'`. Without it, the first request for a slug that was not prerendered gets the App Shell with a 200 and streams the not-found page after the headers (measured: `/es/blog/made-up` answered 200, then 404). With it the first request waits for the page and the status is real. It rejects uncached data and request APIs on that route, which is what a reader page should be; `desk`, `sign-in` and `account` use cookies and do not export it.
- `generateStaticParams` must return something: an empty database gets the `__placeholder__` param, which answers 404.
- An old post, topic or territory slug answers ONE 308 to the current address: `findCurrentSlug` (cached, a miss too) looks it up and the page throws `permanentRedirect` itself, never inside the cached function, whose error handling would lose the redirect. Old slugs known at build are in `generateStaticParams`; one added later is found on its first request. `/pagina/1` is a 308 to the list, and anything past the last page is a 404.
- `sitemap.xml` is the one reader route that is not prerendered: Next treats a file of that name as its metadata-route convention and ignores `generateStaticParams`. The handler runs per request over a cached read, and is empty until `BLOG_INDEXING=on` (read at runtime there, at build for the header).
- No `new Date()` or `Math.random()` in a server component outside a cache scope. The time zone is fixed in `src/i18n/request.ts`.

## URLs

- Every URL comes from `src/shared/paths.ts` (on `getPathname`); never join a path or a locale by hand. The author page is `/es/blog/@handle`, one segment of `[slug]` told apart by its leading `@`.
- That segment reaches `params` as `%40handle` in the page and as `@handle` in `generateMetadata`, whichever form the request used. `_components/segment.ts` (`parseSegment`) decodes both, turns a malformed escape into a 404 and checks `isPostSlug` / `isHandle` before anything reads the database. Use it in every route that takes the segment. `handleFromSegment` is total (a malformed escape is no handle), so nothing needs its own `try`.
- A malformed escape in the path (`/es/blog/%zz`, `/es/%zz`) never reaches a page: Next's router decodes every segment itself and, when it cannot, asks for a `/400` page an app-router app does not have and answers 500 text/plain (measured on 16.5.3). A middleware rewrite does not avoid it, because Next decodes the original path again to apply the rewrite. `src/proxy.ts` therefore answers 404 itself, with no body, for any path its matcher covers (pages and the locale root). The auth API and the assets (`/api/auth/%zz`, `/blog-static/%zz`, `/_next/%zz`) are outside the matcher on purpose and stay a 500 from Next. A `%25zz` reaches the page as `%zz` and `parseSegment` makes it a 404. `e2e/redirects.spec.ts` pins the pages, `tests/blog-paths.test.mjs` the proxy.
- Netlify runs no edge function for a request the landing proxies to this site, so behind www `src/proxy.ts` never runs (measured 2026-12-23). The Spanish paths reach their English folders there through `rewrites` in `next.config.ts`, built from `routing.pathnames` by `src/i18n/rewrites.ts` (`beforeFiles`, static segments before parameters); a route added to `routing` gets its rewrite with no other change, and `tests/blog-paths.test.mjs` checks them against the proxy. A header rule matches the path the server sees, which on the blog's own host is already the English folder: give a rule both paths (the invitation's `Referrer-Policy` does). Behind www the malformed-escape guard does not run either: `%c3%28` answers Next's 500 there, and Netlify answers `%zz` with a 400 on both hosts before anything runs.
- Links in lists are plain `<a href={paths.…}>`: next-intl's `Link` takes internal pathnames, not the localized strings `paths` returns.

## Static files

The landing answers every path the rewrite does not send here, so nothing the blog serves may sit at the site root. `assetPrefix` and `images.path` move `/_next/` and the image optimizer under `/blog-static`; a file in `public/` is served at the root, so it goes in `public/blog-static/` (today there is no `public/` at all). Root metadata files (`favicon.ico`, `icon`, `manifest`, `robots`, `sitemap`, `opengraph-image` in `src/app`) are served at the root too, and the landing owns those. `tests/blog-config.test.mjs` fails on either, and `e2e/smoke.spec.ts` fails on any request outside `/blog-static` or `/es/blog`. `/api/standin-storage/*` (the stand-in upload target, dev and e2e only) answers 404 with any other adapter.

## Media: private until published, and every deletion is queued

- An upload's variants live under `staged/<id>/` (no public address). `media/<id>/` exists only while a published revision shows the picture: `promote` copies inside the publish transaction, `retireIn` and `eraseIn` only queue a row in `media_cleanup`, and `process` runs the rows after the commit (delete, then purge, remove the row only when both worked). Never delete an object, or clear the state that says it should be deleted, before that row exists.
- Lock order: the posts first (by id), then the assets. `promote` takes the assets FOR SHARE and `eraseIn` FOR UPDATE.
- A new deletion path calls `retireIn` or `eraseIn` inside its own transaction and `process` after it. The retry is `POST /api/media-cleanup` (bearer `MEDIA_CLEANUP_TOKEN`), called by `netlify/functions/media-cleanup.mjs`. See `docs/runbooks/blog-infra.md`.

## The desk and the editor

- The desk is `src/app/[locale]/(desk)/blog/desk`: its own route group, with no public header or footer. `_components/desk-access.tsx` is the door of each page; what a page shows is still decided in the data layer.
- The rules of a post are plain functions that take the actor (`modules/editor/drafts.ts`, `publish.ts`, `history.ts`, `trash.ts`, `labels.ts`) and import `can` from `shared/auth/policy`, so `tests/blog-writer.test.mjs` runs them on real SQL. A new action needs its refusals there.
- `posts.updated_at` is the version a writer's open tab holds. An update that is not an edit must set `keepVersion` (Drizzle's `$onUpdate` moves it otherwise), or the writer's next keystroke is a conflict.
- Saving never refuses text over labels, authors or pictures: correct and say so. A refusal keeps the text in a `conflict` revision first.
- `getSession` in a Server Action must not write cookies for an ended session: Next would answer the autosave with the sign-in page.
- A post's needs are `modules/editor/readiness.ts`, used by the screen and the server. Never ask who appears in a photo.
- An editor-only extension may not change the schema: the picture's node view is in `editor-extensions.ts`, the node itself in `shared/rich-text`.

### The desk's list

- A table (`(list)/_components/post-table.tsx`), and on a phone the same table laid out as cards. Its roles are written (`role="table"`, `row`, `columnheader`, `cell`), as a card is not a table's own element. On a desktop the desk is the window (`layout.module.css`): one box scrolls, down and sideways, with the headers, the title and the actions stuck to its edges, and the bar, the tools and the paginator around it. A phone, and a window too short for that, scroll the page.
- The headers and the rows are on one CSS grid (`table.module.css`, subgrid), so a column is as wide in both and is never narrower than its header, its states, its figures or its dates. A hidden row holds the longest cells of the **whole** list (`widest` in `columns.ts`), so no width depends on the page, the filter, the search or the order. The title takes what is left. Never write a width for a column in the code, and never `min-width: 0` to a cell of the table: that is what put one header over the next.
- Columns are declared once, as data, in `columns.ts`: the id, the name it has in the address, how it sorts, whether it is cut, whether a phone's card leaves it out, the value it is sorted by and the cell it shows. A new column is one entry there, a text in `Desk.look.columns` and, only for a new kind of cell, a case in `draw`. All of them are in sight until somebody chooses (`usual`), at any width: the server cannot know the window. `view.ts` is the order, what is in sight, the sort and the size of a page; `spot.ts` the filter and the page; `dates.ts` how a date is said: pure functions, tested in `tests/blog-desk-view.test.mjs`. The names in the address never change: saved links carry them.
- Everything about a column is in its header (`column-headers.tsx`) and in sight: the arrows sort and say which way, the grip is dragged to move the column and pressed for its menu, which sorts either way, moves it one place and hides it. While it is dragged (`use-column-drag.ts`, a mouse or a pen) the column itself goes with the pointer, dimmed, and the others make room where it would land; Escape gives up. The cells are moved by hand: React draws nothing until the drop. The menu is how a keyboard and a finger move a column (WCAG 2.5.7). The "+" that ends the header row brings a hidden column back and resets the view. The title has no grip, but dots with the same menu: it is first and stays. A phone has no headers: one button in the tools (`phone-view.tsx`) says the sort and opens the order and the fields.
- The widths are the grid's; adjusting one is the exception (`use-column-width.ts`). The edge between two headers makes the first one wider or narrower while it is dragged, with a `minmax(min-content, …)` track, so never under its header, its states, its figures or its dates; a double click, "Ancho automático" in the menu and the reset give it back to the grid. The menu widens and narrows too (WCAG 2.5.7). Only what was adjusted is kept (`widths` in the view), in the browser and never in the address: it is a thing of one person's screen, so a link with its own columns is seen with the reader's widths.
- A name or a label is cut on one line and a title on two; the whole of it is a tooltip on hover and on focus, and the cell is a stop of the Tab key only while it is cut (`cells.tsx`). A state, a figure and a date are never cut. A date is recent in relative words, then a day and a month, with the year when it is not this one, and in full on hover and on focus. The clock starts as the server's (`now` in `page.tsx`) and the zone is the blog's, so both draw the same words.
- Pages are cut in the browser, as the search and the counts of the tabs need every post, so the server brings a bounded list: `deskLimit` posts, the last ones edited, and `trashLimit` of the trash (`modules/editor/desk-list.ts`, tested on real SQL in `tests/blog-writer.test.mjs`). What is beyond is counted apart, by the same rule of who sees what: the counter and the tabs say the true total, and a line at the foot says what the search and the order cover. Measured on 2026-12-24 (local build, PGlite, texts of 9 KB) with the 1000 posts of the limit: 68 KB gzip, a letter of the search drawn in under 30 ms, and a query of 1.1 s, of which all but 4 ms count words. When that is slow, keep the count in the row as a post is saved; past the limit, cut the pages in the server, with the search and the counts there too.
- The page and the filter are in the address (`pagina`, `mostrar`), each a step of the back button; another filter, search, order or size starts from the first page. What is searched is never in the address.
- No table library. Measured on 2026-12-24 (minified, React apart): `@tanstack/react-table` 9.3.7 with sorting, order, visibility, pinning and sizing is 58 KB (17 KB gzip) and replaces the pure functions of `view.ts` and `pageOf`, not the headers, the menus, the drag, the widths, the address or the phone; `@dnd-kit` core and sortable are 45 KB (15 KB gzip) and the menu is needed anyway. Look again when the list needs grouping or pages from the server.
- The view lives in the address, which wins, and the writer's browser remembers the last one for an address that says nothing: one `localStorage` key behind `ViewPlace` (`view-store.ts`), read as if anybody had written it, deleted by the reset. `use-view.ts` is all the table knows of it. The server cannot read that key, so when a script in the page finds it, the list waits out of sight, in its place, until React knows the view: it is drawn once and nothing moves. It is recorded in `docs/privacy/workbook.md` (`blog-desk-view-storage`); a new thing to remember, or another place for it, is case 4 again.
- Words are counted in SQL (`words` in `modules/editor/server.ts`), so the list never downloads a text. It must equal the editor's count (`text-count.ts`) and the reader's (`modules/reader/reading-time.ts`): `e2e/writer.spec.ts` compares them on a text made of the hard cases.
- The state of a post is `PostState` everywhere, and it is a badge: it informs, and nothing happens when it is pressed (a chip is pressed or removed). All four are made alike: an icon as full as the post is far along, its name, a soft surface, one height (a pill, and on a phone as tall as its words, so that the list shows five posts at once and the writing screen's bar stays one row: `e2e/touch.spec.ts`). Only the two that wait for somebody have a colour under them ("En revisión" and "Cambios sin publicar"); "Publicada" is calm, with the list's one green in its icon.
- The cover leads the row, in the same link as the title, so a post is found by its photo. A post without one keeps the place in the table, where every title starts at the same edge, and gives it to the title on a phone. Rows have no lines between them: the covers and the room between rows tell them apart, and the pointer's row is marked.
- A menu's groups are told apart by space, never by a line (`ActionsMenu`).

### The bars at the top

- The public header is one line of 56 px that leaves while the page is read downwards and is back after a few pixels up (`modules/site-shell/site-bar.tsx` says when, `site-header.module.css` how). The writing screen's and the preview's are 48 px (56 with a touch screen's buttons) and stay, because they hold what a writer watches and presses. Why, with its evidence: `docs/references/blog-header.md`.
- A bar with `scroll-padding` under it is `position: fixed`, never `sticky`: browsers scroll the page to show a focused link of a sticky bar (up to 375 px for each Tab, measured in Chromium and WebKit). Its room is a padding or a margin of what follows it. The desk's bar is as tall as the writing screen's, and fixed where the page scrolls.
- The desk's notice ("Deshacer") is `sticky` at the end of the list on a phone, so it takes its own room and never covers the foot, whatever its height; its button takes the scroll padding off itself (`scroll-margin`), so the page does not move when it takes the focus.
- What sticks under the header must work with the header there and gone. `e2e/header-scroll.spec.ts` holds all of it, in Chromium and in WebKit.

### The page of a post

- `app/[locale]/reading-grid.css` is its layout, on the public page and in the desk's preview: one axis. The text has a measure of 36 times the body's size (648 px, some 75 characters) in the middle of the page; what needs more room says `data-measure="wide"` and grows the same on both sides, up to the header's width (1152 px). Nothing is ever against one edge with a hole at the other.
- A post opens with `ArticleOpening` (`modules/reader/article-opening.tsx`): its words (the trail, the title, who and when) and its cover. The cover is the first thing a reader gets, and the first screen holds it with the title:
  - a phone (under 36em) has it first, from edge to edge and against the header (`data-bleed` takes the page's top margin away, in `blog/layout.module.css` and in the desk's preview). One taller than 2:3 keeps to the middle, at four fifths of the column, so the title is still on the first screen. Nothing stands between the cover and the title there: the trail is not drawn (the header leads to the blog, and the `BreadcrumbList` stays in the page's data) and its topic joins the line over the title, 8 px under the photo. A 3:4 cover, that line and the title's first line fit a screen of 390 by 664; `e2e/post.spec.ts` holds it;
  - a landscape one (4:3 or wider) lies under the title, as wide as the header;
  - any other (square, upright) stands at the left of the words from 62em, as the first post of the home does, and under the title, in the middle, between the two.
- The cover is never cropped and never enlarged, so no face is ever cut: `coverPlace` (`picture-shape.ts`) works out the largest box of the photo's own shape that is no wider than its place and no taller than 720 px, and that box goes in the picture's `width` and `height`. It also writes `sizes`, exact at every width; `e2e/post.spec.ts` compares it with what is drawn. A new place for the cover needs both. A crop would need a focal point kept with the photo, which does not exist.
- The related posts are made alike, with a photo or without one: one without has a crop of the mark in the photo's place (`modules/reader/mark-cover.tsx`). On the home and in the lists it is still a text set to be one. What they are ordered by, and why: `docs/references/blog-related-posts.md`.
- A post ends where the surface changes, never at a line: the article, then a band from edge to edge with the related posts (`data-band` makes `main` as wide as the screen, `blog/layout.module.css`). What a reader can do about the post is one line that closes the article (`post-actions.tsx`): quiet controls that share a class, `app/[locale]/quiet-action.css`. A new one goes in that line. No count is shown while it is zero.
- What the post is and is about is the line over its title (`TermLine`), without what the trail already says: the trail's topic is in the line too, marked `data-trail-twin`, and `article-opening.module.css` draws one of the two, never both.
- A photo of the text takes its width from its shape (`modules/reader/picture-shape.ts` and its module): none is taller than some 720 px, none is cropped, a small one keeps its size in the middle of the column, and the caption keeps the photo's edges.

### The writing screen

- A phone never draws the desktop's screen, not even in the page the server sends, which does not know the window: where both ways of a thing can be in the page, CSS chooses (`editor-bar.module.css`, `sheet-cover.module.css`), and what only one of them has waits for `useMedia` (`use-compact.ts`), which knows before the first paint in the browser. `e2e/touch.spec.ts` looks at every frame.
- On a phone (`useCompact`, 48em) everything but the text is one row at the top, seven icons over the keyboard and labelled sheets from the bottom. A new command goes into a sheet (`sheet.tsx`, `actions-menu.tsx`), never into the row: seven at 44 px is what a 320 px screen holds. On a desktop the same `ActionsMenu` is a menu.
- Work around the text (properties, versions, illustrations, taking a photo out) opens in one `SidePanel`: beside the sheet, over it, or from the bottom, by width.
- What the writer sees is what the reader gets: the title is the shared `.story-title` (`app/[locale]/reading-type.css`), and `.prose` in `post-editor.module.css` repeats `modules/reader/post-body.module.css`. Change both.
- An options list inside a sheet is not in a portal (`comboboxProps.withinPortal`): its first frame is wider than a phone, and Chrome on Android widens the page to fit it.
- A kind of text is a name the writer chooses (Texto, Subtítulo, Cita), never a font, a size or a colour. `modules/editor/blocks.ts` lists the kinds and holds every change to them; the toolbars, the menus and the keys call it, so all of them do the same.
- A command starts with `inText(editor)`: the focus goes back to the text in the same event (iOS opens its keyboard only then), and the command is one step of undo.
- A toolbar's tool that would do nothing is `aria-disabled`, not `disabled`: a disabled button drops the focus. Its keys are `toolbar-keys.ts` (one tab stop, arrows, Escape to the text; Alt+F10 comes back).
- A block is a piece of the text or an item of a list of several (`block-actions.ts`: plain functions over the document, tested in `tests/blog-blocks.test.mjs`). Moving, duplicating and deleting are one transaction each, and are said in a live region. The handle (`block-handle.tsx`) lies over the text, never in it; whatever it does also has a key and a place in the phone's text sheet.
- Opening a post changes nothing. What the editor needs in the text to work (the empty line after a last photo or table) goes in before it opens (`withLastLine`), never in a transaction of its own, which would be saved as an edit. `storedBody` leaves out the empty lines at the end, and `differs` compares two bodies as the schema reads them.
- A button that moves, copies or deletes says what: `Editor.block.what` has the word for each kind of block.
- What can be added is `insertable` in `blocks.ts`. The "/" list, the toolbar and the phone's sheet read it, with its icon, its hint and the other words people search it by (`Editor.blockHints`, `Editor.blockWords`).
- Every shortcut is declared once, in `shortcuts.ts`: tooltips, menus, `aria-keyshortcuts` and the list of shortcuts read it, and `e2e/text-tools.spec.ts` presses each. The keys of a kind of text are ours (`own-keys.ts`), so they convert as the toolbar does.
- `ActionsMenu` gives the focus back to its button before the action runs, with Mantine's `returnFocus` off: Mantine's comes 10 ms later and takes it from whatever the action opened.
- The minutes under a text (`text-count.ts`) are worked out as the reader's are (`modules/reader`): change both.
- Pasted HTML goes through `paste.ts` before the schema reads it: Word's paragraphs become lists, comments, deleted words, trackers and styles go. It keeps no picture of another place and fetches none; the count goes to the writer in a notice. A new source gets a sample in `e2e/paste.spec.ts`, written by hand, never a real document.
- A picture at rest is the picture, its caption and a badge that says whether it has a description. Its fields and what can be done with it come with the choice (`photo-node.tsx`; the cover does the same). A button that opens a field carries `data-opens`, so that the press that focuses it does not take it away; the ones over the picture keep the focus where it is, because Safari gives none to a pressed button.
- A module's `index.ts` can export the whole editor beside a menu because `package.json` declares `sideEffects`: only what a page uses reaches it (without it, the list of posts carried 200 KB of Tiptap). A file imported only for what it does when loaded, other than a stylesheet, would have to be named there.
- What must outlive the editor ("Tu entrada está publicada") waits in a store outside it (`published-news.ts`): a Server Action that refreshes the route draws another editor when the post was born on the blank sheet or was published from its review.
- What the screen has to say (`notices.tsx`) hangs under the bars, in sight from any line of a long post.
- A format of the text is in one place for everybody (`shared/rich-text/extensions.ts`): the editor writes it, `validate.ts` lets it through and `post-body.tsx` draws it. Taking one out later breaks the posts that use it. `tests/blog-rich-text.test.mjs` holds how a body of the first schema is drawn, letter by letter, and `e2e/formats.spec.ts` follows each later format from the toolbar to the reader.
- `e2e/desk-support.ts` opens a post in one call and waits for what the server stored, as an outline (`expectOutline`). The controls are tested in `e2e/text-tools.spec.ts`, a post's life in `editor.spec.ts`.

### What the editor's packages cost and why they are here

- `@tiptap/extension-list` 3.35.3 (MIT): the checklist. StarterKit already brought it for the other lists; it is declared because the code names it now, and nothing new is downloaded. The reader draws an item with a picture that says "Hecho" or "Pendiente", and nothing to press.
- `@tiptap/extension-table` 3.35.3 (MIT, no dependencies of its own: `@tiptap/pm` already had ProseMirror's tables): tables. The four formats and it add about 13 KB, gzipped, to the writing screen and nothing to a public page. Written by hand it would be the selection of cells, the keys and the repair of a table whose rows do not match. Columns are not dragged and cells have no width: `addNodeView` is off because Tiptap's own view leaves out the box that scrolls.
- The highlight is a mark of ours (`shared/rich-text/extensions.ts`, 15 lines) and not `@tiptap/extension-highlight`: that one is for choosing among colours, and here there is one, the design's.
- `@tabler/icons-react` 3.61.0 (MIT): an editor needs icons, and neither Trama nor Mantine has them. Import each by name; only the ones named reach a chunk (22 of them weigh 2.2 KB gzip), and only the desk's. It replaces text buttons, and hand-drawn SVG that someone would have to maintain.
- Find and replace is ours (`find.ts`, about 100 lines) and not `prosemirror-search` 1.1.2 (MIT, 2.8 KB gzip): that one reads "$5.000" in the replacement as a group of a regular expression and writes ".000", takes the marks of what follows (a word that is a whole link loses it), and has no "3 de 12".

## Light and dark, no cookie

- The page follows `prefers-color-scheme` until the reader picks Claro or Oscuro in the header (`ThemeSwitch`, `modules/site-shell`). The choice is the one localStorage key of the blog, `ruta-opta.theme`: only `light` or `dark`, never sent, removed on Automático. Any other storage or cookie needs the owner's yes (`docs/privacy/workbook.md`, case 4).
- `theme-script.ts`, inline in `[locale]/layout.tsx`, is the only code that decides and stores: while the HTML parses, before first paint, it writes `data-theme` (Trama's tokens), `data-mantine-color-scheme` and `data-theme-choice` on `<html>`, and again when the system, the switch or another tab changes them. The switch and `_components/theme-provider.tsx` (Mantine's context) read those attributes. Mantine's attribute reads `light` for a few milliseconds while hydrating a dark page, and no computed style differs.
- `routing.localeCookie` is `false`: next-intl would otherwise write `NEXT_LOCALE`.
- Never style or pick a file with `prefers-color-scheme`: the page may be set against it. Use `html[data-theme='dark']`. A logo or art with a fixed ink needs a dark counterpart: the header's is a background per scheme. Check a new asset in both.
- Styles follow `data-theme`, never a `prefers-color-scheme` media query of their own. The light/dark/automatic switch of the public header has its place in the desk too: the end of the list's bar, with the profile (`(list)/layout.tsx`), not in the writing bar.
- A logo or art with a fixed ink needs a dark counterpart: the header picks its file with `<picture><source media="(prefers-color-scheme: dark)">`. Check a new asset in both schemes.

## Indexing

Every response says `X-Robots-Tag: noindex` until `BLOG_INDEXING=on`. `next.config.ts` reads it at build (the proxy may import only i18n, and `src/` reads `process.env` only through `shared/env.ts`), so flipping it needs a rebuild. Any value but the exact `on` keeps the header. Once it is on, `/api/*` keeps it.

Structured data lives in `modules/reader/seo.ts`, as pure functions of the DTOs (`tests/blog-seo.test.mjs`, `e2e/seo.spec.ts`):
- **Post:** a BlogPosting. Its `image` is the cover. The share card has the title drawn on it, and Google asks for no text in that image, so the card stands in only when there is no cover. Each `author` is the Person `@id` of that author's profile.
- **Author:** the first page is a ProfilePage whose Person holds only what the page shows (the name, and the bio when there is one). Never add the handle, the avatar or an id the page does not show.
- **Index, topics and territories:** a CollectionPage, part of one Blog node (`<index URL>#blog`). A territory's page is `about` its AdministrativeArea.
- **Share image (`og:image`):** the card, then the cover.
- **Sitemap:** names each post's cover with Google's image extension.

## Adapters

Production refuses a stand-in adapter, `AUTH_RATE_LIMIT=off` and the secret published in `.env.example` twice: the build in Netlify's production context (`next.config.ts`) and, when the function boots, `src/shared/env.ts`, which also covers a variable scoped to the runtime only. The running function does not see `CONTEXT`, so `next.config.ts` inlines it as `BLOG_DEPLOY_CONTEXT`. The guard is on when the context is `production`, or when no context is known and `NODE_ENV=production` without `BLOG_LOCAL_RUN=on` (a `next start` of a build outside Netlify). `.env.example` sets `BLOG_LOCAL_RUN=on`, so e2e, the budget, CI and a demo run unchanged; the flag cannot unlock the production context, and a deploy preview or development keeps its stand-ins. `tests/blog-env.test.mjs` pins all of it. The one exemption is `ART_DIRECTOR_ADAPTER`: its only value is `stand-in`, a deterministic function that calls no service and reads no secret, so refusing it would make the guard impossible to pass. It runs only when `ILLUSTRATION_ADAPTER` is live (the use cases answer `disabled` before they reach it). When a real art director exists, give the variable a live value and remove it from `callsNothing` in `next.config.ts` and `src/shared/env.ts`; `tests/blog-config.test.mjs` pins both sides.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
