import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';

import { db } from '../db/client';
import * as schema from '../db/schema';

/**
 * En desarrollo la app tiene que arrancar sin `.env.local`; en producción un
 * secreto faltante debe fallar al arrancar, no firmar sesiones con una cadena
 * conocida (ADR-007).
 */
const DEV_FALLBACK_SECRET = 'dev-events-2026-dev-only-secret-change-me';

function resolveSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret) return secret;
  // `next build` corre con NODE_ENV=production y sin secretos (CI): en esa fase
  // no se firma ninguna sesión. En runtime de producción sí es obligatorio.
  const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
  if (process.env.NODE_ENV !== 'production' || isBuild) return DEV_FALLBACK_SECRET;
  throw new Error('AUTH_SECRET is required in production');
}

export const auth = betterAuth({
  secret: resolveSecret(),
  database: drizzleAdapter(db, {
    provider: 'sqlite',
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: false,
    autoSignIn: true,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
  },
  user: {
    // El rol se actualiza desde la server action con una allowlist; el cliente
    // no puede escribirlo por la API de better-auth.
    additionalFields: {
      role: { type: 'string', input: false },
    },
  },
  // Debe ser el último plugin: permite escribir la cookie en server actions.
  plugins: [nextCookies()],
});
