'use client';

import Link from 'next/link';
import { useActionState } from 'react';

import { registerAction, type AuthFormState } from '@/lib/auth/actions';

const initialState: AuthFormState = { ok: false };

export default function RegisterForm() {
  const [state, formAction, isPending] = useActionState(registerAction, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor="register-name">Nombre</label>
        <input
          id="register-name"
          name="name"
          type="text"
          autoComplete="name"
          required
          placeholder="Tu nombre"
          className="bg-dark-200 rounded-[6px] px-4 py-2.5"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="register-email">Email</label>
        <input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="tu@email.com"
          className="bg-dark-200 rounded-[6px] px-4 py-2.5"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="register-password">Contraseña</label>
        <input
          id="register-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="bg-dark-200 rounded-[6px] px-4 py-2.5"
        />
        <span className="text-light-200 text-xs">Mínimo 8 caracteres.</span>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="register-role">Voy a usar la cuenta como</label>
        <select
          id="register-role"
          name="role"
          defaultValue="attendee"
          className="bg-dark-200 rounded-[6px] px-4 py-2.5"
        >
          <option value="attendee">Asistente</option>
          <option value="organizer">Organizador</option>
        </select>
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
        {isPending ? 'Creando cuenta…' : 'Crear cuenta'}
      </button>

      <p className="text-light-200 text-sm">
        ¿Ya tenés cuenta?{' '}
        <Link href="/login" className="underline">
          Ingresá
        </Link>
      </p>
    </form>
  );
}
