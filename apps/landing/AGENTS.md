<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Landing conventions

- Show figures as goals until evidence backs them.
- Text over a photo always gets a scrim (a veil).
- Every form returns a request number and reaches an owner. The waitlist form is the exception to the number: our own confirmation email is its receipt, and the list belongs to Fundación Embajadores de la Paz (OPTA). The contact form is a second exception, decided by the owner on 2026-12-17: its receipt is the on-screen thank-you, no e-mail goes to an address nobody has verified, and it reaches the team inbox (info@rutaopta.org), whose reader is named in the register action `name-contact-inbox-owner`.

## Client islands

- Pages stay Server Components.
- A Mantine component without handlers renders directly from a server page.
- An island gets its own `'use client'` file under the route's `_components/` when it has handlers, state, compound components (for example `Menu.Item`) or client-side `useTranslations`.
- `NextIntlClientProvider` passes only the namespaces the islands use.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
