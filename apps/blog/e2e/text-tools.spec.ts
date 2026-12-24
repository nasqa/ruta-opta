import { expect, test } from '@playwright/test';
import es from '../messages/es.json';
import { caretAfter, openPost, openProperties, paragraph, savedOutline } from './desk-support';
import { bodyOf } from './support';

// What a writer does to the text: the toolbar, the menus, the keys. What a whole post goes through is in editor.spec.ts
const { tools, blocks } = es.Editor;
const desktop = (project: string) => project === 'editor-desktop';

test.describe('the desktop toolbar', () => {
  test.beforeEach(({}, info) => test.skip(!desktop(info.project.name), 'the phone has its own'));

  test('it says what the text at the caret is, changes it, and keeps the focus in the text', async ({ page, baseURL }, info) => {
    const { title } = await openPost(page, info, baseURL, 'estilos', [paragraph('Primera línea.'), paragraph('Segunda línea.')]);
    const bar = page.getByRole('toolbar', { name: tools.label });
    const style = bar.locator('[data-tool="style"]');
    await caretAfter(page, 'Primera');
    await expect(style).toHaveText(blocks.text);
    await style.click();
    await expect(page.getByRole('menuitemradio', { name: blocks.text })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('menuitemradio', { name: `${blocks.h2} ` }).first().click();
    await expect(style).toHaveText(blocks.h2);
    await expect(bodyOf(page)).toBeFocused();
    await page.keyboard.type(' Y sigue.');

    await caretAfter(page, 'Segunda');
    await expect(style).toHaveText(blocks.text);
    await bar.getByRole('button', { name: tools.bullets, exact: true }).click();
    await expect(bar.getByRole('button', { name: tools.bullets, exact: true })).toHaveAttribute('aria-pressed', 'true');
    // A bulleted list becomes a numbered one whole, and undo takes one step at a time
    await bar.getByRole('button', { name: tools.numbers }).click();
    expect(await savedOutline(page, title)).toEqual(['h2 Primera línea. Y sigue.', 'ol(Segunda línea.)']);
    await bar.getByRole('button', { name: tools.undo }).click();
    expect(await savedOutline(page, title)).toEqual(['h2 Primera línea. Y sigue.', 'ul(Segunda línea.)']);
    await bar.getByRole('button', { name: tools.redo }).click();
    await expect(style).toHaveText(blocks.numbers);
  });

  test('something new goes under the block the caret is in, and never breaks a sentence', async ({ page, baseURL }, info) => {
    const { title } = await openPost(page, info, baseURL, 'anadir', [paragraph('Antes.'), paragraph('Después.')]);
    await bodyOf(page).getByText('Antes.').click({ position: { x: 20, y: 10 } });
    const add = async (name: string) => {
      await page.locator('[data-tool="add"]').click();
      await page.getByRole('menuitem', { name, exact: true }).click();
    };
    await add(blocks.quote);
    await page.keyboard.type('Una cita');
    await add(blocks.divider);
    expect(await savedOutline(page, title)).toEqual(['Antes.', 'quote(Una cita)', 'horizontalRule', 'Después.']);
  });

  test('one tab stop, the arrows inside, and one row at every width with nothing out of reach', async ({ page, baseURL }, info) => {
    await openPost(page, info, baseURL, 'anchos');
    await caretAfter(page, 'Un texto');
    await page.keyboard.press('Alt+F10');
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-tool'));
    expect(await focused()).toBe('undo');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe('style');
    await page.keyboard.press('End');
    expect(await focused()).toBe('add');
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe('undo');
    const bar = page.getByRole('toolbar', { name: tools.label });
    expect(await bar.locator('[data-tool][tabindex="0"]').count()).toBe(1);

    const all = ['undo', 'redo', 'bold', 'italic', 'link', 'bullets', 'numbers', 'outdent', 'indent', 'photo', 'clear'] as const;
    for (const [width, withPanel] of [[1440, true], [1280, true], [1024, true], [1024, false], [800, false]] as const) {
      await page.setViewportSize({ width, height: 800 });
      const properties = page.getByRole('button', { name: es.Editor.actions.properties });
      // Under 62em the panel goes over the text and its button into the bar's menu
      if (width > 992 && (await properties.getAttribute('aria-expanded')) !== String(withPanel)) await properties.click();
      await expect.poll(() => bar.evaluate((element) => element.scrollWidth <= element.clientWidth), { message: `${width} fits` }).toBe(true);
      const shown = await bar.locator('[data-tool]').evaluateAll((each) => each.map((element) => element.getAttribute('data-tool')));
      const rest = all.filter((id) => !shown.includes(id));
      if (rest.length === 0) continue;
      await bar.locator('[data-tool="more"]').click();
      for (const id of rest) await expect(page.getByRole('menuitem', { name: tools[id] }).first(), `${id} at ${width}`).toBeVisible();
      await page.keyboard.press('Escape');
    }
  });

  test('clear formatting leaves plain text, and keeps where the links lead', async ({ page, baseURL }, info) => {
    const link = { type: 'link', attrs: { href: 'https://example.org' } };
    const { title } = await openPost(page, info, baseURL, 'limpiar', [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Uno ', marks: [{ type: 'bold' }] }, { type: 'text', text: 'dos', marks: [link, { type: 'italic' }] }] }]);
    await caretAfter(page, 'Uno');
    await page.getByRole('toolbar', { name: tools.label }).getByRole('button', { name: tools.clear }).click();
    expect(await savedOutline(page, title)).toEqual(['Uno <link>dos</link>']);
  });
});

test('closing a panel gives the focus back to the text and leaves it there', async ({ page, baseURL }, info) => {
  await openPost(page, info, baseURL, 'cerrar');
  await caretAfter(page, 'Un texto');
  await openProperties(page);
  await page.getByRole('button', { name: es.Common.close }).click();
  await expect(bodyOf(page)).toBeFocused();
  await page.waitForTimeout(400);
  await expect(bodyOf(page)).toBeFocused();
});
