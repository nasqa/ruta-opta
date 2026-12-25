import type { Page } from '@playwright/test';
import { createTranslator } from 'next-intl';
import es from '../messages/es.json';
import { expect } from './support';

// The switch as a person uses it: one button, and each press is the next state
export const themes = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof themes)[number];
export const words = createTranslator({ locale: 'es', messages: es, namespace: 'SiteShell.theme' });
export const themeButton = (page: Page) => page.getByRole('button', { name: /^Tema:/ }).filter({ visible: true });
// What floats under it. It is for the eye only, so it has no role to find it by
export const themeLabel = (page: Page) => page.locator('[popover]').filter({ visible: true });
export const choiceOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.themeChoice as Theme);
export const schemeOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

// A press does nothing until React has taken the button
export const awake = (page: Page) => expect.poll(() => themeButton(page).evaluate((button) => Object.keys(button).some((name) => name.startsWith('__reactProps')))).toBe(true);

// No state is further than two presses
export const chooseTheme = async (page: Page, wanted: Theme) => {
  await awake(page);
  for (let presses = 0; (await choiceOf(page)) !== wanted; presses += 1) {
    expect(presses, `${wanted} is within two presses`).toBeLessThan(2);
    const before = await choiceOf(page);
    await themeButton(page).click();
    await expect.poll(() => choiceOf(page)).not.toBe(before);
  }
};
