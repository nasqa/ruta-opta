import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const accounts = join(import.meta.dirname, '../apps/blog/src/modules/accounts');

const { safeNextPath } = await import(join(accounts, 'safe-next.ts'));
const { hashInviteToken, isInviteToken, maskEmail, newInviteToken } = await import(join(accounts, 'invite-token.ts'));
const { inviteInput } = await import(join(accounts, 'invite-input.ts'));
const { isUniqueViolation } = await import(join(accounts, 'unique-violation.ts'));
const { sendCode, signOut, startGoogle, verifyCode } = await import(join(accounts, 'sign-in-requests.ts'));

const home = '/es/blog';
const reply = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('safeNextPath keeps a path on this site, with its query and hash', () => {
  assert.equal(safeNextPath('/es/blog/escritorio/equipo', home), '/es/blog/escritorio/equipo');
  assert.equal(safeNextPath('/es/blog/mi-entrada?x=1#top', home), '/es/blog/mi-entrada?x=1#top');
  assert.equal(safeNextPath('/es/blog/@ana', home), '/es/blog/@ana');
});

test('safeNextPath refuses anything that could leave the site or reach the API', () => {
  for (const raw of ['//evil.test', '//evil.test/x', '/\\evil.test', 'https://evil.test', 'http://evil.test/es/blog', 'javascript:alert(1)', 'es/blog', '', null, undefined, '/api/auth/sign-out', '/es/blog\nSet-Cookie: x=1', `/${'a'.repeat(600)}`, '/%0d%0a\r\n']) {
    assert.equal(safeNextPath(raw, home), home, String(raw));
  }
});

test('safeNextPath resolves dot segments instead of trusting them', () => {
  assert.equal(safeNextPath('/es/blog/../../api/auth/ok', home), home);
  assert.equal(safeNextPath('/es/./blog', home), '/es/blog');
});

test('safeNextPath judges the path after normalizing: removing dots may not leave a protocol-relative URL behind', () => {
  // Each of these starts with a single slash and normalizes to //evil.example, which the browser reads as https://evil.example
  for (const raw of ['/.//evil.example', '/.//evil.example/x', '/a/..//evil.example', '/%2e//evil.example', '/es/blog/../..//evil.example/path', '/%2e%2e//evil.example', '/./\\evil.example']) {
    assert.equal(safeNextPath(raw, home), home, raw);
  }
});

test('safeNextPath refuses an encoded slash or backslash in the path, and keeps one in the query or hash', () => {
  for (const raw of ['/%2F%2Fevil.example', '/%2f%2fevil.example', '/es/blog%2f..%2f..%2fevil', '/%5Cevil.example', '/es%5cblog']) {
    assert.equal(safeNextPath(raw, home), home, raw);
  }
  assert.equal(safeNextPath('/es/blog/mi-entrada?next=%2Fes%2Fblog#a%2Fb', home), '/es/blog/mi-entrada?next=%2Fes%2Fblog#a%2Fb');
});

test('an invitation token is 43 base64url characters, never repeats, and only its hash is kept', () => {
  const token = newInviteToken();
  assert.equal(isInviteToken(token), true);
  assert.notEqual(token, newInviteToken());
  assert.match(hashInviteToken(token), /^[0-9a-f]{64}$/);
  assert.notEqual(hashInviteToken(token), token);
  assert.equal(hashInviteToken(token), hashInviteToken(token));
  for (const bad of ['', 'short', `${token}x`, `${token.slice(0, 42)}!`, `${token.slice(0, 42)} `]) assert.equal(isInviteToken(bad), false, bad);
});

test('the masked address keeps the domain and one letter', () => {
  assert.equal(maskEmail('writer@example.test'), 'w***@example.test');
});

test('the team form lowercases the address, drops a typed @ and refuses what is not a handle', () => {
  const parsed = inviteInput.parse({ email: '  Writer@Example.TEST ', role: 'contributor', handle: ' @Ana-Maria ', displayName: '  Ana María  ' });
  assert.deepEqual(parsed, { email: 'writer@example.test', role: 'contributor', handle: 'ana-maria', displayName: 'Ana María' });
  const bad = { email: 'writer@example.test', role: 'contributor', handle: 'ana', displayName: 'Ana' };
  for (const change of [{ email: 'nope' }, { role: 'reader' }, { role: 'owner' }, { handle: 'ab' }, { handle: 'Ana Maria' }, { handle: 'cuenta' }, { handle: 'a'.repeat(31) }, { displayName: 'A' }, { displayName: 'Ana\u0000' }]) {
    assert.equal(inviteInput.safeParse({ ...bad, ...change }).success, false, JSON.stringify(change));
  }
  assert.equal(inviteInput.safeParse(bad).success, true);
});

test('isUniqueViolation reads Postgres 23505 directly and through the driver wrapper', () => {
  assert.equal(isUniqueViolation({ code: '23505' }), true);
  assert.equal(isUniqueViolation(Object.assign(new Error('Failed query'), { cause: { code: '23505' } })), true);
  for (const other of [{ code: '23503' }, new Error('x'), null, undefined, 'x']) assert.equal(isUniqueViolation(other), false);
});

test('sending a code maps the server answer to what the sheet says', async () => {
  assert.equal(await sendCode('a@example.test', 'tok', reply(200, { success: true })), 'sent');
  assert.equal(await sendCode('a@example.test', 'tok', reply(403, { code: 'CAPTCHA_FAILED' })), 'captcha');
  assert.equal(await sendCode('a@example.test', 'tok', reply(429, { message: 'Too many requests' })), 'tooMany');
  assert.equal(await sendCode('a@example.test', 'tok', reply(500, {})), 'mail');
  assert.equal(await sendCode('a@example.test', 'tok', reply(400, { code: 'INVALID_EMAIL' })), 'generic');
  assert.equal(await sendCode('a@example.test', 'tok', async () => Promise.reject(new TypeError('offline'))), 'generic');
});

test('sending a code puts the captcha token in x-captcha-response and the address in the body', async () => {
  let seen;
  await sendCode('a@example.test', 'the-token', async (url, init) => ((seen = { url, init }), new Response('{}', { status: 200 })));
  assert.equal(seen.url, '/api/auth/email-otp/send-verification-otp');
  assert.equal(seen.init.headers['x-captcha-response'], 'the-token');
  assert.deepEqual(JSON.parse(seen.init.body), { email: 'a@example.test', type: 'sign-in' });
});

test('checking a code tells a wrong or used-up code from a refusal and an outage', async () => {
  assert.equal(await verifyCode('a@example.test', '123456', reply(200, { token: 't', user: {} })), 'ok');
  assert.equal(await verifyCode('a@example.test', '123456', reply(400, { code: 'INVALID_OTP' })), 'wrong');
  assert.equal(await verifyCode('a@example.test', '123456', reply(403, { code: 'TOO_MANY_ATTEMPTS' })), 'wrong');
  assert.equal(await verifyCode('a@example.test', '123456', reply(403, { code: 'not_allowed', message: 'not_allowed' })), 'notAllowed');
  assert.equal(await verifyCode('a@example.test', '123456', reply(429, {})), 'tooMany');
  assert.equal(await verifyCode('a@example.test', '123456', reply(500, {})), 'generic');
  assert.equal(await verifyCode('a@example.test', '123456', reply(200, {})), 'generic');
});

test('starting Google returns the address to go to, and a refusal otherwise', async () => {
  assert.deepEqual(await startGoogle('/es/blog', '/es/blog/entrar', 'tok', reply(200, { url: 'https://accounts.google.test/x', redirect: true })), { url: 'https://accounts.google.test/x' });
  assert.equal(await startGoogle('/es/blog', '/es/blog/entrar', 'tok', reply(403, { code: 'CAPTCHA_FAILED' })), 'captcha');
  assert.equal(await startGoogle('/es/blog', '/es/blog/entrar', 'tok', reply(429, {})), 'tooMany');
  assert.equal(await startGoogle('/es/blog', '/es/blog/entrar', 'tok', reply(500, {})), 'generic');
});

test('signing out succeeds only on a 200', async () => {
  assert.equal(await signOut(reply(200, { success: true })), true);
  assert.equal(await signOut(reply(500, {})), false);
});
