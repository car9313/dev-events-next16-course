import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/lib/auth/session';

export default async function PanelPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/panel');

  if (user.role !== 'organizer' && user.role !== 'admin') {
    return (
      <section className="mx-auto max-w-md px-5 py-16">
        <h1 className="text-2xl font-bold">Acceso denegado</h1>
        <p className="text-light-200 mt-2">El panel es solo para organizadores.</p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-md px-5 py-16">
      <h1 className="text-2xl font-bold">Panel del organizador</h1>
      <p className="text-light-200 mt-2">El panel del organizador llega en F2.</p>
    </section>
  );
}
