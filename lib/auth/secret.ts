/**
 * Secreto compartido por better-auth y la firma de QR de check-in.
 *
 * En desarrollo la app tiene que arrancar sin `.env.local`; en producción un
 * secreto faltante debe fallar al arrancar, no firmar con una cadena conocida
 * (ADR-007).
 */
const DEV_FALLBACK_SECRET = 'dev-events-2026-dev-only-secret-change-me';

export function resolveAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret) return secret;
  // `next build` corre con NODE_ENV=production y sin secretos (CI): en esa fase
  // no se firma ninguna sesión. En runtime de producción sí es obligatorio.
  const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
  if (process.env.NODE_ENV !== 'production' || isBuild) return DEV_FALLBACK_SECRET;
  throw new Error('AUTH_SECRET is required in production');
}
