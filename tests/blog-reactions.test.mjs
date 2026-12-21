import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog/src');
const reactions = join(blog, 'modules/reactions');

const { takeSupportIntent, withSupportIntent } = await import(join(reactions, 'intent.ts'));
const { postInput, supportInput } = await import(join(reactions, 'input.ts'));
const { burst } = await import(join(reactions, 'burst.ts'));
const { safeNextPath } = await import(join(blog, 'modules/accounts/safe-next.ts'));
const { can } = await import(join(blog, 'shared/auth/policy.ts'));
const { tags } = await import(join(blog, 'shared/cache-tags.ts'));

const post = '/es/blog/first-steps-on-a-learning-path';
const id = '019b76da-a800-7000-8000-028afc438c1c';

test('the sign-in return marks the post and its anchor, and the sign-in accepts it as a same-site path', () => {
  const next = withSupportIntent(post);
  assert.equal(next, `${post}?apoyo=1#apoyo`);
  assert.equal(safeNextPath(next, '/es/blog'), next);
});

test('the marker is added next to the query a path already has', () => {
  assert.equal(withSupportIntent(`${post}?utm_source=whatsapp`), `${post}?utm_source=whatsapp&apoyo=1#apoyo`);
});

test('taking the marker gives the address back without it, and keeps the rest', () => {
  assert.deepEqual(takeSupportIntent(`https://www.rutaopta.org${post}?apoyo=1#apoyo`), { intent: true, clean: `${post}#apoyo` });
  assert.deepEqual(takeSupportIntent(`https://www.rutaopta.org${post}?utm_source=whatsapp&apoyo=1#apoyo`), { intent: true, clean: `${post}?utm_source=whatsapp#apoyo` });
  assert.deepEqual(takeSupportIntent(`https://www.rutaopta.org${post}`), { intent: false, clean: post });
});

test('only the exact marker counts as an intent', () => {
  for (const value of ['0', '', 'true', '11', 'yes']) assert.equal(takeSupportIntent(`https://www.rutaopta.org${post}?apoyo=${value}`).intent, false, value);
});

test('the actions take a post id and a desired state, and nothing else gets through', () => {
  assert.deepEqual(supportInput.parse({ postId: id, supported: true }), { postId: id, supported: true });
  assert.deepEqual(postInput.parse({ postId: id }), { postId: id });
  for (const bad of [null, undefined, 'x', {}, { postId: id }, { postId: 'not-a-uuid', supported: true }, { postId: id, supported: 'true' }, { postId: id, supported: 1 }, { postId: ['a'], supported: false }]) {
    assert.equal(supportInput.safeParse(bad).success, false, JSON.stringify(bad));
  }
  assert.equal(postInput.safeParse({ postId: `${id}x` }).success, false);
});

test('the burst limit is a window of seconds and a count', () => {
  assert.ok(Number.isInteger(burst.windowSeconds) && burst.windowSeconds > 0);
  assert.ok(Number.isInteger(burst.max) && burst.max >= 2);
});

test('only a signed-in person may react, whatever the role', () => {
  assert.equal(can(null, 'react'), false);
  for (const role of ['reader', 'contributor', 'editor', 'admin']) assert.equal(can({ userId: 'u', role, authorId: null }, 'react'), true, role);
});

test('the count is cached under the post-scoped tag every write invalidates', () => {
  assert.equal(tags.reactions(id), `reactions:${id}`);
});
