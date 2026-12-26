import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import blogEn from '../apps/blog/messages/en.json' with { type: 'json' };
import blogEs from '../apps/blog/messages/es.json' with { type: 'json' };
import en from '../apps/landing/messages/en.json' with { type: 'json' };
import es from '../apps/landing/messages/es.json' with { type: 'json' };

// The parser next-intl reads every message with
const { parse, TYPE } = createRequire(import.meta.url)('@formatjs/icu-messageformat-parser');

const entries = (messages, prefix = '') =>
  Object.entries(messages).flatMap(([key, value]) => (typeof value === 'object' ? entries(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]]));
const keyPaths = (messages) => entries(messages).map(([key]) => key).sort();

for (const [app, english, spanish] of [
  ['landing', en, es],
  ['blog', blogEn, blogEs],
]) {
  test(`${app}: an English namespace is complete or absent`, () => {
    for (const [namespace, messages] of Object.entries(english)) {
      assert.ok(namespace in spanish, `en.json has a namespace that es.json lacks: ${namespace}`);
      assert.deepEqual(keyPaths(messages), keyPaths(spanish[namespace]), `en.json ${namespace} must have exactly the keys of es.json ${namespace}`);
    }
  });
}

test('blog: every namespace is in both languages', () => {
  assert.deepEqual(Object.keys(blogEn).sort(), Object.keys(blogEs).sort());
});

// What a message asks of its caller: its arguments with their kind, the choices of a select, and its tags. Plural categories are each language's own
const asked = (elements) =>
  elements.flatMap((element) => {
    if (element.type === TYPE.literal || element.type === TYPE.pound) return [];
    if (element.type === TYPE.tag) return [`<${element.value}>`, ...asked(element.children)];
    const options = element.options ? Object.entries(element.options) : [];
    return [`{${element.value}: ${TYPE[element.type]}${element.type === TYPE.select ? ` ${options.map(([name]) => name).sort()}` : ''}}`, ...options.flatMap(([, option]) => asked(option.value))];
  });
const contract = (message) => [...new Set(asked(parse(message)))].sort();

test('blog: a message takes the same values and the same tags in both languages', () => {
  const spanish = new Map(entries(blogEs));
  for (const [key, message] of entries(blogEn)) assert.deepEqual(contract(message), contract(spanish.get(key)), key);
});
