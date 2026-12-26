import 'server-only';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { renderMail } from '../adapters/mail-layout';
import type { MailMessage } from '../adapters/ports';

// The sign-in code as a message: plain text for every client, simple HTML for most. The copy is the SignIn namespace's `mail` block,
// in the language of the page that asked for it
export const buildSignInMail = async (code: string, locale: Locale): Promise<Omit<MailMessage, 'to'>> => {
  const t = await getTranslations({ locale, namespace: 'SignIn' });
  const subject = t('mail.subject');
  const { html, text } = renderMail({
    locale,
    subject,
    preheader: t('mail.preheader'),
    heading: t('mail.heading'),
    paragraphs: [t('mail.intro')],
    code,
    closing: [t('mail.expires'), t('mail.ignore')],
    reason: t('mail.reason'),
    organization: t('mail.organization'),
  });

  return { subject, html, text, senderName: t('mail.sender') };
};
