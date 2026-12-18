import { createHmac, timingSafeEqual } from 'node:crypto';

import { resolveAuthSecret } from '../auth/secret';

const TOKEN_VERSION = 'v1';
const MAX_TOKEN_LENGTH = 4096;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export type CheckInTokenPayload = {
  bookingId: string;
  eventId: string;
};

export type VerifyCheckInTokenResult =
  | { ok: true; payload: CheckInTokenPayload }
  | { ok: false; reason: 'invalid' | 'wrong_event' };

function hmac(signingInput: string, secret: string): string {
  return createHmac('sha256', secret).update(signingInput).digest('base64url');
}

/** Firma un token de check-in para una reserva y su evento (ADR-014). */
export function signCheckInToken(
  payload: CheckInTokenPayload,
  secret: string = resolveAuthSecret(),
): string {
  if (typeof payload.bookingId !== 'string' || payload.bookingId.trim() === '') {
    throw new Error('Check-in token requires a bookingId');
  }
  if (typeof payload.eventId !== 'string' || payload.eventId.trim() === '') {
    throw new Error('Check-in token requires an eventId');
  }

  const body = Buffer.from(
    JSON.stringify({ v: 1, b: payload.bookingId, e: payload.eventId }),
    'utf8',
  ).toString('base64url');
  const signingInput = `${TOKEN_VERSION}.${body}`;
  return `${signingInput}.${hmac(signingInput, secret)}`;
}

function decodePayload(body: string): CheckInTokenPayload | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as Record<string, unknown>;
    if (record.v !== 1) return null;
    if (typeof record.b !== 'string' || record.b.trim() === '') return null;
    if (typeof record.e !== 'string' || record.e.trim() === '') return null;
    return { bookingId: record.b, eventId: record.e };
  } catch {
    return null;
  }
}

/**
 * Verifica firma y forma del token sin lanzar. Si se pasa `expectedEventId`, un
 * token válido de otro evento devuelve `wrong_event` (el servidor decide el 409).
 */
export function verifyCheckInToken(
  token: string,
  expectedEventId?: string,
  secret: string = resolveAuthSecret(),
): VerifyCheckInTokenResult {
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return { ok: false, reason: 'invalid' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'invalid' };
  const [version, body, signature] = parts;
  if (version !== TOKEN_VERSION) return { ok: false, reason: 'invalid' };
  if (!BASE64URL.test(body) || !BASE64URL.test(signature)) {
    return { ok: false, reason: 'invalid' };
  }

  const expectedSignature = hmac(`${version}.${body}`, secret);
  const given = Buffer.from(signature, 'utf8');
  const expected = Buffer.from(expectedSignature, 'utf8');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: 'invalid' };
  }

  const payload = decodePayload(body);
  if (!payload) return { ok: false, reason: 'invalid' };
  if (expectedEventId !== undefined && payload.eventId !== expectedEventId) {
    return { ok: false, reason: 'wrong_event' };
  }
  return { ok: true, payload };
}
