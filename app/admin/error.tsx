'use client';

import { useEffect } from 'react';

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Error en el panel de administración:', error);
  }, [error]);

  return (
    <section className="flex flex-col items-start gap-3 py-10">
      <h1 className="font-schibsted-grotesk text-2xl font-bold">Algo salió mal</h1>
      <p className="text-sm text-light-200">
        No pudimos cargar el panel de administración. Probá de nuevo en unos segundos.
      </p>
      <button
        type="button"
        onClick={reset}
        className="inline-flex h-11 cursor-pointer items-center justify-center rounded-lg bg-primary px-5 text-base font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100"
      >
        Reintentar
      </button>
    </section>
  );
}
