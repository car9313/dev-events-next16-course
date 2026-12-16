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
    <section className="mx-auto max-w-md px-5 py-16">
      <h1 className="mb-6 text-2xl font-bold">Iniciar sesión</h1>
      <LoginForm next={next} />
    </section>
  );
}
