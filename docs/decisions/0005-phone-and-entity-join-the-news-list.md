# 0005. The phone and the entity join the news list after the double opt-in

Status: proposed (Claude, 2026-12-17). Accepted when Santiago merges the branch. Supersedes the bullet "The newsletter stays behind the double opt-in" of [0004](0004-contact-request-notifies-the-team.md); the rest of 0004 stands.

## Context

0004 kept the phone and the entity out of the sealed link and Zoho: the `listsubscribe` docs read showed only name and e-mail fields, and nothing else was proven. Live calls on 2026-12-17 then showed:

- `Phone` and `Company Name` are standard Zoho Campaigns fields, saved through `listsubscribe`, a leading `+` and an 80-character value with quotes, a comma, an ampersand and an accent included.
- A second call updates an existing contact.
- A new sign-up through the site lands on the news list.
- An address containing `+` is rejected with code 2004. The cause is unknown; it is a separate follow-up, not addressed here.

The owner approved the design and the exact policy wording the same day.

## Decision

- **Only the news box.** A contact request with the news box ticked seals the phone and the entity in the confirm link, under the one-letter keys `p` and `c` (`c` is left out when empty). The news-only path (`requestConfirmation`) seals neither.
- **Only after confirming.** Zoho receives them as `Phone` and `Company Name`, and only when present. Never `Mobile`: Zoho uses it for SMS and WhatsApp.
- **Older links are untouched.** A link sealed before this change carries neither and subscribes as before, so nothing moves under an older policy text.
- **Still never shown or logged.** Neither value is echoed, logged or sent to measurement.
- **Policy.** Version `2026-12-17-2-draft` changes the data, purpose and providers sections. Both consent boxes are unchanged.

## Consequences

- The double opt-in confirms the address only. The phone and the entity on the list are as typed, unverified.
- What Zoho does on a second sign-up with a field the call leaves out, such as an empty entity, is unverified.
- The link is longer. The token reaches 542 characters with a 15-digit phone, an 80-character entity of 2-byte characters and the longest tag (a test bounds it at 560); 3-byte characters, as in Chinese, take it to about 650. The link has not been tried in mail clients at that length.
- Open: what Zoho keeps of both after an unsubscribe (`zoho-unsubscribed-phone-entity`), and whether naming them only in the linked policy is enough (workbook, "Questions for counsel", 10).
