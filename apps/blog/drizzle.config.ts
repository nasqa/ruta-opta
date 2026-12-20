import { defineConfig } from 'drizzle-kit';

// Generates SQL migrations into drizzle/ from the schema; applying them is scripts/migrate.mjs (advisory lock), never drizzle-kit push
export default defineConfig({ dialect: 'postgresql', schema: './src/shared/db/schema.ts', out: './drizzle' });
