export default function PanelLoading() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-live="polite">
      <span className="sr-only">Cargando panel…</span>
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="h-3 w-20 animate-pulse rounded bg-dark-200 motion-reduce:animate-none" />
          <div className="h-8 w-48 animate-pulse rounded bg-dark-200 motion-reduce:animate-none" />
          <div className="h-4 w-64 animate-pulse rounded bg-dark-200 motion-reduce:animate-none" />
        </div>
        <div className="h-11 w-36 animate-pulse rounded-lg bg-dark-200 motion-reduce:animate-none" />
      </div>
      <div className="flex flex-col gap-4">
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="h-24 animate-pulse rounded-xl border border-white/5 bg-dark-100/70 motion-reduce:animate-none"
          />
        ))}
      </div>
    </div>
  );
}
