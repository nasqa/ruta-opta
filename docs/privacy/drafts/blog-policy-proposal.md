# Blog accounts: proposed additions to the privacy policy

**Superseded on 2026-12-22.** Kept as the record of the first proposal. The text to approve is `blog-policy-assembled-2026-12-22.md`, made from `blog-policy-approved-2026-12-22.md`.

**A proposal, not text.** Nothing here is approved, in `messages`, live or tested. The owner approves the exact wording of the policy and the consent (workbook, "Who does what" and case 11); this file only says what the policy has to cover before the blog's sign-in opens, and offers wording to start from. Written in English because the repository is; the policy's source is Spanish (`es.json`), and the Spanish and English texts are drafted outside the repository and go through the plain-language pass (workbook, case 11, steps 2 to 4). Counsel is not named yet; every legal point is marked for counsel and cites nothing the workbook's "Legal references" do not already hold.

Facts are the rows marked **Not live** in `docs/privacy/workbook.md`, "What we hold and where", checked on 2026-12-20 against the built code on `feat/blog` at c6a7400 (pull request #28) and the installed Better Auth 1.7.31, with the provider facts as read on that date. A fact the rows call unrecorded or unverified appears here in square brackets: it is not written into any text until someone checks it.

Open actions this proposal feeds (`docs/privacy/register.json`): `blog-policy-accounts-section`, `blog-providers-record`, `blog-cookies-and-storage`, `blog-retention-and-deletion`, `blog-adults-only-accounts`, `blog-invitation-addresses`, `blog-uploads-and-people`, `blog-ai-illustrations`, `blog-signin-and-analytics-proxy`, `blog-auth-config-matches-rows`, `blog-media-withdrawal`, `blog-staged-expiry`.

## Decisions for the owner before any wording

1. **One policy or two.** The proposal below extends the one policy at `/es/privacidad`: readers find one place, and Google's consent screen and the sign-in sheet link to it. The cost is that `tests/privacy-measurement.test.mjs` pins the section keys and their order and the paragraph count of the data section, so adding to them means updating those pins in the same pull request (case 11, step 12). A separate blog page avoids that and splits the information. Recommendation: one policy, with a new section `accounts` after `purpose`.
2. **A cookie.** The policy says the site may set one cookie, for the language. A signed-in person gets a session cookie (7 days, Better Auth's default, unchanged by the blog), and a person signing in with Google gets a state cookie for five minutes. `growth-opta` rule 8 and case 4 need the owner's yes for any cookie but `NEXT_LOCALE` (`blog-cookies-and-storage`). The proposal assumes yes, for these two only, and for readers who never sign in the blog sets none.
3. **Who may create an account.** Adults only, with the age question for counsel (`blog-adults-only-accounts`). The proposal states 18 or older and asks for nothing stronger. The built sheet has no age statement yet: its provisional line says only that the address is kept so the person can sign in and support posts, and links to the policy. The line the owner approves has to go into the blog's messages as well.
4. **Illustrations.** Whether the policy names ElevenLabs before illustrations go live (`blog-ai-illustrations`). They are deferred: the adapter is off by default and never called without a key, and the art director is a stand-in that calls no service. The sentence below can wait for the day they go live. What it says is true of the build: only a description made from the blog's own list of subjects and ideas is sent, never anything from a post or about a person.
5. **Google's consent screen.** It links to the published policy, so the owner approves this text before "Verify branding" is pressed and before the app leaves Testing mode. Until then only `AUTH_ALLOWLIST` can sign in.
6. **An author's name and drafts after deletion.** A deleted account's published posts stay under their byline, unlinked from the account, and so do its drafts, unpublished posts and saved revisions: deleting an account deletes no post. Whether an author may also ask for the name to go, and whether drafts should go with the account, is open (`blog-retention-and-deletion`).
7. **Abandoned drafts.** The private images of a draft that is never published have no expiry. Decide whether they get one, and say so in the policy (`blog-staged-expiry`).
8. **Deletion after a restore.** A restore from the nightly dump brings back an account deleted since, and the audit row of a deletion by its owner holds the role only, not which account. Decide who records those deletions and where, before the text promises that a deletion is applied again (`blog-retention-and-deletion`).
9. **Unused records.** Expired sessions, invitations (a revoked, expired or accepted one keeps the invitee's address, name and handle until the account with that address is deleted, so someone who never accepts has none to delete), sign-in codes nobody used and audit events are not deleted by anything. Decide what the policy says and what a sweep does (`blog-retention-and-deletion`).

## Proposed wording, by section

### `accounts` (new section, after `purpose`)

> **Your account on the blog**
>
> To react to a post, or to write for the blog, you create an account. You can do it with your Google account or with a code we send to your email address. You need to be 18 or older.
>
> We keep your email address, whether you have confirmed it, and the role you have on the blog. If you create your account with Google, we also keep your name and the identifier Google gives your account; we do not keep your Google picture. To know it is you we keep a session that lasts 7 days and does not hold your IP address or browser details [to confirm: how long a session that nobody uses again stays; nothing deletes it today]. If you react to a post, we keep which post. If you write for the blog, we also keep your drafts, the images you upload, which stay private until an editor publishes a post that shows them, and a public profile with the name and handle chosen when you were invited, which anyone can read.
>
> We use this to let you sign in, to show who wrote a post, to let you take part, and to protect the sign-in from abuse. We don't use it for anything else, we don't sell it and we don't send you our news unless you ask for it separately.
>
> You can delete your account at any time from your account page. We then delete your email address, your name, your sessions and your reactions, and the images you uploaded that no published post shows. If we had invited you, the invitation loses your address and name. If you wrote posts that were published, they stay under the name and handle they carry, without any link to your account, and so do the images they show [to confirm with the owner: whether an author may also ask to remove the name]. Your drafts and unpublished posts are not deleted with the account [to confirm with the owner: whether they should be]. Copies kept for recovery are deleted within 35 days [to confirm with Neon: its own recovery copies, which the 35 days do not cover; to confirm with the owner: a deletion is applied again after a restore only if someone recorded it].

Notes for review: "Copies kept for recovery" is the nightly backup (35 days by lifecycle, `docs/runbooks/blog-infra.md` on `feat/blog`); Neon's own recovery copies may keep rows longer, which nobody has verified (`blog-retention-and-deletion`) and the sentence must not claim otherwise until Neon answers. "We don't use it for anything else" must stay true: counting reactions per post is not a purpose of its own, and nothing in the blog uses the account data for measurement. The name is empty for a person who creates the account with a code, because the sheet asks for none, and stays empty if Google is linked later, so the sentence says it only for an account created with Google. A picture of the person is kept nowhere: the profile picture Google sends is dropped when the account is created. A public profile today has a name and a handle; the biography and picture columns exist and no screen fills them, so the text does not promise either. Editors and admins see the address on each invitation they manage; that is for the team page, not for the policy.

### `data` (add to the paragraph about protection codes)

> To protect the sign-in from abuse we keep, for a short time, your IP address and the sign-in step you tried. It is only used to limit how many attempts can be made.

Open in brackets, not in the text: unlike the protection codes above, it is not hashed: the address is kept as it is (an IPv6 address cut to its first half), Better Auth clears the record when later attempts come in about a minute after the last one and no timer does it, so on a quiet day it can last longer; the owner decides whether "a short time" stays or a daily sweep is added (`blog-retention-and-deletion`).

### `purpose` (one sentence)

> If you create an account, we also use your data as the section on your account says.

### `measurement` (replace the cookie paragraph; the opening paragraph about visit measurement stays)

> Apart from measurement, the site uses cookies only for what you ask it to do. One remembers the language you are reading in (it holds only "es" or "en"). If you sign in, one keeps you signed in for 7 days, and while you sign in with Google another one lasts 5 minutes to finish the process. They are not used for measurement. [to confirm in a real browser: that nothing else is stored, including by the checking widget described under "Who helps us", `blog-cookies-and-storage`]

The widget loads only when the sign-in sheet or the invitation page is open, and is drawn invisible unless Cloudflare asks for an interaction. What it stores in the browser is not said by Cloudflare's own pages (workbook, case 4).

### `processor` (add; each fact below is from the provider's own page, read 2026-12-20)

> For the blog's accounts we also use: Neon, a Databricks company in the United States, which keeps the blog's database on servers in Ohio, United States [to confirm: the project is not created yet and its region cannot change afterwards]; Google, to sign in with your Google account; Zoho Corporation, through its mail service, to send you the sign-in code and invitations, without tracking whether you open them [to confirm: which Zoho entity and country, and where this account keeps data]; Cloudflare, Inc., in the United States, to check that a visitor is not a robot when you sign in, to keep the images of the blog, to clear deleted images from its cache and to keep encrypted copies of the blog's data; and Netlify, which hosts the blog. If a post gets an illustration, we use ElevenLabs, in the United States, to draw it; we send it only a description of the picture made from our own list of ideas, never your name, your email, a photo of you or anything from your post. These providers may store data outside Colombia.

Notes for review: the existing sentence on Zoho and Netlify stays and this one extends it, so the section does not name them twice. The ElevenLabs sentence waits for the day illustrations go live (decision 4). The Turnstile addendum asks to be referenced in the policy as a condition of invisible mode; the sheet draws the widget "interaction-only" and the runbook plans mode Managed, so whether the condition applies is unverified and referencing the addendum is the cheap side (`blog-providers-record`). Whether the transfer to Zoho's entity needs more than the SIC list says is question 13; ElevenLabs' training terms are question 14. Cloudflare's own privacy policy changes on 2027-01-15: read it before this text is published.

### `rights` (one sentence)

> If you have an account, you can delete it yourself from your account page; you can also write to us as the next section says.

### `requests` (unchanged)

The deadlines and the contact stay as they are. What changes is the workbook: case 9 gains who applies a deletion to the blog's database and how it is applied again after a restore (`blog-retention-and-deletion`), and who withdraws a picture when a person or a family asks (`blog-media-withdrawal`).

## The sign-in sheet

The sheet is part of the consent, so it is wording too. Proposal, to be approved with the rest: one line above the buttons, no box, because creating the account is the purpose and nothing is sent to a list:

> By continuing you create an account on the Ruta Opta blog and accept how we use your data, as [the policy] explains. You must be 18 or older.

It replaces the built sheet's provisional line. Whether a line is enough, or the project's rule of one purpose per box and an unchecked box applies to an account too, is for counsel (question 11). A news box does not belong here: the news list is a separate sign-up.

## Tests and register

- `tests/privacy-measurement.test.mjs` pins the section keys and order, the data section as four paragraphs, the cookie paragraph in `measurement` and the providers text. Each pin that this proposal touches has to move with the text, in the pull request that publishes the version.
- A new version entry (`substantial: true`: new data, new providers, a new cookie, a new purpose), its own `check-subscribers-<version>` and `confirm-effective-date-<version>` blockers and `record-publication-<version>`, as case 11 says. The twelve `blog-*` actions are `blocks: null` today because the newest version in the register is not yet published and a publish blocker must gate a version that exists; when the version that carries this text is drafted, the actions that say so are re-pinned to it as publish blockers, with the owner's yes.
- `apps/landing/messages/*.json` and the blog's own `messages/es.json` are not touched by this proposal.
