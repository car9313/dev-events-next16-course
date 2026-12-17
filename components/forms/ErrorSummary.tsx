'use client';

import { useEffect, useRef } from 'react';

type FormErrorState<T extends string> = {
  message?: string;
  fieldErrors?: Partial<Record<T, string>>;
};

type ErrorSummaryProps<T extends string> = {
  state: FormErrorState<T>;
  labels: Partial<Record<T, string>>;
};

/**
 * Resumen de errores enfocable al tope del formulario (x-ux-pro-max: Focusable
 * Error Summary). Los errores inline siguen a cargo de cada campo.
 */
export default function ErrorSummary<T extends string>({ state, labels }: ErrorSummaryProps<T>) {
  const summaryRef = useRef<HTMLDivElement>(null);
  const entries = Object.entries(state.fieldErrors ?? {}) as [T, string][];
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
      aria-labelledby="form-error-title"
      className="rounded-lg border border-red-400/40 bg-red-400/10 p-3 text-sm focus-visible:ring-2 focus-visible:ring-red-400"
    >
      <p id="form-error-title" className="font-medium text-red-200">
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
                aria-label={`${labels[field] ?? field}: ${message}`}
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
