import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import sharp from 'sharp';
import './next-resolution.mjs';

// A real Postgres 17 in this process (PGlite), with the app's own migrations: the caps and the choose transaction run on real SQL
const blog = join(import.meta.dirname, '../../apps/blog');
const dir = join(blog, 'src/modules/illustrations');
const { ObjectTooLargeError } = await import(join(blog, 'src/shared/adapters/ports.ts'));
const { assertStorageKey, isPublicKey } = await import(join(blog, 'src/shared/adapters/storage-keys.ts'));

export const modules = {
  schema: await import(join(blog, 'src/shared/db/schema.ts')),
  useCases: await import(join(dir, 'use-cases.ts')),
  repository: await import(join(dir, 'repository.ts')),
  types: await import(join(dir, 'types.ts')),
  styles: await import(join(dir, 'style-preset.ts')),
  sync: await import(join(dir, 'style-sync.ts')),
  standInProvider: await import(join(dir, 'provider-stand-in.ts')),
  standInDirector: await import(join(dir, 'art-director-stand-in.ts')),
};
const { schema, styles } = modules;

export const openDatabase = async () => {
  const client = new PGlite();
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: join(blog, 'drizzle') });
  await modules.sync.syncStyleVersions(client, styles.stylePresets.map(({ file }) => file), randomUUID);
  return { client, db };
};

export const resetGenerations = async (db) => {
  for (const table of [schema.generations, schema.mediaAssets, schema.actionLimits]) await db.delete(table);
  await db.update(schema.posts).set({ coverMediaId: null });
};

let counter = 0;
export const makeUser = async (db, role) => {
  counter += 1;
  const [user] = await db.insert(schema.users).values({ name: `Person ${counter}`, email: `person-${counter}@example.test`, role }).returning();
  return { userId: user.id, role, authorId: null };
};

// The person with a byline: the same actor, now carrying the author id the session would give them
export const makeAuthor = async (db, actor) => {
  counter += 1;
  const [author] = await db.insert(schema.authors).values({ userId: actor.userId, handle: `author-${counter}`, displayName: 'Sample Author' }).returning();
  return { author, actor: { ...actor, authorId: author.id } };
};

export const makePost = async (db, { createdBy, title = 'A title about learning paths', summary = 'A short summary of the post.', body, authorIds = [] } = {}) => {
  const [post] = await db
    .insert(schema.posts)
    .values({ title, summary, createdById: createdBy?.userId, ...(body && { body }), draftTaxonomy: { authorIds, termIds: [], primaryTopicId: null } })
    .returning();
  return post;
};

// An in-memory StoragePort that holds to the real adapters' rules: a key must have the shape assertStorageKey accepts, and only media/ and og/
// objects have a public address
export const memoryStorage = () => {
  const objects = new Map();
  return {
    objects,
    presignUpload: async () => {
      throw new Error('not used by illustrations');
    },
    get: async (key, maxBytes = Number.POSITIVE_INFINITY) => {
      const found = objects.get(assertStorageKey(key));
      if (found && found.body.length > maxBytes) throw new ObjectTooLargeError(maxBytes);
      return found?.body ?? null;
    },
    put: async (key, body, contentType, cacheControl) => {
      objects.set(assertStorageKey(key), { body, contentType, cacheControl });
      return { key, contentType, bytes: body.length };
    },
    delete: async (key) => void objects.delete(assertStorageKey(key)),
    publicUrl: (key) => {
      if (!isPublicKey(key)) throw new Error('storage: only media/ and og/ objects are public');
      return `https://media.example.test/${key}`;
    },
  };
};

// A provider that records what it was asked and draws a tiny image: fast enough for tests that render dozens
export const recordingProvider = ({ id = 'stand-in', fail } = {}) => {
  const requests = [];
  return {
    id,
    requests,
    render: async (request) => {
      requests.push(request);
      if (fail) throw fail;
      const bytes = await sharp({ create: { width: 64, height: 36, channels: 3, background: '#486743' } }).png().toBuffer();
      return { bytes, mime: 'image/png', model: 'fake-model', costCredits: 7 };
    },
  };
};

export const recordingDirector = (inner) => {
  const briefs = [];
  return { id: 'recording', briefs, propose: async (brief) => (briefs.push(brief), inner.propose(brief)) };
};

export const clock = (start = '2026-12-10T15:00:00Z') => {
  let time = new Date(start).getTime();
  return { now: () => new Date(time), advance: (ms) => void (time += ms), set: (iso) => void (time = new Date(iso).getTime()) };
};

export const build = ({ db, ...overrides }) => {
  const style = { preset: styles.activeStyle.preset, checksum: styles.activeStyle.checksum };
  const storage = overrides.storage ?? memoryStorage();
  const time = overrides.time ?? clock();
  const provider = overrides.provider ?? recordingProvider();
  const artDirector = overrides.artDirector ?? recordingDirector(modules.standInDirector.createStandInArtDirector(style.preset));
  const service = modules.useCases.createIllustrations({
    db,
    provider,
    placeholder: overrides.placeholder ?? recordingProvider(),
    artDirector,
    storage,
    style,
    caps: overrides.caps ?? { author: 100, global: 1000 },
    enabled: overrides.enabled ?? true,
    now: time.now,
  });
  return { service, storage, time, provider, artDirector };
};
