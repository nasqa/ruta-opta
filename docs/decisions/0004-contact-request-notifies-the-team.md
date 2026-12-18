# 0004. One form: a contact request that notifies the team, and an optional newsletter

Status: proposed (Claude, 2026-12-17). Accepted when Santiago merges the branch.

## Context

The stakeholders asked to capture a phone number and the entity of people who want to know more (`CAMBIOS.docx`, 2026-12-17). Zoho Campaigns documents only first name, last name and e-mail for `listsubscribe`; custom fields are unproven (ADR 0003, "Open questions"), and the double opt-in step had an unverified defect on 2026-11-28. The owner decided on one form, not two, with no extra step for the person.

## Decision

- **One form at `#lista`.** Name, e-mail and phone are required; the entity is optional (80 characters). Box 1 (required) authorizes being contacted by e-mail, phone or WhatsApp. Box 2 (optional) is the newsletter, with the consent wording of 2026-11-25-draft unchanged.
- **The team gets one e-mail.** `submitContact` (`use-cases.ts`) admits through the same throttle as before, then sends one notice through the existing mailer (Zoho CPaaS) to `info@rutaopta.org` (`CONTACT_TO_ADDRESS` replaces it). Nothing is stored by us. If the notice fails the person sees the unavailable message, keeps what they typed, and nothing is subscribed.
- **The newsletter stays behind the double opt-in.** Only with box 2 ticked, and only after the notice went out, the existing confirmation e-mail is sent with name and e-mail alone. The phone and the entity never enter the sealed token or Zoho (a test asserts it). If that e-mail fails the person is told only the news is pending. **Superseded by [0005](0005-phone-and-entity-join-the-news-list.md):** the phone and the entity now travel in the sealed link and reach Zoho once the person confirms.
- **The notice is a record of a claim, not proof.** Nobody verifies that the e-mail or the phone belong to the person who typed them, and box 1 has no confirmation step on purpose. The notice says "sin verificar", holds when the box was ticked, the form path and the policy version, and asks the team to confirm consent and identity at the first contact before using the data for anything else. It is always written in Spanish for the team, whatever the visitor's language (`server.ts` reads `ContactNotice` with locale `es`); `en.json` holds a translation only because an English namespace is complete or does not exist.
- **The notice helps the team answer.** The HTML notice has a link to reply by e-mail (`mailto:` with the encoded address) and, when the phone was typed with its leading +, a link to WhatsApp (`https://wa.me/<digits>`). Without a country code the digits could open a chat with a stranger, so there is no link. The notice ends with a suggested first message that asks "was it you?" and offers to delete the data at once. There is no `reply_to`: the Zoho CPaaS endpoint is not documented to accept it, and an unknown field could fail the send and break the form.
- **Nothing typed comes back.** The thanks greet by name; the phone, the entity and the e-mail are never echoed, logged or sent to measurement.
- **The policy.** Version `2026-12-17-draft` (data, purpose, providers and rights sections, and the contact authorization `Waitlist.contact.label`). It is unpublished until the owner approves the exact wording (`approve-wording-2026-12-17-draft`).

- **Throttle.** Unchanged: one request per address every 2 minutes and 3 a day. A failed notice releases the 2-minute wait so the first retry goes through; a second request inside 2 minutes of a successful one is dropped with the same "sent" answer (workbook, "Throttle on the contact form").
- **Counsel.** On 2026-12-17 the owner chose to publish `2026-12-17-draft` before counsel's review; the new questions are open in `counsel-review`.

## Consequences

- The data lives only in a mailbox. Who reads it, how long it stays and who deletes it are open (`name-contact-inbox-owner`, `contact-notice-retention`). A CRM or Zoho custom fields would replace the mailbox later; that is a new provider or a proven Zoho call, and a new policy version.
- A person can type someone else's contact data and the team will write to them once: the first-contact confirmation is the safeguard, and counsel has not reviewed it.
- `requestConfirmation` (the news-only path) stays in `use-cases.ts` with its tests; the form no longer reaches it.
