import { defineConfig } from 'drizzle-kit';

/**
 * Migraciones versionadas (ADR-001). `drizzle/` se commitea: es la única fuente
 * de verdad del DDL del entorno desplegado.
 *
 * Con `TURSO_DATABASE_URL` (libsql://…) usa el dialecto `turso` y su
 * `TURSO_AUTH_TOKEN`; sin ella, el archivo local de desarrollo.
 */
const remoteUrl = process.env.TURSO_DATABASE_URL;
const common = {
  schema: './lib/db/schema.ts',
  out: './drizzle',
  strict: true,
  verbose: true,
} as const;

export default defineConfig(
  remoteUrl
    ? {
        ...common,
        dialect: 'turso',
        dbCredentials: { url: remoteUrl, authToken: process.env.TURSO_AUTH_TOKEN },
      }
    : {
        ...common,
        dialect: 'sqlite',
        dbCredentials: { url: 'file:./.data/dev.db' },
      },
);
