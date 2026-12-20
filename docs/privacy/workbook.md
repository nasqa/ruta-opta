# Privacy and data workbook

**Not legal advice.** This says what to do when anything about personal data or measurement changes on rutaopta.org, who acts, and what blocks publishing. Its legal statements come only from the sources in [Legal references](#legal-references), and each names its article. Anything else is marked **unverified** (nobody has checked it) or **unrecorded** (no source here says it), or sent to counsel. Neither is a guess to act on: ask.

## How to use this

- **Something is changing:** find it in [Which case is it](#which-case-is-it). Follow every case that applies, then [11. Publishing a policy version](#11-publishing-a-policy-version) once.
- **Someone wrote about their data:** [9](#9-a-person-writes-about-their-data). **Data may have leaked:** [10](#10-a-security-incident). **Nothing changed:** [12. Recurring duties](#12-recurring-duties).
- **Open actions and policy versions** are in `docs/privacy/register.json`, the only list of them. Each action's `workbook` field points to the section here that says how to do it. Update the register in the pull request that does the work.
- **Stop, counsel, a new blocker:** when a step says **stop** or sends a question to counsel, or something new must hold back publishing or measurement, and no open action covers it, [open an action](#open-an-action) first. Then ask.
- **Claude and other agents:** the `privacy-changes` skill sends you here. Classify with the table first. Tell the user which open actions block what you are about to do. Never change the policy or the consent wording without the owner's approval of the exact wording. Never write personal data into this repository.

## Who does what

| Role | Who | Does |
|---|---|---|
| Owner | Santiago | Approves the exact wording of the policy and the consent. Merges and publishes. Decides wherever a step says **stop** |
| Legal representative | Stephania Forero, as the policy names her | Attends queries and claims ([9](#9-a-person-writes-about-their-data)) |
| Ruta Opta team | Not named one by one | Reads privacidad@rutaopta.org and privacy@rutaopta.org. Sends the yearly reminder e-mail |
| Counsel | Not named yet (`name-counsel`). Until then, ask the owner | Answers the [questions for counsel](#questions-for-counsel) |
| You | Whoever makes the change, a person or Claude | Follows the case, drafts, updates the register, opens the pull request. Never publishes |

## What we hold and where

Cases 1 to 4 and 7 update this table. Write what a source shows; otherwise write unrecorded or unverified.

| Datum | Where it lives | Why | Who can see it | How long |
|---|---|---|---|---|
| Name and e-mail address of a confirmed sign-up and, from `2026-12-17-2-draft`, the phone number and the entity if one was written (Zoho's `Phone` and `Company Name`; never `Mobile`, which Zoho uses for SMS and WhatsApp) | Zoho Campaigns, the list for the sign-up's language. Country: unrecorded | Send news and say when Ruta Opta opens, both named in the consent. Phone and entity: only to know who signed up and talk about taking part or collaborating, as the policy says; the news goes by e-mail | Users of the Zoho Campaigns account: unrecorded | Until the person unsubscribes, then only so as not to write again. Whether Zoho then keeps the phone and entity: unverified (`zoho-unsubscribed-phone-entity`). The list lasts while Ruta Opta sends news |
| Source of that sign-up: `rutaopta.org/<locale> · <policy version> · o=<utm_source>` | Zoho Campaigns, on the contact | Which language and policy version the person authorized. Count sign-ups per link, which the consent names | As above | As the contact |
| A pending sign-up: name, e-mail address, language, consent time, policy version, link tag, and the phone and entity when it came from the news box of the contact form | Sealed inside the confirm link, which is e-mailed through Zoho CPaaS. We keep no copy | Subscribe only after the person confirms | Nobody without the token key. The address passes through Zoho CPaaS | The link works 7 days; the phone and entity pass through Zoho CPaaS sealed inside it. What Zoho CPaaS keeps of a sent e-mail: unverified |
| Sign-up protection codes: keyed hashes of the IP address with the hour, of the e-mail address with the date, and of confirm links | Netlify Blobs, store `waitlist` | Limit abuse of the form and of confirm links. The policy's data section tells people about the codes made from their e-mail and IP address | Members of the Netlify site: unrecorded | Nothing deletes them, except two short claims released after a failed send |
| A visit: page, where it came from, buttons and links tapped, time and scroll, device, system, browser, approximate place. A daily code from the IP address and browser details | Plausible Insights OÜ, Estonia, processed in the EU. It passes through Netlify | Count visits and clicks (`docs/analytics.md`) | Users of the Plausible dashboard: unrecorded | Plausible's retention: unverified. Sent only while `ANALYTICS_SCRIPT_SRC` is set, as it is in Netlify's Production context since 2026-11-26. That events reach Plausible is unverified (`netlify-script-variable`) |
| Every request to the site: IP address and headers, cookies included | Netlify, Inc. | Serve the site and run the sign-up | Netlify. What members of the Netlify site can see: unverified | Unverified |
| Language cookie `NEXT_LOCALE`: only "es" or "en" | The visitor's browser | Remember the language | The site | The browser session |
| Name, e-mail address, phone and entity of a contact request (the one form, box 1) | The team's mailbox: one notice per request, sent through Zoho CPaaS to `info@rutaopta.org` (`CONTACT_TO_ADDRESS` replaces it). We keep no copy. The mailbox provider: unrecorded. What Zoho CPaaS keeps of a sent e-mail: unverified | Answer and talk about how to take part or collaborate, by e-mail, call or WhatsApp, as the contact authorization names | Whoever reads that inbox: unrecorded (`name-contact-inbox-owner`) | While the contact goes on; deleted on request. Nothing applies that rule yet (`contact-notice-retention`) |
| Record of the claimed authorization of a contact request: when the box was ticked, the form path and the policy version | In the same notice | Know what was claimed, when, and under which text. It is **unverified**: nobody has checked that the address or the phone belong to the person who typed them, so it is not proof. The team confirms consent and identity at the first contact | As above | As above |
| A message by WhatsApp or to info@rutaopta.org: name, organization, message | WhatsApp (Meta). The provider of the rutaopta.org mailboxes: unrecorded | Reply and talk about the collaboration | Whoever reads those inboxes: unrecorded | Not stated in the policy. Deleted on request |
| **Not live.** Three photos of identifiable people, children among them, at sessions of the route (decision 0006) | The files: Cloudflare R2, served at media.rutaopta.org (`docs/media.md`). Country: unrecorded. The masters stay offline with the owner; the authorizations too (`media-authorizations-record`) | Show the route's work on the home | Anyone who visits the home | Until removed, or until a person or a family asks (`media-removal-on-request`). Shown only once `NEXT_PUBLIC_MEDIA_BASE_URL` is set in Netlify, which waits for `media-policy-photos-section`, `media-host-provider`, `media-ai-processors` and `media-authorizations-record` |
| **Not live.** Every request for those files: IP address and headers | Cloudflare, Inc. (`media-host-provider`) | Serve the files to the visitor's browser | Cloudflare. What members of the Cloudflare account can see: unverified | Unverified |
| A post in the blog's trash: its text, versions, notes from the editors and private pictures | Neon (the blog's database) and Cloudflare R2, private bucket | Undo a deletion (`blog-trash-retention`) | Whoever started the post and the blog's editors and administrators | 30 days, then deleted by a scheduled task. Database backups keep a copy 35 days more (`docs/runbooks/blog-infra.md`) |
| Whether people appear in a photo of the blog | Not kept: nobody is asked, and the record says so. Answers given before 2026-12-22 stay with their photo | None (`blog-photos-people-not-asked`) | The blog's database | As the photo |
| **Not live.** A blog account: name, e-mail address (lowercase), whether the address is verified, the avatar link (Google-hosted when Google sign-in is used), the role (reader, contributor, editor, admin) and Google's account id | Neon Postgres, project in aws-us-east-2 (AWS US East, Ohio), run by Neon, a Databricks product (Databricks, Inc., United States; Neon, LLC under the Data Privacy Framework). Neon's plan: unrecorded | Sign in to the blog, publish and react. Adults only: how to ask for age is open (`blog-adults-only-accounts`) | The blog's code. Whoever has the Neon console: unrecorded | Until the person deletes the account; the byline of a published post stays, unlinked from the account. Then up to 35 days more in the encrypted backups. Neon's own recovery copies: unverified (`blog-retention-and-deletion`) |
| **Not live.** What Google sends on "Sign in with Google" (scopes openid, email, profile): name, e-mail address, profile picture and Google's account id. Better Auth also stores the access, refresh and ID tokens Google issues, in plain text unless configured otherwise. Whether the blog configures it: unverified (`blog-auth-config-matches-rows`) | Neon, as above. Google LLC, United States (Google Ireland Limited for people in the EEA and Switzerland). The controller for a person in Colombia: unrecorded | Sign in without a password | As above | As the account. What Google logs of each sign-in: unrecorded |
| **Not live.** The sign-in code and invitations: the e-mail address and a one-time code (whether it is stored hashed: unverified); for an invitation, the invitee's address, name, role and handle, who invited them and an expiry, before that person has authorized anything (`blog-invitation-addresses`) | Neon. The e-mail goes through Zoho CPaaS (ZeptoMail), which receives the recipient and sender addresses and the subject, and the message only if content retention is on (up to 60 days; this account's setting: unrecorded). Zoho keeps e-mail logs 60 days by default. This account's Zoho data centre: unrecorded | Sign in with a code; invite a publisher | The blog's code. Zoho. Whoever has the Neon console: unrecorded | Better Auth's default for a code is 5 minutes (unverified for the blog). An invitation lasts until it is accepted or expires; whether expired ones are deleted: unrecorded |
| **Not live.** The sign-in session: a session row (token and expiry; IP address and user agent only if the blog does not null them: unverified) and two cookies on www.rutaopta.org, `__Secure-ruta-opta.session_token` (HttpOnly, Secure, SameSite=Lax, host only, 7 days) and, only during Google sign-in, `__Secure-ruta-opta.state` (5 minutes). On http://localhost the names have no `__Secure-`. The blog sets no `NEXT_LOCALE` and no other cookie on a reader, but only once the landing's proxy leaves `/es/blog` alone: today it sets `NEXT_LOCALE` on those paths (the mount test of 2026-12-20; `blog-cookies-and-storage`) | The visitor's browser; the session row in Neon | Keep the person signed in | The blog's code | 7 days by Better Auth's default, pushed forward at most once a day while it is used (unverified for the blog). Nothing deletes expired rows yet (`blog-retention-and-deletion`). `growth-opta` rule 8 allows no cookie but `NEXT_LOCALE` without the owner's yes (`blog-cookies-and-storage`) |
| **Not live.** Sign-in rate-limit records: Better Auth's key is the client IP in clear plus the path. It reaches `auth_rate_limits` only if the blog stores them in the database. If no IP can be read, every visitor shares one bucket | Neon, if stored there | Limit abuse of the sign-in | The blog's code | A row stays until its window rolls over; nothing else deletes it (`blog-auth-config-matches-rows`) |
| **Not live.** Turnstile on the sign-in sheet: the visitor's browser sends Cloudflare its IP address, TLS fingerprint, user agent and the site key with its origin. Our server sends back the token and, through Better Auth, the visitor's IP address | Cloudflare, Inc., United States. Whether it stores anything in the browser: unverified (`blog-cookies-and-storage`) | Tell people from bots | Cloudflare | Unrecorded. Cloudflare is processor of these signals when it protects our site, and controller of the same signals to improve Turnstile (its Turnstile Privacy Addendum) |
| **Not live.** Reactions ("Apoyo"): which signed-in person reacted to which post | Neon | Show support for a post | The blog's code. What is public (a count): unverified until the module is built | Until the person removes it or deletes the account |
| **Not live.** Images a publisher uploads: the original under `uploads/` in a private R2 bucket until it is processed (a lifecycle rule removes a leftover after a day), then the variants re-encoded without metadata (GPS and camera data included) under `media/` and `og/` on a public host; the alt text; whether identifiable people appear, and the reference to their authorization (a reference, never the document) | Cloudflare R2. This bucket's location: unrecorded (Automatic unless set at creation) | Illustrate posts. People in photos: decision 0006 (`blog-uploads-and-people`) | Anyone who visits the post, for the variants. Cloudflare sees each visitor's IP address and headers (`media-host-provider`) | Until an author or editor removes it. Removing it from the bucket and the cache: unrecorded |
| **Not live.** Illustrations: the prompt and concept text, the provider, the model, the cost and who asked | Neon. The prompt goes to ElevenLabs: Eleven Labs Inc., United States (ElevenLabs Poland sp. z o.o. for people in the EEA, the UK and Switzerland). It says third-party model providers may process input and output, that Image and Video cannot use zero retention, and that deleting a generation through its API leaves moderation and debug logs. An art-director model is not chosen | Make a post's illustration. Nothing that identifies a person goes in a prompt (`blog-ai-illustrations`) | ElevenLabs and its model providers | ElevenLabs keeps it as its privacy policy says. Neon: as above |
| **Not live.** A copy of the whole blog database: a nightly dump, encrypted with a public key whose private key stays offline with the owner | A private R2 bucket, apart from the media bucket. Its location: unrecorded | Restore after a loss | Whoever holds the private key and the bucket's token | 35 days, by a lifecycle rule. A deleted account stays in it until then, and deletions are applied again after a restore (`blog-retention-and-deletion`) |
| **Not live.** Every request to the blog site, a second Netlify site behind the landing's rewrite: IP address, headers and whatever the blog's code logs | Netlify, Inc. Its DPA, updated 2026-12-04, counts request logs as customer data: CDN and access logs 30 days online and up to 13 months archived; function logs 24 hours on the Free plan. This site's plan: unrecorded | Serve the blog | Netlify | As stated |

- **Sources:** the policy (`Privacy` in `apps/landing/messages/es.json`), ADR 0003 (`docs/decisions/0003-waitlist-form-posts-to-zoho-campaigns.md`), and `apps/landing/src/modules/waitlist` (`use-cases.ts`, `contact-email.ts`, `audience-zoho.ts`, `throttle.ts`, `confirm-guard.ts`, `store.ts`). Our code logs event names and codes, never a name or an address (ADR 0003, "Deadlines"; `use-cases.ts`).
- **Proof of authorization.** The consent time travels in the confirm link but never reaches Zoho, which receives the name, the address, the source and, from `2026-12-17-2-draft`, the phone and the entity. So the record of when a person authorized is Zoho's own date on the contact: **unverified**. Decree 1074 asks to keep proof of the authorization (art. 2.2.2.25.2.5). Open: `consent-proof`. A person listed under `2026-11-draft` accepted one of its three texts: match them by the date they signed up (its `summary` in the register).
- **Claimed authorization of a contact request (unverified).** The contact form does not confirm the address or the phone: anyone can type someone else's data and tick the box. The notice to the team says so, and holds when the box was ticked, the form path and the policy version: a record of the claimed authorization, never proof. The team confirms consent and identity at the first contact, before using the data for anything else. Only the news box has a check, the double opt-in, because it confirms the address. It confirms nothing else: the phone and the entity that reach the news list with it are unverified. Whether the record, and a written note of that first-contact confirmation, are enough for Decree 1074, art. 2.2.2.25.2.5: counsel (`counsel-review`, `consent-proof`).
- **Throttle on the contact form.** The same throttle as the news sign-up applies, per e-mail address: one request every 2 minutes and 3 a day, with a looser limit per IP (30 an hour) and a daily total (1,000). Past a limit the form still answers "sent" and sends nothing, so the same answer is given to everyone. Consequence for the team: a **corrected resubmission inside 2 minutes of a request that did go through is dropped**; the person has to wait, or write to us. A request whose notice **failed** is different: the person sees the error, the 2-minute wait is released, and the first resubmission goes through. The day claim stays after a failure, so a fourth attempt in one day after three failed ones is dropped too. Write this down when testing the live form (`verify-contact-notice-after-deploy`): use an address not used that day.
- **Protection codes.** The second paragraph of the policy's data section says what they are made from, what they are for and that for now they are not deleted automatically (`abuse-protection-records-in-policy`, done). Also open: nothing deletes them (`delete-old-throttle-records`), and that paragraph does not mention the codes kept for each confirm link, in `confirm-guard.ts` (`confirm-link-codes-in-policy`). The change that deletes them changes that sentence too ([5](#5-a-wording-change)).
- **Link tags are permanent.** The `o=` value is the link's `utm_source` and cannot be changed after the sign-up. Agree on values before sharing links (`docs/analytics.md`, "Tagged links"). The owner decided on 2026-11-25 that links the course shares, its WhatsApp groups included, take `diplomado`, and that `whatsapp` is for WhatsApp outside the course (`course-whatsapp-utm-source`, done).
- **Providers' own pages, read 2026-11-25.** [Plausible](https://plausible.io/privacy), updated November 2026: company in Tartu, Estonia; visitor data processed entirely in the EU; its subprocessors for it are Hetzner (Germany), Bunny (Slovenia) and UpCloud (Finland). [Netlify](https://www.netlify.com/privacy/), updated 4 November 2026: Netlify, Inc.; transfers to the United States under its section on the Data Privacy Framework. That page covers Netlify as controller; its processing for customers falls under its Data Processing Agreement, **not read**. Zoho: no source records the country where this account's data is kept.
- **The blog's data and providers, read 2026-12-20** (all **not live**; the model of the data is `apps/blog/src/shared/db/schema.ts` and `docs/decisions/0007-blog-app.md` on `feat/blog` until that merges, and no auth code exists yet to check these rows against, `blog-auth-config-matches-rows`): [Neon's notice](https://neon.com/privacy-policy), published 2026-12-16, names Databricks, Inc. as controller and covers Neon, LLC under the Data Privacy Framework; each Neon project lives in one region, fixed at creation ([regions](https://neon.com/docs/introduction/regions)); the Free plan keeps 6 hours of history ([backups](https://neon.com/docs/postgres/backup-restore/backups)). [Google's policy](https://policies.google.com/privacy), effective 2026-12-10. [Zoho's contracting entities](https://www.zoho.com/legal/zoho-contracting-entities.html): for a country not listed, Zoho Corporation Pte. Ltd. (Singapore), to confirm against this account; where its data is kept follows the Zoho domain the account was created on. [Cloudflare's Turnstile addendum](https://www.cloudflare.com/turnstile-privacy-policy/), updated 2025-06-18, and its [DPA](https://www.cloudflare.com/cloudflare-customer-dpa/), v6.4; its privacy policy changes on 2027-01-15, so check any text against it first. [ElevenLabs' privacy policy](https://elevenlabs.io/privacy-policy), 2026-12-19, and its [zero-retention page](https://elevenlabs.io/docs/eleven-api/resources/zero-retention-mode). Netlify's [privacy page](https://www.netlify.com/privacy/) now reads updated 17 December 2026 (the bullet above says 4 November), and its [DPA](https://www.netlify.com/pdf/netlify-dpa.pdf) of 2026-12-04, now read, relies on the Data Privacy Framework. The SIC's list as this workbook recorded it names Germany, Estonia, Finland, Slovenia and the United States. Singapore and India, where Zoho's entity and sub-processor may sit, are not among them and nobody has checked the list for them: case 3, step 3, applies (question 13).

## Which case is it

Several can apply: follow each. A change that alters what happens to data but leaves every text alone still counts: no test sees it.

| If the change or the event... | Go to |
|---|---|
| Adds a form field, a question or any new datum about a person | [1](#1-a-new-field-or-datum) |
| Uses data for something new, or adds a purpose | [2](#2-a-new-purpose-or-a-new-use-of-data-we-hold) |
| Adds or swaps a provider, the analytics one included, or sends data to a new country | [3](#3-a-new-or-changed-provider-or-data-going-to-a-new-country) |
| Adds a script, cookie, storage, embed, analytics event or property | [4](#4-a-new-script-cookie-storage-embed-or-analytics-event) |
| Changes the policy's text or the consent wording | [5](#5-a-wording-change) |
| Changes the controller, its contact data, or who attends requests | [6](#6-the-controller-its-contact-data-or-who-attends-requests) |
| Changes how long data is kept, or how long the list lasts | [7](#7-retention-or-how-long-the-database-lasts) |
| Lets people sign in on this domain | [8](#8-anything-that-signs-people-in-on-this-domain) |
| A person writes about their data | [9](#9-a-person-writes-about-their-data) |
| Data may have leaked, been lost, or reached someone who should not have it | [10](#10-a-security-incident) |
| A policy version is ready to publish | [11](#11-publishing-a-policy-version) |
| Nothing changed: what is due | [12](#12-recurring-duties) |

## 1. A new field or datum

**Blocks publishing:** yes. The field goes live only with a published policy version that names it.

1. **You:** check that the field earns its place and is not sensitive (`growth-opta`, rule 4). If it might be sensitive or about children: **stop**, ask the owner ([open an action](#open-an-action)).
2. **You:** add its row to [What we hold and where](#what-we-hold-and-where).
3. **You:** if it is used for anything the policy does not already say, follow [2](#2-a-new-purpose-or-a-new-use-of-data-we-hold) too.
4. **You:** draft the policy's data section (`Privacy.sections.data`) so it names the field, and check the consent wording. Decree 1074, art. 2.2.2.25.2.2: the authorization is obtained at the latest when the data is collected, and it names the data and all the specific purposes. Whether naming it only in the linked policy is enough: counsel ([open an action](#open-an-action)).
5. **You:** if it travels in the confirm link, keep the link short (`growth-opta`, rule 5).
6. Then [11](#11-publishing-a-policy-version).

## 2. A new purpose or a new use of data we hold

**Blocks publishing:** yes. **Blocks the new use** of data already held until its people gave a new authorization.

Decree 1074, art. 2.2.2.25.2.2: substantial changes about the controller's identification or the purpose of the processing, which can affect the content of the authorization, are told to data subjects before, or at the latest when, the new policies apply; a change of purpose also needs a new authorization. The authorization names all the specific purposes.

1. **You:** write the new use in one sentence: which data, for what, who sees it.
2. **You:** **stop** before using any data already held for it. Ask the owner ([open an action](#open-an-action)).
3. **You:** check that the consent wording on the form names every purpose, the new one included. The consent has two layers. `Waitlist.consent.label`, beside the box, names who processes the data and the purposes: send news, say when Ruta Opta opens and count sign-ups per link (`consent-wording-purpose`, done). `Waitlist.consent.notice`, under it, says what a person can do with their data, with the privacy address, the phone and the link to the policy. Whether the count needs a box of its own is with counsel ([question 4](#questions-for-counsel)).
4. **You:** draft the policy's purpose section (`Privacy.sections.purpose`) and update [What we hold and where](#what-we-hold-and-where).
5. **Owner, with counsel:** how to ask the people already on the list for the new authorization ([open an action](#open-an-action)).
6. Then [11](#11-publishing-a-policy-version), with `substantial: true`.

## 3. A new or changed provider, or data going to a new country

**Blocks publishing:** yes. The policy names the providers (`Privacy.sections.processor`).

1. **You:** from the provider's own privacy page or data processing terms, write down its legal name, its country, what data it receives, where it keeps it, the link and the date read. What no page says is unrecorded.
2. **You:** update [What we hold and where](#what-we-hold-and-where) and draft the policy's providers section.
3. **You:** check the country. The SIC's Circular Única, Título V, section 3.2 (version of Circular 001 of 9 January 2026, read 2026-11-25) includes Germany, Estonia, Finland, Slovenia and the United States of America among the countries with an adequate level of protection. A country you cannot find there: **stop**, nothing is sent until counsel answers ([open an action](#open-an-action)).
4. **Counsel:** whether a transfer needs anything more, even to a listed country (`counsel-review`).
5. **You:** a provider that loads in the visitor's browser is also [4](#4-a-new-script-cookie-storage-embed-or-analytics-event).
6. **You, if it replaces or adds the analytics provider,** also:
   - redraft `Privacy.sections.measurement`, which names Plausible, even if the new vendor records the same things;
   - update `tests/privacy-measurement.test.mjs`, which requires Plausible in the measurement section and `Plausible Insights OÜ` in the providers section;
   - update `growth-opta` rule 8, which allows only Plausible (only with the owner's yes), and `docs/analytics.md`;
   - record each new step that must come before measurement, such as the vendor's allow-list or its production variable, as an action with `blocks: "measurement"` ([open an action](#open-an-action));
   - keep the new script, its proxy (declared in `apps/landing/netlify.toml`) and its variable from going live before the policy version that names the vendor is published.
7. Then [11](#11-publishing-a-policy-version).

## 4. A new script, cookie, storage, embed or analytics event

**Blocks publishing:** yes when it sends something new or writes on the device. For measurement blockers see [What blocks publishing or measurement](#what-blocks-publishing-or-measurement).

1. **You:** list what it sends, to whom, and whether it writes a cookie or storage on the device. Read the vendor's script, as was done for Plausible (`docs/analytics.md`, "Before the production variable is set").
2. **You:** **stop**, ask the owner ([open an action](#open-an-action)), if it is a tracker other than Plausible, writes a cookie or storage other than `NEXT_LOCALE`, or sends anything we collect (names, e-mail addresses, tokens, form values). `growth-opta` rule 8 forbids all three. A new analytics vendor is [3](#3-a-new-or-changed-provider-or-data-going-to-a-new-country).
3. **You:** a new event on a contact or sign-up button or link that sends nothing new: follow `docs/analytics.md`, "When the site changes". The policy already covers it. Anything else it records (another kind of button, a property, a new datum): draft the policy's measurement section (`Privacy.sections.measurement`).
4. **You:** an embed (a video, a map, another site's form) loads a third party: also [3](#3-a-new-or-changed-provider-or-data-going-to-a-new-country).
5. **You:** update [What we hold and where](#what-we-hold-and-where).
6. Then [11](#11-publishing-a-policy-version) if the policy changed.

## 5. A wording change

**Blocks publishing:** yes. Any change to the `Privacy` namespace, `Waitlist.consent.label`, `Waitlist.consent.notice` or `Waitlist.contact.label`, in `es.json` or `en.json`, needs its version in the register; the tests fail until it has one.

| The change | Substantial? | What it needs |
|---|---|---|
| The controller's identification, or the purpose of the processing, in a way that can affect the content of the authorization | Yes. Decree 1074, art. 2.2.2.25.2.2 | Tell the people on the list before, or at the latest when, it applies. A change of purpose also needs a new authorization |
| New data, a new recipient or country, longer retention, fewer rights | Treat it as substantial until counsel says otherwise. A proposed cautious default: the decree's text read here names only the row above | As above |
| Same meaning in clearer words, a typo, a label, the effective date | No | A version entry with `substantial: false`, or the new hash of a version still unpublished (step 2). The owner still approves the exact text |

Decree 1074, art. 2.2.2.25.3.1 also says substantial changes to the policy are told before they apply. Tell people before, to meet both.

1. **You:** classify the change with the table.
2. **You:** while the newest version in the register is unpublished, its text may still change: once the owner approves the exact text, put the hash the test prints in its `textSha256`. Once a version is published, **never** edit its hash: add a new version.
3. Then [11](#11-publishing-a-policy-version).

**One label, one text.** Once a version is published, its label never carries another text. `2026-11-draft` did: three texts were merged under it on 2026-11-23 and 2026-11-24 (its `summary` in the register names them). Now each published entry is pinned whole, as a hash of every field, in `tests/privacy-register.test.mjs`. Changing any field of a published entry fails, and the failure prints the new pin line. Dropping one fails too. Marking a version published means adding its pin, which review sees. Change a published entry only to record what happened later, such as that people were told (`subjectsTold`), and never its text: a new text is a new version. What the pins cannot catch is under [Limits of the guards](#limits-of-the-guards).

The rights text promises the unsubscribe link only in the e-mails with our news, because the confirmation e-mail has none (`unsubscribe-sentence`, done). The home FAQ said, in both languages, that people can unsubscribe from any e-mail; the FAQ was removed on 2026-12-17, which closed `faq-unsubscribe-sentence` (done). Decree 1074, art. 2.2.2.25.2.6: people may ask for deletion or revoke the authorization at any time, and free, easy ways to do it must be offered.

## 6. The controller, its contact data or who attends requests

**Blocks publishing:** yes.

1. **Owner:** decides the change. A change in the controller's identification is substantial ([5](#5-a-wording-change)): **stop**, counsel before publishing ([open an action](#open-an-action)).
2. **You:** update the policy's controller and requests sections (`Privacy.sections.controller` and `.requests`) in both languages, and [Who does what](#who-does-what).
3. **You:** make sure someone reads any new contact address, and tell the Ruta Opta team. Addresses in `docs/privacy/` stay on rutaopta.org: a test fails otherwise.
4. **You:** check the policy keeps its minimum contents. Decree 1074, art. 2.2.2.25.3.1 lists six: read the article.
5. **You:** update `tests/privacy-measurement.test.mjs`, which checks who attends and the address (its full list is in [11](#11-publishing-a-policy-version), step 12).
6. Then [11](#11-publishing-a-policy-version).

## 7. Retention or how long the database lasts

**Blocks publishing:** yes when the policy's text changes.

Decree 1074, art. 2.2.2.25.2.8: data is kept only as long as its purpose needs. The owner decided, and the policy says, that the list lasts while Ruta Opta sends news, with a yearly e-mail that reminds people and offers to unsubscribe.

1. **You:** update [What we hold and where](#what-we-hold-and-where) and draft the policy's data section and effective line (`Privacy.sections.data`, `Privacy.effective`).
2. **You:** if data must go sooner, write who deletes what, and where (Zoho Campaigns, Netlify Blobs). Netlify Blobs needs a code change.
3. **You:** a change to the yearly e-mail also changes [12](#12-recurring-duties) and `yearly-list-reminder`.
4. **Owner:** if Ruta Opta stops sending news, the list's purpose ends: **stop**, decide with counsel what is deleted and when ([open an action](#open-an-action)).
5. Then [11](#11-publishing-a-policy-version).

Already open: `delete-old-throttle-records`, because nothing deletes the sign-up protection codes.

## 8. Anything that signs people in on this domain

**Blocks publishing** the sign-in until step 1 is settled.

1. **You:** read `docs/analytics.md`, "Before the production variable is set", step 2, and its **Result**. The proxy rule there: before anything that signs people in shares this domain, either the browser's cookie cannot reach the analytics vendor through `/o/*`, or the proxy goes. Otherwise the sign-in's session cookie reaches the vendor. From 2026-12-20 the first holds by construction: the Edge Function `apps/landing/netlify/edge-functions/analytics-proxy.ts` builds its request to the vendor from an allowlist of headers, and `tests/analytics-proxy.test.mjs` and `tests/analytics-wiring.test.mjs` fail if a cookie, an `Authorization` header or any other header gets through, or if a redirect rule proxies to the vendor again. Check that they pass and that `/o/*` is still that function.
2. **Owner:** if the function is gone, if its allowlist now takes a header that can carry a credential, or if `/o/*` is a rewrite again, the proxy goes before the sign-in ships.
3. **You:** an account holds data about a person: follow [1](#1-a-new-field-or-datum) to [4](#4-a-new-script-cookie-storage-embed-or-analytics-event) as they apply.

## 9. A person writes about their data

**Blocks publishing:** no. **The clock starts on the day it arrives**, whichever inbox it reached.

**Never** put the person's name, address or message in this repository, an issue, a pull request or a commit. The record goes in the request log, [outside the repository](#records-kept-outside-this-repository).

What people may ask, Law 1581, art. 8: to know, update and rectify their data; proof of the authorization; what use was made of it; to complain to the SIC; to revoke the authorization and/or ask for deletion; free access. What the policy promises them is in `Privacy.sections.rights` and `.requests`. For someone listed under `2026-11-draft`, the text they accepted depends on the date they signed up ([What we hold and where](#what-we-hold-and-where)).

**Never refuse a deletion or a revocation** unless a legal or contractual duty requires the person to remain in the database. Revoking and deleting do not wait for the SIC. The Constitutional Court's ruling C-748 of 2011 reads art. 8 so that the person may revoke and ask for deletion whenever no such duty applies; the SIC's determination belongs only to the infringement route. Decree 1074, art. 2.2.2.25.2.6 lets the person ask at any time, as a claim under art. 15. If you think such a duty applies: **stop**, counsel before answering ([open an action](#open-an-action)). If the data is not deleted within the legal term, the person may ask the SIC to order it.

1. **Ruta Opta team:** the day it arrives, open a record in the request log and pass the message to the legal representative. Where the log lives is not chosen yet (`choose-records-location`): until it is, ask the owner. For a request that reached info@rutaopta.org or WhatsApp, the clock started the day it arrived there.
2. **Legal representative:** decide whether it is a query (what we hold and how we use it) or a claim (correct, update, delete, revoke the authorization, or a breach). A request to delete or to revoke is a claim. Write its deadlines from the table below into the record.
3. **Legal representative:** before giving out data, be sure the writer is the person or may act for them. How to check: **unverified**, ask counsel ([open an action](#open-an-action); counsel is not named yet, `name-counsel`).
4. **Legal representative, claim:** check it is complete. Law 1581, art. 15 num. 1: a claim carries the person's identification, a description of the facts behind it, an address, and the documents they want to rely on. If something is missing, ask for it within 5 days of receipt, and write in the record the date you asked. If 2 months pass from that date without an answer, the claim counts as withdrawn. If it is not ours to answer, forward it within 2 business days to whoever is competent, and tell the person.
5. **Legal representative, complete claim:** within 2 business days, mark the contact "reclamo en trámite", with the claim's reason. The mark stays until the claim is decided (art. 15 num. 2). **Unverified:** how to mark it in Zoho Campaigns (a field, a tag or a note); nobody has checked. Ask the owner the first time, and write the answer here. Never unsubscribe or delete a contact just to mark it.
6. **Legal representative, deletion or revocation: act first, answer after.** Hand it to whoever acts in Zoho Campaigns (the owner, or whoever he names) with a date well inside the claim's deadline. Get written confirmation that it was done, and only then answer. Never tell a person their data is deleted before the confirmation arrives. What Zoho keeps after an unsubscribe or a delete: **unverified**. The protection codes in Netlify Blobs are keyed hashes: finding one person's needs the key and a script that does not exist yet.
7. **Legal representative:** answer within the deadline, from the privacy address. If you cannot, tell the person why and the new date before the first deadline passes.
8. **Legal representative:** once the claim is decided, take off the "reclamo en trámite" mark, and close the record with the answer's date and what was done.

Every legal deadline in this workbook, the incident one included:

| Kind | What | By when | Source |
|---|---|---|---|
| Query | Answer | 10 business days from receipt | Law 1581, art. 14 |
| Query | Cannot answer in time: say why and when | The new date is at most 5 business days after the first deadline | Law 1581, art. 14 |
| Claim | Incomplete: ask for what is missing | 5 days from receipt. The law says days, not business days | Law 1581, art. 15 num. 1 |
| Claim | The person does not send what is missing | 2 months from the date it was asked for: the claim counts as withdrawn | Law 1581, art. 15 num. 1 |
| Claim | Not ours to answer: forward it and tell the person | 2 business days | Law 1581, art. 15 |
| Claim | Mark "reclamo en trámite" and its reason in the database | 2 business days from a complete claim. It stays until the claim is decided | Law 1581, art. 15 num. 2 |
| Claim | Answer | 15 business days from the day after receipt | Law 1581, art. 15 |
| Claim | Cannot answer in time: say why and when | The new date is at most 8 business days after the first deadline | Law 1581, art. 15 |
| Deletion or revocation | Not deleted within the legal term | The person may ask the SIC to order it | Decree 1074, art. 2.2.2.25.2.6 |
| Complaint | The person may complain to the SIC | Only after this procedure | Law 1581, art. 16 |
| Incident ([10](#10-a-security-incident)) | Report | Within 15 business days of being detected and told to the person or area that handles it | SIC, Circular Única, Título V |

## 10. A security incident

What counts, SIC, Circular Única, Título V: a breach of security codes, or the loss, theft or unauthorized access to a database. Treat as one, for example, a leaked key, someone else in the Zoho or Netlify account, or personal data published here. It is reported within 15 business days of being detected and told to the person or area that handles it, whether or not the controller must register in the RNBD.

**Deadline:** the last row of [the deadlines table](#9-a-person-writes-about-their-data). **Who handles incidents is not decided yet** (`name-incident-owner`). Tell the owner. "Handler" below is whoever he names.

1. **Anyone:** tell the owner at once, and write down when it was detected and by which role.
2. **Handler:** contain it: revoke the access, rotate the leaked key, take down what was exposed. The waitlist and Zoho keys are Netlify variables; ADR 0003, "Token", says how the token key rotates without breaking links.
3. **Handler:** start the incident note [outside the repository](#records-kept-outside-this-repository). Where it lives is not chosen yet (`choose-records-location`): until it is, ask the owner.
4. **Handler, with counsel on the first day:** report it within the 15 business days. Counsel is not named yet (`name-counsel`): until then, the owner says whom to ask. To whom the report goes and through which channel, for a controller not registered in the RNBD: **unverified**. Whether and how to tell the people affected: counsel ([open an action](#open-an-action)).
5. **You:** a fix in a pull request says what was fixed, never whose data. Personal data that reached this repository stays in its public history: treat it as an incident; rewriting history is the owner's call.
6. **Handler:** afterwards, update this workbook and [What we hold and where](#what-we-hold-and-where) if anything changed.

## 11. Publishing a policy version

**Blocks:** no merge that publishes a version while an open action in the register has `blocks: "publish"` and gates that version.

1. **You:** classify the change ([Which case is it](#which-case-is-it), then [5](#5-a-wording-change)): substantial or not.
2. **You:** draft the Spanish and the English text outside the repository, which is public.
3. **You:** a plain-language pass: short sentences, words the reader knows. Spanish copy goes through the humanizer pass (`growth-opta`).
4. **Owner:** approves the exact text in both languages, in the pull request or before it. Nothing below happens without it.
5. **Counsel:** answers the points flagged for them. For `2026-11-25-draft` the owner chose to publish before counsel's review (ADR 0003, "Measurement and privacy text"). For `2026-12-17-draft` the owner chose the same on 2026-12-17 (ADR 0004). For a later version, ask him.
6. **Owner:** first, is anyone already on the list? This is the version's `check-subscribers-<version>` action (for `2026-11-25-draft`, `check-subscribers-before-publish`). If the change is substantial and someone is, tell them before it applies, and get a new authorization if the purpose changed ([5](#5-a-wording-change)). How to collect it: counsel ([open an action](#open-an-action)).
7. **You:** put the approved text in `apps/landing/messages/es.json` and `en.json` (`Privacy`, `Waitlist.consent.label` and `Waitlist.consent.notice`).
8. **You:** the effective date in `Privacy.effective` is the day it will be published. This is the version's `confirm-effective-date-<version>` action (for `2026-11-25-draft`, `confirm-effective-date`). If publishing slips, the date changes and the owner approves the new one. For `2026-11-25-draft` the owner decided on 2026-11-26 to publish with the effective date of 25 November 2026 unchanged (`confirm-effective-date`, done).
9. **You:** give `policyVersion` in `apps/landing/src/modules/waitlist/server.ts` a new name, never used before.
10. **You:** add the version at the end of `policyVersions` in `docs/privacy/register.json`: `publishedOn: null`, the `textSha256` the test prints, a one-line `summary`, `substantial`, and `subjectsTold` (how and when people were told, or why it was not needed). Never edit a published version's hash.
11. **You:** in the same pull request, open the version's own actions, with ids that name it and are never reused, each with its pin ([open an action](#open-an-action)). They are `check-subscribers-<version>` and `confirm-effective-date-<version>` (`blocks: "publish"`, `gates: "<version>"`), and `record-publication-<version>` (`blocks: null`, workbook `#11-publishing-a-policy-version`). Re-point every blocker with `gates: "after:<previous label>"` to the new label, and its pin with it. The tests fail until every such blocker is re-pointed, even when the new entry arrives already published, and while the newest version is unpublished without its `record-publication-<version>`.
12. **You:** update `tests/privacy-measurement.test.mjs` with the text. It pins the policy's section keys and their order (controller, data, purpose, measurement, contact, processor, rights, requests). It pins the data section as four paragraphs: the fields the form asks (name, e-mail address, phone, entity), where they go and for how long, that the form is for adults, and last the sign-up protection, naming the IP address and saying that the codes are not deleted automatically. It pins the purpose section naming e-mail, phone and WhatsApp, the providers section saying the new-contact notices, the data, purpose and providers sections saying that the phone and the entity join the news list once the address is confirmed, and the rights section promising the unsubscribe link for the news, not for every e-mail, and saying how to stop being contacted. It also pins the contact authorization naming the foundation, Ruta Opta and the three channels. It pins the consent label naming Ruta Opta and the per-link count with no tag, the notice holding the privacy address, the phone and one link to the policy, and no "OPTA" without "Ruta" in the consent messages. It pins the measurement section as two paragraphs, the first naming Plausible and the second the cookie, and `Plausible Insights OÜ` in the providers section. In the requests section it pins four paragraphs that name who attends and the privacy address, with the terms 10, 5, 15 and 8 business days in that order. It also pins the controller section ending with the privacy address, the effective line with the year and the yearly phrase in each language, no "OPTA" without "Ruta", and no "[" placeholder.
13. **You:** `npm run check` and `npm run check:pending` pass.
14. **You:** open the pull request and list in it the register's open publish blockers.
15. **Owner:** on the deploy preview, reads `/es/privacidad`, `/en/privacy` and the consent on the sign-up form.
16. **Owner:** merges only when no publish blocker is open. The deploy publishes it. No test sees the merge: this check is the owner's.
17. **You, the same day, in a follow-up pull request:** set `publishedOn` to the publication day, and bring `subjectsTold` and `summary` up to date before pinning: after that, every change to the entry shows in review. Give every open yearly duty its `due` date (proposed: one year after publication; the owner confirms). Close `record-publication-<version>`. Then add to `publishedPins` in `tests/privacy-register.test.mjs` the line the test prints, which pins the whole entry. The tests fail if the register marks it published without its pin, while a blocker that gates it is open, or with an undated yearly duty. Until this pull request merges, the live text still reads as an unpublished draft in the register: do not change it in between. A blocker for the next version can be opened only once the publication is recorded: do it in this pull request, or after it.
18. **Owner:** reads the live pages on www.rutaopta.org, and checks with a throwaway address of our own that a new sign-up's source in Zoho carries the new version.

Git history keeps every published text and the register its fingerprint. Decree 1074 asks to keep the proof of authorization (art. 2.2.2.25.2.5) and the privacy notice used (art. 2.2.2.25.3.4). Whether these records are enough: counsel.

## 12. Recurring duties

| Duty | Who | When | Register |
|---|---|---|---|
| Read privacidad@rutaopta.org and privacy@rutaopta.org | Ruta Opta team | Often enough to meet the deadlines in [9](#9-a-person-writes-about-their-data). How often, and who covers absences, is not set | `set-mailbox-check` |
| Yearly e-mail to the list: a reminder that offers to unsubscribe | Ruta Opta team | Yearly. First due 2027-11-26, one year after publication: proposed, not confirmed by the owner | `yearly-list-reminder` |
| Review the policy, this workbook and [What we hold and where](#what-we-hold-and-where) | Santiago | Yearly, first due 2027-11-26. Duty and date proposed, not confirmed by the owner | `yearly-policy-review` |
| Weekly tally of counts (`docs/analytics.md`, "Weekly review") | Not named yet | Weekly while the course runs, until 2026-12-18 | `name-weekly-tally-owner` |
| Check what blocks publishing | You, in each pull request; the owner, before merging | Before every merge or release | All open actions |
| A calendar reminder for the yearly e-mail | Santiago | Created only with his explicit yes | `calendar-reminder` |

When a yearly duty is done, keep it `open` and move its `due` one year on, in a pull request that says when it was done. Nothing in this repository sends e-mails or creates calendar events.

## What blocks publishing or measurement

- `blocks: "publish"`: the version named in the action's `gates` is not published while the action is open. Publishing is the merge that deploys it, and the owner checks this before merging. `gates` is the label of a registered version, or `"after:<label>"` for the first version after `<label>`. `"after:<label>"` is valid only while `<label>` is the newest entry in the register and published. Adding any newer entry, published or not, fails until the blocker is re-pointed to that entry's label. A test fails when an open blocker gates a version that the register marks published, so a re-pointed blocker still open on an entry that arrived already published fails too.
- `blocks: "measurement"`: measurement does not start while the action is open. It starts when `ANALYTICS_SCRIPT_SRC` is set in Netlify, which is itself the last of these actions (`netlify-script-variable`). The steps are in `docs/analytics.md`, "Before the production variable is set". The variable is set only after the merge that publishes the policy describing the measurement (its step 4), so publish blockers come first. No test sees the variable. It was set on 2026-11-26, and `netlify-script-variable` stays open until the checks of step 4 are complete: the script is already live in production.
- `blocks: null`: blocks nothing, but has an owner and stays listed until done.
- A new blocker: [open an action](#open-an-action).

## Open an action

**When:** a step says **stop** or sends a question to counsel and no open action covers it; something new must hold back publishing or measurement; a decision of the owner is pending; a new recurring duty; and every publishing pull request (`record-publication-<version>`, [11](#11-publishing-a-policy-version)). A new question for counsel can instead join the list under `counsel-review`.

Add it to `actions` in `docs/privacy/register.json`, in the pull request that finds the need:

| Field | What to write |
|---|---|
| `id` | Kebab-case, unique, never reused. Names the thing, not the person |
| `title` | What done looks like, and why, in one or two sentences. No personal data |
| `owner` | Who acts: a role, or the owner's name. When unsure, Santiago |
| `due` | `YYYY-MM-DD` when a date is known, such as a legal deadline or a launch. Otherwise `null` |
| `repeat` | `"yearly"` for a duty that comes back every year. Otherwise `null` |
| `blocks` | `"publish"` if publishing a policy version would be wrong while it is open. `"measurement"` if measurement must not start while it is open. Otherwise `null`. A blocker holds back a release: say why in the title, and the owner confirms it |
| `gates` | Only with `blocks: "publish"`: the label of the registered version it holds back, or `"after:<label>"` for a version not yet in the register, where `<label>` is the newest entry. `"after:<label>"` needs that entry recorded as published: if the live version is not recorded yet, record the publication in the same pull request, or first ([11](#11-publishing-a-policy-version), step 17). Leave it out on every other action |
| `status` | `"open"` |
| `workbook` | The anchor of the section here that says how to do it, such as `#10-a-security-incident` |

Then add `'<id>': <scope>` to `actionPins` in `tests/privacy-register.test.mjs`, in the same pull request. The scope is `null`, `'measurement'` or `'publish:<gates>'`. The tests fail until you add it, and the failure prints the line.

**Closing:** set `status: "done"` in the pull request that does it, or in one that records it was done. Never delete an action: the pins make that fail. A yearly duty stays open and its `due` moves on ([12](#12-recurring-duties)). Changing what an action blocks or gates needs the owner's yes, except re-pointing an `"after:<label>"` blocker to the new version's label ([11](#11-publishing-a-policy-version), step 11); its pin changes with it. Per-publication checks are opened again for each version with new ids ([11](#11-publishing-a-policy-version), step 11).

## Questions for counsel

The owner chose to publish `2026-11-25-draft` before counsel's review (ADR 0003, "Measurement and privacy text"), and on 2026-12-17 chose the same for `2026-12-17-draft` (ADR 0004). ADR 0003, "The questions meant for counsel", holds proposed working answers to the first three; the owner has not confirmed them. Register: `counsel-review`. Counsel is not named yet (`name-counsel`). A new question: add it here, or [open an action](#open-an-action) of its own.

1. Does the cookieless visit measurement need prior authorization? ADR 0003 cites Law 1581, art. 9.
2. The international transfer: Plausible (Estonia, EU servers), Netlify (United States), Zoho (country unrecorded).
3. Anyone already on the list under the earlier version, `2026-11-draft`: what notice, and what new authorization.
4. The consent wording (`Waitlist.consent.label` and `.notice`): does it name the controller and every purpose as it must? Does counting sign-ups per link need its own box? The project rule asks one purpose per box; the owner's choice (2026-11-25) treats the count as part of the same sign-up.
5. The yearly reminder e-mail, with the list lasting while news are sent (Decree 1074, art. 2.2.2.25.2.8).

6. The contact authorization (`Waitlist.contact.label`) is unverified at the time it is given: nobody confirms that the address or the phone belong to the person who typed them, and the team confirms consent and identity at the first contact. Is that enough (Decree 1074, art. 2.2.2.25.2.5)? Related: `consent-proof`.
7. How long the contact data may stay in the team mailbox and who deletes it (`contact-notice-retention`).
8. Zoho CPaaS now also carries the notice of each contact request (name, address, phone, entity) to a mailbox of the team: does this new use of the processor need anything more?
9. The policy says that what is kept after an unsubscribe is only to avoid writing again. Whether Zoho Campaigns then keeps the phone and entity of a contact is unverified (`zoho-unsubscribed-phone-entity`): if it does, is that text still right, or must they be deleted?
10. The news box (`Waitlist.consent.label`) names neither the phone nor the entity, nor knowing who signed up: from `2026-12-17-2-draft` only the linked policy does, and the owner kept both boxes. Is that enough (Decree 1074, art. 2.2.2.25.2.2)?
11. Blog accounts are for adults (`blog-adults-only-accounts`): is a statement at sign-in enough, or does the blog need something stronger? What must it do when someone says they are a minor, and what must the policy say?
12. A publisher invitation stores the invitee's address and name before that person has authorized anything (`blog-invitation-addresses`): how long may an unaccepted one be kept, and does the invitation e-mail need a notice?
13. The blog sends sign-in codes and invitations through Zoho CPaaS, and Zoho's entity for Colombia may be in Singapore, with sub-processors in India (Zoho's own pages, read 2026-12-20). Does that transfer need more than the SIC's list says (`blog-providers-record`)?
14. Illustrations go through ElevenLabs and its third-party model providers. Two of its pages disagree on whether they may train on customer content, and Image and Video cannot use zero retention (`blog-ai-illustrations`). What must be checked or said before a prompt is sent?

Also raised here: how to verify who writes ([9](#9-a-person-writes-about-their-data)), where to report an incident ([10](#10-a-security-incident)), and whether our records prove the authorization ([11](#11-publishing-a-policy-version)).

## The national database register (RNBD)

SIC, Circular Única, Título V, section 2.2: registration in the RNBD is for societies and non-profits with total assets of 100,000 UVT or more, and for public legal entities. Whether the foundation reaches that threshold is open: `rnbd-threshold`. An incident is reported either way ([10](#10-a-security-incident)).

## Records kept outside this repository

The repository is public. These records hold personal data, or could, so they live outside it. Where is not chosen yet (`choose-records-location`): until it is, ask the owner. Never copy them into issues, pull requests, commits or files here.

- **Request log**, one record per request ([9](#9-a-person-writes-about-their-data)): date received and inbox; query or claim; what is asked; its deadlines; the date of each message sent, including any request for missing information; for a deletion or revocation, who was asked to act, by when, and the date of their confirmation; for a claim, when "reclamo en trámite" was marked and taken off; the answer's date and what was done.
- **Incident notes** ([10](#10-a-security-incident)): when it was detected and by which role; what happened; which data and how many people, as a count; what was done and when; when it was reported, and to whom; counsel's advice.
- **Weekly tally:** counts only, never a name, a phone number or a message's text (`docs/analytics.md`, "Weekly review").

The owner's approval of an exact text holds no personal data: record it in the pull request that carries the text.

## Limits of the guards

`tests/privacy-register.test.mjs` runs with `npm test` and in CI. It fails when:

- the policy text or the consent wording changes without its version;
- any field of a published entry changes (each entry is pinned whole), a published entry leaves the register, or a version is marked published without its pin;
- an open publish blocker gates a version marked published; a blocker gates `"after:<label>"` while `<label>` is not the newest entry or not published; a publish blocker has no valid `gates`, or another action has one;
- the newest version is marked published with an undated yearly duty;
- an action is deleted, or what it blocks or gates changes, without its pin changing too;
- the newest version is unpublished and has no open `record-publication-<version>` action;
- the register is malformed, a `workbook` anchor does not exist, or `docs/privacy/` holds an address outside rutaopta.org.

What it cannot catch:

- **Behaviour.** It sees text, not behaviour. A new use of data that leaves the text alone passes it. The `privacy-changes` skill and [Which case is it](#which-case-is-it) are the only cover.
- **Matching edits.** The pins live in the test file. A pin edited on its own fails, but a pin changed to match a changed register entry or action passes, and so does an action deleted together with its pin. Only review catches those.
- **The merge and the variable.** It reads the register, not the merge or Netlify. Merging while a publish blocker is open, or setting the analytics variable early, is stopped only by the owner.
- **The gap after a merge.** Until the follow-up pull request records it ([11](#11-publishing-a-policy-version), step 17), a live text still reads as an unpublished draft: changing it and its hash then passes.
- **Per-publication actions.** Nothing checks that a version's per-publication checks were opened or closed, or that its `record-publication-<version>` action was closed. That action is required only while the newest entry is unpublished, so an entry added already published needs none.
- **Older versions.** Only the newest version's hash is checked against the text. An older one is a pinned value: `2026-11-draft`'s is the hash of its last text, read from git history, from before there was a consent notice.
- **Yearly dates.** They are checked only while the newest version is published, since that is the text that promises them.
- **Narrow checks.** The fingerprint covers the `Privacy` namespace, the consent label and the notice under it and, from `2026-12-17-draft`, the contact authorization's label (`Waitlist.contact.label`), not the e-mails, other pages or the form's fields and error messages. The address check reads only `docs/privacy/` and finds only e-mail addresses: not names or phone numbers, and nothing in issues, pull requests or commits. A `workbook` anchor is checked to exist, not to be the right section.
- **Session reminders.** Not built: moved to a later pull request (owner scope freeze, 2026-11-26), open as `session-reminders`. Nothing brings the open actions up on its own: read the register.
- **Reminders.** Nothing here sends e-mails or creates calendar events. The yearly e-mail also needs a calendar reminder: `calendar-reminder`, only with the owner's explicit yes.

## Legal references

Read 2026-11-25. Every legal statement in this workbook comes from one of these.

- Law 1581 of 2012, arts. 8, 14, 15 and 16: [secretariasenado.gov.co](https://www.secretariasenado.gov.co/senado/basedoc/ley_1581_2012.html).
- Constitutional Court, ruling C-748 of 2011, operative point Fourth, on art. 8, literal e: [corteconstitucional.gov.co](https://www.corteconstitucional.gov.co/relatoria/2011/c-748-11.htm).
- Decree 1074 of 2015, arts. 2.2.2.25.2.2, 2.2.2.25.2.5, 2.2.2.25.2.6, 2.2.2.25.2.8, 2.2.2.25.3.1 and 2.2.2.25.3.4: [cancilleria.gov.co](https://www.cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr025.htm).
- SIC, Circular Única, Título V, version of Circular 001 of 9 January 2026: section 2.2 (RNBD), section 3.2 (countries with an adequate level of protection) and security incidents: [sedeelectronica.sic.gov.co](https://sedeelectronica.sic.gov.co).
- Providers' own pages: [plausible.io/privacy](https://plausible.io/privacy), updated November 2026; [netlify.com/privacy](https://www.netlify.com/privacy/), updated 4 November 2026.
