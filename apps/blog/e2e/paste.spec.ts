import { expect, type Page } from '@playwright/test';
import es from '../messages/es.json';
import { test } from './arrived';
import { caretAfter, expectOutline, openPost, paragraph } from './desk-support';
import { bodyOf } from './support';

// What Word, Google Docs and the web leave in the clipboard, written by hand after the markup each of them produces (no real document is in the repository). The result is
// read from the database, so what the server's validator accepts is what is compared. Real clipboards still need a person with a real Word
const paste = async (page: Page, html: string) => {
  await bodyOf(page).click();
  await bodyOf(page).evaluate((element, content) => {
    const clipboard = new DataTransfer();
    clipboard.setData('text/html', content);
    clipboard.setData('text/plain', new DOMParser().parseFromString(content, 'text/html').body.textContent ?? '');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
  }, html);
};

const wordItem = (level: number, marker: string, text: string) =>
  `<p class=MsoListParagraphCxSpMiddle style='margin-left:${36 * level}.0pt;mso-add-space:auto;text-indent:-18.0pt;mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol;mso-fareast-font-family:Symbol'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>${text}<o:p></o:p></p>`;
const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta name=Generator content="Microsoft Word 15"><!--[if gte mso 9]><xml><w:WordDocument><w:View>Normal</w:View></w:WordDocument></xml><![endif]--><style>p.MsoNormal{font-size:11.0pt;color:red}</style></head><body lang=ES style='tab-interval:35.4pt'><!--StartFragment-->
<h1><b><span style='font-size:20.0pt;color:#2F5496'>El camino<o:p></o:p></span></b></h1>
<p class=MsoNormal><span style='font-family:"Calibri",sans-serif;color:red'>Son&nbsp;<b>dos kilómetros</b> hasta la <i>escuela</i><span class=MsoCommentReference><span style='font-size:8.0pt'><a class=msocomanchor id="_anchor_1" href="#_msocom_1" name="_msoanchor_1">[AM1]</a></span></span>, <del cite="mailto:Ana" datetime="2026-11-02T10:00">y muy </del><ins cite="mailto:Ana" datetime="2026-11-02T10:01">y </ins>bonitos.<o:p></o:p></span></p>
<p class=MsoNormal><o:p>&nbsp;</o:p></p>
${wordItem(1, '·', 'Un cuaderno')}
${wordItem(1, '·', 'Una linterna')}
${wordItem(2, 'o', 'Y pilas')}
${wordItem(1, '·', 'Comida')}
<p class=MsoNormal>Los pasos:<o:p></o:p></p>
${wordItem(1, '1.', 'Salir')}
${wordItem(1, '2.', 'Llegar')}
<h4>Un detalle</h4>
<p class=MsoNormal><a href="http://example.org/guia?utm_source=word&amp;parte=2">La guía</a> y <a href="file:///C:/notas.docx">las notas</a>.</p>
<div style='mso-element:comment-list'><hr class=msocomoff align=left size=1><div style='mso-element:comment'><p class=MsoCommentText>Revisar esto</p></div></div>
<!--EndFragment--></body></html>`;

test('from Word: the headings, both kinds of list with their levels, bold, italic and the links; no comment, no struck-out words, no style', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'word', []);
  await paste(page, word);
  await expectOutline(title, [
    'h2 El camino',
    'Son <bold>dos kilómetros</bold> hasta la <italic>escuela</italic>, y bonitos.',
    'ul(Un cuaderno, Una linterna ul(Y pilas), Comida)',
    'Los pasos:',
    'ol(Salir, Llegar)',
    'h3 Un detalle',
    '<link>La guía</link> y las notas.',
  ]);
  await expect(bodyOf(page).getByRole('link', { name: 'La guía' })).toHaveAttribute('href', 'https://example.org/guia?parte=2');
});

const span = (text: string, style = 'font-weight:400;font-style:normal') => `<span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;background-color:transparent;${style};text-decoration:none;vertical-align:baseline;white-space:pre-wrap;">${text}</span>`;
const docs = `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1a2b3c4d-7fff-1234-abcd-0123456789ab"><h2 dir="ltr" style="line-height:1.38;margin-top:18pt;">${span('La mochila', 'font-weight:700')}</h2><p dir="ltr" style="line-height:1.38;">${span('Llevan ')}${span('lo justo', 'font-weight:700')}${span(' y ')}${span('algo más', 'font-weight:400;font-style:italic')}${span('.')}</p><br /><ul style="margin-top:0;padding-inline-start:48px;"><li dir="ltr" style="list-style-type:disc;" aria-level="1"><p dir="ltr" role="presentation">${span('Agua')}</p></li><ul style="margin-top:0;"><li dir="ltr" style="list-style-type:circle;" aria-level="2"><p dir="ltr" role="presentation">${span('Dos botellas')}</p></li></ul><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation">${span('Pan')}</p></li></ul><p dir="ltr">${span('Está en ')}<a href="https://www.google.com/url?q=https://example.org/mapa&amp;sa=D&amp;source=docs" style="text-decoration:none;">${span('el mapa', 'text-decoration:underline')}</a>${span('.')}</p><p dir="ltr"><span><img src="https://lh7-rt.googleusercontent.com/docsz/imagen" width="602" height="401"></span></p></b>`;

test('from Google Docs: nothing turns bold by itself, the levels of a list stay, a link leads where it said, and a lost photo is told', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'docs', []);
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await paste(page, docs);
  await expect(page.getByRole('status').filter({ hasText: 'no se pudo traer' })).toBeVisible();
  await page.getByRole('button', { name: es.Editor.actions.close }).click();
  await expect(page.getByRole('status').filter({ hasText: 'no se pudo traer' })).toHaveCount(0);
  await expectOutline(title, ['h2 La mochila', 'Llevan <bold>lo justo</bold> y <italic>algo más</italic>.', 'ul(Agua ul(Dos botellas), Pan)', 'Está en <link>el mapa</link>.']);
  await expect(bodyOf(page).getByRole('link', { name: 'el mapa' })).toHaveAttribute('href', 'https://example.org/mapa');
  expect(asked.filter((url) => url.includes('googleusercontent'))).toEqual([]);
});

const wordWeb = `<div class="OutlineElement Ltr"><p class="Paragraph"><span class="TextRun" style="font-weight:bold;"><span class="NormalTextRun">Hoy</span></span><span class="EOP">&nbsp;</span></p></div><div class="ListContainerWrapper"><ul class="BulletListStyle1" role="list"><li role="listitem" data-aria-level="1" class="OutlineElement"><p class="Paragraph"><span class="TextRun">Uno</span></p></li></ul></div><div class="ListContainerWrapper"><ul class="BulletListStyle2" role="list"><li role="listitem" data-aria-level="2" class="OutlineElement"><p class="Paragraph"><span class="TextRun">Dentro de uno</span></p></li></ul></div><div class="ListContainerWrapper"><ul class="BulletListStyle1" role="list"><li role="listitem" data-aria-level="1" class="OutlineElement"><p class="Paragraph"><span class="TextRun">Dos</span></p></li></ul></div>`;
const web = `<div style="font-family:Georgia"><h1 class="hero">Titular</h1><script>window.pasted = true</script><div onclick="alert(1)">Primera frase.<br>Con un salto.<br><br>Otro párrafo.<br/></div><blockquote><p>Una cita.</p></blockquote><p><a href="javascript:alert(1)">Un botón</a><span style="display:none">escondido</span></p><img src="https://example.org/pixel.gif" width="1" height="1"><hr></div>`;

test('from Word on the web and from a page: one list and not three, paragraphs where there were two breaks, and nothing that runs', async ({ page, baseURL }, info) => {
  const { title: fromWord } = await openPost(page, info, baseURL, 'word-web', []);
  await paste(page, wordWeb);
  await expectOutline(fromWord, ['<bold>Hoy</bold>', 'ul(Uno ul(Dentro de uno), Dos)']);
  // A post of its own, not this one emptied: on Linux ControlOrMeta+A is Ctrl+A, which goes to the start of the line in the keymap Tiptap gives an iPhone
  const { title } = await openPost(page, info, baseURL, 'web', []);
  await paste(page, web);
  await expectOutline(title, ['h2 Titular', 'Primera frase.hardBreakCon un salto.', 'Otro párrafo.', 'quote(Una cita.)', 'Un botón', 'horizontalRule']);
  expect(await page.evaluate(() => 'pasted' in window)).toBe(false);
  // A dot that counts visits is not a photo somebody misses
  await expect(page.getByRole('status').filter({ hasText: 'no se pudo traer' })).toHaveCount(0);
});

test('copied inside the editor it comes back as it was, and undo takes the whole paste away', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'propio', [{ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Un título' }] }, paragraph('Un texto.')]);
  await bodyOf(page).click();
  const copied = await bodyOf(page).evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    const clipboard = new DataTransfer();
    element.dispatchEvent(new ClipboardEvent('copy', { clipboardData: clipboard, bubbles: true, cancelable: true }));

    return clipboard.getData('text/html');
  });
  expect(copied).toContain('data-pm-slice');
  await caretAfter(page, 'Un texto.');
  await page.keyboard.press('Enter');
  await bodyOf(page).evaluate((element, html) => {
    const clipboard = new DataTransfer();
    clipboard.setData('text/html', html);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
  }, copied);
  await expectOutline(title, ['h3 Un título', 'Un texto.', 'h3 Un título', 'Un texto.']);
  await page.keyboard.press('ControlOrMeta+z');
  await expectOutline(title, ['h3 Un título', 'Un texto.']);
});

// The formats that say something come along; the colour of the page they were copied from does not
test('struck and highlighted words come from Word, from Google Docs and from a page', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'marcas', []);
  await paste(page, "<p class=MsoNormal>Eran <s>tres</s> <span style='background:yellow;mso-highlight:yellow'>cuatro</span> veredas</p>");
  await expectOutline(title, ['Eran <strike>tres</strike> <highlight>cuatro</highlight> veredas']);
  await page.keyboard.press('Enter');
  await paste(
    page,
    '<b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="background-color:transparent;text-decoration:none">Son </span><span style="background-color:transparent;text-decoration:line-through">dos</span><span style="background-color:#ffff00;font-weight:700;"> seis</span></p></b>',
  );
  await expectOutline(title, ['Eran <strike>tres</strike> <highlight>cuatro</highlight> veredas', 'Son <strike>dos</strike><highlight><bold> seis</bold></highlight>']);
  await page.keyboard.press('Enter');
  await paste(page, '<p><span style="background-color:#000;color:#fff">De una página oscura</span> con <mark>algo marcado</mark></p>');
  await expectOutline(title, ['Eran <strike>tres</strike> <highlight>cuatro</highlight> veredas', 'Son <strike>dos</strike><highlight><bold> seis</bold></highlight>', 'De una página oscura con <highlight>algo marcado</highlight>']);
});

test('a checklist comes from Google Docs and from the web with what was done', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'casillas', []);
  const box = '<img src="data:image/png;base64,iVBORw0KGgo=" width="18" height="18" alt="unchecked" role="presentation"/>';
  await paste(
    page,
    `<b style="font-weight:normal;" id="docs-internal-guid-2"><ul style="margin:0"><li dir="ltr" role="checkbox" aria-checked="true" style="list-style-type:none" aria-level="1">${box}<p style="display:inline-block"><span>Botas</span></p></li><li dir="ltr" role="checkbox" aria-checked="false" aria-level="1">${box}<p><span>Agua</span></p></li><ul><li role="checkbox" aria-checked="true" aria-level="2">${box}<p><span>Dos botellas</span></p></li></ul></ul></b>`,
  );
  await expectOutline(title, ['tasks(☑ Botas, ☐ Agua tasks(☑ Dos botellas))']);
  // The boxes were pictures: none of them is a photo that was lost
  await expect(page.getByRole('status').filter({ hasText: 'no se pudo traer' })).toHaveCount(0);
});

test('a checklist of a page', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'casillas-web', []);
  await paste(page, '<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" checked disabled> Uno</li><li class="task-list-item"><input type="checkbox" disabled> Dos</li></ul>');
  await expectOutline(title, ['tasks(☑ Uno, ☐ Dos)']);
});

test('a table comes as a table, and one that only lays a page out comes as its text', async ({ page, baseURL }, info) => {
  const { title } = await openPost(page, info, baseURL, 'tablas', []);
  await paste(
    page,
    "<table class=MsoTableGrid border=1 style='border-collapse:collapse;width:425pt'><tr style='mso-yfti-irow:0'><td width=283 style='width:212.4pt;background:yellow'><h3>Hora</h3></td><td width=283><p class=MsoNormal><b>Lugar</b><o:p></o:p></p></td></tr><tr><td colspan=2><ul><li>Uno<ul><li>Dos</li></ul></li></ul></td></tr><tr><td><p class=MsoNormal><o:p>&nbsp;</o:p></p></td><td><p>Fin</p></td></tr></table>",
  );
  await expectOutline(title, ['table(Hora | <bold>Lugar</bold>, Uno¶Dos,  | Fin)']);
  const { title: other } = await openPost(page, info, baseURL, 'maqueta', []);
  await paste(page, '<table role="presentation"><tr><td><table><tr><td><p>Hola a todas</p></td></tr><tr><td>Nos vemos el lunes</td></tr></table></td></tr></table>');
  await expectOutline(other, ['Hola a todas', 'Nos vemos el lunes']);
});
