import type { Locale } from 'next-intl';
import type { Audience, Contact } from './audience';

type Listed = Omit<Contact, 'email'> & { locale: Locale };

export const createFakeAudience = (): Audience & { contacts: Map<string, Listed> } => {
  const contacts = new Map<string, Listed>();
  return { contacts, subscribe: async ({ email, ...contact }, locale) => (contacts.set(email, { ...contact, locale }), { status: 'subscribed' }) };
};
