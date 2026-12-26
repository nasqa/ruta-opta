import type { Page } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';
import { expect } from './support';

type Copy = { [key: string]: string | Copy };
const copyOf = (messages: Copy): string[] => Object.values(messages).flatMap((value) => (typeof value === 'string' ? [value] : copyOf(value)));
// What a message leaves on the page whatever fills it: the words between its placeholders and its tags
const piecesOf = (message: string) =>
  message
    .split(/<\/?\w+>|\{\w+(?:, (?:number|date))?\}|\{\w+, (?:plural|select),|(?:=?\w+) \{|[{}#]/)
    .map((piece) => piece.replace(/^[\s·:.,…]+|[\s·:.,…]+$/g, ''))
    .filter((piece) => /\p{L}{2}/u.test(piece));
const asWords = (piece: string) => new RegExp(`(?<![\\p{L}\\p{N}])${piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u');
const english = copyOf(en).join('\n');
// Every piece of Spanish copy that is not in the English copy too ("Editor", "Ruta Opta")
const spanish = [...new Set(copyOf(es).flatMap(piecesOf))].map((piece) => ({ piece, seen: asWords(piece) })).filter(({ seen }) => !seen.test(english));

// What is in Spanish on an English page and is not marked as Spanish: words, names for a screen reader, the title and the description; and the links to a Spanish page
// other than a post and the switch
export const leaksOf = async (page: Page) => {
  const { texts, links } = await page.evaluate(() => {
    const isEnglish = (element: Element | null) => element?.closest('[lang]')?.getAttribute('lang') === 'en';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const said: string[] = [document.title, document.querySelector('meta[name="description"]')?.getAttribute('content') ?? ''];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (parent && !parent.closest('script, style, noscript, template') && isEnglish(parent)) said.push(node.textContent ?? '');
    }
    for (const each of document.querySelectorAll('body *')) {
      if (isEnglish(each)) said.push(...['aria-label', 'title', 'placeholder', 'data-placeholder', 'alt', 'aria-description', 'aria-roledescription'].map((name) => each.getAttribute(name) ?? ''));
    }

    return {
      texts: [...new Set(said.map((text) => text.trim()).filter(Boolean))],
      links: [...document.querySelectorAll('a[href]')].map((link) => ({ path: new URL((link as HTMLAnchorElement).href).pathname, here: new URL((link as HTMLAnchorElement).href).origin === location.origin, language: link.getAttribute('hreflang') })),
    };
  });
  const isPost = (path: string) => /^\/es\/blog\/[a-z0-9-]+$/.test(path) && !['entrar', 'cuenta', 'escritorio'].some((page) => path.endsWith(`/${page}`));

  return {
    words: texts.flatMap((text) => spanish.filter(({ seen }) => seen.test(text)).map(({ piece }) => `"${piece}" in "${text.slice(0, 80)}"`)),
    links: links.filter(({ here, path, language }) => here && /^\/es(\/|$)/.test(path) && language !== 'es' && !isPost(path)).map(({ path }) => path),
  };
};

export const expectEnglish = async (page: Page, where: string) => {
  await expect(page.locator('html'), where).toHaveAttribute('lang', 'en');
  expect(await leaksOf(page), where).toEqual({ words: [], links: [] });
};
