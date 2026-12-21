import { type SQL, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

// Whether a rich-text body (a jsonb value) has an image node for this media id, at any depth. A body's picture is {type: 'image', attrs: {mediaId}}
// (editor/body-images.ts), so this is how the database answers "which posts use this picture" without a join table. jsonpath's `$.**` walks the
// whole tree; the id travels as a jsonpath variable, never as part of the path
export const bodyHasImage = (body: PgColumn | SQL, mediaId: PgColumn | string): SQL =>
  sql`jsonb_path_exists(${body}, '$.** ? (@.type == "image" && @.attrs.mediaId == $id)', jsonb_build_object('id', ${mediaId}::text))`;
