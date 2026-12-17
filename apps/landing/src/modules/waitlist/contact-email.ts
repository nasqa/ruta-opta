import type { Locale } from 'next-intl';
import type { OutgoingEmail } from './mailer';
import type { WaitlistValues } from './state';

// The notice that goes to the team when someone asks to be contacted, in the team's language. Its copy comes from the messages (ContactNotice)
export type ContactNoticeCopy = {
  sender: string;
  subject: string;
  heading: string;
  // A template: {at}, {form} and {policy} are filled in when the notice is built
  intro: string;
  labels: { name: string; email: string; phone: string; entity: string; contact: string; newsletter: string; language: string; form: string; policy: string; at: string };
  yes: string;
  no: string;
  empty: string;
};

export type ContactMeta = { locale: Locale; policyVersion: string; at: number };

const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

// What the person typed goes only into this notice, for the people who answer. Nobody has checked that the address or the phone belong to the
// person who typed them, so the notice says so and is only a record of the claimed authorization (unverified): when the box was ticked,
// through which form and under which policy version. The team confirms consent and identity at the first contact
export const buildContactEmail = (copy: ContactNoticeCopy, values: WaitlistValues, { locale, policyVersion, at }: ContactMeta): Omit<OutgoingEmail, 'to' | 'reference'> => {
  const { labels } = copy;
  const iso = new Date(at).toISOString();
  const form = `rutaopta.org/${locale}`;
  const intro = copy.intro.replaceAll('{at}', iso).replaceAll('{form}', form).replaceAll('{policy}', policyVersion);
  const rows: [string, string][] = [
    [labels.name, values.name],
    [labels.email, values.email],
    [labels.phone, values.phone],
    [labels.entity, values.entity || copy.empty],
    [labels.contact, copy.yes],
    [labels.newsletter, values.newsletter ? copy.yes : copy.no],
    [labels.language, locale],
    [labels.form, form],
    [labels.policy, policyVersion],
    [labels.at, iso],
  ];

  const text = [copy.heading, '', intro, '', ...rows.map(([label, value]) => `${label}: ${value}`)].join('\n');
  const html = [
    '<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#2B2521;line-height:1.5">',
    `<h1 style="font-size:20px;margin:0 0 8px">${escapeHtml(copy.heading)}</h1>`,
    `<p style="margin:0 0 16px">${escapeHtml(intro)}</p>`,
    '<table role="presentation" cellpadding="6" cellspacing="0" style="border-collapse:collapse">',
    ...rows.map(([label, value]) => `<tr><td style="font-weight:bold;vertical-align:top">${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`),
    '</table></body></html>',
  ].join('');

  return { senderName: copy.sender, subject: copy.subject, html, text };
};
