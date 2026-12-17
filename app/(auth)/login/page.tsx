import { redirect } from 'next/navigation';

import LoginForm from '@/components/auth/LoginForm';
import { getCurrentUser } from '@/lib/auth/session';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect('/');

  const params = await searchParams;
  const next = typeof params.next === 'string' ? params.next : '';

  return (
    <>
      <p className="font-martian-mono text-[11px] tracking-[0.22em] text-primary uppercase">
        Cuenta · DevEvents
      </p>
      <h1 className="mt-2 font-schibsted-grotesk text-3xl font-bold">Iniciar sesión</h1>
      <p className="mt-2 text-sm text-light-200">
        Entrá para reservar tu plaza o gestionar tus eventos.
      </p>
      <div className="mt-6">
        <LoginForm next={next} />
      </div>
    </>
  );
}
