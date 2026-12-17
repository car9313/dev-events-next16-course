import { redirect } from 'next/navigation';

import RoleRequestPanel from '@/components/account/RoleRequestPanel';
import { getMyPendingRoleRequest } from '@/lib/actions/admin.actions';
import { logoutAction } from '@/lib/auth/actions';
import { getCurrentUser, type UserRole } from '@/lib/auth/session';
import { formatEventDate } from '@/lib/datetime';

const ROLE_LABELS: Record<UserRole, string> = {
  attendee: 'Asistente',
  organizer: 'Organizador',
  admin: 'Administrador',
};

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/account');

  const pending = user.role === 'attendee' ? await getMyPendingRoleRequest() : null;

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

      {user.role === 'attendee' && (
        <div className="mt-10 flex flex-col gap-3">
          <h2 className="font-schibsted-grotesk text-xl font-bold">Publicar eventos</h2>
          <RoleRequestPanel pendingDate={pending ? formatEventDate(pending.createdAt) : null} />
        </div>
      )}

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
