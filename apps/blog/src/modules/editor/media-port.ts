import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type * as schema from '@/shared/db/schema';

// What the media module does for the editor, handed in by the route (modules do not import each other). The pictures of an upload are private
// until a post that shows them is published. Everything that deletes is written down first: retireIn and eraseIn run inside the caller's
// transaction and only queue (they return the queued rows), and process runs those rows after that transaction commits
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Settled = { settled: boolean };

export type MediaPort = {
  guard: (mediaIds: string[], extraKeys?: string[]) => Promise<string | null>;
  release: (tx: Db, guardId: string) => Promise<void>;
  promote: (tx: Db, mediaIds: string[], guardId?: string | null) => Promise<void>;
  retireIn: (tx: Db, mediaIds: string[], extraKeys?: string[]) => Promise<string[]>;
  eraseIn: (tx: Db, mediaIds: string[], extraKeys?: string[]) => Promise<string[]>;
  process: (rowIds: string[]) => Promise<Settled>;
  uploadsOf: (reader: Db, userId: string) => Promise<string[]>;
  unshown: (reader: Db, mediaIds: string[]) => Promise<string[]>;
};
