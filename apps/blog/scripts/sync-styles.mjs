// Mirrors the style presets in src/modules/illustrations/styles/ into style_versions, so every generation can point at the exact version it
// used. Idempotent; a preset edited without a new version fails loudly. migrate.mjs and seed.mjs call it; it also runs on its own:
//
//   DATABASE_URL=postgres://... node scripts/sync-styles.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { v7 as newId } from 'uuid';
// The same file the app and its tests use: it depends on nothing but node:crypto, so plain Node loads it by stripping the types
import { syncStyleVersions } from '../src/modules/illustrations/style-sync.ts';

const stylesDir = new URL('../src/modules/illustrations/styles/', import.meta.url);

export const syncStyles = async (client) => {
  const presets = readdirSync(stylesDir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(new URL(file, stylesDir), 'utf8')));
  const { inserted, unchanged } = await syncStyleVersions(client, presets, newId);
  console.log(`style versions synced: ${inserted} new, ${unchanged} unchanged`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL to sync the style versions.');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await syncStyles(client);
  } finally {
    await client.end();
  }
}
