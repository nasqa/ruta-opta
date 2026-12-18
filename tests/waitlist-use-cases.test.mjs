import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import en from '../apps/landing/messages/en.json' with { type: 'json' };
import es from '../apps/landing/messages/es.json' with { type: 'json' };
import './support/next-resolution.mjs';

const dir = join(import.meta.dirname, '../apps/landing/src/modules/waitlist');
const { createWaitlist } = await import(join(dir, 'use-cases.ts'));
const { createMemoryStore } = await import(join(dir, 'store.ts'));
const { createThrottle, defaultLimits } = await import(join(dir, 'throttle.ts'));
const { createConfirmGuard } = await import(join(dir, 'confirm-guard.ts'));
const { createFakeMailer } = await import(join(dir, 'mailer-fake.ts'));
const { createFakeAudience } = await import(join(dir, 'audience-fake.ts'));
const { buildConfirmEmail } = await import(join(dir, 'confirm-email.ts'));
const { buildContactEmail } = await import(join(dir, 'contact-email.ts'));
const { sealToken, openToken, confirmTtlMs } = await import(join(dir, 'token.ts'));

const keys = { current: new Uint8Array(32).fill(7) };
const start = Date.UTC(2026, 0, 10, 10, 0, 0);
const values = { name: 'Ana Pérez', email: 'ana@example.com', consent: true };
const ip = '203.0.113.7';
const copy = { sender: 'Ruta Opta', subject: 'Confirm your subscription', preheader: 'One step left', heading: 'Confirm', paragraphs: ['Click the button.'], action: 'Confirm' };
const chrome = {
  logoUrl: 'https://x/email/opta-horizontal-plate@2x.png', logoAlt: 'Opta', privacyUrl: 'https://x/en/privacy', privacyLabel: 'Privacy',
  reason: 'Why you got this.', organization: 'Who sent it.', fallback: 'Copy this link:',
};

const notice = {
  sender: 'Ruta Opta', subject: 'Nuevo contacto · Ruta Opta', heading: 'Nuevo contacto desde el sitio', intro: 'Alguien dejó sus datos.',
  labels: { name: 'Nombre', email: 'Correo', phone: 'Teléfono', entity: 'Entidad', contact: 'Autoriza contacto', newsletter: 'Novedades', language: 'Idioma', form: 'Formulario', policy: 'Política', at: 'Fecha' },
  yes: 'Sí', no: 'No', empty: '—',
  firstMessage: { title: 'Primer mensaje', text: 'Hola, {name}.' },
  links: { email: 'Responder por correo', whatsapp: 'Abrir WhatsApp' },
};
const teamAddress = 'info@rutaopta.org';

const setup = (overrides = {}) => {
  const clock = { now: start };
  const mailer = createFakeMailer();
  const audience = createFakeAudience();
  const logs = [];
  const store = createMemoryStore();
  const hashKey = new Uint8Array(32).fill(5);
  const throttle = createThrottle(store, hashKey, defaultLimits, () => clock.now);
  const guard = createConfirmGuard(store, hashKey, () => clock.now);
  const waitlist = createWaitlist({
    mailer, audience, throttle, guard, keys, policyVersion: '2026-01', now: () => clock.now, reference: () => 'ref-1',
    confirmEmail: (locale, url) => buildConfirmEmail(copy, locale, url, chrome),
    contactEmail: async (contact, meta) => buildContactEmail(notice, contact, meta),
    teamAddress,
    confirmUrl: (locale, token) => `https://x/${locale}/confirm?t=${token}`,
    log: (event, detail) => logs.push({ event, detail }),
    ...overrides,
  });
  return { clock, mailer, audience, logs, waitlist, throttle, store };
};

// Counts the audience's subscribe calls and passes them on
const counted = (audience) => {
  const calls = [];
  const subscribe = audience.subscribe;
  audience.subscribe = async (...args) => (calls.push(args), subscribe(...args));
  return calls;
};

// The token of the nth email, whatever its locale
const tokenOf = (mailer, nth = 0) => new URL(/https:\/\/x\/[a-z]{2}\/confirm\?t=[\w-]+/.exec(mailer.sent[nth].text)[0]).searchParams.get('t');

test('a valid signup sends one email to the address with no name anywhere in it', async () => {
  const { mailer, waitlist } = setup();
  assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'sent');
  assert.equal(mailer.sent.length, 1);
  const [email] = mailer.sent;
  assert.deepEqual(email.to, { address: values.email });
  assert.equal(email.reference, 'ref-1');
  for (const part of [email.html, email.text, email.subject, email.senderName]) assert.ok(!part.includes(values.name) && !part.includes(values.email));
});

test('the emailed link round-trips', async () => {
  const { mailer, waitlist } = setup();
  await waitlist.requestConfirmation({ ...values, name: 'Ana' }, 'es', ip);
  assert.deepEqual(waitlist.readConfirmation(tokenOf(mailer)), { status: 'valid', name: 'Ana', locale: 'es' });
});

test("confirmation subscribes to the token's locale with source and policy", async () => {
  const calls = [];
  const { mailer, audience, waitlist } = setup();
  const subscribe = audience.subscribe;
  audience.subscribe = async (...args) => (calls.push(args), subscribe(...args));
  await waitlist.requestConfirmation(values, 'es', ip);
  assert.deepEqual(await waitlist.confirmSubscription(tokenOf(mailer)), { status: 'subscribed', locale: 'es' });
  assert.deepEqual(audience.contacts.get(values.email), { name: values.name, locale: 'es' });
  assert.deepEqual(calls, [[{ email: values.email, name: values.name }, 'es', 'rutaopta.org/es · 2026-01']]);
});

test('an English signup round-trips to the English list, link to confirmation', async () => {
  const { mailer, audience, waitlist } = setup();
  const calls = counted(audience);
  assert.equal(await waitlist.requestConfirmation(values, 'en', ip), 'sent');
  assert.match(mailer.sent[0].text, /https:\/\/x\/en\/confirm\?t=/);
  const token = tokenOf(mailer);
  assert.deepEqual(waitlist.readConfirmation(token), { status: 'valid', name: values.name, locale: 'en' });
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'subscribed', locale: 'en' });
  assert.deepEqual(calls, [[{ email: values.email, name: values.name }, 'en', 'rutaopta.org/en · 2026-01']]);
});

test('the token payload carries consent time and policy version, sealed for 7 days', async () => {
  const { mailer, waitlist, clock } = setup();
  await waitlist.requestConfirmation(values, 'es', ip);
  const token = tokenOf(mailer);
  assert.deepEqual(openToken('confirm', token, keys, start), {
    status: 'valid', payload: { email: values.email, name: values.name, locale: 'es', consentAt: start, policyVersion: '2026-01' },
  });
  clock.now = start + confirmTtlMs - 1;
  assert.equal(waitlist.readConfirmation(token).status, 'valid');
  clock.now = start + confirmTtlMs;
  assert.equal(waitlist.readConfirmation(token).status, 'expired');
});

test('a replayed token answers subscribed from its marker, with no second audience call', async () => {
  const { mailer, audience, waitlist, clock } = setup();
  const calls = counted(audience);
  await waitlist.requestConfirmation(values, 'es', ip);
  const token = tokenOf(mailer);
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'subscribed', locale: 'es' });
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'subscribed', locale: 'es' });
  clock.now += 60 * 60_000;
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'subscribed', locale: 'es' });
  assert.equal(calls.length, 1);
});

test('a token written another way is the same token', async () => {
  const { mailer, audience, waitlist } = setup();
  const calls = counted(audience);
  await waitlist.requestConfirmation(values, 'es', ip);
  const token = tokenOf(mailer);
  await waitlist.confirmSubscription(token);
  // base64url decoding skips these, so each one opens as the same token
  for (const variant of [`${token}=`, `${token.slice(0, 10)}!${token.slice(10)}`, `${token} `]) {
    assert.deepEqual(await waitlist.confirmSubscription(variant), { status: 'subscribed', locale: 'es' }, variant);
  }
  assert.equal(calls.length, 1);
});

test('a second try of one token within the minute is unavailable with no audience call', async () => {
  const outcomes = [{ status: 'unavailable', code: 'Z_1' }, { status: 'subscribed' }];
  const calls = [];
  const { mailer, logs, waitlist, clock } = setup({ audience: { subscribe: async (...args) => (calls.push(args), outcomes[calls.length - 1]) } });
  await waitlist.requestConfirmation(values, 'es', ip);
  const token = tokenOf(mailer);
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'unavailable' });
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'unavailable' });
  assert.equal(calls.length, 1);
  assert.deepEqual(logs.map((l) => l.event), ['waitlist:subscribe-failed', 'waitlist:confirm-throttled']);
  clock.now += 60_000;
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'subscribed', locale: 'es' });
  assert.equal(calls.length, 2);
});

test('a new token for the same email still reaches the audience', async () => {
  const { mailer, audience, waitlist, clock } = setup();
  const calls = counted(audience);
  await waitlist.requestConfirmation(values, 'es', ip);
  await waitlist.confirmSubscription(tokenOf(mailer));
  clock.now += 2 * defaultLimits.addressGapMs;
  await waitlist.requestConfirmation(values, 'es', ip);
  assert.equal(mailer.sent.length, 2);
  assert.deepEqual(await waitlist.confirmSubscription(tokenOf(mailer, 1)), { status: 'subscribed', locale: 'es' });
  assert.equal(calls.length, 2);
});

test('a guard that fails answers unavailable with no audience call', async () => {
  const down = async () => { throw new Error('store down'); };
  for (const guard of [{ alreadyConfirmed: down, admit: async () => true }, { alreadyConfirmed: async () => false, admit: down }]) {
    const { mailer, audience, logs, waitlist } = setup({ guard: { ...guard, markConfirmed: async () => {} } });
    const calls = counted(audience);
    await waitlist.requestConfirmation(values, 'es', ip);
    assert.deepEqual(await waitlist.confirmSubscription(tokenOf(mailer)), { status: 'unavailable' });
    assert.equal(calls.length, 0);
    assert.deepEqual(logs, [{ event: 'waitlist:guard-failed', detail: {} }]);
  }
});

test('a marker that cannot be written is logged and the confirmation still counts', async () => {
  const guard = { alreadyConfirmed: async () => false, admit: async () => true, markConfirmed: async () => { throw new Error('store down'); } };
  const { mailer, logs, waitlist } = setup({ guard });
  await waitlist.requestConfirmation(values, 'es', ip);
  assert.deepEqual(await waitlist.confirmSubscription(tokenOf(mailer)), { status: 'subscribed', locale: 'es' });
  assert.deepEqual(logs, [{ event: 'waitlist:mark-failed', detail: {} }]);
});

test('the guard stores no token', async () => {
  const { mailer, store, waitlist } = setup();
  await waitlist.requestConfirmation(values, 'es', ip);
  const token = tokenOf(mailer);
  await waitlist.confirmSubscription(token);
  const keysStored = store.entries().map(([entry]) => entry);
  assert.ok(keysStored.some((entry) => entry.startsWith('confirmed:')));
  assert.ok(!JSON.stringify(store.entries()).includes(token.slice(0, 16)));
});

test('a skipped repeat still answers sent and sends nothing', async () => {
  const { mailer, waitlist } = setup();
  await waitlist.requestConfirmation(values, 'es', ip);
  assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'sent');
  assert.equal(mailer.sent.length, 1);
});

const leaks = (logs) => logs.flatMap(({ detail }) => Object.values(detail)).some((v) => [values.email, values.name, ip].some((s) => v.includes(s)));

test('a refused submission answers unavailable and logs its reason without personal data', async () => {
  for (const reason of ['ip', 'cap']) {
    const { mailer, logs, waitlist } = setup({ throttle: { admit: async () => ({ verdict: 'refuse', reason }) } });
    assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'unavailable');
    assert.equal(mailer.sent.length, 0);
    assert.deepEqual(logs, [{ event: 'waitlist:throttle-refused', detail: { reason } }]);
    assert.ok(!leaks(logs));
  }
});

test('a throttle that throws answers unavailable and logs without personal data', async () => {
  const { logs, waitlist } = setup({ throttle: { admit: async () => { throw new Error(`store down for ${values.email}`); } } });
  assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'unavailable');
  assert.deepEqual(logs, [{ event: 'waitlist:throttle-failed', detail: {} }]);
});

test('a failed send answers unavailable and logs the provider code and reference', async () => {
  const { logs, waitlist } = setup({ mailer: { send: async () => ({ ok: false, code: 'TM_4001' }) } });
  assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'unavailable');
  assert.deepEqual(logs, [{ event: 'waitlist:send-failed', detail: { code: 'TM_4001', reference: 'ref-1' } }]);
  assert.ok(!leaks(logs));
});

// A mailer that fails the first time and works after, over the real throttle
const flaky = (failure) => {
  const mailer = createFakeMailer();
  let calls = 0;
  return { sent: mailer.sent, send: async (email) => (++calls === 1 ? failure() : mailer.send(email)) };
};

test('after a failed send, an immediate retry for the same address sends', async () => {
  const failures = { 'a provider error': () => ({ ok: false, code: 'TM_4001' }), 'a throw': () => { throw new Error('down'); } };
  for (const [name, failure] of Object.entries(failures)) {
    const mailer = flaky(failure);
    const { waitlist } = setup({ mailer });
    assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'unavailable', name);
    assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'sent', name);
    assert.equal(mailer.sent.length, 1, name);
  }
});

test('failed sends still count toward the 3 a day: after 3 failures the 4th attempt sends nothing', async () => {
  let failing = true;
  const sent = [];
  const { waitlist } = setup({ mailer: { send: async (email) => (failing ? { ok: false, code: 'timeout' } : (sent.push(email), { ok: true })) } });
  for (let i = 0; i < 3; i++) assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'unavailable', `attempt ${i + 1}`);
  failing = false;
  // skipped, so it answers sent like any repeat
  assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'sent');
  assert.equal(sent.length, 0);
});

test('a release that fails is logged and the answer stays unavailable', async () => {
  const release = async () => { throw new Error(`store down for ${values.email}`); };
  const { logs, waitlist } = setup({
    throttle: { admit: async () => ({ verdict: 'send', release }) },
    mailer: { send: async () => ({ ok: false, code: 'TM_4001' }) },
  });
  assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'unavailable');
  assert.deepEqual(logs.map((l) => l.event), ['waitlist:send-failed', 'waitlist:release-failed']);
  assert.ok(!leaks(logs));
});

test('a send that works keeps its claims', async () => {
  let released = 0;
  const { waitlist } = setup({ throttle: { admit: async () => ({ verdict: 'send', release: async () => { released++; } }) } });
  assert.equal(await waitlist.requestConfirmation(values, 'es', ip), 'sent');
  assert.equal(released, 0);
});

test('a mailer or email builder that throws answers unavailable and logs where and the error name, never its message', async () => {
  const mailerThrows = setup({ mailer: { send: async () => { throw new TypeError(values.email); } } });
  assert.equal(await mailerThrows.waitlist.requestConfirmation(values, 'es', ip), 'unavailable');
  assert.deepEqual(mailerThrows.logs, [{ event: 'waitlist:unexpected', detail: { where: 'request', name: 'TypeError' } }]);
  assert.ok(!leaks(mailerThrows.logs));
  const builderThrows = setup({ confirmEmail: async () => { throw new Error('boom'); } });
  assert.equal(await builderThrows.waitlist.requestConfirmation(values, 'es', ip), 'unavailable');
  assert.deepEqual(builderThrows.logs, [{ event: 'waitlist:unexpected', detail: { where: 'request', name: 'Error' } }]);
  // A thrown value that is not an Error is named by its type
  const stringThrows = setup({ mailer: { send: async () => { throw values.email; } } });
  assert.equal(await stringThrows.waitlist.requestConfirmation(values, 'es', ip), 'unavailable');
  assert.deepEqual(stringThrows.logs, [{ event: 'waitlist:unexpected', detail: { where: 'request', name: 'string' } }]);
});

test('expired and invalid tokens are reported, not thrown', async () => {
  const { waitlist, audience, clock } = setup();
  const payload = { email: values.email, name: values.name, locale: 'es', consentAt: start, policyVersion: '2026-01' };
  const token = sealToken('confirm', payload, keys, confirmTtlMs, start);
  clock.now = start + confirmTtlMs + 1;
  assert.deepEqual(waitlist.readConfirmation(token), { status: 'expired' });
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'expired' });
  assert.deepEqual(waitlist.readConfirmation('garbage'), { status: 'invalid' });
  assert.deepEqual(await waitlist.confirmSubscription('garbage'), { status: 'invalid' });
  assert.equal(audience.contacts.size, 0);
});

test('blocked passes through', async () => {
  const { mailer, waitlist } = setup({ audience: { subscribe: async () => ({ status: 'blocked' }) } });
  await waitlist.requestConfirmation(values, 'es', ip);
  assert.deepEqual(await waitlist.confirmSubscription(tokenOf(mailer)), { status: 'blocked' });
});

test('an unavailable audience logs the code and answers unavailable', async () => {
  const { mailer, logs, waitlist } = setup({ audience: { subscribe: async () => ({ status: 'unavailable', code: 'Z_1' }) } });
  await waitlist.requestConfirmation(values, 'es', ip);
  assert.deepEqual(await waitlist.confirmSubscription(tokenOf(mailer)), { status: 'unavailable' });
  assert.deepEqual(logs, [{ event: 'waitlist:subscribe-failed', detail: { code: 'Z_1' } }]);
});

test('an audience that throws answers unavailable and logs where', async () => {
  const { mailer, logs, waitlist } = setup({ audience: { subscribe: async () => { throw new RangeError(values.email); } } });
  await waitlist.requestConfirmation(values, 'es', ip);
  assert.deepEqual(await waitlist.confirmSubscription(tokenOf(mailer)), { status: 'unavailable' });
  assert.deepEqual(logs, [{ event: 'waitlist:unexpected', detail: { where: 'confirm', name: 'RangeError' } }]);
});

test("the source records the policy version sealed in the token, not the current one", async () => {
  const { mailer, audience, waitlist } = setup();
  await waitlist.requestConfirmation(values, 'es', ip);
  const calls = [];
  const later = setup({ policyVersion: '2027-02', audience: { subscribe: async (...args) => (calls.push(args), { status: 'subscribed' }) } });
  await later.waitlist.confirmSubscription(tokenOf(mailer));
  assert.equal(calls[0][2], 'rutaopta.org/es · 2026-01');
  assert.equal(audience.contacts.size, 0);
});

test('a tagged signup seals its origin tag and the source ends with it', async () => {
  for (const locale of ['es', 'en']) {
    const { mailer, audience, waitlist } = setup();
    const calls = counted(audience);
    assert.equal(await waitlist.requestConfirmation(values, locale, ip, 'ig'), 'sent');
    const token = tokenOf(mailer);
    assert.deepEqual(openToken('confirm', token, keys, start), {
      status: 'valid', payload: { email: values.email, name: values.name, locale, consentAt: start, policyVersion: '2026-01', o: 'ig' },
    });
    // The confirm page reads only the name and locale, never the tag
    assert.deepEqual(waitlist.readConfirmation(token), { status: 'valid', name: values.name, locale });
    assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'subscribed', locale });
    assert.deepEqual(calls, [[{ email: values.email, name: values.name }, locale, `rutaopta.org/${locale} · 2026-01 · o=ig`]]);
  }
});

test('a signup without a tag seals no o key and keeps the source it had before tags', async () => {
  const { mailer, audience, waitlist } = setup();
  const calls = counted(audience);
  await waitlist.requestConfirmation(values, 'es', ip, undefined);
  const opened = openToken('confirm', tokenOf(mailer), keys, start);
  assert.ok(!('o' in opened.payload));
  await waitlist.confirmSubscription(tokenOf(mailer));
  assert.equal(calls[0][2], 'rutaopta.org/es · 2026-01');
});

test('a link emailed before tags existed still confirms with its old source', async () => {
  const { audience, waitlist } = setup();
  const calls = counted(audience);
  const legacy = sealToken('confirm', { email: values.email, name: values.name, locale: 'es', consentAt: start, policyVersion: '2026-11-draft' }, keys, confirmTtlMs, start);
  assert.deepEqual(await waitlist.confirmSubscription(legacy), { status: 'subscribed', locale: 'es' });
  assert.equal(calls[0][2], 'rutaopta.org/es · 2026-11-draft');
});

test('the longest tag adds at most 42 characters to the emailed link', async () => {
  const link = async (tag) => {
    const { mailer, waitlist } = setup();
    await waitlist.requestConfirmation(values, 'es', ip, tag);
    return /https:\/\/x\/es\/confirm\?t=[\w-]+/.exec(mailer.sent[0].text)[0];
  };
  const untagged = await link(undefined);
  assert.ok((await link('ig')).length - untagged.length <= 12);
  assert.ok((await link('a'.repeat(24))).length - untagged.length <= 42);
});

test('the origin tag never reaches a log', async () => {
  const tag = 'flyer-armenia-plaza';
  const failing = setup({ mailer: { send: async () => ({ ok: false, code: 'E_1' }) }, audience: { subscribe: async () => ({ status: 'unavailable', code: 'Z_1' }) } });
  await failing.waitlist.requestConfirmation(values, 'es', ip, tag);
  const { mailer, logs, waitlist } = setup({ audience: { subscribe: async () => { throw new Error(tag); } } });
  await waitlist.requestConfirmation(values, 'es', ip, tag);
  await waitlist.confirmSubscription(tokenOf(mailer));
  const all = [...failing.logs, ...logs];
  assert.ok(all.length >= 2);
  assert.ok(!JSON.stringify(all).includes(tag));
});

// A store whose every operation hangs, as Netlify Blobs does while it retries an outage
const hanging = () => {
  const never = () => new Promise(() => {});
  return { getJSON: never, setJSON: never, claim: never, delete: never };
};

test('the use cases give up at a 20 second deadline', async () => {
  const { useCaseDeadlineMs } = await import(join(dir, 'use-cases.ts'));
  assert.equal(useCaseDeadlineMs, 20_000);
});

test('a store that never answers makes a signup unavailable within the deadline', async () => {
  const slow = setup({ deadlineMs: 30, throttle: createThrottle(hanging(), new Uint8Array(32).fill(5), defaultLimits, () => start) });
  const started = performance.now();
  assert.equal(await slow.waitlist.requestConfirmation(values, 'es', ip), 'unavailable');
  assert.ok(performance.now() - started < 1_000);
  assert.deepEqual(slow.logs, [{ event: 'waitlist:deadline', detail: { where: 'request' } }]);
  assert.equal(slow.mailer.sent.length, 0);
});

test('a store that never answers makes a confirmation unavailable within the deadline, with no audience call', async () => {
  const { mailer, waitlist, clock } = setup();
  await waitlist.requestConfirmation(values, 'es', ip);
  const slow = setup({ deadlineMs: 30, guard: createConfirmGuard(hanging(), new Uint8Array(32).fill(5), () => clock.now) });
  const calls = counted(slow.audience);
  const started = performance.now();
  assert.deepEqual(await slow.waitlist.confirmSubscription(tokenOf(mailer)), { status: 'unavailable' });
  assert.ok(performance.now() - started < 1_000);
  assert.deepEqual(slow.logs, [{ event: 'waitlist:deadline', detail: { where: 'confirm' } }]);
  assert.equal(calls.length, 0);
});

test('an audience that never answers makes a confirmation unavailable within the deadline', async () => {
  const { mailer, waitlist } = setup();
  await waitlist.requestConfirmation(values, 'es', ip);
  const slow = setup({ deadlineMs: 30, audience: { subscribe: () => new Promise(() => {}) } });
  assert.deepEqual(await slow.waitlist.confirmSubscription(tokenOf(mailer)), { status: 'unavailable' });
  assert.deepEqual(slow.logs, [{ event: 'waitlist:deadline', detail: { where: 'confirm' } }]);
});

// ---- the contact request: one notice to the team, and the newsletter only on its own box ----

const contact = { name: 'Ana Pérez', email: 'ana@example.com', phone: '+573105874657', entity: 'Cooperativa Quorvantine', contact: true, newsletter: false };
const secrets = [contact.name, contact.email, contact.phone, '3105874657', contact.entity, ip];
const mentions = (value, list = secrets) => list.some((secret) => String(value).includes(secret));

test('a contact request sends one notice to the team with everything typed, and nothing to the person', async () => {
  const { mailer, audience, logs, waitlist } = setup();
  assert.deepEqual(await waitlist.submitContact(contact, 'es', ip), { status: 'sent', newsletter: 'none' });
  assert.equal(mailer.sent.length, 1);
  const [email] = mailer.sent;
  assert.deepEqual(email.to, { address: teamAddress });
  assert.equal(email.subject, 'Nuevo contacto · Ruta Opta');
  assert.equal(email.reference, 'ref-1');
  const iso = new Date(start).toISOString();
  for (const fact of [contact.name, contact.email, contact.phone, contact.entity, 'Novedades: No', 'Idioma: es', 'Formulario: rutaopta.org/es', 'Política: 2026-01', `Fecha: ${iso}`]) {
    assert.ok(email.text.includes(fact), `text: ${fact}`);
    assert.ok(email.html.includes(fact.replace(': ', '</td><td>')) || email.html.includes(fact), `html: ${fact}`);
  }
  assert.equal(audience.contacts.size, 0);
  assert.deepEqual(logs, []);
});

test('an empty entity reads as a dash and the news box reads yes when ticked', async () => {
  const { mailer, waitlist } = setup();
  await waitlist.submitContact({ ...contact, entity: '', newsletter: true }, 'en', ip);
  const [email] = mailer.sent;
  assert.ok(email.text.includes('Entidad: —'));
  assert.ok(email.text.includes('Novedades: Sí'));
  assert.ok(email.text.includes('Idioma: en') && email.text.includes('Formulario: rutaopta.org/en'));
});

test('what the person typed is escaped in the notice', async () => {
  const { mailer, waitlist } = setup();
  await waitlist.submitContact({ ...contact, entity: '<script>alert("x")</script> & Co' }, 'es', ip);
  assert.ok(!mailer.sent[0].html.includes('<script>'));
  assert.ok(mailer.sent[0].html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co'));
});

test('with the news box ticked the team notice goes first, then the confirmation email, and neither carries the other', async () => {
  const { mailer, waitlist } = setup();
  assert.deepEqual(await waitlist.submitContact({ ...contact, newsletter: true }, 'es', ip), { status: 'sent', newsletter: 'sent' });
  assert.equal(mailer.sent.length, 2);
  const [team, person] = mailer.sent;
  assert.deepEqual(team.to, { address: teamAddress });
  assert.deepEqual(person.to, { address: contact.email });
  assert.notEqual(team.reference, undefined);
  // The person's email greets nobody by name and holds nothing they typed
  for (const part of [person.html, person.text, person.subject, person.senderName]) assert.ok(!mentions(part), part.slice(0, 80));
});

test('with the news box ticked the phone and the entity travel sealed under one-letter keys and reach the audience', async () => {
  const { mailer, audience, waitlist } = setup();
  const calls = counted(audience);
  await waitlist.submitContact({ ...contact, newsletter: true }, 'es', ip, 'ig');
  const token = tokenOf(mailer, 1);
  assert.deepEqual(openToken('confirm', token, keys, start), {
    status: 'valid', payload: { email: contact.email, name: contact.name, locale: 'es', consentAt: start, policyVersion: '2026-01', o: 'ig', p: contact.phone, c: contact.entity },
  });
  // The confirm page still reads only the name and locale
  assert.deepEqual(waitlist.readConfirmation(token), { status: 'valid', name: contact.name, locale: 'es' });
  assert.deepEqual(await waitlist.confirmSubscription(token), { status: 'subscribed', locale: 'es' });
  assert.deepEqual(calls, [[{ email: contact.email, name: contact.name, phone: contact.phone, entity: contact.entity }, 'es', 'rutaopta.org/es · 2026-01 · o=ig']]);
  assert.deepEqual(audience.contacts.get(contact.email), { name: contact.name, locale: 'es', phone: contact.phone, entity: contact.entity });
});

test('an empty entity is left out of the link and of the audience', async () => {
  const { mailer, audience, waitlist } = setup();
  const calls = counted(audience);
  await waitlist.submitContact({ ...contact, entity: '', newsletter: true }, 'es', ip);
  const token = tokenOf(mailer, 1);
  assert.ok(!('c' in openToken('confirm', token, keys, start).payload));
  await waitlist.confirmSubscription(token);
  assert.deepEqual(calls, [[{ email: contact.email, name: contact.name, phone: contact.phone }, 'es', 'rutaopta.org/es · 2026-01']]);
  assert.deepEqual(audience.contacts.get(contact.email), { name: contact.name, locale: 'es', phone: contact.phone });
});

// Links already in people's inboxes were sealed under a policy that sent the list only the name and the address
test('a link sealed before the phone and the entity travelled subscribes without them', async () => {
  const { audience, waitlist } = setup();
  const calls = counted(audience);
  const legacy = sealToken('confirm', { email: contact.email, name: contact.name, locale: 'es', consentAt: start, policyVersion: '2026-12-17-draft' }, keys, confirmTtlMs, start);
  assert.deepEqual(await waitlist.confirmSubscription(legacy), { status: 'subscribed', locale: 'es' });
  assert.deepEqual(calls, [[{ email: contact.email, name: contact.name }, 'es', 'rutaopta.org/es · 2026-12-17-draft']]);
  assert.deepEqual(audience.contacts.get(contact.email), { name: contact.name, locale: 'es' });
});

test('a news-only signup seals no phone and no entity, whatever object it is given', async () => {
  const { mailer, waitlist } = setup();
  await waitlist.requestConfirmation(contact, 'es', ip);
  assert.deepEqual(Object.keys(openToken('confirm', tokenOf(mailer), keys, start).payload).toSorted(), ['consentAt', 'email', 'locale', 'name', 'policyVersion']);
});

test('the phone and the entity never reach a log, whether the audience refuses or throws', async () => {
  const logs = [];
  const audiences = [async () => ({ status: 'unavailable', code: 'Z_1' }), async () => { throw new Error(`${contact.phone} ${contact.entity}`); }];
  for (const subscribe of audiences) {
    const run = setup({ audience: { subscribe } });
    await run.waitlist.submitContact({ ...contact, newsletter: true }, 'es', ip);
    await run.waitlist.confirmSubscription(tokenOf(run.mailer, 1));
    logs.push(...run.logs);
  }
  assert.equal(logs.length, 2);
  assert.ok(!mentions(JSON.stringify(logs)));
});

// The longest the form allows of what now travels: a 15-digit phone, an 80-character entity of 2-byte characters and the longest tag, under a
// policy label of the real length
test('the longest phone and entity keep the sealed token within its length budget', async () => {
  const { mailer, waitlist } = setup({ policyVersion: '2026-12-17-2-draft' });
  await waitlist.submitContact({ ...contact, phone: `+${'9'.repeat(15)}`, entity: 'ñ'.repeat(80), newsletter: true }, 'es', ip, 'a'.repeat(24));
  const { length } = tokenOf(mailer, 1);
  assert.ok(length <= 560, `${length} characters`);
});

test('without the news box nothing is sealed and nobody is subscribed', async () => {
  const { mailer, audience, waitlist } = setup();
  await waitlist.submitContact(contact, 'es', ip);
  assert.equal(mailer.sent.filter(({ to }) => to.address === contact.email).length, 0);
  assert.equal(audience.contacts.size, 0);
});

test('when the team notice fails the person is told so, nothing is subscribed and no confirmation goes out', async () => {
  const sends = [];
  const { logs, audience, waitlist } = setup({ mailer: { send: async (email) => (sends.push(email), { ok: false, code: 'TM_4001' }) } });
  assert.deepEqual(await waitlist.submitContact({ ...contact, newsletter: true }, 'es', ip), { status: 'unavailable' });
  assert.equal(sends.length, 1);
  assert.deepEqual(sends[0].to, { address: teamAddress });
  assert.equal(audience.contacts.size, 0);
  assert.deepEqual(logs, [{ event: 'waitlist:contact-notice-failed', detail: { code: 'TM_4001', reference: 'ref-1' } }]);
  assert.ok(!mentions(JSON.stringify(logs)));
});

test('after a failed notice an immediate retry for the same address goes through', async () => {
  for (const failure of [() => ({ ok: false, code: 'TM_4001' }), () => { throw new Error('down'); }]) {
    const mailer = flaky(failure);
    const { waitlist } = setup({ mailer });
    assert.deepEqual(await waitlist.submitContact(contact, 'es', ip), { status: 'unavailable' });
    assert.deepEqual(await waitlist.submitContact(contact, 'es', ip), { status: 'sent', newsletter: 'none' });
    assert.equal(mailer.sent.length, 1);
  }
});

test('a notice builder or a mailer that throws logs where and the error name, never what was typed', async () => {
  const builderThrows = setup({ contactEmail: async () => { throw new RangeError(contact.phone); } });
  assert.deepEqual(await builderThrows.waitlist.submitContact(contact, 'es', ip), { status: 'unavailable' });
  assert.deepEqual(builderThrows.logs, [{ event: 'waitlist:unexpected', detail: { where: 'request', name: 'RangeError' } }]);
  const mailerThrows = setup({ mailer: { send: async () => { throw new TypeError(contact.entity); } } });
  assert.deepEqual(await mailerThrows.waitlist.submitContact(contact, 'es', ip), { status: 'unavailable' });
  assert.ok(!mentions(JSON.stringify([builderThrows.logs, mailerThrows.logs])));
});

test('a failed confirmation email costs only the newsletter: the team already has the request', async () => {
  const sent = [];
  let calls = 0;
  const { logs, waitlist } = setup({ mailer: { send: async (email) => (++calls === 1 ? (sent.push(email), { ok: true }) : { ok: false, code: 'TM_4001' }) } });
  assert.deepEqual(await waitlist.submitContact({ ...contact, newsletter: true }, 'es', ip), { status: 'sent', newsletter: 'failed' });
  assert.equal(sent.length, 1);
  assert.deepEqual(logs.map(({ event }) => event), ['waitlist:send-failed']);
  assert.ok(!mentions(JSON.stringify(logs)));
});

test('a repeat inside the gap gets the same answer and sends nothing new', async () => {
  const { mailer, waitlist } = setup();
  assert.deepEqual(await waitlist.submitContact(contact, 'es', ip), { status: 'sent', newsletter: 'none' });
  assert.deepEqual(await waitlist.submitContact(contact, 'es', ip), { status: 'sent', newsletter: 'none' });
  assert.equal(mailer.sent.length, 1);
});

test('the throttle refuses a flood from one IP before anything is sent, and logs no personal data', async () => {
  const { mailer, logs, waitlist } = setup({ throttle: { admit: async () => ({ verdict: 'refuse', reason: 'ip' }) } });
  assert.deepEqual(await waitlist.submitContact(contact, 'es', ip), { status: 'unavailable' });
  assert.equal(mailer.sent.length, 0);
  assert.deepEqual(logs, [{ event: 'waitlist:throttle-refused', detail: { reason: 'ip' } }]);
});

test('a store that never answers makes the request unavailable within the deadline', async () => {
  const slow = setup({ deadlineMs: 30, throttle: { admit: () => new Promise(() => {}) } });
  const started = performance.now();
  assert.deepEqual(await slow.waitlist.submitContact(contact, 'es', ip), { status: 'unavailable' });
  assert.ok(performance.now() - started < 1_000);
  assert.deepEqual(slow.logs, [{ event: 'waitlist:deadline', detail: { where: 'request' } }]);
});

test('the notice says the data is unverified and never calls itself proof of the authorization', () => {
  const at = Date.UTC(2026, 11, 17, 19, 30, 0);
  const wording = {
    es: { unverified: /sin verificar/, owner: /no han sido confirmados por su titular/, firstContact: /Confirma su autorización y su identidad en el primer contacto/ },
    en: { unverified: /unverified/, owner: /its owner has not confirmed it/, firstContact: /Confirm their authorization and identity at the first contact/ },
  };
  for (const [locale, { ContactNotice }] of Object.entries({ es, en })) {
    const email = buildContactEmail(ContactNotice, contact, { locale, policyVersion: '2026-12-17-draft', at });
    for (const part of [email.text, email.html]) {
      assert.match(part, wording[locale].unverified, `${locale}: says it is unverified`);
      assert.match(part, wording[locale].owner, `${locale}: says the owner has not confirmed`);
      assert.match(part, wording[locale].firstContact, `${locale}: asks the team to confirm at first contact`);
      // When the box was ticked, on which form and under which policy
      for (const fact of ['2026-12-17T19:30:00.000Z', `rutaopta.org/${locale}`, '2026-12-17-draft']) assert.ok(part.includes(fact), `${locale}: ${fact}`);
      assert.doesNotMatch(part, /prueba de su autorizaci[oó]n|proof/i, `${locale}: calls the record proof`);
      assert.doesNotMatch(part, /\{(at|form|policy)\}/, `${locale}: an unfilled placeholder`);
    }
  }
});

const htmlEscaped = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

test('the notice ends with a suggested first message that greets the person by the name they typed', () => {
  const at = Date.UTC(2026, 11, 17, 19, 30, 0);
  const first = {
    es: (name) => `Hola, ${name}. Te escribimos de Ruta Opta: dejaste tus datos en nuestra página para conocer más. ¿Fuiste tú? Si no fuiste tú, dinos y borramos tus datos de inmediato.`,
    en: (name) => `Hi, ${name}. We are writing from Ruta Opta: you left your details on our site to know more. Was it you? If it wasn't you, tell us and we will delete your data right away.`,
  };
  for (const [locale, { ContactNotice }] of Object.entries({ es, en })) {
    const email = buildContactEmail(ContactNotice, contact, { locale, policyVersion: '2026-12-17-draft', at });
    assert.ok(email.text.endsWith(first[locale](contact.name)), `${locale}: the text ends with the suggested message`);
    assert.ok(email.html.includes(htmlEscaped(first[locale](contact.name))), `${locale}: the html holds the suggested message`);
    // A name is inserted as typed, escaped in the html and never read as a replacement pattern
    const odd = buildContactEmail(ContactNotice, { ...contact, name: '$& <b>Ana</b> {name}' }, { locale, policyVersion: '2026-12-17-draft', at });
    assert.ok(odd.text.endsWith(first[locale]('$& <b>Ana</b> {name}')), `${locale}: the text keeps the name as typed`);
    assert.ok(odd.html.includes(htmlEscaped(first[locale]('$& <b>Ana</b> {name}'))), `${locale}: the html escapes the name`);
  }
});

const hrefsOf = (html) => [...html.matchAll(/<a\s[^>]*?href="([^"]*)"/g)].map(([, href]) => href);

test('the team notice links to a reply by email and to WhatsApp, built from the address and the digits alone', () => {
  const at = Date.UTC(2026, 11, 17, 19, 30, 0);
  for (const [locale, { ContactNotice }] of Object.entries({ es, en })) {
    const { html, text } = buildContactEmail(ContactNotice, { ...contact, email: 'ana.perez+ruta@correo.co', phone: '+573001234567' }, { locale, policyVersion: '2026-12-17-draft', at });
    assert.deepEqual(hrefsOf(html), ['mailto:ana.perez%2Bruta%40correo.co', 'https://wa.me/573001234567'], locale);
    assert.ok(html.includes(ContactNotice.links.email) && html.includes(ContactNotice.links.whatsapp), `${locale}: the link texts`);
    assert.doesNotMatch(text, /mailto:|wa\.me/, `${locale}: the plain text has no links`);
  }
});

test('a phone without its country code gets no WhatsApp link, because the digits could reach a stranger', () => {
  const at = Date.UTC(2026, 11, 17, 19, 30, 0);
  const { html } = buildContactEmail(es.ContactNotice, { ...contact, phone: '3001234567' }, { locale: 'es', policyVersion: '2026-12-17-draft', at });
  assert.deepEqual(hrefsOf(html), [`mailto:${encodeURIComponent(contact.email)}`]);
  assert.doesNotMatch(html, /wa\.me/);
});

test('a hostile name, entity, address or phone cannot break the notice or its links', () => {
  const at = Date.UTC(2026, 11, 17, 19, 30, 0);
  const hostile = '"><script>alert(1)</script><a href="javascript:alert(1)" onclick=\'x\'>';
  for (const [locale, { ContactNotice }] of Object.entries({ es, en })) {
    // The address passes validation with these characters in it (no space, one @); the phone is a plus and digits once validated
    const values = { ...contact, name: hostile, entity: `javascript:alert(1)" onmouseover="x ${hostile}`, email: `"><img/src=x/onerror=alert(1)>@x.co`, phone: '+573001234567' };
    const { html } = buildContactEmail(ContactNotice, values, { locale, policyVersion: '2026-12-17-draft', at });
    // Only our own tags exist, and none of them carries an attribute besides the ones we write
    const tags = [...html.matchAll(/<\/?([a-z0-9]+)([^>]*)>/gi)];
    assert.deepEqual([...new Set(tags.map(([, name]) => name.toLowerCase()))].sort(), ['a', 'body', 'h1', 'html', 'p', 'table', 'td', 'tr'], `${locale}: a tag that is not ours`);
    for (const [, , attributes] of tags) assert.doesNotMatch(attributes, /\son[a-z]+=|javascript:/i, `${locale}: ${attributes}`);
    // Exactly the two links we build, with nothing but the encoded address or the digits in them
    const hrefs = hrefsOf(html);
    assert.equal((html.match(/<a\s/g) ?? []).length, 2, `${locale}: a link that is not ours`);
    assert.deepEqual(hrefs, [`mailto:${encodeURIComponent(values.email)}`, 'https://wa.me/573001234567'], locale);
    for (const href of hrefs) assert.doesNotMatch(href, /["'<>\s]|javascript:/i, `${locale}: ${href}`);
    // What was typed appears only as escaped text
    assert.ok(html.includes('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;'), `${locale}: the name is escaped`);
    assert.ok(html.includes('javascript:alert(1)&quot; onmouseover=&quot;x'), `${locale}: the entity is escaped`);
  }
});

test('with the news box ticked nobody is subscribed until the confirmation link is opened', async () => {
  const { mailer, audience, waitlist } = setup();
  await waitlist.submitContact({ ...contact, newsletter: true }, 'es', ip);
  assert.equal(audience.contacts.size, 0);
  await waitlist.confirmSubscription(tokenOf(mailer, 1));
  assert.deepEqual([...audience.contacts.keys()], [contact.email]);
});
