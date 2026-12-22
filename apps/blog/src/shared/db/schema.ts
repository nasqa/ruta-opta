import { type AnyPgColumn, bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { newId } from './ids';

// One-way doors live here: internal UUIDv7 ids, identity keyed on users.id (never a provider id), immutable author handles (trigger in the
// migration), one slug registry per entity kind (slug_history), ordered co-authors, one terms table with a kind column, merge instead of delete
const id = () => uuid('id').primaryKey().$defaultFn(newId);
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at('created_at').notNull().defaultNow();
const updatedAt = () => at('updated_at').notNull().defaultNow().$onUpdate(() => new Date());
const slugPattern = sql.raw(`'^[a-z0-9]+(-[a-z0-9]+)*$'`);

export const role = pgEnum('role', ['reader', 'contributor', 'editor', 'admin']);
export const postStatus = pgEnum('post_status', ['draft', 'in_review', 'published', 'unpublished']);
export const postFormat = pgEnum('post_format', ['story', 'news', 'opinion', 'report', 'guide']);
export const termKind = pgEnum('term_kind', ['topic', 'territory']);
export const termStatus = pgEnum('term_status', ['active', 'merged', 'retired']);
export const slugEntity = pgEnum('slug_entity', ['post', 'topic', 'territory']);
export const reactionKind = pgEnum('reaction_kind', ['apoyo']);
export const mediaKind = pgEnum('media_kind', ['upload', 'illustration', 'og']);
export const mediaStatus = pgEnum('media_status', ['pending', 'processing', 'ready', 'rejected']);
export const peoplePresence = pgEnum('people_presence', ['none', 'authorized']);
export const revisionKind = pgEnum('revision_kind', ['snapshot', 'submitted', 'published', 'conflict']);
export const generationStatus = pgEnum('generation_status', ['pending', 'succeeded', 'failed', 'deferred']);

// Better Auth's models (property names are its field names; ids come from advanced.database.generateId = newId)
export const users = pgTable('users', {
  id: id(),
  name: text('name').notNull(),
  // Always lowercase (users and invites alike), so invites match and the open-invite index holds
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  // Set only on the server (Better Auth additionalFields with input: false); invites raise it, nothing a client sends can
  role: role('role').notNull().default('reader'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    token: text('token').notNull().unique(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: at('expires_at').notNull(),
    // Kept null by a databaseHooks.session.create hook: no IP address or user agent is stored with a session
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: at('access_token_expires_at'),
    refreshTokenExpiresAt: at('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('accounts_provider_account_idx').on(t.providerId, t.accountId), index('accounts_user_idx').on(t.userId)],
);

export const verifications = pgTable(
  'verifications',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: at('expires_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
);

export const authRateLimits = pgTable('auth_rate_limits', {
  id: id(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

// Publishers are invited: accepting raises the role and creates the author profile with the handle chosen here
export const invites = pgTable(
  'invites',
  {
    id: id(),
    email: text('email').notNull(),
    role: role('role').notNull(),
    handle: text('handle'),
    displayName: text('display_name'),
    tokenHash: text('token_hash').notNull().unique(),
    invitedById: uuid('invited_by_id').references(() => users.id, { onDelete: 'set null' }),
    acceptedUserId: uuid('accepted_user_id').references(() => users.id, { onDelete: 'set null' }),
    expiresAt: at('expires_at').notNull(),
    acceptedAt: at('accepted_at'),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('invites_open_email_idx').on(t.email).where(sql`${t.acceptedAt} is null and ${t.revokedAt} is null`),
    check('invites_publisher_role', sql`${t.role} <> 'reader'`),
  ],
);

// The public byline. user_id is null once the person deletes the account: their published posts stay under the profile
export const authors = pgTable(
  'authors',
  {
    id: id(),
    userId: uuid('user_id').unique().references(() => users.id, { onDelete: 'set null' }),
    handle: text('handle').notNull().unique(),
    displayName: text('display_name').notNull(),
    bio: text('bio').notNull().default(''),
    avatarMediaId: uuid('avatar_media_id').references((): AnyPgColumn => mediaAssets.id, { onDelete: 'set null' }),
    retiredAt: at('retired_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check('authors_handle_format', sql`${t.handle} ~ ${slugPattern} and char_length(${t.handle}) between 3 and 30`)],
);

export const terms = pgTable(
  'terms',
  {
    id: id(),
    kind: termKind('kind').notNull(),
    parentId: uuid('parent_id').references((): AnyPgColumn => terms.id),
    // DANE DIVIPOLA code, territories only: Chocó 27, Quindío 63, Valle del Cauca 76. Stable; names and slugs may change
    divipolaCode: text('divipola_code').unique(),
    sortOrder: integer('sort_order').notNull().default(0),
    status: termStatus('status').notNull().default('active'),
    mergedIntoId: uuid('merged_into_id').references((): AnyPgColumn => terms.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('terms_divipola_territory', sql`(${t.kind} = 'territory') = (${t.divipolaCode} is not null)`),
    check('terms_merged_target', sql`(${t.status} = 'merged') = (${t.mergedIntoId} is not null)`),
  ],
);

export const termTranslations = pgTable(
  'term_translations',
  {
    termId: uuid('term_id').notNull().references(() => terms.id, { onDelete: 'cascade' }),
    locale: text('locale').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description').notNull().default(''),
  },
  (t) => [primaryKey({ columns: [t.termId, t.locale] }), index('term_translations_slug_idx').on(t.locale, t.slug), check('term_translations_slug_format', sql`${t.slug} ~ ${slugPattern}`)],
);

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: id(),
    ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    postId: uuid('post_id').references((): AnyPgColumn => posts.id, { onDelete: 'set null' }),
    kind: mediaKind('kind').notNull(),
    status: mediaStatus('status').notNull().default('pending'),
    // The private upload key; deleted from storage and set null once the public variants exist
    originalKey: text('original_key'),
    // Processed, metadata-free variants: [{ key, width, height, format, bytes }]
    variants: jsonb('variants').$type<{ key: string; width: number; height: number; format: string; bytes: number }[]>().notNull().default([]),
    width: integer('width'),
    height: integer('height'),
    contentHash: text('content_hash'),
    alt: text('alt').notNull().default(''),
    // Null: nobody was asked whether people appear, which is every upload since the writer's redesign. The two values are answers given before it, and
    // the reference of an authorization goes with the second
    peoplePresence: peoplePresence('people_presence'),
    authorizationRef: text('authorization_ref'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: at('deleted_at'),
  },
  (t) => [check('media_authorized_ref', sql`${t.peoplePresence} = 'none' or ${t.authorizationRef} is not null`), index('media_owner_idx').on(t.ownerUserId)],
);

// A post holds its working draft; readers see the revision it points to (published_revision_id)
export const posts = pgTable(
  'posts',
  {
    id: id(),
    locale: text('locale').notNull().default('es'),
    // Links a post to its versions in other locales (hreflang); null until a translation exists
    translationGroupId: uuid('translation_group_id'),
    status: postStatus('status').notNull().default('draft'),
    format: postFormat('format').notNull().default('story'),
    // Free while a draft; locked at first publish (renames are an admin action that writes slug_history)
    slug: text('slug'),
    title: text('title').notNull().default(''),
    summary: text('summary').notNull().default(''),
    body: jsonb('body').notNull().default({ type: 'doc', content: [] }),
    coverMediaId: uuid('cover_media_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    // The cover's description as the writer typed it for this post; null for a cover set by the illustrations, whose own record has it
    coverAlt: text('cover_alt'),
    // Published state: post_terms, post_authors and primary_topic_id change only in the publish and unpublish actions. The working draft's
    // choices live in draft_taxonomy, so editing a published post changes nothing public until it is published again
    primaryTopicId: uuid('primary_topic_id').references(() => terms.id),
    draftTaxonomy: jsonb('draft_taxonomy')
      .$type<{ authorIds: string[]; termIds: string[]; primaryTopicId: string | null }>()
      .notNull()
      .default({ authorIds: [], termIds: [], primaryTopicId: null }),
    publishedRevisionId: uuid('published_revision_id').references((): AnyPgColumn => postRevisions.id),
    firstPublishedAt: at('first_published_at'),
    lastPublishedAt: at('last_published_at'),
    // Content-hashed key of the current OG card in storage
    ogImageKey: text('og_image_key'),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: at('deleted_at'),
  },
  (t) => [
    uniqueIndex('posts_locale_slug_idx').on(t.locale, t.slug),
    index('posts_published_idx').on(t.lastPublishedAt.desc(), t.id.desc()).where(sql`${t.status} = 'published'`),
    check('posts_slug_format', sql`${t.slug} is null or ${t.slug} ~ ${slugPattern}`),
    check('posts_published_complete', sql`${t.status} <> 'published' or (${t.publishedRevisionId} is not null and ${t.slug} is not null and ${t.firstPublishedAt} is not null)`),
  ],
);

export const postRevisions = pgTable(
  'post_revisions',
  {
    id: id(),
    postId: uuid('post_id').notNull().references((): AnyPgColumn => posts.id, { onDelete: 'cascade' }),
    kind: revisionKind('kind').notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    body: jsonb('body').notNull(),
    format: postFormat('format').notNull(),
    coverMediaId: uuid('cover_media_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    // The cover's alt text as it was when the revision was made. A page reads it from here, never from the media record, so changing a record
    // changes nothing public until an editor publishes again
    coverAlt: text('cover_alt'),
    // The byline and terms as published with this revision (audit; readers use post_authors and post_terms)
    taxonomy: jsonb('taxonomy').$type<{ authorIds: string[]; termIds: string[]; primaryTopicId: string | null }>().notNull(),
    // Why an editor returned a submitted revision; null on every other one
    note: text('note'),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('post_revisions_post_idx').on(t.postId, t.createdAt.desc())],
);

// Every slug an entity ever had, its current one included: an old slug can never go to another entity, and resolves with one 308 to the current
export const slugHistory = pgTable(
  'slug_history',
  {
    entityType: slugEntity('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    locale: text('locale').notNull(),
    slug: text('slug').notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.entityType, t.locale, t.slug] }), index('slug_history_entity_idx').on(t.entityType, t.entityId)],
);

export const postTerms = pgTable(
  'post_terms',
  {
    postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    termId: uuid('term_id').notNull().references(() => terms.id),
  },
  (t) => [primaryKey({ columns: [t.postId, t.termId] }), index('post_terms_term_idx').on(t.termId, t.postId)],
);

// Ordered co-authors: position 0 is the first byline. The unique (post_id, position) is DEFERRABLE (migration SQL) so a reorder is one transaction
export const postAuthors = pgTable(
  'post_authors',
  {
    postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').notNull().references(() => authors.id),
    position: smallint('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.authorId] }), index('post_authors_author_idx').on(t.authorId, t.postId)],
);

// "Apoyo" needs a signed-in reader; deleting the account deletes the reader's reactions
export const reactions = pgTable(
  'reactions',
  {
    postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: reactionKind('kind').notNull().default('apoyo'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId, t.kind] }), index('reactions_post_idx').on(t.postId, t.kind)],
);

// Mirror of the versioned style presets in src/modules/illustrations/styles/*.json
export const styleVersions = pgTable(
  'style_versions',
  {
    id: id(),
    key: text('key').notNull(),
    version: integer('version').notNull(),
    preset: jsonb('preset').notNull(),
    checksum: text('checksum').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('style_versions_key_version_idx').on(t.key, t.version)],
);

export const generations = pgTable(
  'generations',
  {
    id: id(),
    postId: uuid('post_id').references(() => posts.id, { onDelete: 'set null' }),
    requestedById: uuid('requested_by_id').references(() => users.id, { onDelete: 'set null' }),
    styleVersionId: uuid('style_version_id').notNull().references(() => styleVersions.id),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    purpose: text('purpose').notNull().default('cover'),
    concept: jsonb('concept').notNull(),
    prompt: text('prompt').notNull(),
    status: generationStatus('status').notNull().default('pending'),
    // Provider cost in its own unit (credits) and, when known, in micro-dollars
    costCredits: integer('cost_credits'),
    costMicros: bigint('cost_micros', { mode: 'number' }),
    mediaAssetId: uuid('media_asset_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    chosen: boolean('chosen').notNull().default(false),
    // The description a writer gave the image: a draft. It reaches media_assets.alt only when an editor reviews it, and a published page reads the
    // alt of its revision (post_revisions.cover_alt, copied from media_assets.alt when an editor publishes), so nothing a contributor types
    // changes what a published post shows
    draftAlt: text('draft_alt').notNull().default(''),
    reviewedById: uuid('reviewed_by_id').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: at('reviewed_at'),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [index('generations_requester_idx').on(t.requestedById, t.createdAt), index('generations_created_idx').on(t.createdAt)],
);

// Fixed-window counters for our own actions (reactions, uploads, generations); keys never hold an address or an email in clear.
// Not Better Auth's rateLimit model (that is authRateLimits): Better Auth gets an explicit model map, never usePlural
export const actionLimits = pgTable(
  'action_limits',
  {
    key: text('key').notNull(),
    windowStart: at('window_start').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

// Who did what in the editorial flow (publish, role change, invite, merge); data holds ids, never personal data
export const auditEvents = pgTable(
  'audit_events',
  {
    id: id(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id'),
    data: jsonb('data').notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('audit_events_entity_idx').on(t.entityType, t.entityId)],
);

// Storage objects and CDN entries that still have to go, written in the same transaction as the change that made them unwanted (a tombstoned
// asset, an unpublished post, a replaced share card) and removed only once the objects are deleted and the CDN is told. No foreign keys on purpose:
// a row outlives the asset, the post and the user it came from. It holds object keys (an id and a width, never a name) and a reason code; last_error
// is an error name or an HTTP status, never a message. Whether a public copy may still go is decided when the row runs, not when it is written
export const mediaCleanup = pgTable(
  'media_cleanup',
  {
    id: id(),
    reason: text('reason').notNull(),
    // The assets the keys belong to (for the audit of what a row was for; liveness is read from the keys)
    mediaIds: uuid('media_ids').array().notNull().default(sql`'{}'::uuid[]`),
    objectKeys: text('object_keys').array().notNull().default(sql`'{}'::text[]`),
    // Public keys (media/, og/) whose URLs are purged from the CDN after the objects are gone
    purgeKeys: text('purge_keys').array().notNull().default(sql`'{}'::text[]`),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    createdAt: createdAt(),
    nextAttemptAt: at('next_attempt_at').notNull().defaultNow(),
  },
  (t) => [index('media_cleanup_due_idx').on(t.nextAttemptAt, t.createdAt)],
);
