'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';

import AuthErrorSummary from '@/components/auth/AuthErrorSummary';
import PasswordInput from '@/components/auth/PasswordInput';
import {
  fieldErrorClass,
  footerClass,
  inputClass,
  labelClass,
  linkClass,
  submitClass,
} from '@/components/auth/field-styles';
import { loginAction, type AuthFormState } from '@/lib/auth/actions';

const initialState: AuthFormState = { ok: false };
const FIELD_LABELS = { email: 'Email', password: 'Contraseña' } as const;

export default function LoginForm({ next }: { next: string }) {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);
  const emailError = state.fieldErrors?.email;
  const passwordError = state.fieldErrors?.password;

  return (
    <form action={formAction} aria-busy={isPending} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />

      <AuthErrorSummary state={state} fieldLabels={FIELD_LABELS} />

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
          autoComplete="current-password"
          required
          invalid={Boolean(passwordError)}
          describedBy={passwordError ? 'password-error' : undefined}
        />
        {passwordError && (
          <p id="password-error" className={fieldErrorClass}>
            {passwordError}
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
        {isPending ? 'Ingresando…' : 'Ingresar'}
      </button>

      <p className={footerClass}>
        ¿No tenés cuenta?{' '}
        <Link href="/register" className={linkClass}>
          Registrate
        </Link>
      </p>
    </form>
  );
}
