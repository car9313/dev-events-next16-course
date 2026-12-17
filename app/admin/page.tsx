import { CalendarDays } from 'lucide-react';
import { redirect } from 'next/navigation';

import ChangeUserRoleForm from '@/components/admin/ChangeUserRoleForm';
import CreateUserForm from '@/components/admin/CreateUserForm';
import RequestActions from '@/components/admin/RequestActions';
import {
  getAdminUsers,
  getAuditLog,
  getPendingRoleRequests,
  type AdminUser,
} from '@/lib/actions/admin.actions';
import { requirePermission } from '@/lib/auth/guards';
import { formatEventDate, formatEventTime } from '@/lib/datetime';

const ROLE_LABELS: Record<AdminUser['role'], string> = {
  attendee: 'Asistente',
  organizer: 'Organizador',
  admin: 'Administrador',
};

const ACTION_LABELS: Record<string, string> = {
  user_created: 'Usuario creado',
  role_changed: 'Cambio de rol',
  request_approved: 'Solicitud aprobada',
  request_rejected: 'Solicitud rechazada',
};

export default async function AdminPage() {
  const authz = await requirePermission('user:manage');
  if (!authz.ok) {
    if (authz.code === 'UNAUTHENTICATED') redirect('/login?next=/admin');
    return (
      <section className="py-8">
        <h1 className="font-schibsted-grotesk text-2xl font-bold">Acceso denegado</h1>
        <p className="mt-2 text-sm text-light-200">
          El panel de administración es solo para administradores.
        </p>
      </section>
    );
  }

  const [requests, users, audit] = await Promise.all([
    getPendingRoleRequests(),
    getAdminUsers(),
    getAuditLog(),
  ]);
  const adminId = authz.user.id;

  return (
    <section className="flex flex-col gap-10">
      <header className="flex flex-col gap-1">
        <p className="font-martian-mono text-[11px] tracking-[0.22em] text-primary uppercase">
          Administración
        </p>
        <h1 className="font-schibsted-grotesk text-3xl font-bold">Panel de administración</h1>
        <p className="text-sm text-light-200">
          Gestioná solicitudes de rol, usuarios y revisá los últimos cambios.
        </p>
      </header>

      <section className="flex flex-col gap-4" aria-labelledby="admin-requests-title">
        <div className="flex items-center gap-2">
          <h2 id="admin-requests-title" className="font-schibsted-grotesk text-xl font-semibold">
            Solicitudes pendientes
          </h2>
          <span className="rounded-full bg-dark-200 px-2 py-0.5 text-xs text-light-200">
            {requests.length}
          </span>
        </div>

        {requests.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-dark-100/60 p-4 text-sm text-light-200">
            No hay solicitudes pendientes.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {requests.map((request) => (
              <li
                key={request.id}
                className="flex flex-col gap-3 rounded-xl border border-white/10 bg-dark-100/70 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="font-medium text-light-100">{request.userName}</p>
                  <p className="text-sm text-light-200">
                    {request.userEmail} · pide ser{' '}
                    <span className="text-primary">Organizador</span>
                  </p>
                  <p className="inline-flex items-center gap-1.5 text-xs text-light-200">
                    <CalendarDays aria-hidden="true" className="size-3.5" />
                    {formatEventDate(request.createdAt)}
                  </p>
                </div>
                <RequestActions requestId={request.id} userName={request.userName} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="admin-users-title">
        <div className="flex items-center gap-2">
          <h2 id="admin-users-title" className="font-schibsted-grotesk text-xl font-semibold">
            Usuarios
          </h2>
          <span className="rounded-full bg-dark-200 px-2 py-0.5 text-xs text-light-200">
            {users.length}
          </span>
        </div>

        <CreateUserForm />

        <ul className="flex flex-col gap-3">
          {users.map((user) => (
            <li
              key={user.id}
              className="flex flex-col gap-3 rounded-xl border border-white/10 bg-dark-100/70 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <p className="flex items-center gap-2 font-medium text-light-100">
                  {user.name}
                  {user.id === adminId && (
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">
                      Vos
                    </span>
                  )}
                </p>
                <p className="truncate text-sm text-light-200">{user.email}</p>
                <p className="text-xs text-light-200">Rol actual: {ROLE_LABELS[user.role]}</p>
              </div>
              {user.id === adminId ? (
                <p className="text-xs text-light-200">No podés cambiar tu propio rol.</p>
              ) : (
                <ChangeUserRoleForm user={user} />
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="admin-audit-title">
        <h2 id="admin-audit-title" className="font-schibsted-grotesk text-xl font-semibold">
          Últimos movimientos
        </h2>
        {audit.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-dark-100/60 p-4 text-sm text-light-200">
            Todavía no hay movimientos registrados.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {audit.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-col gap-1 rounded-xl border border-white/10 bg-dark-100/60 p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex flex-col gap-0.5">
                  <p className="text-light-100">
                    <span className="text-primary">
                      {ACTION_LABELS[entry.action] ?? entry.action}
                    </span>
                    : {entry.actorName} → {entry.targetName} ({entry.targetEmail})
                  </p>
                  {entry.details && <p className="text-xs text-light-200">{entry.details}</p>}
                </div>
                <p className="text-xs text-light-200">
                  {formatEventDate(entry.createdAt)} {formatEventTime(entry.createdAt)} UTC
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
