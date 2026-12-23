import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import en from '../apps/landing/messages/en.json' with { type: 'json' };
import es from '../apps/landing/messages/es.json' with { type: 'json' };

const locales = { es, en };

const strings = (value) => (typeof value === 'object' ? Object.values(value).flatMap(strings) : [value]);
const at = (messages, path) => path.split('.').reduce((node, key) => node?.[key], messages);

const territoryKeys = ['quindio', 'risaralda', 'narino', 'caldas', 'valle', 'choco'];
const approachKeys = ['listen', 'recognize', 'connect', 'decide'];
const routeKeys = ['fund', 'join', 'partner'];
const homeKeys = [
  'metaTitle', 'metaDescription', 'ogAlt', 'ogTitle', 'ogDescription', 'title', 'lead', 'cta',
  'thesis.title', 'thesis.text', 'thesis.text2', 'thesis.territoriesLabel',
  ...territoryKeys.map((key) => `thesis.territories.${key}`),
  'methodTitle',
  ...['grow', 'create', 'connect'].flatMap((stage) => ['name', 'tagline', 'text'].map((field) => `stages.${stage}.${field}`)),
  'tourism.title', 'tourism.text', 'tourism.soon', 'tourism.status',
  'who.title', 'who.text', 'who.legalName', 'who.nit', 'who.representative', 'who.locality', 'who.region',
  'allies.title', 'allies.text', 'allies.ask', 'allies.byEmail', 'allies.byEmailFor',
  ...routeKeys.flatMap((route) => ['label', 'offer', 'cta', 'message', 'subject'].map((field) => `allies.routes.${route}.${field}`)),
  ...['opensNewTab', 'number'].map((field) => `allies.whatsapp.${field}`),
  'allies.email.address',
  ...['title', 'text', 'audience', 'cta', 'message', 'subject'].map((field) => `infancia.${field}`),
  'listTitle', 'listLead', 'privacyLink',
  'overline', 'ctaAllies', 'ctaNote',
  'thesis.stance', 'thesis.stanceAuthor', 'thesis.approachLabel',
  ...approachKeys.flatMap((key) => ['title', 'text'].map((field) => `thesis.approach.${key}.${field}`)),
  'places.title',
  'methodClosing', 'tourismOverline', 'tourismLink',
  ...['label', 'designed', 'decides', 'price'].map((field) => `tourismPrinciples.${field}`),
  'listPromise',
  ...['method', 'tourism', 'infancia'].map((id) => `media.${id}`),
];

const shellKeys = [
  ...['label', 'about', 'how', 'tourism', 'infancia', 'allies', 'blog'].map((key) => `sections.${key}`),
  'whatsappFloat.label', 'whatsappFloat.message',
  ...['initiative', 'privacy', 'email', 'mission', 'explore', 'contact', 'legal', 'whatsapp', 'whatsappNumber', 'infoEmail', 'instagram', 'instagramUrl', 'place', 'rights'].map(
    (key) => `footer.${key}`,
  ),
];

test('every home key is a non-empty string in both locales, and the retired keys are gone', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    for (const key of homeKeys) {
      const value = at(messages.Prelaunch, key);
      assert.ok(typeof value === 'string' && value.trim() !== '', `${locale}: Prelaunch.${key} is missing or empty`);
    }
    for (const retired of ['buildingTitle', 'territory', 'alliesFor', 'alliesWhatsappText', 'alliesEmailText', 'methodNote', 'alliesOther', 'copyEmail', 'copiedEmail']) assert.ok(!(retired in messages.Prelaunch), `${locale}: Prelaunch.${retired} must be removed`);
    // The territories carry no description and no status: only their names, which live under thesis.territories
    assert.deepEqual(Object.keys(messages.Prelaunch.places), ['title'], `${locale}: Prelaunch.places is only its title`);
    for (const retired of ['faq', 'methodLead']) assert.ok(!(retired in messages.Prelaunch), `${locale}: Prelaunch.${retired} was removed with its section`);
    for (const retired of ['places', 'method', 'faq']) assert.ok(!(retired in messages.SiteShell.sections), `${locale}: SiteShell.sections.${retired} was removed`);
  }
});

test('every shell key the home and the footer read is a non-empty string in both locales', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    for (const key of shellKeys) {
      const value = at(messages.SiteShell, key);
      assert.ok(typeof value === 'string' && value.trim() !== '', `${locale}: SiteShell.${key} is missing or empty`);
    }
  }
});

test('six territories in order in both locales', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    const { territories } = messages.Prelaunch.thesis;
    assert.deepEqual(Object.keys(territories), territoryKeys, `${locale}: territory keys and their order`);
    assert.deepEqual(Object.values(territories), ['Quindío', 'Risaralda', 'Nariño', 'Caldas', 'Valle del Cauca', 'Chocó'], `${locale}: territory names`);
  }
});

test('legal name, tax ID and representative in Prelaunch appear in Privacy controller text in both locales', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    const { legalName, nit, representative } = messages.Prelaunch.who;
    const controller = messages.Privacy.sections.controller.text;
    for (const fact of [legalName, nit, representative]) assert.ok(controller.includes(fact), `${locale}: the privacy policy does not name ${fact}`);
  }
});

test('contact constants identical across locales and well formed', () => {
  assert.equal(es.Prelaunch.allies.whatsapp.number, en.Prelaunch.allies.whatsapp.number);
  assert.equal(es.Prelaunch.allies.email.address, en.Prelaunch.allies.email.address);
  assert.match(es.Prelaunch.allies.whatsapp.number, /^57\d{10}$/);
  assert.match(es.Prelaunch.allies.email.address, /^[^\s@]+@rutaopta\.org$/);
});

// The footer, the allies' cards and the privacy policy name the same number and addresses: one changed alone would send
// people to a dead end
test('the footer, the allies and the policy agree on every contact, in both locales', () => {
  for (const [locale, { Prelaunch, SiteShell, Privacy }] of Object.entries(locales)) {
    const { footer } = SiteShell;
    assert.equal(footer.whatsappNumber, Prelaunch.allies.whatsapp.number, `${locale}: footer.whatsappNumber`);
    assert.equal(footer.whatsapp.replace(/\D/g, ''), footer.whatsappNumber, `${locale}: the visible WhatsApp number`);
    assert.equal(footer.infoEmail, Prelaunch.allies.email.address, `${locale}: footer.infoEmail`);
    // Each locale's footer names its own privacy address (privacidad@ in Spanish, privacy@ in English)
    assert.equal(footer.email, locale === 'es' ? Privacy.emailEs : Privacy.emailEn, `${locale}: footer.email is the policy's address`);
    const phone = footer.whatsapp.match(/\+[\d ]+\d/)?.[0];
    assert.ok(phone && Privacy.sections.controller.text.includes(phone), `${locale}: the policy names the phone ${phone}`);
    assert.ok(footer.rights.includes(Prelaunch.who.legalName) && footer.rights.includes('{year}'), `${locale}: footer.rights`);
    // The floating button names WhatsApp and warns that it opens a new tab
    assert.ok(SiteShell.whatsappFloat.label.includes('WhatsApp'), `${locale}: the floating WhatsApp button's label names WhatsApp`);
    // The floating button's message names the brand in full, and is not a section's message: it tells us the contact came from the button
    assert.ok(SiteShell.whatsappFloat.message.includes('Ruta Opta'), `${locale}: the floating button's message names Ruta Opta`);
    const sectionButtons = [...Object.values(Prelaunch.allies.routes), Prelaunch.infancia];
    for (const { message } of sectionButtons) assert.notEqual(SiteShell.whatsappFloat.message, message, `${locale}: the floating button's message is its own`);
    // Two links to WhatsApp on one page must not share a name: a section's button opens a written message, the floating one does not
    for (const { cta } of sectionButtons) {
      assert.notEqual(SiteShell.whatsappFloat.label, Prelaunch.allies.whatsapp.opensNewTab.replace('{label}', cta), `${locale}: the floating WhatsApp button needs a name of its own`);
    }
    // The profile is @stepha_gestorasocial; the visible text names the handle and the link goes to that profile
    assert.equal(footer.instagramUrl, 'https://www.instagram.com/stepha_gestorasocial/', `${locale}: footer.instagramUrl`);
    assert.ok(footer.instagram.includes('@stepha_gestorasocial'), `${locale}: the visible Instagram handle`);
    assert.ok(footer.place.startsWith(`${Prelaunch.who.locality}, ${Prelaunch.who.region}`), `${locale}: footer.place`);
  }
});

test('meta lengths', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    assert.ok(messages.Prelaunch.metaTitle.length <= 60, `${locale}: metaTitle is ${messages.Prelaunch.metaTitle.length} characters`);
    assert.ok(messages.Prelaunch.metaDescription.length <= 155, `${locale}: metaDescription is ${messages.Prelaunch.metaDescription.length} characters`);
  }
});

test('the card title is the headline without its period, and the card description fits a preview', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    const { title, ogTitle, ogDescription } = messages.Prelaunch;
    assert.equal(ogTitle, title.replace(/\.$/, ''), `${locale}: ogTitle`);
    // WhatsApp shows about 80 to 100 characters and other previews cut near 125
    assert.ok(ogDescription.length >= 90 && ogDescription.length <= 110, `${locale}: ogDescription is ${ogDescription.length} characters`);
  }
});

test('the meta title is the approved one in each language', () => {
  assert.equal(es.Prelaunch.metaTitle, 'Ruta Opta · Talento y turismo comunitario en Colombia');
  assert.equal(en.Prelaunch.metaTitle, 'Ruta Opta · Talent and community tourism in Colombia');
});

test('no Quindío-first line', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    for (const text of strings(messages.Prelaunch)) assert.doesNotMatch(text, /empezar por el Quindío|starting in Quindío/i, `${locale}: ${text}`);
  }
});

// The course organizer is never named on the page. Not even here: the words are compared by their SHA-256, so the public
// repository does not carry the name either
const unnamedWords = new Set(['c64eedc706c31b5866793dbbbc238b8eb5e7fca08d9b2b1f85742d448629029a']);
const sha256 = (word) => createHash('sha256').update(word).digest('hex');

test('Opta alone is always written OPTA, and the course organizer is never named', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    for (const text of strings(messages.Prelaunch)) {
      const bare = [...text.matchAll(/(?<!Ruta )\bopta\b/gi)].map(([word]) => word).filter((word) => word !== 'OPTA');
      assert.deepEqual(bare, [], `${locale}: a bare "Opta" that is not OPTA in: ${text}`);
      const named = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => unnamedWords.has(sha256(word)));
      assert.deepEqual(named, [], `${locale}: names the course organizer in: ${text}`);
    }
  }
});

test('the WhatsApp link announces its new tab around the visible label', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    assert.match(messages.Prelaunch.allies.whatsapp.opensNewTab, /^\{label\} \(.+\)$/, `${locale}: opensNewTab wraps {label}`);
  }
});

// A lead's first message is written for its kind of ally: each route has its own text and subject, in both locales
test('every ally route has its own label, message, subject and call to action, and so does the childhood section', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    const { Prelaunch } = messages;
    assert.deepEqual(Object.keys(Prelaunch.allies.routes), routeKeys, `${locale}: route keys and their order`);
    const buttons = [...Object.values(Prelaunch.allies.routes), Prelaunch.infancia];
    for (const field of ['message', 'subject', 'cta']) {
      const values = buttons.map((button) => button[field]);
      assert.equal(new Set(values).size, values.length, `${locale}: two buttons share the same ${field}`);
    }
    const labels = Object.values(Prelaunch.allies.routes).map(({ label }) => label);
    assert.equal(new Set(labels).size, labels.length, `${locale}: two routes share the same label`);
  }
});

// The owner's words, kept as written: where they say only "OPTA", it stays OPTA in capitals (the brand guard above)
test('the owner\'s Spanish wording for the allies\' introduction and the childhood section is kept', () => {
  const { allies, infancia } = es.Prelaunch;
  assert.equal(allies.text, 'Hay muchas formas de transformar un territorio. Elige cómo quieres conectar con OPTA y hagamos que las oportunidades lleguen más lejos.');
  assert.equal(allies.routes.fund.cta, 'Quiero financiar o patrocinar');
  assert.equal(allies.routes.join.cta, 'Quiero ser voluntario o participar');
  assert.equal(allies.routes.partner.cta, 'Quiero ser aliado');
  assert.equal(infancia.title, 'OPTA por la Infancia');
  assert.equal(
    infancia.text,
    'Impulsamos oportunidades para que niños, niñas y adolescentes crezcan, descubran sus talentos y desarrollen sus capacidades a través de experiencias educativas, artísticas y lúdicas que fortalecen su bienestar, sus sueños y sus proyectos de vida.',
  );
  assert.equal(es.SiteShell.sections.infancia, 'OPTA Infancia');
});

// The other places where the owner's text says only "OPTA", in capitals, in the home and in the menu
test('the owner\'s Spanish wording keeps OPTA in capitals where it stands alone', () => {
  const { Prelaunch, SiteShell } = es;
  assert.ok(Prelaunch.lead.startsWith('En OPTA conectamos personas'), 'the hero lead');
  assert.equal(Prelaunch.methodTitle, 'Metodología OPTA: Crecer, Crear y Conectar');
  assert.equal(Prelaunch.tourism.title, 'OPTA Turismo Vivo');
  assert.ok(Prelaunch.allies.routes.fund.offer.endsWith('proyectos e iniciativas de OPTA.'), 'the fund card');
  assert.equal(SiteShell.sections.tourism, 'OPTA Turismo');
});

test('the privacy policy covers what an ally tells us by WhatsApp or email, in both locales', () => {
  for (const [locale, messages] of Object.entries({ es, en })) {
    assert.ok('contact' in messages.Privacy.sections, `${locale}: Privacy.sections.contact is missing`);
    const { text } = messages.Privacy.sections.contact;
    for (const fact of ['WhatsApp', 'info@rutaopta.org', 'privac']) assert.ok(text.includes(fact), `${locale}: the contact section does not mention ${fact}`);
  }
});

test('the privacy policy says a minor is written about by a parent or representative, in the channel families use', () => {
  const ends = { es: 'Si nos escribes por un menor de edad, hazlo tú, como madre, padre o representante.', en: 'If you write to us about a minor, please do so yourself, as a parent or legal guardian.' };
  for (const [locale, messages] of Object.entries({ es, en })) assert.ok(messages.Privacy.sections.contact.text.endsWith(ends[locale]), `${locale}: the contact section does not end with the minors sentence`);
});
