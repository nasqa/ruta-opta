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
  // text is a template: {name} is filled in with what the person typed
  firstMessage: { title: string; text: string };
  links: { email: string; whatsapp: string };
};

export type ContactMeta = { locale: Locale; policyVersion: string; at: number };

const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

// A WhatsApp link needs the full international number: only one typed with its leading + gets it, because a number without a country code could
// open a chat with a stranger. The digits come from the validated phone and nothing else
const whatsappLink = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return phone.startsWith('+') && /^\d{7,15}$/.test(digits) ? `https://wa.me/${digits}` : undefined;
};

// The notice gives the people who answer everything the person typed. (The news list gets it only through the news box and the double opt-in:
// see use-cases.ts.) Nobody has checked that the address or the phone belong to the person who typed them, so the notice says so and is only a
// record of the claimed authorization (unverified): when the box was ticked, through which form and under which policy version. The team
// confirms consent and identity at the first contact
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

  // A function replacer, so a name that holds "$&" or "$1" is inserted as typed
  const firstMessage = copy.firstMessage.text.replaceAll('{name}', () => values.name);
  // Links are built from the address and the digits alone, both encoded, and escaped again for the attribute; the name and the entity never enter one
  const linkStyle = 'color:#8A3B1E;font-weight:bold';
  const whatsapp = whatsappLink(values.phone);
  const links = [
    `<a href="${escapeHtml(`mailto:${encodeURIComponent(values.email)}`)}" style="${linkStyle}">${escapeHtml(copy.links.email)}</a>`,
    ...(whatsapp ? [`<a href="${escapeHtml(whatsapp)}" style="${linkStyle}">${escapeHtml(copy.links.whatsapp)}</a>`] : []),
  ].join(' · ');
  const text = [copy.heading, '', intro, '', ...rows.map(([label, value]) => `${label}: ${value}`), '', `${copy.firstMessage.title}:`, firstMessage].join('\n');
  const html = [
    '<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#2B2521;line-height:1.5">',
    `<h1 style="font-size:20px;margin:0 0 8px">${escapeHtml(copy.heading)}</h1>`,
    `<p style="margin:0 0 16px">${escapeHtml(intro)}</p>`,
    '<table role="presentation" cellpadding="6" cellspacing="0" style="border-collapse:collapse">',
    ...rows.map(([label, value]) => `<tr><td style="font-weight:bold;vertical-align:top">${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`),
    '</table>',
    `<p style="margin:16px 0 0">${links}</p>`,
    `<p style="margin:16px 0 4px;font-weight:bold">${escapeHtml(copy.firstMessage.title)}</p>`,
    `<p style="margin:0">${escapeHtml(firstMessage)}</p>`,
    '</body></html>',
  ].join('');

  return { senderName: copy.sender, subject: copy.subject, html, text };
};
