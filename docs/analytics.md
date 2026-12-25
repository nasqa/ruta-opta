# Analytics: what we count and what we decide with it

For whoever runs the campaign. We read three sources, as counts:

- **Plausible:** visits and clicks, with no cookies.
- **The mailing list** (Zoho Campaigns): confirmed sign-ups.
- **The inboxes** (WhatsApp and info@rutaopta.org): messages that were really sent.

Day to day you need [Tagged links](#tagged-links), [Weekly review](#weekly-review-10-minutes) and [Reading rules](#reading-rules). Requirements are in GitHub issue #14. How it is built is in `docs/superpowers/specs/2026-11-25-analytics-design.md`. When a change touches personal data, a provider or the privacy policy, follow [the privacy workbook](privacy/workbook.md).

**Status on 2026-11-26: the measurement is switched on in production, and it is not yet verified that events reach Plausible.** The variable in step 4 of [Before the production variable is set](#before-the-production-variable-is-set) was set that day, and the live home carries the script. Some of that step's checks are still open. To switch it off, unset the Netlify variable `ANALYTICS_SCRIPT_SRC` and trigger a deploy. Visits from before the start cannot be recovered.

## Questions and decisions

| Short name | Question | Decision it informs |
|---|---|---|
| Channel | Which channel deserves the effort: WhatsApp groups, Instagram, QR codes or e-mail? | Where the next links, QR codes and hours go |
| Instagram | What does Instagram contribute to sign-ups and confirmations? | Whether Instagram keeps its weekly time |
| Ally route | Which ally route or contact link turns clicks into real messages? | Which invitation or pre-written message to rewrite or push |
| Funnel | Where does the funnel leak: visit, call to action, sign-up, confirmation? | Which step of the page or the sign-up to fix first |
| Blog | Do visitors go on to the blog, and from which link: the header, the phone menu or the footer? | Which of those links keeps its place |

## Goals

Each name in the first column is an event the site sends. The Plausible goal must have exactly that name, or it does not show in conversions. The list in code is `apps/landing/src/modules/analytics/catalog.ts`, and a test fails if these names differ from it. Card names are the ones on the English page.

| Goal | Business question | Action it informs | Where the click is |
|---|---|---|---|
| Hero Follow | Funnel, Channel, Instagram | Whether the top of the page takes people to the list; by source, where effort goes | Top of the home, main button to the sign-up |
| Hero Ally | Funnel | Whether the top button takes allies to their section | Top of the home, ally button |
| Tourism Follow | Funnel, Channel, Instagram | Whether the middle of the page also takes people to the list; by source, where effort goes | Home, tourism panel link to the sign-up |
| Infancia WhatsApp | Ally route | Rewrite or push the childhood section's invitation and its message | Childhood section ("Ruta Opta por la Infancia", for families and institutions), button |
| Infancia Email | Ally route | Rewrite or push the childhood section's invitation and its subject | Childhood section, e-mail link |
| Ally Fund WhatsApp | Ally route | Rewrite or push the Fund invitation and its message | Fund card (funders and sponsors), button |
| Ally Fund Email | Ally route | Rewrite or push the Fund invitation and its subject | Fund card, e-mail link |
| Ally Join WhatsApp | Ally route | Rewrite or push the Join invitation and its message | Join card (volunteers and communities), button |
| Ally Join Email | Ally route | Rewrite or push the Join invitation and its subject | Join card, e-mail link |
| Ally Partner WhatsApp | Ally route | Rewrite or push the Partner invitation and its message | Partner card (strategic allies), button |
| Ally Partner Email | Ally route | Rewrite or push the Partner invitation and its subject | Partner card, e-mail link |
| WhatsApp Floating | Ally route | Keep or rewrite the floating button's own message | Floating button, every page |
| Footer WhatsApp | Ally route | Whether the footer brings contact clicks | Footer, every page; no written message |
| Footer Email | Ally route | Whether the footer brings contact clicks | Footer, every page; no written subject |
| Footer Instagram | Instagram | Whether the site sends people to the profile. It does not show what Instagram brings in: tagged links do | Footer, every page |
| Header Blog | Blog | Whether people go from the home's header to the blog | Header of the home, from 66em wide, beside the section links |
| Menu Blog | Blog | Whether people go from the phone menu to the blog | Phone menu of the home, last in its panel |
| Footer Blog | Blog | Whether people go from the footer to the blog | Footer, every page, under "Explore". The English pages link to the Spanish blog too |
| Signup Submit | Funnel, Channel, Instagram | Whether people who reach the form send it; by source, which channel produces attempts | Sign-up form, on submit. Its Total counts every attempt, refused ones included |

Retired on 2026-12-17 (names never reused; `retiredGoals` in `catalog.ts` has the list): the twelve goals of the six old ally cards, `Ally Other WhatsApp`, `Ally Other Email` and `Copy Email`. The site has been sending events since 2026-11-26, so these names may already be among the events Plausible received: when you use the dashboard's step that adds every event already received, leave them out. Add the eight new goals by hand if they have not fired yet.

Not counted, on purpose: menu links to the home's sections (in the header, and under "Explore" in the footer; the blog's links beside them are counted), the privacy e-mail addresses, and the "sign up again" links on the confirm page.

## Pageview goals

- `/es/confirmar`: opened the link in the confirmation e-mail (Spanish)
- `/en/confirm`: the same, English
- `/es/confirmado`: saw the "confirmed" page (Spanish)
- `/en/confirmed`: the same, English
- `/es/baja`: saw the "unsubscribed" page (Spanish)
- `/en/unsubscribed`: the same, English

In the Goals report, **Total** counts every view of these pages, reloads included, and **Uniques** counts the visitors who saw them. Neither is the number of people who confirmed or left: the mailing list is where to read that. The confirm page has the same address for a valid, expired or broken link. The unsubscribed pages count leavers only if Zoho Campaigns sends people there after they unsubscribe, which is **not yet verified** (ADR 0003, "Open").

## Tagged links

Put all three tags on every link or QR code shared outside the site. WhatsApp and QR traffic often arrives without a referrer, and untagged it shows as direct.

**Link builder.** Copy this line and replace the three words in capitals (use `/en` for English):

`https://www.rutaopta.org/es?utm_source=SOURCE&utm_medium=MEDIUM&utm_campaign=CAMPAIGN#lista`

| Parameter | What it names | Values |
|---|---|---|
| `utm_source` | Channel | `diplomado`, `whatsapp`, `instagram`, `email`, `qr` |
| `utm_medium` | Placement | `grupo`, `estado`, `bio`, `historia`, `boletin`, `afiche` |
| `utm_campaign` | Campaign | `diplomado-2026-11` (course channels), `lanzamiento-2026-12` (public Instagram) |

| Where you share it | Link |
|---|---|
| Instagram bio | `https://www.rutaopta.org/es?utm_source=instagram&utm_medium=bio&utm_campaign=lanzamiento-2026-12#lista` |
| Instagram story | `https://www.rutaopta.org/es?utm_source=instagram&utm_medium=historia&utm_campaign=lanzamiento-2026-12#lista` |
| Course WhatsApp group | `https://www.rutaopta.org/es?utm_source=diplomado&utm_medium=grupo&utm_campaign=diplomado-2026-11#lista` |
| QR code on a course poster | `https://www.rutaopta.org/es?utm_source=qr&utm_medium=afiche&utm_campaign=diplomado-2026-11#lista` |

- Lowercase, ASCII, no spaces. `utm_source` takes at most 24 letters, digits or hyphens. A longer or odd value is not stored with the sign-up.
- The tags go before `#lista`. Remove `#lista` to open at the top of the page.
- Link to the home (`/es` or `/en`). The sign-up reads `utm_source` from the address of the page with the form. The tag is lost if the visitor uses the language switch, or leaves the home through a plain link and comes back without it, or if a browser or extension strips the Referer. The sign-up still goes through.
- **Only `utm_source` reaches the mailing list.** Confirmations can never be split by placement or campaign.
- Decided by the owner (2026-11-25): links shared by the course, its WhatsApp groups included, take `utm_source=diplomado`. `whatsapp` is for WhatsApp outside the course.
- If you need a value that is not listed, such as a campaign outside the course and Instagram, add it here before you share the link.

## KPI definitions

| KPI | How it is counted | Source |
|---|---|---|
| Visits by channel | Visits by `utm_source` | Plausible |
| Visits by language | Pages under `/es`, and the bare `/`, are Spanish; pages under `/en` are English | Plausible |
| Visits by device | Device type | Plausible |
| Clicks by call to action | The goal's **Total** | Plausible |
| Sign-up attempts | **Total** of `Signup Submit`: every attempt, refused ones included | Plausible |
| Confirm links opened | **Total** of `/es/confirmar` plus `/en/confirm` | Plausible |
| Confirmed pages seen | **Total** of `/es/confirmado` plus `/en/confirmed` | Plausible |
| **Confirmed sign-ups** (the sign-up number to report) | New contacts on the list, our own tests left out | Mailing list |
| Confirmed sign-ups by channel | Contacts whose source ends in `o=<utm_source>` (see the unverified points below) | Mailing list |
| Messages by ally route | Conversations that start with that route's written message or subject | Inboxes |
| Clicks against messages | Messages and click **Total** side by side, for example "3 messages from 11 clicks" | Weekly tally |
| Unsubscribed pages seen | **Total** of `/es/baja` plus `/en/unsubscribed` (that leavers reach them is not yet verified, see Pageview goals) | Plausible |

For every goal, read the **Total** column of the Goals report: it counts every conversion, repeats by the same visitor included. **Uniques**, the other column, counts visitors who converted, so one visitor's repeated clicks or attempts count once. A person counts as one visitor within a day, and as another one on another day or device ([Plausible's metrics definitions](https://github.com/plausible/docs/blob/master/docs/metrics-definitions.md), read 2026-11-25).

## Reading rules

- Report counts. No percentages per button.
- No A/B tests: with about 250 first visitors they measure noise.
- Label every conclusion High, Medium or Low confidence.
- Draw no conclusion about a segment with fewer than 5 independent data points. Write "not enough data".
- A click is not a message, and an attempt is not a sign-up. The inboxes and the mailing list are the truth.
- Read the funnel as separate counts: visits, follow clicks, `Signup Submit`, confirm links opened, confirmed pages, new contacts. They are not one tracked group: people can scroll to the form without a follow click, or confirm in another browser. Funnel reports need the Business plan; issue #14 chose Starter.
- Blockers hide some visits from Plausible.
- To learn why something happens, watch 3 to 5 people use the page on their phone.

## Weekly review (10 minutes)

Once a week while the course runs (it ends 2026-12-18). Use the same seven days in all three sources. Who does the tally: **nobody is named yet**.

1. **Visits (2 min).** In Plausible, note visits by source, language (from the page paths) and device.
2. **Clicks (2 min).** In the Goals report, note the **Total** column for each goal, `Signup Submit` and the pageview goals included. Not Uniques, which counts visitors.
3. **Inboxes (4 min).** For each new conversation in WhatsApp and info@rutaopta.org, match its first message or subject to a route and count it.
4. **List (1 min).** In Zoho Campaigns, count new contacts without our own tests. Each sign-up language goes to the list set for it: count every such list once. Split by source if you can see it.
5. **Decide (1 min).** One line per question: a decision, "no change" or "not enough data", with its confidence.

Copy this table into your own sheet, and keep it out of this repository, which is public. It holds counts only: never a name, a phone number or message text.

| Week | Route | Clicks (WhatsApp) | WhatsApp messages received | Clicks (e-mail) | E-mails received | Sign-up attempts | Confirmed |
|---|---|---|---|---|---|---|---|
| | Fund | | | | | | |
| | Join | | | | | | |
| | Partner | | | | | | |
| | Childhood | | | | | | |
| | Floating | | | n/a | n/a | | |
| | Footer | | n/a | | n/a | | |
| | Unmatched | n/a | | n/a | | | |
| | Week total | | | | | | |

- **Fund, Join, Partner:** clicks come from the two `Ally <Route>` goals of each.
- **Childhood:** clicks come from `Infancia WhatsApp` and `Infancia Email`.
- **Footer:** clicks come from `Footer WhatsApp` and `Footer Email`. These links write nothing, so their messages cannot be recognised.
- **Unmatched:** anything without a written message or subject. It may come from a footer link, from a copied or typed address or number, or from someone who edited the text.
- **Sign-up attempts** (week total only): `Signup Submit`. It replaces issue #14's "List sign-ups", because the list receives only confirmed people.
- **Confirmed** (week total only): new contacts on the list.

To recognise a route, press its button or link on the live site and read what it writes, in a browser with your own visits excluded so that you add no clicks. In code the texts are in `apps/landing/messages/es.json` and `en.json`: `Prelaunch.allies.routes.<route>.message` and `.subject`; for Childhood, `Prelaunch.infancia.message` and `.subject`; for Floating, `SiteShell.whatsappFloat.message`.

## What each tool can attribute

| Tool | It can tell you | It cannot tell you |
|---|---|---|
| Plausible | Visits and their UTM tags, clicks by goal, views of the funnel pages | Which channel a confirmation came from, because the e-mail link usually opens in another browser. Whether a message was sent |
| Mailing list | Who confirmed. The source we send with each contact reads `rutaopta.org/<locale> · <policy version> · o=<utm_source>`, with no `o=` part for an untagged link | Sign-ups never confirmed. Placement or campaign |
| Inboxes | That a message was really sent, and its route if the written text survived | Which channel brought the person |

Confirmations by channel come only from the list's source field. **Unverified:**

- Whether Zoho Campaigns shows or exports that field on our plan. ADR 0003 notes that in Zoho Campaigns 3.0, Contact Source is an Advanced segmentation field of the Professional plan; on Standard, check whether a list export carries it.
- Whether Zoho accepts the value as written, and whether signing up again updates the source or keeps the first one.
- Splitting Plausible's goals by source has not been tried on our account. Check it at the first review.

No weekly script is planned: Plausible's Stats API needs the Business plan.

## When the site changes (redesign playbook)

- Same call to action in the same place, with new code or a new look: keep its event id.
- A call to action that moves is a new event with the same intent. Retire the old one: move it to `retiredGoals` with the date and reason. Retire a removed one the same way.
- Never rename a goal or reuse a retired name. The dashboard's history hangs on the name.
- A new page address (slug) means a new pageview goal.
- For a new event, add it to `catalog.ts`, tag its element with `eventProps`, add its name to the ledger in `tests/analytics-catalog.test.mjs`, add its row to [Goals](#goals) and create the goal in Plausible. For a retired one, remove its row and keep the ledger line.
- Every page keeps the footer and floating-button goals.
- Keep the tag close to what people press: the script looks for it at most 3 parents up from the clicked node.
- CI fails when a conversion link has no event, when a goal sits on the wrong link, when an active goal is on no page or a footer or floating-button goal is missing from one (`e2e/analytics.spec.ts`), and when a tag is too far from the click (`e2e/analytics-requests.spec.ts`). One limit: for a link to `#lista` or `#allies` the check looks only at the section, so a swapped or extra goal there can pass.
- After a change to Plausible's script settings, refresh the pinned copy (`apps/landing/e2e/vendor/README.md`).

## Owner checklist

- [x] Account and site created (domain `rutaopta.org`); its script address is in `apps/landing/netlify.toml`.
- [x] 2026-11-25: outbound links, file downloads and form submissions switched off. The site also forces all three off.
- [x] 2026-11-26: in Shields, Hostnames, only `www.rutaopta.org` is allowed (confirmed by the owner).
- [x] 2026-11-26: `ANALYTICS_SCRIPT_SRC=/o/s.js` set in Netlify, Production context only.
- [ ] Finish the checks of step 4 in [Before the production variable is set](#before-the-production-variable-is-set): real events in the dashboard, the visitor's IP address forwarded and no `x-plausible-dropped`.
- [ ] Exclude your own visits. In each browser you use on the site, open `https://www.rutaopta.org` and run `localStorage.plausible_ignore = "true"` in the console.
- [ ] Name who does the weekly tally.

There are no goals in the dashboard yet, on purpose. After release:

- [ ] Use the dashboard's step that adds every event already received. An event nobody has triggered yet is not among them: add it by hand with the exact name from [Goals](#goals). A goal also counts events received before it existed.
- [ ] Add the 6 [pageview goals](#pageview-goals) by hand.
- [ ] Add the three blog goals (`Header Blog`, `Menu Blog`, `Footer Blog`) by hand when the links go live: no visitor has triggered them before.

## Before the production variable is set

**First, the blockers** in `docs/privacy/register.json`. The policy is published only when no open action has `blocks` set to `publish` ([the workbook's publishing section](privacy/workbook.md#11-publishing-a-policy-version)). The variable is set only after that, once every other open action with `blocks` set to `measurement` is done.

**On 2026-11-26** `2026-11-25-draft` was published (pull request #16, merged as 2a039a5, deployed and checked live) with its publish blockers done. `plausible-hostname-allow-list` is done too, and the variable was set that day. `netlify-script-variable` stays open until the checks of step 4 are complete. The heading above keeps its name because other files point to it.

**Done:**

- Script and event proxy: an Edge Function, `apps/landing/netlify/edge-functions/analytics-proxy.ts`, declared in `apps/landing/netlify.toml` (it replaced two rewrite rules on 2026-12-20; see step 2).
- Request-level check: `apps/landing/e2e/analytics-requests.spec.ts` runs a pinned copy of our script.
- Sign-up form: tagged (`Signup Submit`). Our script was read first: it has no `preventDefault` or `.submit()` call and writes no cookie or storage.

**The steps, in order.** On 2026-11-26 step 3 is done, step 4 is partly done, and steps 2 and 5 are open. Step 2 changed on 2026-12-20: its Result says how. For step 1, which comes before the merge, this file records only the `/o/e` result on the preview.

1. **Deploy preview, with GET or HEAD only, so that no event reaches Plausible.** Set `preview` to the pull request's preview address.

   ```sh
   preview=https://deploy-preview-16--rutaopta.netlify.app
   curl -sI "$preview/o/e"
   curl -sI "$preview/o/s.js"
   curl -s "$preview/o/s.js" | head -c 300
   curl -si "$preview/o/nope"
   curl -sI "$preview/es/confirmar"
   curl -sI "$preview/en/confirm"
   curl -sI "$preview/es/baja"
   curl -sI "$preview/en/unsubscribed"
   curl -sI "$preview/es"
   for page in es en es/privacidad en/privacy es/confirmar en/confirm es/confirmado en/confirmed es/baja en/unsubscribed; do
     response=$(curl -s -w '\nstatus=%{http_code}' "$preview/$page")
     scripts=$(printf '%s' "$response" | grep -cE 'plausible\.init|/o/s\.js|plausible\.io/js')
     events=$(printf '%s' "$response" | grep -o 'plausible-event-name' | wc -l)
     echo "$page status=${response##*status=} script=$scripts events=$((events))"
   done
   ```

   Expected, in order:
   - `/o/e` does not redirect to a `/es…` address. It answers 403 to GET and HEAD, from Plausible's own CDN (measured on the preview, 2026-11-26: the same page as `plausible.io/api/event` answers with), which shows that the proxy reaches the vendor (since 2026-12-20 the Edge Function answers it; it passes the vendor's status and body on, so the page is the same);
   - `/o/s.js` returns Plausible's script, not a page of ours: 200, `content-type` JavaScript, and none of the vendor's own headers (`cdn-*`, `via`), because the Edge Function passes on three response headers only. Those headers are how to tell the function answered and not a rewrite;
   - `/o/nope` answers 404 with the body `Not found`, plain text: the function, not the page router's HTML 404;
   - both confirm pages and both unsubscribed pages answer `Referrer-Policy: no-referrer` (Zoho redirects to the unsubscribed ones, and what it appends to their address is unknown);
   - the home does not: the sign-up reads `utm_source` from the `Referer`;
   - every page prints `status=200`, `script=0` and an `events` count above 0. `script=0` means the page has no script. The `plausible-event-name` classes are in every build, so they are the positive control: without status 200 and some of them, the page did not load, and its `script=0` proves nothing.

2. **Can the browser's `Cookie`, or any other header, reach the vendor through `/o/*`?** With the two rewrites it could. Netlify passes the browser's headers through a rewrite (its support staff confirm it for cookies), so Plausible could receive a page's non-secret address in `Referer` (UTM tags, at most an ad click id) and this domain's cookies, today only `NEXT_LOCALE`. The `headers` map of the rewrites was meant to blank `Cookie` and cut the `Referer`, and it was never shown to replace what the browser sent. Rather than prove it, **the proxy is now an Edge Function** (`apps/landing/netlify/edge-functions/analytics-proxy.ts`). It builds a new request to the vendor from an allowlist and never copies the browser's:
   - **To the vendor:** the method, the event's body byte for byte, the browser's `User-Agent` and `Content-Type`, `X-Forwarded-For` set from Netlify's `context.ip` (never from a header the browser sent), and a fixed `Referer`, the home. The target address comes from a two-entry table, so the query string is dropped. A cookie cannot pass under any name, nor one added later by something that signs people in.
   - **To the browser:** the vendor's `Content-Type`, `Cache-Control` and `x-plausible-dropped`, the status and the body. No `Set-Cookie`.
   - **Everything else under `/o/`** answers 404 and calls nobody; a method a path does not serve answers 405.
   - **Outside production** (staging and deploy previews, by Netlify's `context.deploy.context`) a POST to `/o/e` answers 404 and calls nobody, so a test never counts as a visit. GET and HEAD still pass, for the probe of step 1.
   - **Left out on purpose:** Plausible's proxy guide (read 2026-12-20, page dated 2026-12-03) also asks proxies to forward `Accept`, `Accept-Language`, `Origin`, `Sec-CH-UA*`, `Sec-Fetch-*`, `Pragma` and `Cache-Control`, because its bot filter uses them, and says it answers 202 even for an event it drops. The rewrites forwarded them (every header). Widening `requestHeaders` in the function is one line, and it sends the vendor more than the allowlist does: follow [the workbook](privacy/workbook.md) first. Step 4's checks (real events in the dashboard, no `x-plausible-dropped`) decide whether it is needed.
   - **Result (2026-12-20): removed by construction and tested here; the vendor's side cannot be shown.** `tests/analytics-proxy.test.mjs` sends the function a request carrying `Cookie` (with a session-looking cookie), `Authorization`, `Proxy-Authorization`, the browser's own `X-Forwarded-For` and `Referer`, and other headers. It first checks that Node keeps those headers on the request it built (Node does, so a later "absent" can fail), then asserts that the request to the vendor holds exactly `content-type`, `referer`, `user-agent` and `x-forwarded-for`, with the context's address and the fixed `Referer`. It also asserts that the body is the same bytes, that an upstream `Set-Cookie` never reaches the browser, and that any other `/o/` path answers 404 without a call to the vendor. Breaking the function on purpose (copying all headers, forwarding `Cookie`, trusting the browser's `X-Forwarded-For`, passing `Set-Cookie` back, reading the body as text) failed these tests each time. The same function also ran under Deno 2.7.12, Netlify's runtime, with `fetch` replaced, and Netlify's edge bundler 16.2.0 bundled it with the declaration. No check can read what the vendor receives: an echo would need a real event, and none is sent from a preview or from production. On the deploy preview of pull request 27 (2026-12-20, GET and HEAD only, no event): `HEAD /o/s.js` answered 200 `application/javascript` with `cache-control` and none of the vendor's `cdn-*` or `via` headers, and the body equals `apps/landing/e2e/vendor/plausible-site-script.js.txt`, plain and with `--compressed`; `HEAD /o/e` answered the vendor's 403; `GET /o/nope` answered 404, `text/plain`, `Not found` (the function, not the page router); `POST /o/s.js` and `DELETE /o/e` answered 405. That the cookie cannot arrive stays shown by the tests and by the function's construction, not by an observation of the vendor.
   - **The proxy rule:** before anything that signs people in shares this domain, either the browser's cookie cannot reach the vendor or the proxy goes. This function is what makes the first true. Keep it true: a change to `requestHeaders`, a `[[redirects]]` rule that proxies to the vendor again, or a change to the function that copies the browser's headers breaks the rule, and `tests/analytics-wiring.test.mjs` and `tests/analytics-proxy.test.mjs` fail on each.

3. **Before publishing: is anyone already on the list?** **Done 2026-11-26:** the owner checked Zoho before publishing and reported the list empty. The form has been live under the older policy. Decree 1074 of 2015, art. 2.2.2.25.2.2 ([official text](https://www.cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr025.htm), read 2026-11-25): when there are substantial changes to the content of the processing policies about the identification of the controller or the purpose of the processing, which can affect the content of the authorization, the controller must tell the data subject before, or at the latest when, the new policies are applied, and must obtain a new authorization when the change is about the purpose. This is not legal advice: counsel confirms how it applies. This change adds purposes, so anyone found there is a question for counsel before they are measured by link.

4. **After the owner's approval and the merge,** set `ANALYTICS_SCRIPT_SRC=/o/s.js` in Netlify, for the **Production context only**, and rebuild (Netlify's "Trigger deploy"). Then open the live site with a tagged link, in a browser without the own-visit exclusion, click a call to action. The visitor's IP address must be forwarded, because Plausible's bot filter drops events without it. No direct way to see that is verified here, so check:
   - no response to `/o/e` carries `x-plausible-dropped` (browser developer tools, Network);
   - the visit and the click reach the dashboard.

   **Done 2026-11-26:** the variable is set for the Production context only (checked: unset in deploy-preview, branch-deploy and dev). On the live site, with GET and HEAD only:
   - the home carries the async script and its init, with the `/o/e` endpoint, the sanitiser and the three automatic measurements off;
   - `/o/s.js` equals the pinned copy;
   - the confirm and unsubscribed pages answer `Referrer-Policy: no-referrer`, and the home does not;
   - `HEAD /o/e` answers the vendor's 403, with no redirect.

   **Not yet verified:** that real events reach the Plausible dashboard, that the visitor's IP address is forwarded, and that no response carries `x-plausible-dropped`. `netlify-script-variable` stays open until all three are checked. Since 2026-12-20 the proxy is an Edge Function and the address it forwards comes from Netlify's `context.ip` (step 2): these three checks apply to it, and run again after the deploy that ships it.

5. **After the deploy and before sharing tagged links** (it needs the merge's deploy, not the variable): from a tagged link, for example `https://www.rutaopta.org/es?utm_source=diplomado`, make one real sign-up with an address of our own, confirm it, and check the contact's source in Zoho: it should end in ` · o=diplomado`. Whether Zoho accepts a source ending in ` · o=<tag>` is **unverified**. If it refused it, tagged confirmations would answer "unavailable". The e2e uses a stand-in for Zoho and cannot see this.

## Script weight

Our Plausible script is about 2.5 KB gzip: 2,491 B for the content alone (`gzip -9n`, measured 2026-11-25 on the pinned copy, after the three automatic measurements were switched off), body only, before response headers. That is above the "about 2 KB" of issue #14.

The JavaScript budget run never loads it. On this branch it last measured `/es` at 192,721 B against a limit of 199,680 B, which leaves 6,959 B.
