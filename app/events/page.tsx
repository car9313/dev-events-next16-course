import Link from 'next/link';

import EventsGrid from '@/components/EventsGrid';
import {
  getEventCatalogFacets,
  getEventsPage,
  type EventCatalogView,
} from '@/lib/actions/event.actions';
import { getConfirmedBookingCounts } from '@/lib/actions/booking.actions';
import { inputClass } from '@/components/forms/field-styles';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{
  q?: string | string[];
  tag?: string | string[];
  mode?: string | string[];
  page?: string | string[];
  view?: string | string[];
}>;

const primaryButtonClass =
  'inline-flex h-11 cursor-pointer items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';
const secondaryLinkClass =
  'inline-flex h-11 items-center justify-center rounded-lg border border-white/10 px-5 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';
const paginationDisabledClass =
  'inline-flex h-9 items-center justify-center rounded-lg border border-white/5 px-3 text-sm text-light-200/40';

function firstValue(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export default async function EventsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const q = firstValue(params.q);
  const tag = firstValue(params.tag);
  const mode = firstValue(params.mode);
  const view: EventCatalogView = firstValue(params.view) === 'past' ? 'past' : 'upcoming';
  const parsedPage = Number.parseInt(firstValue(params.page), 10);
  const requestedPage = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const [result, facets] = await Promise.all([
    getEventsPage({ page: requestedPage, pageSize: 9, q, tag, mode, view }),
    getEventCatalogFacets(),
  ]);
  const bookingCounts =
    view === 'upcoming'
      ? await getConfirmedBookingCounts(result.events.map((event) => event.id))
      : {};

  const hasFilters = Boolean(q || tag || mode || view === 'past');

  const buildPageUrl = (page: number) => {
    const search = new URLSearchParams();
    if (q) search.set('q', q);
    if (tag) search.set('tag', tag);
    if (mode) search.set('mode', mode);
    if (view === 'past') search.set('view', 'past');
    if (page > 1) search.set('page', String(page));
    const query = search.toString();
    return query ? `/events?${query}` : '/events';
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
      <header className="flex flex-col gap-1">
        <p className="font-martian-mono text-[11px] tracking-[0.22em] text-primary uppercase">
          Catálogo
        </p>
        <h1 className="font-schibsted-grotesk text-3xl font-bold">Todos los eventos</h1>
        <p className="text-sm text-light-200">
          Buscá y filtrá eventos de developers. Por defecto mostramos los próximos.
        </p>
      </header>

      <form
        action="/events"
        method="get"
        className="mt-8 flex flex-col gap-4 rounded-xl border border-white/10 bg-dark-100/70 p-4 sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <label htmlFor="catalog-q" className="text-xs text-light-200">
              Buscar
            </label>
            <input
              id="catalog-q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Título, descripción o ciudad"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="catalog-tag" className="text-xs text-light-200">
              Tag
            </label>
            <select
              id="catalog-tag"
              name="tag"
              defaultValue={tag}
              className={`${inputClass} [color-scheme:dark]`}
            >
              <option value="">Todos</option>
              {facets.tags.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="catalog-mode" className="text-xs text-light-200">
              Modalidad
            </label>
            <select
              id="catalog-mode"
              name="mode"
              defaultValue={mode}
              className={`${inputClass} [color-scheme:dark]`}
            >
              <option value="">Todas</option>
              {facets.modes.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="catalog-view" className="text-xs text-light-200">
              Mostrar
            </label>
            <select
              id="catalog-view"
              name="view"
              defaultValue={view}
              className={`${inputClass} [color-scheme:dark]`}
            >
              <option value="upcoming">Próximos</option>
              <option value="past">Pasados</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className={primaryButtonClass}>
            Aplicar filtros
          </button>
          {hasFilters && (
            <Link href="/events" className={secondaryLinkClass}>
              Limpiar filtros
            </Link>
          )}
          <p role="status" className="text-sm text-light-200">
            {result.total} {result.total === 1 ? 'evento' : 'eventos'}
          </p>
        </div>
      </form>

      <div className="mt-10">
        {result.events.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-dark-100/70 px-6 py-14 text-center">
            <p className="text-sm font-medium text-light-100">
              {hasFilters
                ? 'No encontramos eventos con esos filtros.'
                : view === 'past'
                  ? 'Todavía no hay eventos pasados.'
                  : 'Todavía no hay eventos próximos. Volvé pronto.'}
            </p>
            {hasFilters && (
              <Link href="/events" className={secondaryLinkClass}>
                Limpiar filtros
              </Link>
            )}
          </div>
        ) : (
          <EventsGrid
            events={result.events}
            bookingCounts={bookingCounts}
            heading={null}
            showBadges={view === 'upcoming'}
            id="events"
          />
        )}
      </div>

      {result.totalPages > 1 && (
        <nav
          aria-label="Paginación de eventos"
          className="mt-8 flex items-center justify-between gap-3"
        >
          {result.page > 1 ? (
            <Link href={buildPageUrl(result.page - 1)} className={secondaryLinkClass}>
              Anterior
            </Link>
          ) : (
            <span className={paginationDisabledClass} aria-disabled="true">
              Anterior
            </span>
          )}
          <span className="text-sm text-light-200">
            Página {result.page} de {result.totalPages}
          </span>
          {result.page < result.totalPages ? (
            <Link href={buildPageUrl(result.page + 1)} className={secondaryLinkClass}>
              Siguiente
            </Link>
          ) : (
            <span className={paginationDisabledClass} aria-disabled="true">
              Siguiente
            </span>
          )}
        </nav>
      )}
    </section>
  );
}
