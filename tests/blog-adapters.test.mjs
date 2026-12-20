import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const adapters = join(import.meta.dirname, '../apps/blog/src/shared/adapters');

const { createTurnstileCaptcha } = await import(join(adapters, 'captcha-turnstile.ts'));
const { createStandInCaptcha } = await import(join(adapters, 'captcha-stand-in.ts'));
const { standInCaptchaToken } = await import(join(adapters, 'captcha-token.ts'));
const { createStandInMail } = await import(join(adapters, 'mail-stand-in.ts'));
const { createZeptoMail } = await import(join(adapters, 'mail-zeptomail.ts'));
const { renderMail } = await import(join(adapters, 'mail-layout.ts'));

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('the stand-in captcha accepts only its fixed token', async () => {
  const captcha = createStandInCaptcha();
  assert.equal(await captcha.verify(standInCaptchaToken), true);
  for (const token of ['', 'another', null, undefined]) assert.equal(await captcha.verify(token), false, String(token));
});

test('turnstile posts the secret and the token to siteverify and trusts only success: true', async () => {
  const calls = [];
  const fetch = async (url, init) => (calls.push({ url, init }), json({ success: true, hostname: 'example.com' }));
  const captcha = createTurnstileCaptcha({ secret: 'the-secret', fetch });
  assert.equal(await captcha.verify('a-token'), true);
  assert.equal(calls[0].url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.deepEqual(JSON.parse(calls[0].init.body), { secret: 'the-secret', response: 'a-token' });
});

test('turnstile refuses a missing, oversized or rejected token, and an outage', async () => {
  const never = async () => assert.fail('siteverify must not be called');
  for (const token of [null, undefined, '', 'x'.repeat(2049)]) assert.equal(await createTurnstileCaptcha({ secret: 's', fetch: never }).verify(token), false);
  assert.equal(await createTurnstileCaptcha({ secret: 's', fetch: async () => json({ success: false, 'error-codes': ['invalid-input-response'] }) }).verify('t'), false);
  assert.equal(await createTurnstileCaptcha({ secret: 's', fetch: async () => json({}, 500) }).verify('t'), false);
  assert.equal(await createTurnstileCaptcha({ secret: 's', fetch: async () => json({ success: 'yes' }) }).verify('t'), false);
  const log = console.error;
  console.error = () => {};
  try {
    assert.equal(await createTurnstileCaptcha({ secret: 's', fetch: async () => Promise.reject(new TypeError('offline')) }).verify('t'), false);
  } finally {
    console.error = log;
  }
});

test('the stand-in mailer writes each message as JSON to the outbox', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'blog-outbox-'));
  try {
    const mail = createStandInMail(dir);
    await mail.send({ to: 'writer@example.test', subject: 'Hello', text: 'Your code is 123456' });
    await mail.send({ to: 'editor@example.test', subject: 'Again', text: 'Another', html: '<p>Another</p>' });
    const files = (await readdir(join(dir, 'outbox'))).sort();
    assert.equal(files.length, 2);
    const first = JSON.parse(await readFile(join(dir, 'outbox', files[0]), 'utf8'));
    assert.deepEqual(first, { to: 'writer@example.test', subject: 'Hello', text: 'Your code is 123456' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the live mailer sends the documented request and never puts the recipient in its error', async () => {
  const calls = [];
  const fetch = async (url, init) => (calls.push({ url, init }), json({ data: [{ code: 'EM_104' }], message: 'OK' }, 201));
  await createZeptoMail({ token: 'the-token', fromAddress: 'blog@mail.example.test', fetch }).send({
    to: 'writer@example.test',
    subject: 'Hello',
    text: 'Plain',
    html: '<p>Rich</p>',
    senderName: 'Ruta OPTA',
  });
  assert.equal(calls[0].url, 'https://cpaas.zoho.com/v1.1/email');
  assert.equal(calls[0].init.headers.Authorization, 'Zoho-enczapikey the-token');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    from: { address: 'blog@mail.example.test', name: 'Ruta OPTA' },
    to: [{ email_address: { address: 'writer@example.test' } }],
    subject: 'Hello',
    textbody: 'Plain',
    htmlbody: '<p>Rich</p>',
    track_opens: false,
    track_clicks: false,
  });

  const refused = createZeptoMail({ token: 't', fromAddress: 'blog@mail.example.test', fetch: async () => json({ data: { error_code: 'TM_3004', message: 'Invalid request' } }, 400) });
  await assert.rejects(refused.send({ to: 'writer@example.test', subject: 's', text: 't' }), (error) => error.message === 'mail: the provider answered 400 (TM_3004)');
});

test('the layout escapes every string, shows the code, and refuses a link that is not http(s)', () => {
  const base = { locale: 'es', subject: 'Subject', preheader: 'Pre', heading: 'Head <b>', paragraphs: ['One & two'], reason: 'Why', organization: 'Org' };
  const { html, text } = renderMail({ ...base, code: '123456' });
  assert.match(html, /Head &lt;b&gt;/);
  assert.match(html, /One &amp; two/);
  assert.match(html, /123456/);
  assert.match(text, /^Head <b>\n\nOne & two\n\n123456\n\nWhy\n\nOrg$/);
  assert.throws(() => renderMail({ ...base, action: { label: 'Go', url: 'javascript:alert(1)', fallback: 'Copy' } }), /absolute http/);
  assert.match(renderMail({ ...base, action: { label: 'Go', url: 'https://example.test/a?b=1&c=2', fallback: 'Copy' } }).html, /href="https:\/\/example.test\/a\?b=1&amp;c=2"/);
});
