'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';

import { inputClass } from '@/components/forms/field-styles';

type PasswordInputProps = {
  id: string;
  name: string;
  autoComplete: string;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
};

export default function PasswordInput({
  id,
  name,
  autoComplete,
  required,
  invalid,
  describedBy,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        required={required}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`${inputClass} pr-12`}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-light-200 transition-colors hover:text-light-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
      >
        {visible ? (
          <EyeOff aria-hidden="true" className="size-5" />
        ) : (
          <Eye aria-hidden="true" className="size-5" />
        )}
      </button>
    </div>
  );
}
