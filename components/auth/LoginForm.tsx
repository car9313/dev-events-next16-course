'use client';

import Link from 'next/link';
import { useActionState } from 'react';

import { loginAction, type AuthFormState } from '@/lib/auth/actions';

const initialState: AuthFormState = { ok: false };

export default function LoginForm({ next }: { next: string }) {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />

      <div className="flex flex-col gap-1">
        <label htmlFor="login-email">Email</label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="tu@email.com"
          className="bg-dark-200 rounded-[6px] px-4 py-2.5"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="login-password">Contraseña</label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="bg-dark-200 rounded-[6px] px-4 py-2.5"
        />
      </div>

      {state.message && (
        <p role="alert" className="text-sm text-red-400">
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="bg-primary hover:bg-primary/90 cursor-pointer rounded-[6px] px-4 py-2.5 text-lg font-semibold text-black disabled:opacity-60"
      >
        {isPending ? 'Ingresando…' : 'Ingresar'}
      </button>

      <p className="text-light-200 text-sm">
        ¿No tenés cuenta?{' '}
        <Link href="/register" className="underline">
          Registrate
        </Link>
      </p>
    </form>
  );
}
