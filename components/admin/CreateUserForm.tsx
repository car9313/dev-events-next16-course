'use client';

import { Loader2, UserPlus } from 'lucide-react';
import { useActionState } from 'react';

import PasswordInput from '@/components/auth/PasswordInput';
import ErrorSummary from '@/components/forms/ErrorSummary';
import {
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
} from '@/components/forms/field-styles';
import {
  createUserAction,
  type AdminField,
  type AdminFormState,
} from '@/lib/actions/admin.actions';

const initialState: AdminFormState = { ok: false };
const FIELD_LABELS: Partial<Record<AdminField, string>> = {
  name: 'Nombre',
  email: 'Email',
  password: 'Contraseña inicial',
  role: 'Rol inicial',
};
const primaryButtonClass =
  'inline-flex h-11 w-fit cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';

export default function CreateUserForm() {
  const [state, formAction, isPending] = useActionState(createUserAction, initialState);
  const errorOf = (field: AdminField) => state.fieldErrors?.[field];
  const describedBy = (field: AdminField) =>
    errorOf(field) ? `${field}-error` : undefined;

  return (
    <form
      action={formAction}
      aria-busy={isPending}
      className="flex flex-col gap-4 rounded-xl border border-white/10 bg-dark-100/70 p-4 sm:p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-schibsted-grotesk text-xl font-semibold">Crear usuario</h2>
        <p className={hintClass}>
          La persona inicia sesión con este email y contraseña inicial. No hay envío de emails:
          compartile la contraseña por un canal seguro.
        </p>
      </div>

      <ErrorSummary state={state} labels={FIELD_LABELS} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="name" className={labelClass}>
            Nombre
          </label>
          <input
            id="name"
            name="name"
            type="text"
            required
            autoComplete="off"
            placeholder="Nombre y apellido"
            aria-invalid={errorOf('name') ? true : undefined}
            aria-describedby={describedBy('name')}
            className={inputClass}
          />
          {errorOf('name') && (
            <p id="name-error" className={fieldErrorClass}>
              {errorOf('name')}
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
            required
            autoComplete="off"
            placeholder="persona@email.com"
            aria-invalid={errorOf('email') ? true : undefined}
            aria-describedby={describedBy('email')}
            className={inputClass}
          />
          {errorOf('email') && (
            <p id="email-error" className={fieldErrorClass}>
              {errorOf('email')}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className={labelClass}>
            Contraseña inicial
          </label>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="new-password"
            required
            invalid={Boolean(errorOf('password'))}
            describedBy={
              errorOf('password')
                ? 'password-hint password-error'
                : 'password-hint'
            }
          />
          <p id="password-hint" className={hintClass}>
            Mínimo 8 caracteres.
          </p>
          {errorOf('password') && (
            <p id="password-error" className={fieldErrorClass}>
              {errorOf('password')}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="role" className={labelClass}>
            Rol inicial
          </label>
          <select
            id="role"
            name="role"
            defaultValue="attendee"
            aria-invalid={errorOf('role') ? true : undefined}
            aria-describedby={describedBy('role')}
            className={`${inputClass} [color-scheme:dark]`}
          >
            <option value="attendee">Asistente</option>
            <option value="organizer">Organizador</option>
            <option value="admin">Administrador</option>
          </select>
          {errorOf('role') && (
            <p id="role-error" className={fieldErrorClass}>
              {errorOf('role')}
            </p>
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <button type="submit" disabled={isPending} className={primaryButtonClass}>
          {isPending ? (
            <Loader2
              aria-hidden="true"
              className="size-4 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <UserPlus aria-hidden="true" className="size-4" />
          )}
          {isPending ? 'Creando usuario…' : 'Crear usuario'}
        </button>
      </div>
    </form>
  );
}
