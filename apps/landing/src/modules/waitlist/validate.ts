import type { WaitlistField, WaitlistValues } from './state';

const maxNameLength = 80;
const maxEntityLength = 80;
const maxEmailLength = 254;
const minPhoneDigits = 7;
const maxPhoneDigits = 15;
// Letters and marks, joined by one space, apostrophe or hyphen; a period only before a space or at the end. The separator is mandatory in the loop: an optional one lets runs of letters split
// many ways, and a failing name backtracks exponentially
const namePattern = /^[\p{L}\p{M}]+(?:[ '’\-][\p{L}\p{M}]+|\.(?= |$))*$/u;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// A phone is typed in many ways: a leading +, then digits with spaces, dashes, dots or parentheses between them. Nothing else
const phoneShape = /^\+?[\d\s\-().]+$/;
const controlCharacters = /\p{Cc}/gu;

export type Validation =
  | { ok: true; values: WaitlistValues }
  | { ok: false; errors: Partial<Record<WaitlistField, true>>; values: WaitlistValues };

const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
};

// Digits only, with the + kept when the person typed one: +57 310 587 4657 and 3105874657 stay different numbers on purpose, the team reads the
// country code only when it is there
const normalizePhone = (raw: string) => {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  return phoneShape.test(trimmed) ? `${trimmed.startsWith('+') ? '+' : ''}${digits}` : trimmed;
};

const phoneDigits = (phone: string) => phone.replace(/\D/g, '').length;

// The action validates here whatever the form already checked: anyone can post to it directly
export const validateWaitlist = (form: FormData): Validation => {
  const values: WaitlistValues = {
    name: text(form, 'name').trim().replace(/\s+/g, ' ').normalize('NFC'),
    email: text(form, 'email').trim(),
    phone: normalizePhone(text(form, 'phone')),
    entity: text(form, 'entity').replace(controlCharacters, ' ').trim().replace(/\s+/g, ' ').normalize('NFC'),
    contact: form.get('contact') === 'on',
    newsletter: form.get('newsletter') === 'on',
  };
  const errors: Partial<Record<WaitlistField, true>> = {
    ...((values.name.length > maxNameLength || !namePattern.test(values.name)) && { name: true as const }),
    ...((values.email.length > maxEmailLength || !emailPattern.test(values.email)) && { email: true as const }),
    ...((!/^\+?\d+$/.test(values.phone) || phoneDigits(values.phone) < minPhoneDigits || phoneDigits(values.phone) > maxPhoneDigits) && { phone: true as const }),
    ...(values.entity.length > maxEntityLength && { entity: true as const }),
    ...(!values.contact && { contact: true as const }),
  };

  return Object.keys(errors).length === 0 ? { ok: true, values } : { ok: false, errors, values };
};
