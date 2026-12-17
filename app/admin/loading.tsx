export default function AdminLoading() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-live="polite">
      <span className="sr-only">Cargando panel de administración…</span>
      <div className="flex flex-col gap-2">
        <div className="h-3 w-28 animate-pulse rounded bg-dark-200 motion-reduce:animate-none" />
        <div className="h-8 w-64 animate-pulse rounded bg-dark-200 motion-reduce:animate-none" />
        <div className="h-4 w-80 animate-pulse rounded bg-dark-200 motion-reduce:animate-none" />
      </div>
      {[0, 1, 2].map((section) => (
        <div key={section} className="flex flex-col gap-3">
          <div className="h-6 w-40 animate-pulse rounded bg-dark-200 motion-reduce:animate-none" />
          <div className="h-20 animate-pulse rounded-xl border border-white/5 bg-dark-100/70 motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}
