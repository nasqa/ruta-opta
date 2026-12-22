import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');

const { can, roles } = await import(join(blog, 'src/shared/auth/policy.ts'));
const { mayCreateAccount, providerEmailVerified } = await import(join(blog, 'src/shared/auth/allowlist.ts'));
const { role: roleEnum } = await import(join(blog, 'src/shared/db/schema.ts'));

const actor = (role, authorId = null) => ({ userId: `user-${role}`, role, authorId });
const reader = actor('reader');
const contributor = actor('contributor', 'author-contributor');
const editor = actor('editor', 'author-editor');
const admin = actor('admin', 'author-admin');
const own = { createdById: contributor.userId, authorIds: [contributor.authorId] };
const someoneElses = { createdById: 'user-other', authorIds: ['author-other'] };

test('the roles are the database enum, lowest first', () => {
  assert.deepEqual([...roles], roleEnum.enumValues);
});

test('nobody signed in can do anything', () => {
  for (const action of ['post:create', 'post:publish', 'team:view', 'react']) assert.equal(can(null, action), false, action);
  assert.equal(can(null, 'post:edit', own), false);
  assert.equal(can(null, 'invite:create', { role: 'contributor' }), false);
});

test('any signed-in person may react, a plain reader included', () => {
  for (const who of [reader, contributor, editor, admin]) assert.equal(can(who, 'react'), true, who.role);
});

test('a reader writes and publishes nothing', () => {
  assert.equal(can(reader, 'post:create'), false);
  assert.equal(can(reader, 'post:edit', { createdById: reader.userId, authorIds: [] }), false);
  assert.equal(can(reader, 'post:submit', { createdById: reader.userId, authorIds: [] }), false);
  assert.equal(can(reader, 'post:publish'), false);
});

test('a contributor creates, edits and submits only the posts they created or co-author', () => {
  assert.equal(can(contributor, 'post:create'), true);
  for (const action of ['post:edit', 'post:submit']) {
    assert.equal(can(contributor, action, own), true, `${action} own`);
    assert.equal(can(contributor, action, { createdById: 'user-other', authorIds: [contributor.authorId] }), true, `${action} as co-author`);
    assert.equal(can(contributor, action, { createdById: contributor.userId, authorIds: [] }), true, `${action} created, not yet on the byline`);
    assert.equal(can(contributor, action, someoneElses), false, `${action} someone else's`);
  }
});

test('a contributor without a byline owns only what they created', () => {
  const invitedNotAccepted = actor('contributor', null);
  assert.equal(can(invitedNotAccepted, 'post:edit', { createdById: 'user-other', authorIds: [null] }), false);
  assert.equal(can(invitedNotAccepted, 'post:edit', { createdById: invitedNotAccepted.userId, authorIds: [] }), true);
});

test('a contributor never publishes or unpublishes', () => {
  assert.equal(can(contributor, 'post:publish'), false);
  assert.equal(can(contributor, 'post:unpublish'), false);
});

test('editors and admins publish, unpublish and manage topics and territories', () => {
  for (const who of [editor, admin]) for (const action of ['post:publish', 'post:unpublish', 'taxonomy:manage', 'team:view']) assert.equal(can(who, action), true, `${who.role} ${action}`);
  for (const action of ['taxonomy:manage', 'team:view']) assert.equal(can(contributor, action), false, `contributor ${action}`);
});

// A decision the brief left open: editors review and correct what contributors write, so they may edit and submit any post
test('editors and admins edit and submit any post, not only their own', () => {
  for (const who of [editor, admin]) for (const action of ['post:edit', 'post:submit']) assert.equal(can(who, action, someoneElses), true, `${who.role} ${action}`);
});

test('an editor invites contributors only; an admin invites any publisher role', () => {
  assert.equal(can(editor, 'invite:create', { role: 'contributor' }), true);
  for (const role of ['editor', 'admin', 'reader']) assert.equal(can(editor, 'invite:create', { role }), false, `editor invites ${role}`);
  for (const role of ['contributor', 'editor', 'admin']) assert.equal(can(admin, 'invite:create', { role }), true, `admin invites ${role}`);
  assert.equal(can(admin, 'invite:create', { role: 'reader' }), false, 'nobody is invited as a reader');
  for (const who of [reader, contributor]) assert.equal(can(who, 'invite:create', { role: 'contributor' }), false, `${who.role} invites`);
});

test('revoking an invitation follows the same rule as creating it', () => {
  assert.equal(can(editor, 'invite:revoke', { role: 'contributor' }), true);
  assert.equal(can(editor, 'invite:revoke', { role: 'editor' }), false);
  assert.equal(can(admin, 'invite:revoke', { role: 'editor' }), true);
  assert.equal(can(contributor, 'invite:revoke', { role: 'contributor' }), false);
});

test('only the addresses on the allowlist may create an account while sign-up is closed', () => {
  const closed = { allowlist: 'Editor@Example.test, writer@example.test', open: false };
  assert.equal(mayCreateAccount('editor@example.test', closed), true);
  assert.equal(mayCreateAccount('  WRITER@example.TEST ', closed), true);
  assert.equal(mayCreateAccount('stranger@example.test', closed), false);
  assert.equal(mayCreateAccount('editor@example.test.evil', closed), false);
});

test('closed sign-up with no allowlist admits nobody, and open sign-up admits everybody', () => {
  assert.equal(mayCreateAccount('editor@example.test', { allowlist: undefined, open: false }), false);
  assert.equal(mayCreateAccount('editor@example.test', { allowlist: ' , ', open: false }), false);
  assert.equal(mayCreateAccount('anyone@example.test', { allowlist: undefined, open: true }), true);
});

test('a provider that says the address is unverified is refused; one that says nothing is not', () => {
  assert.equal(providerEmailVerified({ email_verified: false }), false);
  assert.equal(providerEmailVerified({ email_verified: true }), true);
  assert.equal(providerEmailVerified(undefined), true);
});

test('the trash: whoever started a post, or an editor; a published one only by an editor', () => {
  const mine = { createdById: contributor.userId, authorIds: [], published: false };
  assert.equal(can(contributor, 'post:trash', mine), true);
  assert.equal(can(contributor, 'post:trash', { ...mine, published: true }), false);
  assert.equal(can(contributor, 'post:trash', { createdById: 'user-other', authorIds: [contributor.authorId], published: false }), false, 'a co-author does not throw away what someone else started');
  for (const who of [editor, admin]) assert.equal(can(who, 'post:trash', { ...mine, createdById: 'user-other', published: true }), true, who.role);
  assert.equal(can(reader, 'post:trash', { ...mine, createdById: reader.userId }), false);
});

test('whoever writes makes labels; only an admin manages members', () => {
  for (const [who, allowed] of [[reader, false], [contributor, true], [editor, true], [admin, true]]) assert.equal(can(who, 'label:create'), allowed, who.role);
  for (const [who, allowed] of [[reader, false], [contributor, false], [editor, false], [admin, true]]) assert.equal(can(who, 'member:manage'), allowed, who.role);
});
