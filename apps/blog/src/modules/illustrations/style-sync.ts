import { createHash } from 'node:crypto';

// The checksum and the mirror into style_versions. Depends on nothing but node:crypto and takes a plain SQL client (pg or PGlite), so the
// seed and migrate scripts load this very file through Node's type stripping and the app and its tests use the same code
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const canonical = (value: Json): string =>
  Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : value !== null && typeof value === 'object'
      ? `{${Object.keys(value)
          .sort()
          .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
          .join(',')}}`
      : JSON.stringify(value);

// Key order does not change it; any other change to the preset does
export const checksumOf = (preset: unknown) => createHash('sha256').update(canonical(preset as Json)).digest('hex');

export type SqlClient = { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };
export type PresetFile = { key: string; version: number };

// Idempotent. A version is immutable: the same key and version with other content means the preset changed without a version bump
export const syncStyleVersions = async (client: SqlClient, presets: PresetFile[], newId: () => string) => {
  const result = { inserted: 0, unchanged: 0 };
  for (const preset of presets) {
    const checksum = checksumOf(preset);
    const inserted = await client.query(
      'insert into style_versions (id, key, version, preset, checksum) values ($1, $2, $3, $4::jsonb, $5) on conflict (key, version) do nothing returning id',
      [newId(), preset.key, preset.version, JSON.stringify(preset), checksum],
    );
    if (inserted.rows.length > 0) {
      result.inserted += 1;
      continue;
    }
    const { rows } = await client.query('select checksum from style_versions where key = $1 and version = $2', [preset.key, preset.version]);
    if (rows[0]?.checksum !== checksum) {
      throw new Error(`Style ${preset.key} v${preset.version} changed without a version bump: copy the file to a new version instead of editing it.`);
    }
    result.unchanged += 1;
  }
  return result;
};
