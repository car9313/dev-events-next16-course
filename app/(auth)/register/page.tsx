import { redirect } from 'next/navigation';

import RegisterForm from '@/components/auth/RegisterForm';
import { getCurrentUser } from '@/lib/auth/session';

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect('/');

  return (
    <>
      <p className="font-martian-mono text-[11px] tracking-[0.22em] text-primary uppercase">
        Registro · DevEvents
      </p>
      <h1 className="mt-2 font-schibsted-grotesk text-3xl font-bold">Crear cuenta</h1>
      <p className="mt-2 text-sm text-light-200">
        Creá tu cuenta para reservar plazas. Si querés publicar eventos, pedí ser organizador
        desde tu cuenta.
      </p>
      <div className="mt-6">
        <RegisterForm />
      </div>
    </>
  );
}
