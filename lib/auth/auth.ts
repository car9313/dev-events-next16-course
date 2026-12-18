import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';

import { db } from '../db/client';
import * as schema from '../db/schema';

import { resolveAuthSecret } from './secret';

export const auth = betterAuth({
  secret: resolveAuthSecret(),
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
