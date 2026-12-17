import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import es from '../apps/landing/messages/es.json' with { type: 'json' };
import './support/next-resolution.mjs';

const { validateWaitlist } = await import(join(import.meta.dirname, '../apps/landing/src/modules/waitlist/validate.ts'));
const { signupLocales } = await import(join(import.meta.dirname, '../apps/landing/src/modules/waitlist/signup-locales.ts'));

const form = (fields) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

const ok = { name: 'Ana', email: 'ana@example.com', phone: '3001234567', contact: 'on' };

test('a name, an email, a phone and the contact box pass, with the name tidied', () => {
  const result = validateWaitlist(form({ ...ok, name: '  Ana   María ', email: ' ana@example.com ' }));
  assert.deepEqual(result, { ok: true, values: { name: 'Ana María', email: 'ana@example.com', phone: '3001234567', entity: '', contact: true, newsletter: false } });
});

test('every missing piece is reported, and what was typed comes back', () => {
  const result = validateWaitlist(form({ name: '   ', email: 'ana' }));
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, { name: true, email: true, phone: true, contact: true });
  assert.deepEqual(result.values, { name: '', email: 'ana', phone: '', entity: '', contact: false, newsletter: false });
});

test('the contact authorization counts only when its box was checked, and the news box never blocks', () => {
  const without = Object.fromEntries(Object.entries(ok).filter(([key]) => key !== 'contact'));
  assert.deepEqual(validateWaitlist(form(without)).errors, { contact: true });
  assert.deepEqual(validateWaitlist(form({ ...without, contact: 'yes' })).errors, { contact: true });
  assert.equal(validateWaitlist(form({ ...ok, newsletter: 'on' })).values.newsletter, true);
  assert.equal(validateWaitlist(form(ok)).values.newsletter, false);
  // Ticking only the news box is not an authorization to be contacted
  assert.deepEqual(validateWaitlist(form({ ...without, newsletter: 'on' })).errors, { contact: true });
});

test('a phone keeps its + and loses spaces, dashes, dots and parentheses', () => {
  const normalized = (phone) => validateWaitlist(form({ ...ok, phone })).values.phone;
  assert.equal(normalized('+57 310 587-4657'), '+573105874657');
  assert.equal(normalized('(310) 587.4657'), '3105874657');
  assert.equal(normalized('  3105874657 '), '3105874657');
  assert.equal(normalized('+1 (202) 555-0100'), '+12025550100');
});

test('a phone needs 7 to 15 digits and nothing else', () => {
  const errors = (phone) => validateWaitlist(form({ ...ok, phone })).errors?.phone;
  for (const phone of ['', '   ', '123456', '1'.repeat(16), '+', 'abc', '310 587 4657 ext 2', '3105874657a', '310+5874657', '++573105874657', '🙂3105874657']) assert.equal(errors(phone), true, phone);
  for (const phone of ['1234567', '1'.repeat(15), '+57 310 587 4657']) assert.equal(errors(phone), undefined, phone);
});

test('the entity is optional free text of at most 80 characters, tidied, with no control characters', () => {
  const entity = (value) => validateWaitlist(form({ ...ok, entity: value }));
  assert.equal(entity('').ok, true);
  assert.equal(entity('  Cooperativa   Cafe\u0301  ').values.entity, 'Cooperativa Café');
  assert.equal(entity('Línea 1\nLínea 2\t\u0000').values.entity, 'Línea 1 Línea 2');
  assert.equal(entity('a'.repeat(80)).ok, true);
  assert.deepEqual(entity('a'.repeat(81)).errors, { entity: true });
  assert.equal(validateWaitlist(new FormData()).values.entity, '');
});

test('names and emails past their limits are refused', () => {
  const result = validateWaitlist(form({ ...ok, name: 'a'.repeat(81), email: `${'a'.repeat(250)}@example.com` }));
  assert.deepEqual(result.errors, { name: true, email: true });
});

test('a missing field or a file upload counts as empty', () => {
  const data = new FormData();
  data.set('name', new File(['x'], 'x.txt'));
  data.set('phone', new File(['x'], 'x.txt'));
  assert.deepEqual(validateWaitlist(data).errors, { name: true, email: true, phone: true, contact: true });
});

test('real names pass', () => {
  for (const name of ['Ana', 'María José', 'Nguyễn', "D'Angelo", 'D’Angelo', 'Jean-Luc', 'J. R. Tolkien', 'Jr.']) {
    assert.equal(validateWaitlist(form({ ...ok, name })).ok, true, name);
  }
});

test('a decomposed name passes and comes back composed', () => {
  const result = validateWaitlist(form({ ...ok, name: 'Jose\u0301' }));
  assert.equal(result.ok, true);
  assert.equal(result.values.name, 'José');
});

test('link-shaped or odd names are refused', () => {
  for (const name of ['spamsite.com', 'visit http://x', 'a/b', '<b>', 'ana@x', 'Ana2', '--', '. Ana']) {
    assert.equal(validateWaitlist(form({ ...ok, name })).errors?.name, true, name);
  }
});

test('a long near-miss name is refused without backtracking', () => {
  const started = performance.now();
  assert.equal(validateWaitlist(form({ ...ok, name: `${'a'.repeat(79)}2` })).errors?.name, true);
  assert.ok(performance.now() - started < 100);
});

test('a locale takes signups only when its email, its layout strings, confirm page and confirmed page all exist', () => {
  const { Confirm, ConfirmEmail, EmailLayout, Confirmed } = es;
  const complete = { Confirm, ConfirmEmail, EmailLayout, Confirmed };
  assert.deepEqual(signupLocales(), ['es', 'en']);
  assert.deepEqual(signupLocales({ es, en: complete }), ['es', 'en']);
  // A partial English go-live: any missing namespace keeps English out, so no email goes out with raw keys
  for (const missing of Object.keys(complete)) {
    const en = Object.fromEntries(Object.entries(complete).filter(([namespace]) => namespace !== missing));
    assert.deepEqual(signupLocales({ es, en }), ['es'], `without ${missing}`);
  }
});

test('an address with quotes and angle brackets passes, and a phone is a plus and digits whatever was typed around them', () => {
  const result = validateWaitlist(form({ ...ok, email: '"><img/src=x/onerror=alert(1)>@x.co', phone: ' +57 (300) 123-4567 ' }));
  assert.equal(result.ok, true);
  assert.equal(result.values.email, '"><img/src=x/onerror=alert(1)>@x.co');
  assert.equal(result.values.phone, '+573001234567');
});
