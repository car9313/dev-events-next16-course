'use client';

import { useEffect, useRef } from 'react';

import type { AuthField, AuthFormState } from '@/lib/auth/actions';

type AuthErrorSummaryProps = {
  state: AuthFormState;
  fieldLabels: Partial<Record<AuthField, string>>;
};

/**
 * Resumen de errores enfocable al tope del formulario (x-ux-pro-max: Focusable
 * Error Summary). Los errores inline siguen a cargo de cada campo.
 */
export default function AuthErrorSummary({ state, fieldLabels }: AuthErrorSummaryProps) {
  const summaryRef = useRef<HTMLDivElement>(null);
  const entries = Object.entries(state.fieldErrors ?? {}) as [AuthField, string][];
  const hasFieldErrors = entries.length > 0;
  const hasErrors = hasFieldErrors || Boolean(state.message);

  useEffect(() => {
    if (hasErrors) summaryRef.current?.focus();
  }, [state, hasErrors]);

  if (!hasErrors) return null;

  return (
    <div
      ref={summaryRef}
      tabIndex={-1}
      role="alert"
      aria-labelledby="auth-error-title"
      className="rounded-lg border border-red-400/40 bg-red-400/10 p-3 text-sm focus-visible:ring-2 focus-visible:ring-red-400"
    >
      <p id="auth-error-title" className="font-medium text-red-200">
        {hasFieldErrors ? 'Revisá estos datos' : 'No se pudo continuar'}
      </p>

      {hasFieldErrors && (
        <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-5 text-red-100">
          {entries.map(([field, message]) => (
            <li key={field}>
              <a
                href={`#${field}`}
                onClick={(event) => {
                  event.preventDefault();
                  document.getElementById(field)?.focus();
                }}
                aria-label={`${fieldLabels[field] ?? field}: ${message}`}
                className="rounded-sm underline underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
              >
                {message}
              </a>
            </li>
          ))}
        </ul>
      )}

      {state.message && <p className="mt-1 text-red-100">{state.message}</p>}
    </div>
  );
}
