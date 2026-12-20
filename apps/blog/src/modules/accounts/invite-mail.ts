import 'server-only';
import { getTranslations } from 'next-intl/server';
import { renderMail } from '@/shared/adapters/mail-layout';
import type { MailMessage } from '@/shared/adapters/ports';
import type { Role } from '@/shared/auth/policy';
import { routing } from '@/i18n/routing';

// The invitation as a message, in the site's default locale (the invited person has no preference on file yet)
export const buildInviteMail = async (role: Role, url: string): Promise<Omit<MailMessage, 'to'>> => {
  const locale = routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: 'Invite' });
  const subject = t('mail.subject');
  const { html, text } = renderMail({
    locale,
    subject,
    preheader: t('mail.preheader'),
    heading: t('mail.heading'),
    paragraphs: [t('mail.intro', { role: t(`roles.${role}`) }), t('mail.accept')],
    action: { label: t('mail.action'), url, fallback: t('mail.fallback') },
    closing: [t('mail.ignore')],
    reason: t('mail.reason'),
    organization: t('mail.organization'),
  });

  return { subject, html, text, senderName: t('mail.sender') };
};
