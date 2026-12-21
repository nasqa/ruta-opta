import 'server-only';
import { getTranslations } from 'next-intl/server';
import { renderMail } from '../adapters/mail-layout';
import type { MailMessage } from '../adapters/ports';
import { routing } from '@/i18n/routing';

// The sign-in code as a message: plain text for every client, simple HTML for most. The copy is the SignIn namespace's `mail` block
export const buildSignInMail = async (code: string): Promise<Omit<MailMessage, 'to'>> => {
  const locale = routing.defaultLocale;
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
