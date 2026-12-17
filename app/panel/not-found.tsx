import Link from 'next/link';

export default function PanelNotFound() {
  return (
    <section className="flex flex-col items-start gap-3 py-10">
      <h1 className="font-schibsted-grotesk text-2xl font-bold">Evento no encontrado</h1>
      <p className="text-sm text-light-200">
        El evento no existe o no tenés permiso para editarlo.
      </p>
      <Link
        href="/panel"
        className="inline-flex h-11 items-center justify-center rounded-lg border border-white/10 px-5 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100"
      >
        Volver al panel
      </Link>
    </section>
  );
}
