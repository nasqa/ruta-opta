# Blog accounts: proposed additions to the privacy policy

**A proposal, not text.** Nothing here is approved, in `messages`, live or tested. The owner approves the exact wording of the policy and the consent (workbook, "Who does what" and case 11); this file only says what the policy has to cover before the blog's sign-in opens, and offers wording to start from. Written in English because the repository is; the policy's source is Spanish (`es.json`), and the Spanish and English texts are drafted outside the repository and go through the plain-language pass (workbook, case 11, steps 2 to 4). Counsel is not named yet; every legal point is marked for counsel and cites nothing the workbook's "Legal references" do not already hold.

Facts are the rows marked **Not live** in `docs/privacy/workbook.md`, "What we hold and where", with their sources and the date read (2026-12-20). A fact the rows call unrecorded or unverified appears here in square brackets: it is not written into any text until someone checks it.

Open actions this proposal feeds (`docs/privacy/register.json`): `blog-policy-accounts-section`, `blog-providers-record`, `blog-cookies-and-storage`, `blog-retention-and-deletion`, `blog-adults-only-accounts`, `blog-invitation-addresses`, `blog-uploads-and-people`, `blog-ai-illustrations`, `blog-signin-and-analytics-proxy`, `blog-auth-config-matches-rows`.

## Decisions for the owner before any wording

1. **One policy or two.** The proposal below extends the one policy at `/es/privacidad`: readers find one place, and Google's consent screen and the sign-in sheet link to it. The cost is that `tests/privacy-measurement.test.mjs` pins the section keys and their order and the paragraph count of the data section, so adding to them means updating those pins in the same pull request (case 11, step 12). A separate blog page avoids that and splits the information. Recommendation: one policy, with a new section `accounts` after `purpose`.
2. **A cookie.** The policy says the site may set one cookie, for the language. A signed-in person gets a session cookie, and a person signing in with Google gets a state cookie for five minutes. `growth-opta` rule 8 and case 4 need the owner's yes for any cookie but `NEXT_LOCALE` (`blog-cookies-and-storage`). The proposal assumes yes, for these two only, and for readers who never sign in the blog sets none.
3. **Who may create an account.** Adults only, with the age question for counsel (`blog-adults-only-accounts`). The proposal states 18 or older and asks for nothing stronger.
4. **Illustrations.** Whether the policy names ElevenLabs before illustrations go live (`blog-ai-illustrations`). The proposal names it, and says that nothing that identifies a person is sent.
5. **Google's consent screen.** It links to the published policy, so the owner approves this text before "Verify branding" is pressed and before the app leaves Testing mode. Until then only `AUTH_ALLOWLIST` can sign in.

## Proposed wording, by section

### `accounts` (new section, after `purpose`)

> **Your account on the blog**
>
> To react to a post, or to write for the blog, you create an account. You can do it with your Google account or with a code we send to your email address. You need to be 18 or older.
>
> We keep your name, your email address, whether you have confirmed it, the picture of your Google account if you use it, and the role you have on the blog. We keep the times you sign in, and so we can tell it is you we keep a session that lasts 7 days [to confirm: the blog keeps no IP address or browser details in it]. If you react to a post, we keep which post. If you write for the blog, we also keep your drafts, the images you upload and the profile you choose to show: your name, a short biography and a picture, which anyone can read.
>
> We use this to let you sign in, to show who wrote a post, to let you take part, and to protect the sign-in from abuse. We don't use it for anything else, we don't sell it and we don't send you our news unless you ask for it separately.
>
> You can delete your account at any time from your account page. We then delete your name, email address, sessions and reactions. If you wrote posts that were published, they stay under the name and profile you chose, without any link to your account [to confirm with the owner: whether an author may also ask to remove the name]. Copies kept for recovery are deleted within 35 days [to confirm with Neon: its own recovery copies, which the 35 days do not cover].

Notes for review: "Copies kept for recovery" is the nightly backup (35 days, `docs/runbooks/blog-infra.md` on `feat/blog-ops`); Neon's own recovery copies may keep rows longer, which nobody has verified (`blog-retention-and-deletion`) and the sentence must not claim otherwise until Neon answers. "We don't use it for anything else" must stay true: counting reactions per post is not a purpose of its own, and nothing in the blog uses the account data for measurement.

### `data` (add to the paragraph about protection codes)

> To protect the sign-in from abuse we keep, for a short time, a record made from your IP address [to confirm: in clear text unless the blog hashes it, `blog-auth-config-matches-rows`] and the page you tried to reach. It is only used to limit how many attempts can be made.

### `purpose` (one sentence)

> If you create an account, we also use your data as the section on your account says.

### `measurement` (replace the cookie paragraph; the opening paragraph about visit measurement stays)

> Apart from measurement, the site uses cookies only for what you ask it to do. One remembers the language you are reading in (it holds only "es" or "en"). If you sign in, one keeps you signed in for 7 days, and while you sign in with Google another one lasts 5 minutes to finish the process. They are not used for measurement. [to confirm in a real browser: that nothing else is stored, including by the checking widget described under "Who helps us", `blog-cookies-and-storage`]

### `processor` (add; each fact below is from the provider's own page, read 2026-12-20)

> For the blog's accounts we also use: Neon, a Databricks company in the United States, which keeps the blog's database on servers in Ohio, United States; Google, to sign in with your Google account; Zoho Corporation, through its mail service, to send you the sign-in code and invitations [to confirm: which Zoho entity and country, and where this account keeps data]; Cloudflare, Inc., in the United States, to check that a visitor is not a robot when you sign in, and to keep the images of the blog and encrypted copies of the blog's data; and Netlify, which hosts the blog. If a post gets an illustration, we use ElevenLabs, in the United States, to draw it; we never send it your name, your email address or a photo of you. These providers may store data on servers outside Colombia.

Notes for review: the existing sentence on Zoho and Netlify stays and this one extends it, so the section does not name them twice; the Turnstile addendum asks to be referenced in the policy when the widget is invisible, and the owner has not chosen the mode (`blog-providers-record`). Whether the transfer to Zoho's entity needs more than the SIC list says is question 13; ElevenLabs' training terms are question 14. Cloudflare's own privacy policy changes on 2027-01-15: read it before this text is published.

### `rights` (one sentence)

> If you have an account, you can delete it yourself from your account page; you can also write to us as the next section says.

### `requests` (unchanged)

The deadlines and the contact stay as they are. What changes is the workbook: case 9 gains who applies a deletion to the blog's database and how it is applied again after a restore (`blog-retention-and-deletion`).

## The sign-in sheet

The sheet is part of the consent, so it is wording too. Proposal, to be approved with the rest: one line above the buttons, no box, because creating the account is the purpose and nothing is sent to a list:

> By continuing you create an account on the Ruta Opta blog and accept how we use your data, as [the policy] explains. You must be 18 or older.

Whether a line is enough, or the project's rule of one purpose per box and an unchecked box applies to an account too, is for counsel (question 11). A news box does not belong here: the news list is a separate sign-up.

## Tests and register

- `tests/privacy-measurement.test.mjs` pins the section keys and order, the data section as four paragraphs, the cookie paragraph in `measurement` and the providers text. Each pin that this proposal touches has to move with the text, in the pull request that publishes the version.
- A new version entry (`substantial: true`: new data, new providers, a new cookie, a new purpose), its own `check-subscribers-<version>` and `confirm-effective-date-<version>` blockers and `record-publication-<version>`, as case 11 says. The ten `blog-*` actions are `blocks: null` today because the newest version in the register is not yet published and a publish blocker must gate a version that exists; when the version that carries this text is drafted, the actions that say so are re-pinned to it as publish blockers, with the owner's yes.
- `apps/landing/messages/*.json` is not touched by this proposal.
