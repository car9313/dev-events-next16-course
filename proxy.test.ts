import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { proxy } from './proxy';

function request(path: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

describe('proxy', () => {
  it('redirige /account a /login sin cookie', () => {
    const res = proxy(request('/account'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/login?next=%2Faccount');
  });

  it('redirige /panel y /panel/events a /login sin cookie', () => {
    for (const path of ['/panel', '/panel/events']) {
      const res = proxy(request(path));
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe(
        `http://localhost:3000/login?next=${encodeURIComponent(path)}`,
      );
    }
  });

  it('deja pasar /account con cookie presente (la valida la página)', () => {
    const res = proxy(request('/account', 'better-auth.session_token=token'));
    expect(res.headers.get('location')).toBeNull();
  });

  it('redirige /admin y /admin/usuarios a /login sin cookie', () => {
    for (const path of ['/admin', '/admin/usuarios']) {
      const res = proxy(request(path));
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe(
        `http://localhost:3000/login?next=${encodeURIComponent(path)}`,
      );
    }
  });

  it('deja pasar /login aunque la cookie sea vencida o huérfana', () => {
    const res = proxy(request('/login', 'better-auth.session_token=stale'));
    expect(res.headers.get('location')).toBeNull();
  });
});
