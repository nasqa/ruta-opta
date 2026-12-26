import { expect } from '@playwright/test';
import { insertable } from '../src/modules/editor/blocks';
import { type ShortcutId, shortcuts } from '../src/modules/editor/shortcuts';
import es from '../messages/es.json';
import { test } from './arrived';
import { blockLabel, addFromSheet, caretAfter, describe, expectOutline, fromMore, openPost, openProperties, paragraph } from './desk-support';
import { bodyOf, dropFile, photo, serveMedia } from './support';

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
    await expectOutline(title, ['h2 Primera línea. Y sigue.', 'ol(Segunda línea.)']);
    await bar.getByRole('button', { name: tools.undo }).click();
    await expectOutline(title, ['h2 Primera línea. Y sigue.', 'ul(Segunda línea.)']);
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
    await expectOutline(title, ['Antes.', 'quote(Una cita)', 'horizontalRule', 'Después.']);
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

    const all = ['undo', 'redo', 'bold', 'italic', 'strike', 'highlight', 'link', 'bullets', 'numbers', 'tasks', 'outdent', 'indent', 'photo', 'clear'] as const;
    for (const [width, withPanel] of [[1440, true], [1280, true], [1024, true], [1024, false], [800, false]] as const) {
      await page.setViewportSize({ width, height: 800 });
      const properties = page.getByRole('button', { name: es.Editor.actions.properties });
      // Under 62em the panel goes over the text and its button into the bar's menu
      if (width > 992 && (await properties.getAttribute('aria-expanded')) !== String(withPanel)) await properties.click();
      await expect.poll(() => bar.evaluate((element) => element.scrollWidth <= element.clientWidth), { message: `${width} fits` }).toBe(true);
      // The bar follows its own width a moment after it changes: two readings apart that agree
      let shown: (string | null)[] = [];
      await expect(async () => {
        const read = () => bar.locator('[data-tool]').evaluateAll((each) => each.map((element) => element.getAttribute('data-tool')));
        shown = await read();
        await page.waitForTimeout(250);
        expect(await read()).toEqual(shown);
      }).toPass();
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
    await expectOutline(title, ['Uno <link>dos</link>']);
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

const item = (text: string) => ({ type: 'listItem', content: [paragraph(text)] });

test.describe('blocks', () => {
  test('dragged by the handle, a paragraph lands where it is let go and an item changes its place in the list; one undo puts it back', async ({ page, baseURL }, info) => {
    test.skip(!desktop(info.project.name), 'a mouse');
    const { title } = await openPost(page, info, baseURL, 'arrastrar', [paragraph('Uno'), paragraph('Dos'), { type: 'bulletList', content: [item('a'), item('b'), item('c')] }, paragraph('Tres')]);
    const grip = page.getByRole('button', { name: es.Editor.block.menu });
    const dragTo = async (from: string, to: string) => {
      await bodyOf(page).getByText(from, { exact: true }).hover();
      const box = await bodyOf(page).getByText(to, { exact: true }).boundingBox();
      await grip.hover();
      await page.mouse.down();
      await page.mouse.move((box?.x ?? 0) + 5, (box?.y ?? 0) + (box?.height ?? 0) - 2, { steps: 8 });
      await page.mouse.up();
    };
    await dragTo('Uno', 'Tres');
    await expectOutline(title, ['Dos', 'ul(a, b, c)', 'Tres', 'Uno']);
    await dragTo('a', 'c');
    await expectOutline(title, ['Dos', 'ul(b, c, a)', 'Tres', 'Uno']);
    await page.keyboard.press('ControlOrMeta+z');
    await expectOutline(title, ['Dos', 'ul(a, b, c)', 'Tres', 'Uno']);
  });

  test('with the keyboard alone: up, down, a copy, and the menu of the block, with what happened said aloud', async ({ page, baseURL }, info) => {
    test.skip(!desktop(info.project.name), 'a keyboard');
    const { title } = await openPost(page, info, baseURL, 'mover', [paragraph('Uno'), paragraph('Dos'), paragraph('Tres')]);
    await caretAfter(page, 'Tres');
    await page.keyboard.press('Alt+ArrowUp');
    await expect(page.getByText('Subido. Posición 2 de')).toBeAttached();
    await page.keyboard.press('ControlOrMeta+d');
    await page.keyboard.type('!');
    await expectOutline(title, ['Uno', 'Tres', 'Tres!', 'Dos']);
    await page.keyboard.press('Alt+Enter');
    // The keys are the menu's once the focus has left the text
    await expect(bodyOf(page)).not.toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: blockLabel('moveUp', 'paragraph') })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(bodyOf(page)).toBeFocused();
    await page.keyboard.press('Alt+Enter');
    await page.getByRole('menuitem', { name: es.Editor.blocks.quote }).click();
    await expect(bodyOf(page)).toBeFocused();
    await expectOutline(title, ['Uno', 'Tres', 'quote(Tres!)', 'Dos']);
    await page.keyboard.press('Alt+Enter');
    await page.getByRole('menuitem', { name: blockLabel('delete', 'blockquote') }).click();
    await expectOutline(title, ['Uno', 'Tres', 'Dos']);
  });

  test('"/" in the middle of the writing: the list says what each is for, Escape leaves the text alone, and the choice goes under the sentence', async ({ page, baseURL }, info) => {
    test.skip(!desktop(info.project.name), 'the phone has its sheet');
    const { title } = await openPost(page, info, baseURL, 'barra', [paragraph('Una frase')]);
    await caretAfter(page, 'Una frase');
    await page.keyboard.type(' y/o');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await page.keyboard.type(' /');
    const list = page.getByRole('listbox', { name: es.Editor.insert.label });
    await expect(list.getByRole('option')).toHaveCount(insertable.length);
    await expect(list.getByRole('option', { name: es.Editor.blocks.photo })).toHaveAccessibleDescription(es.Editor.blockHints.photo);
    // Under the words being written, with the page where it was, and the last one within the list
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.keyboard.press('ArrowUp');
    await expect(list.getByRole('option').last()).toHaveAttribute('aria-selected', 'true');
    await expect(list.getByRole('option').last()).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await page.keyboard.type('su');
    await expect(list).toHaveCount(0);
    for (let letter = 0; letter < 3; letter++) await page.keyboard.press('Backspace');
    await page.keyboard.type('/encab');
    await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Una parte');
    await expectOutline(title, ['Una frase y/o ', 'h2 Una parte']);
  });

  test('on a phone, the text sheet moves, copies and deletes the block', async ({ page, baseURL }, info) => {
    test.skip(desktop(info.project.name), 'the phone');
    const { title } = await openPost(page, info, baseURL, 'hoja', [paragraph('Uno'), paragraph('Dos')]);
    const choose = async (name: string) => {
      await page.locator('[data-tool="style"]').click();
      await page.getByRole('dialog', { name: es.Editor.tools.styleTitle }).getByRole('button', { name, exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(bodyOf(page)).toBeFocused();
    };
    await caretAfter(page, 'Dos');
    await choose(blockLabel('moveUp', 'paragraph'));
    await choose(es.Editor.blocks.h2);
    await choose(blockLabel('duplicate', 'heading'));
    await expectOutline(title, ['h2 Dos', 'h2 Dos', 'Uno']);
    await choose(blockLabel('delete', 'heading'));
    // Typed at the edge of the screen, the "/" list is whole on it
    await caretAfter(page, 'Uno');
    await page.keyboard.type(' y otro texto más largo /');
    await expect(page.getByRole('listbox', { name: es.Editor.insert.label })).toBeInViewport({ ratio: 1 });
    for (let letter = 0; letter < ' y otro texto más largo /'.length; letter++) await page.keyboard.press('Backspace');
    await addFromSheet(page, es.Editor.blocks.bullets);
    await page.keyboard.type('Un punto');
    await expectOutline(title, ['h2 Dos', 'Uno', 'ul(Un punto)']);
  });
});

test('every key on the list of shortcuts does what the list says', async ({ page, baseURL }, info) => {
  test.skip(!desktop(info.project.name), 'a keyboard');
  // Each step waits for its own save
  test.slow();
  const { title } = await openPost(page, info, baseURL, 'atajos', [paragraph('Uno'), paragraph('Dos')]);
  const press = async (id: ShortcutId) =>
    page.keyboard.press(
      shortcuts[id]
        .split('-')
        .map((key) => (key === 'Mod' ? 'ControlOrMeta' : /^\d$/.test(key) ? `Digit${key}` : /^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : key))
        .join('+'),
    );
  await caretAfter(page, 'Dos');
  const kinds = { h2: 'h2 Dos', h3: 'h3 Dos', text: 'Dos', quote: 'quote(Dos)', bullets: 'ul(Dos)', tasks: 'tasks(☐ Dos)', numbers: 'ol(Dos)' };
  // Each takes the place of the one before, and none ends up inside another
  const done = new Set<string>();
  for (const [id, block] of Object.entries(kinds) as [ShortcutId, string][]) {
    await press(id);
    done.add(id);
    await expectOutline(title, ['Uno', block]);
  }
  await page.keyboard.press('Enter');
  await page.keyboard.type('Tres');
  const steps: [ShortcutId, string[]][] = [
    ['indent', ['Uno', 'ol(Dos ol(Tres))']],
    ['outdent', ['Uno', 'ol(Dos, Tres)']],
    ['moveUp', ['Uno', 'ol(Tres, Dos)']],
    ['moveDown', ['Uno', 'ol(Dos, Tres)']],
    ['duplicate', ['Uno', 'ol(Dos, Tres, Tres)']],
    ['undo', ['Uno', 'ol(Dos, Tres)']],
    ['redo', ['Uno', 'ol(Dos, Tres, Tres)']],
  ];
  for (const [id, wanted] of steps) {
    await press(id);
    done.add(id);
    await expectOutline(title, wanted);
  }
  await bodyOf(page).getByText('Uno').dblclick();
  await press('bold');
  await press('italic');
  await press('strike');
  await expectOutline(title, ['<strike><italic><bold>Uno</bold></italic></strike>', 'ol(Dos, Tres, Tres)']);
  await press('clear');
  await expectOutline(title, ['Uno', 'ol(Dos, Tres, Tres)']);
  for (const [id, opened] of [
    ['link', page.getByRole('dialog', { name: es.Editor.link.title })],
    ['block', page.getByRole('menu')],
    ['help', page.getByRole('dialog', { name: es.Editor.shortcuts.title })],
    ['find', page.getByRole('search', { name: es.Editor.find.title })],
  ] as const) {
    await press(id);
    done.add(id);
    await expect(opened, id).toBeVisible();
    await expect(bodyOf(page)).not.toBeFocused();
    // Words, and never the key of a message or a value that was not given
    await expect(opened, id).not.toContainText(/Editor\.|[{}]/);
    await page.keyboard.press('Escape');
    await expect(opened, id).toHaveCount(0);
    await expect(bodyOf(page), id).toBeFocused();
  }
  await press('toolbar');
  await expect(page.locator('[data-tool]:focus')).toHaveCount(1);
  for (const id of ['bold', 'italic', 'strike', 'clear', 'toolbar']) done.add(id);
  expect([...done].sort()).toEqual(Object.keys(shortcuts).sort());
});

test('how long the text is, and how much of it is selected, is in reach at every width', async ({ page, baseURL }, info) => {
  await openPost(page, info, baseURL, 'contar', [paragraph(Array.from({ length: 300 }, () => 'palabra').join(' ')), paragraph('Dos más')]);
  const count = page.getByTestId('count');
  if (!desktop(info.project.name)) await page.getByRole('button', { name: es.Editor.actions.more }).click();
  await expect(count).toHaveText('302 palabras · 2 min');
  if (!desktop(info.project.name)) return;
  await bodyOf(page).getByText('Dos más').click({ clickCount: 3 });
  await expect(count).toHaveText('2 de 302 palabras');
});

test('find and replace: it counts, goes round, changes one or all, and one undo brings all of it back', async ({ page, baseURL }, info) => {
  const link = { type: 'text', text: 'camino', marks: [{ type: 'link', attrs: { href: 'https://example.org' } }] };
  const { title } = await openPost(page, info, baseURL, 'buscar', [paragraph('El camino largo'), { type: 'paragraph', content: [{ type: 'text', text: 'Otro ' }, link] }, paragraph('Caminos')]);
  await fromMore(page, es.Editor.find.title);
  const bar = page.getByRole('search', { name: es.Editor.find.title });
  const field = bar.getByRole('textbox', { name: es.Editor.find.find });
  const count = bar.getByRole('status');
  // Longer than Mantine takes to hand the focus back to what opened the menu
  await page.waitForTimeout(100);
  await expect(field).toBeFocused();
  await page.keyboard.type('camino');
  await expect(count).toHaveText('1 de 3');
  await page.keyboard.press('Shift+Enter');
  await expect(count).toHaveText('3 de 3');
  await page.keyboard.press('Enter');
  await expect(count).toHaveText('1 de 3');
  await expect(field).toBeFocused();
  await bar.getByRole('textbox', { name: es.Editor.find.replace }).fill('sendero');
  await bar.getByRole('button', { name: es.Editor.find.change, exact: true }).click();
  await expect(count).toHaveText('1 de 2');
  await bar.getByRole('button', { name: es.Editor.find.changeAllSpoken }).click();
  await expect(count).toHaveText(es.Editor.find.none);
  await expectOutline(title, ['El sendero largo', 'Otro <link>sendero</link>', 'senderos']);
  await field.focus();
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(bodyOf(page)).toBeFocused();
  await page.locator('[data-tool="undo"]').click();
  await expectOutline(title, ['El sendero largo', 'Otro <link>camino</link>', 'Caminos']);
});

test('a photo goes up, is copied and is taken out from its own menu, with no dragging, and undo brings it back', async ({ page, baseURL }, info) => {
  await serveMedia(page.context(), baseURL ?? '');
  const { title } = await openPost(page, info, baseURL, 'foto', [paragraph('Uno'), paragraph('Dos')]);
  await dropFile(bodyOf(page), { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await photo() });
  await expect(page.locator('[data-missing="photo"]')).toBeVisible({ timeout: 30_000 });
  await describe(page, 'photo', 'Un camino');
  await caretAfter(page, 'Uno');
  const outlineNow = () => bodyOf(page).evaluate((text) => [...text.children].map((block) => (block.querySelector('img') ? 'foto' : block.textContent)).filter(Boolean));
  const menu = async (name: string) => {
    if ((await bodyOf(page).getByRole('button', { name: es.Editor.photo.more }).count()) === 0) await bodyOf(page).locator('img').first().click();
    await bodyOf(page).getByRole('button', { name: es.Editor.photo.more }).click();
    await page.getByRole('menuitem', { name }).or(page.getByRole('dialog').getByRole('button', { name })).first().click();
    await expect(page.getByRole('menu').or(page.getByRole('dialog'))).toHaveCount(0);
  };
  const start = await outlineNow();
  const at = start.indexOf('foto');
  await menu(blockLabel(at === 0 ? 'moveDown' : 'moveUp', 'image'));
  await expect.poll(outlineNow).not.toEqual(start);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(outlineNow).toEqual(start);
  await menu(blockLabel('duplicate', 'image'));
  await expect.poll(async () => (await outlineNow()).filter((block) => block === 'foto').length).toBe(2);
  await menu(es.Editor.photo.remove);
  await expectOutline(title, start.map((block) => (block === 'foto' ? 'image' : (block ?? ''))));
});
