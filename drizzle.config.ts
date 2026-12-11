import { defineConfig } from 'drizzle-kit';

/**
 * Migraciones versionadas (ADR-001). `drizzle/` se commitea: es la única fuente
 * de verdad del DDL del entorno desplegado.
 */
export default defineConfig({
  dialect: 'sqlite',
  schema: './lib/db/schema.ts',
  out: './drizzle',
  // Nota: drizzle-kit solo acepta `url` para el dialecto sqlite. Contra Turso, la
  // migración se corre con la URL y el token exportados en el entorno (F5).
  dbCredentials: {
    url: process.env.TURSO_DATABASE_URL ?? 'file:./.data/dev.db',
  },
  strict: true,
  verbose: true,
});
