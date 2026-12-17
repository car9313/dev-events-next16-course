import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import EventForm from '@/components/panel/EventForm';
import { requireRole } from '@/lib/auth/guards';

export default async function NewEventPage() {
  const authz = await requireRole(['organizer', 'admin']);
  if (!authz.ok) {
    redirect(authz.code === 'UNAUTHENTICATED' ? '/login?next=/panel/events/new' : '/panel');
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/panel"
          className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm text-light-200 transition-colors hover:text-light-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver al panel
        </Link>
        <h1 className="font-schibsted-grotesk text-3xl font-bold">Nuevo evento</h1>
        <p className="text-sm text-light-200">
          Completá los datos del evento. Los campos con * son obligatorios.
        </p>
      </div>
      <div className="rounded-2xl border border-white/10 bg-dark-100/70 p-5 sm:p-8">
        <EventForm mode="create" />
      </div>
    </section>
  );
}
