import { Suspense } from "react";

import EventsGrid from "../components/EventsGrid";
import ExploreBtn from "@/components/ExploreBtn";
import { getConfirmedBookingCounts } from "@/lib/actions/booking.actions";
import { getUpcomingEvents } from "@/lib/actions/event.actions";

// La home lee próximos eventos de la base en cada request: sin esto Next la
// prerenderiza en el build y los eventos nuevos no aparecen hasta el deploy.
export const dynamic = 'force-dynamic';

export default async function Home() {
    const events = await getUpcomingEvents({ limit: 6 });
    const bookingCounts = await getConfirmedBookingCounts(events.map((event) => event.id));

    return (
        <section>
            <div className="animate-fade-right-up">
                <h1 className="text-center">El punto de encuentro para todos los <br /> eventos de developers</h1>
                <p className="text-center mt-5">Hackathons, meetups y conferencias, en un solo lugar.</p>

                <form
                    action="/events"
                    method="get"
                    role="search"
                    className="mx-auto mt-7 flex w-full max-w-xl flex-col gap-2 px-5 sm:flex-row"
                >
                    <label htmlFor="home-event-search" className="sr-only">
                        Buscar eventos
                    </label>
                    <input
                        id="home-event-search"
                        name="q"
                        type="search"
                        placeholder="Buscá por tema, ciudad o evento…"
                        className="h-11 flex-1 rounded-lg border border-white/10 bg-dark-200/70 px-4 text-base text-light-100 placeholder:text-light-200/60 outline-none transition focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100"
                    />
                    <button
                        type="submit"
                        className="inline-flex h-11 cursor-pointer items-center justify-center rounded-lg bg-primary px-5 text-base font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100"
                    >
                        Buscar
                    </button>
                </form>
            </div>

            <Suspense fallback={<p className="mt-20 text-center text-sm">Cargando eventos…</p>}>
                <EventsGrid
                    events={events}
                    bookingCounts={bookingCounts}
                    heading="Próximos eventos"
                    emptyMessage="Todavía no hay eventos próximos. Volvé pronto."
                />
            </Suspense>

            <ExploreBtn />
        </section>
    );
}
