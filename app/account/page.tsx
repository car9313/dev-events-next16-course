import { redirect } from 'next/navigation';

import { logoutAction } from '@/lib/auth/actions';
import { getCurrentUser, type UserRole } from '@/lib/auth/session';

const ROLE_LABELS: Record<UserRole, string> = {
  attendee: 'Asistente',
  organizer: 'Organizador',
  admin: 'Administrador',
};

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/account');

  return (
    <section className="mx-auto max-w-md px-5 py-16">
      <h1 className="mb-6 text-2xl font-bold">Mi cuenta</h1>
      <dl className="flex flex-col gap-3">
        <div>
          <dt className="text-light-200 text-sm">Nombre</dt>
          <dd>{user.name}</dd>
        </div>
        <div>
          <dt className="text-light-200 text-sm">Email</dt>
          <dd>{user.email}</dd>
        </div>
        <div>
          <dt className="text-light-200 text-sm">Rol</dt>
          <dd>{ROLE_LABELS[user.role]}</dd>
        </div>
      </dl>
      <form action={logoutAction} className="mt-8">
        <button
          type="submit"
          className="bg-dark-200 hover:bg-dark-200/80 cursor-pointer rounded-[6px] px-4 py-2.5"
        >
          Cerrar sesión
        </button>
      </form>
    </section>
  );
}
