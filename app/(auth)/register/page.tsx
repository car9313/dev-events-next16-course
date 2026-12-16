import { redirect } from 'next/navigation';

import RegisterForm from '@/components/auth/RegisterForm';
import { getCurrentUser } from '@/lib/auth/session';

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect('/');

  return (
    <section className="mx-auto max-w-md px-5 py-16">
      <h1 className="mb-6 text-2xl font-bold">Crear cuenta</h1>
      <RegisterForm />
    </section>
  );
}
