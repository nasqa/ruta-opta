import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import './next-resolution.mjs';

// A real Postgres 17 in this process (PGlite) with the app's migrations, for the media lifecycle and the withdraw action: the jsonpath that finds a
// picture in a body, the "shown by a published revision" subquery and the transactions all run as SQL
const blog = join(import.meta.dirname, '../../apps/blog');
const at = (path) => import(join(blog, 'src', path));

export const world = {
  schema: await at('shared/db/schema.ts'),
  lifecycle: await at('modules/media/lifecycle.ts'),
  preview: await at('modules/media/preview.ts'),
  withdraw: await at('modules/editor/withdraw.ts'),
  card: await at('modules/editor/card-store.ts'),
  uploads: await at('modules/media/uploads.ts'),
  stage: await at('modules/media/stage-upload.ts'),
  variants: await at('shared/media-variants.ts'),
  keys: await at('shared/adapters/storage-keys.ts'),
  ports: await at('shared/adapters/ports.ts'),
};
const { schema, keys, ports } = world;

export const openDatabase = async () => {
  const client = new PGlite();
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: join(blog, 'drizzle') });

  return { client, db };
};

// An in-memory StoragePort that holds to the real adapters' rules: a key must have the shape assertStorageKey accepts, and only media/ and og/
// objects have a public address
export const memoryStorage = () => {
  const objects = new Map();
  let failDeletes = false;

  return {
    objects,
    failDeletes: (value) => void (failDeletes = value),
    presignUpload: async () => {
      throw new Error('not used here');
    },
    get: async (key, maxBytes = Number.POSITIVE_INFINITY) => {
      const found = objects.get(keys.assertStorageKey(key));
      if (found && found.body.length > maxBytes) throw new ports.ObjectTooLargeError(maxBytes);

      return found?.body ?? null;
    },
    put: async (key, body, contentType, cacheControl) => {
      objects.set(keys.assertStorageKey(key), { body, contentType, cacheControl });

      return { key, contentType, bytes: body.length };
    },
    delete: async (key) => {
      if (failDeletes) throw new Error('storage down');
      objects.delete(keys.assertStorageKey(key));
    },
    publicUrl: (key) => {
      if (!keys.isPublicKey(key)) throw new Error('storage: only media/ and og/ objects are public');

      return `https://media.example.test/${key}`;
    },
  };
};

let counter = 0;
export const makeUser = async (db, role = 'contributor') => {
  counter += 1;
  const [user] = await db.insert(schema.users).values({ name: `Person ${counter}`, email: `person-${counter}@example.test`, role }).returning();

  return { userId: user.id, role, authorId: null };
};

export const makeAuthor = async (db, actor) => {
  counter += 1;
  const [author] = await db.insert(schema.authors).values({ userId: actor.userId, handle: `author-${counter}`, displayName: 'Sample Author' }).returning();

  return { author, actor: { ...actor, authorId: author.id } };
};

const sizes = [640, 1280];
// An upload as the finish step leaves it: ready, with its variants at the staged keys and, in storage, their bytes
export const makeUpload = async (db, storage, { owner, postId = null, staged = true, alt = 'A hill at dusk', people = false } = {}) => {
  const id = randomUUID();
  const variants = sizes.flatMap((width) => ['webp', 'jpeg'].map((format) => ({ key: staged ? world.variants.stagedVariantKey(id, width, format) : world.variants.variantKey(id, width, format), width, height: width / 2, format, bytes: 8 })));
  const [row] = await db
    .insert(schema.mediaAssets)
    .values({
      id,
      ownerUserId: owner?.userId ?? null,
      postId,
      kind: 'upload',
      status: 'ready',
      originalKey: null,
      variants,
      width: 1280,
      height: 640,
      alt,
      peoplePresence: people ? 'authorized' : 'none',
      authorizationRef: people ? 'archive-ref-1' : null,
    })
    .returning();
  for (const variant of variants) await storage.put(variant.key, new TextEncoder().encode(`${variant.format}-${variant.width}`), variant.format === 'webp' ? 'image/webp' : 'image/jpeg', 'private, no-store');

  return row;
};

export const imageNode = (mediaId) => ({ type: 'image', attrs: { mediaId, alt: 'A hill at dusk', width: 1280, height: 640 } });
export const bodyWith = (...mediaIds) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Some words' }] }, ...mediaIds.map(imageNode)] });

export const makePost = async (db, { createdBy, body = bodyWith(), coverMediaId = null, authorIds = [] } = {}) => {
  const [post] = await db
    .insert(schema.posts)
    .values({ title: 'A title about learning paths', summary: 'A short summary of the post.', createdById: createdBy?.userId, body, coverMediaId, draftTaxonomy: { authorIds, termIds: [], primaryTopicId: null } })
    .returning();

  return post;
};

// What a publish leaves: a revision with the body and cover, and the post pointing at it
export const publishPost = async (db, post, { body = post.body, coverMediaId = post.coverMediaId, slug = `post-${randomUUID().slice(0, 8)}` } = {}) => {
  const [revision] = await db
    .insert(schema.postRevisions)
    .values({ postId: post.id, kind: 'published', title: post.title, summary: post.summary, body, format: 'story', coverMediaId, taxonomy: { authorIds: [], termIds: [], primaryTopicId: null } })
    .returning();
  const now = new Date();
  await db.update(schema.posts).set({ status: 'published', slug, publishedRevisionId: revision.id, firstPublishedAt: now, lastPublishedAt: now }).where(eq(schema.posts.id, post.id));

  return revision;
};

// A CDN purge that records the keys it was asked for. While `failing` is set it throws like the real adapter does on a refusal, with the status a
// column may keep and a message that must never be kept
export const recordingPurge = () => {
  const calls = [];
  const purge = async (publicKeys) => {
    if (purge.failing) throw Object.assign(new Error('cache purge: Cloudflare answered 503'), { name: 'CachePurgeError', status: 503 });
    calls.push([...publicKeys]);
  };
  purge.calls = calls;
  purge.failing = false;

  return purge;
};

export const pendingCleanup = (db) => db.select().from(schema.mediaCleanup);
