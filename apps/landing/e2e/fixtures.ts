// The token key the e2e server runs with (playwright.config.ts), so tests can seal their own confirmation links
export const testTokenKey = Buffer.alloc(32, 7).toString('base64');

import type { Locator, Page } from '@playwright/test';
import { goalOf } from '../src/modules/analytics/plausible';

type FormMessages = { name: { label: string }; email: { label: string }; phone: { label: string }; entity: { label: string }; contact: { label: string }; consent: { label: string } };
type Details = { name?: string; email?: string; phone?: string; entity?: string; newsletter?: boolean };

// Fills the one form the way a person would and ticks the contact authorization; the news box only when asked. Nothing is submitted
export const fillContactForm = async (page: Page, Waitlist: FormMessages, { name = 'Ana', email = 'ana@example.com', phone = '+57 300 123 4567', entity = '', newsletter = false }: Details = {}) => {
  await page.getByLabel(Waitlist.name.label).fill(name);
  await page.getByLabel(Waitlist.email.label, { exact: true }).fill(email);
  await page.getByLabel(Waitlist.phone.label).fill(phone);
  if (entity) await page.getByLabel(Waitlist.entity.label).fill(entity);
  await page.getByRole('checkbox', { name: Waitlist.contact.label, exact: true }).check();
  if (newsletter) await page.getByRole('checkbox', { name: Waitlist.consent.label, exact: true }).check();
};

// The goal an element's tag names, read as the vendor's script reads it
export const goalOfElement = async (element: Locator) => goalOf({ class: (await element.getAttribute('class')) ?? '' });
