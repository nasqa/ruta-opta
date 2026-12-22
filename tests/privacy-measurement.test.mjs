import assert from 'node:assert/strict';
import { test } from 'node:test';
import en from '../apps/landing/messages/en.json' with { type: 'json' };
import es from '../apps/landing/messages/es.json' with { type: 'json' };

const locales = {
  es: {
    policy: es.Privacy,
    consent: es.Waitlist.consent,
    contact: es.Waitlist.contact,
    address: 'privacidad@rutaopta.org',
    businessDays: 'días hábiles',
    yearly: 'Una vez al año',
    ipAddress: 'dirección IP',
    notDeleted: 'no se borran automáticamente',
    ourNews: 'Para dejar de recibir nuestras novedades',
    everyEmail: /dejar de recibir correos|que trae cada uno/,
    linkCount: 'contar inscripciones por enlace',
    fields: ['nombre', 'correo electrónico', 'teléfono', 'entidad u organización'],
    adults: 'mayores de 18 años',
    channels: ['correo', 'teléfono', 'WhatsApp'],
    notices: 'avisos de nuevos contactos',
    newsList: ['confirmas tu correo', 'En esa lista tu teléfono y tu entidad', 'Guardamos la lista de novedades'],
    stopContact: 'dejemos de contactarte por correo, teléfono o WhatsApp',
    blogLinks: 'hacia el blog que tocas',
    blogProviders: ['Neon', 'Databricks, Inc.', 'Google LLC', 'Cloudflare, Inc.', 'Turnstile'],
    account: ['mayores de 18 años', '7 días', 'Puede aceptarla quien tenga el enlace', 'por fuera del blog', '30 días', '35 días', 'borrar tu cuenta', 'privacidad@rutaopta.org'],
    cookies: ['«es» o «en»', '7 días', '5 minutos', 'Turnstile'],
    ownDeletion: 'puedes borrarla tú mismo desde la página de tu cuenta.',
  },
  en: {
    policy: en.Privacy,
    consent: en.Waitlist.consent,
    contact: en.Waitlist.contact,
    address: 'privacy@rutaopta.org',
    businessDays: 'business days',
    yearly: 'Once a year',
    ipAddress: 'IP address',
    notDeleted: 'not deleted automatically',
    ourNews: 'To stop receiving our news',
    everyEmail: /stop receiving emails|link in any of them/,
    linkCount: 'count sign-ups per link',
    fields: ['name', 'email address', 'phone number', 'entity or organization'],
    adults: 'over 18',
    channels: ['email', 'phone', 'WhatsApp'],
    notices: 'new-contact notices',
    newsList: ['confirm your email address', 'On that list your phone number and entity', 'We keep the news list'],
    stopContact: 'stop contacting you by email, phone or WhatsApp',
    blogLinks: 'blog buttons and links you tap',
    blogProviders: ['Neon', 'Databricks, Inc.', 'Google LLC', 'Cloudflare, Inc.', 'Turnstile'],
    account: ['18 or over', '7 days', 'Whoever has the link can accept it', 'outside the blog', '30 days', '35 days', 'delete your account', 'privacy@rutaopta.org'],
    cookies: ['"es" or "en"', '7 days', '5 minutes', 'Turnstile'],
    ownDeletion: 'you can delete it yourself from your account page.',
  },
};

const paragraphs = (text) => text.split('\n\n');
const strings = (value) => (typeof value === 'object' ? Object.values(value).flatMap(strings) : [value]);

test('the policy has its sections in reading order, in both locales', () => {
  for (const [locale, { policy }] of Object.entries(locales)) {
    assert.deepEqual(Object.keys(policy.sections), ['controller', 'data', 'purpose', 'accounts', 'measurement', 'contact', 'processor', 'rights', 'requests'], locale);
  }
});

test('the measurement section names Plausible and the links it records, then every cookie, in two paragraphs', () => {
  for (const [locale, { policy, blogLinks, cookies }] of Object.entries(locales)) {
    const [measurement, cookie, ...rest] = paragraphs(policy.sections.measurement.text);
    assert.deepEqual(rest, [], `${locale}: more than two paragraphs`);
    assert.ok(measurement.includes('Plausible'), `${locale}: the first paragraph does not name Plausible`);
    assert.ok(measurement.includes(blogLinks), `${locale}: the first paragraph does not name the links to the blog`);
    assert.ok(cookie?.includes('cookie'), `${locale}: the second paragraph does not mention the cookies`);
    for (const fact of cookies) assert.ok(cookie.includes(fact), `${locale}: the second paragraph does not say "${fact}"`);
  }
});

// The blog's accounts (apps/blog): who may have one, how long each thing is kept, and how to delete it
test('the accounts section says who may have one, how long things are kept and how to delete it', () => {
  for (const [locale, { policy, account }] of Object.entries(locales)) {
    assert.equal(paragraphs(policy.sections.accounts.text).length, 6, `${locale}: paragraphs`);
    for (const fact of account) assert.ok(policy.sections.accounts.text.includes(fact), `${locale}: the accounts section does not say "${fact}"`);
    assert.ok(policy.sections.purpose.text.includes(policy.sections.accounts.title), `${locale}: the purpose section does not lead to the accounts section by its title`);
  }
});

test('the processor section names the company that processes the visit data, and the blog\'s providers', () => {
  for (const [locale, { policy, blogProviders: policyProviders }] of Object.entries(locales)) {
    assert.ok(policy.sections.processor.text.includes('Plausible Insights OÜ'), locale);
    for (const provider of policyProviders) assert.ok(policy.sections.processor.text.includes(provider), `${locale}: ${provider}`);
  }
});

test('the requests section says who attends, where to write and the terms in business days', () => {
  for (const [locale, { policy, address, businessDays }] of Object.entries(locales)) {
    const { text } = policy.sections.requests;
    assert.equal(paragraphs(text).length, 4, `${locale}: paragraphs`);
    for (const fact of ['Stephania Forero', address]) assert.ok(text.includes(fact), `${locale}: the requests section does not name ${fact}`);
    // In the order the text states them: a query and its extension, then a claim and its extension
    const terms = [...text.matchAll(new RegExp(`(\\d+) ${businessDays}`, 'g'))].map(([, days]) => Number(days));
    assert.deepEqual(terms, [10, 5, 15, 8], `${locale}: terms`);
  }
});

test('the controller section ends with the privacy address', () => {
  for (const [locale, { policy, address }] of Object.entries(locales)) {
    assert.ok(policy.sections.controller.text.endsWith(`${address}.`), locale);
  }
});

// The form asks for four things and the second paragraph says where they go; the policy is for adults; the sign-up protection comes fourth,
// and the blog's sign-in protection, which does keep the address, stays last
test('the data section names what the form asks, says it is for adults and ends with the two protections', () => {
  for (const [locale, { policy, ipAddress, notDeleted, fields, adults }] of Object.entries(locales)) {
    const [asked, kept, forAdults, protection, signIn, ...rest] = paragraphs(policy.sections.data.text);
    assert.deepEqual(rest, [], `${locale}: more than five paragraphs`);
    for (const field of fields) assert.ok(asked?.includes(field), `${locale}: the first paragraph does not name "${field}"`);
    assert.ok(kept?.includes(fields[3]) || kept?.includes(fields[2]), `${locale}: the second paragraph does not say what reaches the team`);
    assert.ok(forAdults?.includes(adults), `${locale}: the third paragraph does not say the form is for adults`);
    assert.ok(protection?.includes(ipAddress), `${locale}: the fourth paragraph does not name the IP address`);
    assert.ok(protection.includes(notDeleted), `${locale}: the fourth paragraph does not say the codes are not deleted automatically`);
    assert.ok(signIn?.includes('blog') && signIn.includes(ipAddress), `${locale}: the last paragraph does not say the blog's sign-in keeps the IP address`);
  }
});

test('the purpose and the providers say the contact request, the channels and the team notice', () => {
  for (const [locale, { policy, channels, notices }] of Object.entries(locales)) {
    for (const channel of channels) assert.ok(policy.sections.purpose.text.includes(channel), `${locale}: the purpose section does not name ${channel}`);
    assert.ok(policy.sections.processor.text.includes(notices), `${locale}: the providers section does not say "${notices}"`);
  }
});

test('the data, purpose and providers sections say the phone and the entity join the news list, once confirmed', () => {
  for (const [locale, { policy, newsList }] of Object.entries(locales)) {
    ['data', 'purpose', 'processor'].forEach((section, index) => assert.ok(policy.sections[section].text.includes(newsList[index]), `${locale}: ${section}`));
  }
});

test('the rights section says how to stop being contacted and how to delete a blog account', () => {
  for (const [locale, { policy, stopContact, address, ownDeletion }] of Object.entries(locales)) {
    assert.ok(policy.sections.rights.text.includes(stopContact), `${locale}: the rights section does not say "${stopContact}"`);
    assert.ok(policy.sections.rights.text.includes(`${address}. `), `${locale}: the rights section does not name the privacy address`);
    assert.ok(policy.sections.rights.text.endsWith(ownDeletion), `${locale}: the rights section must end with how to delete a blog account`);
  }
});

// The confirmation e-mail has no unsubscribe link, so the policy only promises one in the news
test('the rights section promises the unsubscribe link for the news, not for every e-mail', () => {
  for (const [locale, { policy, ourNews, everyEmail }] of Object.entries(locales)) {
    assert.doesNotMatch(policy.sections.rights.text, everyEmail, locale);
    assert.ok(policy.sections.rights.text.includes(ourNews), `${locale}: the rights section does not say "${ourNews}"`);
  }
});

test('the consent label names Ruta Opta and the count per link, with no link or other tag', () => {
  for (const [locale, { consent, linkCount }] of Object.entries(locales)) {
    for (const fact of ['(Ruta Opta)', linkCount]) assert.ok(consent.label.includes(fact), `${locale}: the consent label does not say "${fact}"`);
    assert.doesNotMatch(consent.label, /[<>]/, `${locale}: the consent label holds a tag`);
  }
});

test('the contact authorization names Ruta Opta, every channel and no tag', () => {
  for (const [locale, { contact, channels }] of Object.entries(locales)) {
    assert.ok(contact.label.includes('(Ruta Opta)'), `${locale}: the contact label does not name Ruta Opta`);
    assert.ok(contact.label.includes('Fundación Embajadores de la Paz'), `${locale}: the contact label does not name the foundation`);
    for (const channel of channels) assert.ok(contact.label.includes(channel), `${locale}: the contact label does not name ${channel}`);
    assert.doesNotMatch(contact.label, /[<>]/, `${locale}: the contact label holds a tag`);
  }
});

test('the consent notice holds the privacy address, the phone and one link to the policy', () => {
  for (const [locale, { consent, address }] of Object.entries(locales)) {
    assert.ok(consent.notice?.includes(address), `${locale}: the consent notice does not hold ${address}`);
    // \s also covers the no-break spaces that keep the number on one line
    assert.match(consent.notice, /\+57\s310\s587\s4657/, `${locale}: the consent notice does not hold the phone`);
    assert.equal([...consent.notice.matchAll(/<privacy>[^<>]+<\/privacy>/g)].length, 1, `${locale}: not exactly one <privacy> link`);
    assert.equal([...consent.notice.matchAll(/</g)].length, 2, `${locale}: another tag in the consent notice`);
  }
});

test('the consent messages never write OPTA without Ruta', () => {
  for (const [locale, { consent, contact }] of Object.entries(locales)) assert.doesNotMatch(JSON.stringify([consent, contact]), /(?<!Ruta )OPTA/, locale);
});

test('the effective line is dated and promises the yearly reminder', () => {
  for (const [locale, { policy, yearly }] of Object.entries(locales)) {
    assert.match(policy.effective, /\b\d{4}\b/, `${locale}: the effective line has no year`);
    assert.ok(policy.effective.includes(yearly), `${locale}: the effective line does not say "${yearly}"`);
  }
});

test('the policy never writes OPTA without Ruta, and has no placeholder left', () => {
  for (const [locale, { policy }] of Object.entries(locales)) {
    assert.doesNotMatch(JSON.stringify(policy), /(?<!Ruta )OPTA/, locale);
    assert.deepEqual(strings(policy).filter((text) => text.includes('[')), [], `${locale}: unfilled placeholders`);
  }
});
