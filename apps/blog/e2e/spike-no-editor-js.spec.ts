import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, fixtures, onceOnly, test } from './support';

// Spike 3: the reader routes ship no editor. Every script a page loads (files and inline) is read in full and searched for the strings that
// ProseMirror and Tiptap leave in whatever bundles them, and the scripts are listed with their sizes.
onceOnly();

// Literals that survive minification, each present in the editor package's own code (the control below checks that, so a clean page means something)
const markers = [
  { package: 'prosemirror-state', file: 'dist/index.js', text: 'Applying a mismatched transaction' },
  { package: 'prosemirror-model', file: 'dist/index.js', text: 'Invalid content for node' },
  { package: 'prosemirror-view', file: 'dist/index.js', text: 'ProseMirror-selectednode' },
  { package: 'prosemirror-transform', file: 'dist/index.js', text: 'Structure replace would overwrite content' },
  { package: '@tiptap/core', file: 'dist/index.js', text: 'tiptap' },
];

test('the markers are in the editor packages, so finding none in a page means the page has no editor', () => {
  for (const { package: name, file, text } of markers) {
    expect(readFileSync(resolve(process.cwd(), '../../node_modules', name, file), 'utf8').toLowerCase(), name).toContain(text.toLowerCase());
  }
});

const routes = [
  { name: 'post with a cover', path: `/es/blog/${fixtures.posts.cover}` },
  { name: 'post with every node', path: `/es/blog/${fixtures.posts.rich}` },
  { name: 'index', path: '/es/blog' },
  { name: 'author', path: `/es/blog/@${fixtures.authors.lena}` },
  { name: 'topic', path: `/es/blog/tema/${fixtures.topics.learning}` },
  { name: 'territory', path: `/es/blog/territorio/${fixtures.territories.quindio}` },
];

for (const { name, path } of routes) {
  test(`${name} (${path}) loads no editor code`, async ({ page }, testInfo) => {
    const files: { url: string; gzip: number; text: string }[] = [];
    page.on('response', async (response) => {
      if (response.request().resourceType() !== 'script') return;
      const body = await response.body().catch(() => Buffer.alloc(0));
      files.push({ url: new URL(response.url()).pathname, gzip: gzipSync(body).length, text: body.toString('utf8') });
    });
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const inline = await page.locator('script:not([src])').allTextContents();

    const everything = [...files.map(({ url, text }) => ({ where: url, text })), ...inline.map((text, index) => ({ where: `inline #${index}`, text }))];
    const hits = everything.flatMap(({ where, text }) => [/prosemirror/i, /tiptap/i, ...markers.map(({ text: marker }) => new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))].filter((pattern) => pattern.test(text)).map((pattern) => `${where}: ${pattern}`));
    expect(hits).toEqual([]);

    const total = files.reduce((sum, { gzip }) => sum + gzip, 0);
    const table = files.map(({ url, gzip }) => `${String(gzip).padStart(7)} B gzip  ${url}`).join('\n');
    const report = `${name}: ${files.length} script files, ${total} B gzip in all, ${inline.length} inline scripts\n${table}`;
    console.log(report);
    await testInfo.attach(`scripts-${name}`, { body: report, contentType: 'text/plain' });
  });
}
