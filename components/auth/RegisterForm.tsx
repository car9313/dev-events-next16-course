'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';

import AuthErrorSummary from '@/components/auth/AuthErrorSummary';
import PasswordInput from '@/components/auth/PasswordInput';
import {
  fieldErrorClass,
  footerClass,
  hintClass,
  inputClass,
  labelClass,
  linkClass,
  submitClass,
} from '@/components/auth/field-styles';
import { registerAction, type AuthFormState } from '@/lib/auth/actions';

const initialState: AuthFormState = { ok: false };
const FIELD_LABELS = {
  name: 'Nombre',
  email: 'Email',
  password: 'Contraseña',
  role: 'Rol',
} as const;

export default function RegisterForm() {
  const [state, formAction, isPending] = useActionState(registerAction, initialState);
  const errors = state.fieldErrors;
  const nameError = errors?.name;
  const emailError = errors?.email;
  const passwordError = errors?.password;
  const roleError = errors?.role;

  return (
    <form action={formAction} aria-busy={isPending} className="flex flex-col gap-4">
      <AuthErrorSummary state={state} fieldLabels={FIELD_LABELS} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="name" className={labelClass}>
          Nombre
        </label>
        <input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          required
          placeholder="Tu nombre"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? 'name-error' : undefined}
          className={inputClass}
        />
        {nameError && (
          <p id="name-error" className={fieldErrorClass}>
            {nameError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="tu@email.com"
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? 'email-error' : undefined}
          className={inputClass}
        />
        {emailError && (
          <p id="email-error" className={fieldErrorClass}>
            {emailError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="password" className={labelClass}>
          Contraseña
        </label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          required
          invalid={Boolean(passwordError)}
          describedBy={
            passwordError ? 'password-hint password-error' : 'password-hint'
          }
        />
        <p id="password-hint" className={hintClass}>
          Mínimo 8 caracteres.
        </p>
        {passwordError && (
          <p id="password-error" className={fieldErrorClass}>
            {passwordError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="role" className={labelClass}>
          Voy a usar la cuenta como
        </label>
        <select
          id="role"
          name="role"
          defaultValue="attendee"
          aria-invalid={roleError ? true : undefined}
          aria-describedby={roleError ? 'role-error role-hint' : 'role-hint'}
          className={`${inputClass} [color-scheme:dark]`}
        >
          <option value="attendee">Asistente</option>
          <option value="organizer">Organizador</option>
        </select>
        <p id="role-hint" className={hintClass}>
          Asistente: reservás plazas en eventos. Organizador: publicás y gestionás tus
          propios eventos.
        </p>
        {roleError && (
          <p id="role-error" className={fieldErrorClass}>
            {roleError}
          </p>
        )}
      </div>

      <button type="submit" disabled={isPending} className={submitClass}>
        {isPending && (
          <Loader2
            aria-hidden="true"
            className="size-5 animate-spin motion-reduce:animate-none"
          />
        )}
        {isPending ? 'Creando cuenta…' : 'Crear cuenta'}
      </button>

      <p className={footerClass}>
        ¿Ya tenés cuenta?{' '}
        <Link href="/login" className={linkClass}>
          Ingresá
        </Link>
      </p>
    </form>
  );
}
