import { describe, expect, it } from 'vitest';

import { signCheckInToken, verifyCheckInToken } from './token';

const SECRET = 'test-secret';
const payload = { bookingId: 'bkg_123', eventId: 'evt_abc' };

describe('signCheckInToken / verifyCheckInToken', () => {
  it('firma y verifica el payload con el evento esperado', () => {
    const token = signCheckInToken(payload, SECRET);

    expect(token).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(token).not.toContain(payload.bookingId);
    expect(verifyCheckInToken(token, payload.eventId, SECRET)).toEqual({
      ok: true,
      payload,
    });
    expect(verifyCheckInToken(token, undefined, SECRET)).toEqual({
      ok: true,
      payload,
    });
  });

  it('es determinista y distingue reservas', () => {
    const a = signCheckInToken(payload, SECRET);
    const b = signCheckInToken(payload, SECRET);
    const other = signCheckInToken({ ...payload, bookingId: 'bkg_456' }, SECRET);

    expect(a).toBe(b);
    expect(other).not.toBe(a);
  });

  it('detecta firma alterada, payload alterado y secreto distinto', () => {
    const token = signCheckInToken(payload, SECRET);
    const [version, encoded, signature] = token.split('.');
    const flipped = signature.slice(0, -1) + (signature.endsWith('A') ? 'B' : 'A');
    const otherPayload = Buffer.from(
      JSON.stringify({ v: 1, b: 'bkg_999', e: payload.eventId }),
    ).toString('base64url');

    expect(verifyCheckInToken(`${version}.${encoded}.${flipped}`, payload.eventId, SECRET)).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(
      verifyCheckInToken(`${version}.${otherPayload}.${signature}`, payload.eventId, SECRET),
    ).toEqual({ ok: false, reason: 'invalid' });
    expect(verifyCheckInToken(token, payload.eventId, 'otro-secreto')).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('rechaza tokens malformados, vacíos o de otra versión sin lanzar', () => {
    for (const bad of [
      '',
      'no-es-un-token',
      'v2.abc.def',
      'v1..',
      'v1.abc.def.ghi',
      'v1.@@@.###',
      null,
      undefined,
      123,
    ]) {
      expect(verifyCheckInToken(bad as string, payload.eventId, SECRET)).toEqual({
        ok: false,
        reason: 'invalid',
      });
    }
  });

  it('rechaza un token válido de otro evento con reason wrong_event', () => {
    const token = signCheckInToken(payload, SECRET);

    expect(verifyCheckInToken(token, 'evt_otro', SECRET)).toEqual({
      ok: false,
      reason: 'wrong_event',
    });
  });

  it('exige bookingId y eventId no vacíos al firmar', () => {
    expect(() => signCheckInToken({ bookingId: '', eventId: 'evt' }, SECRET)).toThrow();
    expect(() => signCheckInToken({ bookingId: 'bkg', eventId: '  ' }, SECRET)).toThrow();
  });
});
