import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';

import * as schema from './schema';

export type Database = LibSQLDatabase<typeof schema>;

/** En desarrollo la base es un archivo: no hay red de por medio (ADR-006). */
export const LOCAL_DB_URL = 'file:./.data/dev.db';

export function resolveDatabaseUrl(): string {
  return process.env.TURSO_DATABASE_URL ?? LOCAL_DB_URL;
}

export function createDatabase(url: string, authToken?: string): Database {
  const client: Client = createClient(authToken ? { url, authToken } : { url });
  return drizzle(client, { schema });
}

// En desarrollo Next re-evalúa módulos en cada recarga: se cachea en globalThis
// para no abrir un cliente nuevo por cada HMR.
const globalForDb = globalThis as unknown as { __devEventsDb?: Database };

function createFromEnv(): Database {
  return createDatabase(resolveDatabaseUrl(), process.env.TURSO_AUTH_TOKEN);
}

export const db: Database = globalForDb.__devEventsDb ?? createFromEnv();

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__devEventsDb = db;
}
