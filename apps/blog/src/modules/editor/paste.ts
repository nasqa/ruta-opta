import { linkAddress } from './link-address';

// Text copied from a document or a web page, made ready for the editor's own schema, which keeps the paragraphs, headings, lists, quotes, links, bold and italic and
// drops the rest by itself. What is done here is what a schema cannot know: that Word writes its lists as paragraphs with a bullet typed in, that a reviewer's
// comment is not the text, that a deleted word still travels in the clipboard. It only reads the HTML it is given: nothing in it is run or fetched, because a
// document made by DOMParser has no browsing context. The server validates the result again, like any other body

type Item = { element: Element; level: number; ordered: boolean };

const all = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)];
const styleOf = (element: Element) => element.getAttribute('style') ?? '';
const unwrap = (element: Element) => element.replaceWith(...element.childNodes);
const rename = (element: Element, tag: string) => {
  const renamed = element.ownerDocument.createElement(tag);
  renamed.append(...element.childNodes);
  element.replaceWith(renamed);

  return renamed;
};

const wordList = /mso-list:\s*l\d+\s+level(\d+)/i;
// "1.", "a)", "iv." are counted; "·", "§" and Word's lone "o" are not
const counted = /^\s*\(?[\da-z]{1,5}[.)]/i;

const asWordItem = (element: Element): Item | null => {
  const level = wordList.exec(styleOf(element))?.[1];
  if (!level || element.matches('li')) return null;
  const markers = all(element, '[style*="mso-list" i]').filter((each) => /mso-list:\s*ignore/i.test(styleOf(each)));
  const ordered = counted.test(markers[0]?.textContent ?? '');
  markers.forEach((each) => each.remove());

  return { element, level: Number(level), ordered };
};
// Word on the web wraps every item in a list and a box of its own, and says the level in an attribute
const asWebItem = (element: Element): Item | null => {
  const item = element.matches('.ListContainerWrapper') ? element.querySelector('li') : null;

  return item && { element: item, level: Number(item.getAttribute('data-aria-level') ?? item.getAttribute('aria-level') ?? 1), ordered: item.parentElement?.tagName === 'OL' };
};

const nested = (items: Item[], document: Document): Element => {
  const top = Math.min(...items.map(({ level }) => level));
  const list = document.createElement(items.find(({ level }) => level === top)?.ordered ? 'ol' : 'ul');
  let deeper: Item[] = [];
  const close = () => {
    if (deeper.length > 0) (list.lastElementChild ?? list.appendChild(document.createElement('li'))).append(nested(deeper, document));
    deeper = [];
  };
  for (const item of items) {
    if (item.level > top) {
      deeper.push(item);
      continue;
    }
    close();
    const entry = document.createElement('li');
    entry.append(...item.element.childNodes);
    list.append(entry);
  }
  close();

  return list;
};

// Neighbours that are items of a list become one list, with the levels inside one another
const rebuildLists = (body: Element, asItem: (element: Element) => Item | null) => {
  const taken = new Set<Element>();
  for (const first of all(body, '[style*="mso-list" i], .ListContainerWrapper')) {
    if (taken.has(first)) continue;
    const run: { box: Element; item: Item }[] = [];
    for (let box: Element | null = first; box; box = box.nextElementSibling) {
      const item: Item | null = asItem(box);
      if (!item) break;
      run.push({ box, item });
      taken.add(box);
    }
    if (run.length === 0) continue;
    const place = document.createComment('');
    first.before(place);
    const list = nested(
      run.map(({ item }) => item),
      body.ownerDocument,
    );
    run.forEach(({ box }) => box.remove());
    place.replaceWith(list);
  }
};

// The checklists of Google Docs, and the ones of the web, whose items have a box: each as the item of ours that is done or not. The box is a picture in Google Docs
const boxes = ':scope > input[type="checkbox"], :scope > p > input[type="checkbox"], :scope > label > input[type="checkbox"]';
const rebuildTasks = (body: Element) => {
  const items = all(body, 'li').flatMap((item) => {
    const box = item.querySelector(boxes);
    const done = item.matches('[role="checkbox"]') ? item.getAttribute('aria-checked') === 'true' : box?.hasAttribute('checked');

    return done === undefined ? [] : [{ item, box, done }];
  });
  items.forEach(({ item, box, done }) => {
    box?.remove();
    all(item, ':scope > img').forEach((image) => image.remove());
    const content = body.ownerDocument.createElement('div');
    content.append(...item.childNodes);
    item.append(content);
    item.setAttribute('data-type', 'taskItem');
    item.setAttribute('data-checked', String(done));
  });
  new Set(items.map(({ item }) => item.parentElement)).forEach((parent) => {
    if (!parent?.matches('ul, ol')) return;
    const list = parent.tagName === 'UL' ? parent : rename(parent, 'ul');
    list.setAttribute('data-type', 'taskList');
    // Google Docs writes a level inside the list and not inside the item it belongs to
    all(list, ':scope > ul, :scope > ol').forEach((inner) => inner.previousElementSibling?.querySelector(':scope > div')?.append(inner));
  });
};

// A table with one column, or with another inside, is how a page or a mail is laid out and not data: what it holds is text. In a real one a cell keeps its words, in
// paragraphs, because that is all a cell of ours holds
const cellsOf = (table: Element) => all(table, 'td, th').filter((each) => each.closest('table') === table);
const rebuildTables = (body: Element) =>
  all(body, 'table').forEach((table) => {
    const cells = cellsOf(table);
    const layout = table.querySelector('table') !== null || table.matches('[role="presentation"]') || !all(table, 'tr').some((row) => row.children.length > 1);
    if (layout) return table.replaceWith(...cells.flatMap((each) => {
      const box = body.ownerDocument.createElement('div');
      box.append(...each.childNodes);

      return box.querySelector(blocks) ? [...box.childNodes] : [rename(box, 'p')];
    }));
    all(table, 'caption').forEach((caption) => table.before(rename(caption, 'p')));
    cells.forEach((each) => {
      // From the inside out: an item that holds others is their paragraphs and its own words
      all(each, 'h1, h2, h3, h4, h5, h6, li').reverse().forEach((element) => (element.querySelector('p') ? unwrap(element) : rename(element, 'p')));
      all(each, 'ul, ol, blockquote, hr').forEach(unwrap);
    });
  });

const highlighted = (style: string, fromDocs: boolean) =>
  /mso-highlight:\s*(?!none)\w/i.test(style) || (fromDocs && /background-color:\s*(?!transparent|inherit|rgba\(0, ?0, ?0, ?0\)|#fff(?:fff)?\b|white)[^;]/i.test(style));

const trackers = /^(utm_.+|fbclid|gclid|dclid|msclkid|mc_[ce]id|igsh|igshid)$/i;
// Where a link really leads: out of Google's redirect, and without what follows a person from one site to the next
const cleanAddress = (href: string) => {
  const address = linkAddress(href);
  if (!address?.startsWith('https:')) return address;
  const url = new URL(address);
  const target = /(^|\.)google\.[a-z.]+$/.test(url.hostname) && url.pathname === '/url' ? (url.searchParams.get('q') ?? url.searchParams.get('url')) : null;
  if (target) return linkAddress(target);
  const followed = [...url.searchParams.keys()].filter((key) => trackers.test(key));
  followed.forEach((key) => url.searchParams.delete(key));

  return followed.length > 0 ? url.href : address;
};

const blocks = 'p, div, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, hr, img';
// Two line breaks in a row are how a mail or a web page writes a new paragraph
const splitAtBreaks = (paragraph: Element) => {
  if (paragraph.querySelector(blocks)) return;
  const parts: Node[][] = [[]];
  const nodes = [...paragraph.childNodes].filter((node) => node.nodeType !== Node.TEXT_NODE || node.textContent?.trim() || !(node.previousSibling?.nodeName === 'BR' || node.nextSibling?.nodeName === 'BR'));
  nodes.forEach((node, index) => {
    const isBreak = node.nodeName === 'BR';
    if (isBreak && (nodes[index + 1]?.nodeName === 'BR' || nodes[index - 1]?.nodeName === 'BR')) {
      if (parts.at(-1)?.length) parts.push([]);
    } else parts.at(-1)?.push(node);
  });
  if (parts.length < 2) return;
  const made = parts
    .filter((part) => part.length > 0)
    .map((part) => {
      const each = paragraph.ownerDocument.createElement('p');
      each.append(...part);

      return each;
    });
  paragraph.replaceWith(...made);
};

// `isOwn` knows the pictures of this post. One of anywhere else cannot come with its text (nothing is fetched from another site), and how many were left out is
// answered, because the writer has to know
export const cleanPaste = (html: string, isOwn: (image: Element) => boolean): { html: string; lostPhotos: number } => {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  rebuildTasks(body);
  const foreign = all(body, 'img').filter((image) => !isOwn(image));
  // A dot that counts visits is not a photo
  const lostPhotos = foreign.filter((image) => !['width', 'height'].some((side) => Number(image.getAttribute(side) ?? 100) <= 2)).length;
  foreign.forEach((image) => image.remove());
  // Copied inside the editor: it is already what it should be
  if (body.querySelector('[data-pm-slice]')) return { html: body.innerHTML, lostPhotos };

  const walker = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((comment) => comment.parentNode?.removeChild(comment));

  all(body, 'style, script, title, meta, link, xml, template, noscript, [hidden]').forEach((element) => element.remove());
  all(body, '[style]').forEach((element) => /display:\s*none|mso-hide:\s*all|mso-element:\s*comment/i.test(styleOf(element)) && element.remove());
  // A reviewer's comments and the words a reviewer took out, in Word and in Google Docs
  all(body, '[class*="MsoComment" i], .msocomanchor, .msocomtxt, .msocomoff, [style*="mso-comment" i], del[cite], del[datetime], del.msoDel, span.msoDel, sup:has(> a[href^="#cmnt"]), a[href^="#cmnt"]').forEach((element) => element.remove());

  // Highlighted in Word or in Google Docs, whatever the colour. A background from anywhere else is the look of its page
  const fromDocs = body.querySelector('b[id^="docs-internal-guid"]') !== null;
  all(body, 'span[style]').forEach((span) => {
    if (!highlighted(styleOf(span), fromDocs)) return;
    const mark = body.ownerDocument.createElement('mark');
    mark.append(...span.childNodes);
    span.append(mark);
  });
  all(body, 'b[id^="docs-internal-guid"], ins').forEach(unwrap);
  rebuildLists(body, asWordItem);
  rebuildLists(body, asWebItem);

  rebuildTables(body);

  // The title of the post is the only first level; the text has two
  all(body, 'h1').forEach((heading) => rename(heading, 'h2'));
  all(body, 'h4, h5, h6').forEach((heading) => rename(heading, 'h3'));
  // A heading is already bold
  all(body, 'h2, h3').forEach((heading) => {
    all(heading, 'b, strong').forEach(unwrap);
    [heading, ...all(heading, '[style]')].forEach((element) => element.setAttribute('style', styleOf(element).replace(/font-weight:[^;]*;?/gi, '')));
  });

  all(body, 'a').forEach((link) => {
    const address = cleanAddress(link.getAttribute('href') ?? '');
    if (address && !link.getAttribute('href')?.startsWith('#')) link.setAttribute('href', address);
    else unwrap(link);
  });

  all(body, 'br').forEach((each) => {
    const near = [each.previousElementSibling, each.nextElementSibling];
    if (each.parentElement === body && near.some((sibling) => sibling?.matches(blocks))) each.remove();
  });
  all(body, 'p, div').forEach(splitAtBreaks);
  const texts = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) texts.currentNode.textContent = (texts.currentNode.textContent ?? '').replace(/[ \u00a0]+/g, ' ');
  // The empty lines that make room between paragraphs elsewhere: here the design makes it
  all(body, 'p, h2, h3, li').forEach((element) => !element.textContent?.trim() && !element.querySelector('img, hr, br + br') && element.remove());

  return { html: body.innerHTML, lostPhotos };
};
