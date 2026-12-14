import Image from "next/image";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import BookEvent from "../../../components/BookEvent";
import EventAgenda from "../../../components/EventAgenda";
import EventCard from "../../../components/EventCard";
import EventDetails from "../../../components/EventDetails";
import EventTags from "../../../components/EventTags";
import { getEventDetailBySlug, getSimilarEventsBySlug } from "../../../lib/actions/event.actions";
import { formatEventDate, formatEventTimeRange } from "../../../lib/datetime";

type RouteParams = {
    params: Promise<{ slug: string }>
}

export default async function EventDetailsPage({ params }: RouteParams) {
    const { slug } = await params;
    // TODO(F3): contar las reservas confirmadas del evento en lugar de un número fijo.
    const bookings = 10;

    const event = await getEventDetailBySlug(slug);
    if (!event) return notFound();

    const similarEvents = await getSimilarEventsBySlug(slug);

    return (
        <Suspense fallback={<p>Cargando</p>}>
            <section id="event" className="animate-fade-in-up">
                <div className="header">
                    <h1>Event Details :<br /> {slug}</h1>
                    <p className="mt-2">{event.description}</p>
                </div>
                <div className="details">
                    <div className="content">
                        <Image
                            src={event.imageUrl}
                            alt="Event Banner"
                            width={410}
                            height={300}
                            className="banner"
                        />
                        <div className="flex flex-col gap-2 p-4 border-t border-gray-700">
                            <h2>Overview</h2>
                            <p>{event.overview}</p>
                        </div>
                        <div className="flex flex-col gap-2 p-4 border-t border-gray-700">
                            <h2>Event Details</h2>
                            <EventDetails icon="/icons/calendar.svg"
                                alt="calendar"
                                label={formatEventDate(event.startsAt)}
                            />
                            <EventDetails icon="/icons/clock.svg"
                                alt="clock"
                                label={formatEventTimeRange(event.startsAt, event.endsAt)} />
                            <EventDetails icon="/icons/pin.svg"
                                alt="pin"
                                label={event.location} />

                            <EventDetails icon="/icons/mode.svg"
                                alt="mode"
                                label={event.mode} />

                            <EventDetails icon="/icons/audience.svg"
                                alt="audience"
                                label={event.audience} />
                        </div>
                        <EventAgenda agendaItems={event.agenda} />
                        <div className="flex-col-gap-2 p-4 border-t border-gray-700">
                            <h2>About the Organizer</h2>
                            <p>{event.organizerName ?? 'Organizador no disponible'}</p>
                        </div>
                        <EventTags tags={event.tags} />
                    </div>
                    <aside className="booking">
                        <div className="signup-card">
                            <h2>Book Your Spot</h2>
                            {bookings > 0 ? (
                                <p className="text-sm">
                                    Join {bookings} people who have already booked their spot!
                                </p>
                            ) : (
                                <p className="text-sm">Be the first to book your spot!</p>
                            )}

                            <BookEvent eventId={event.id} />
                        </div>
                    </aside>
                </div>
                <div className="flex w-full flex-col md:flex-row  gap-10 mt-20">
                    {
                        similarEvents.length > 0 && similarEvents.map(
                            (similarEvent) => (
                                <EventCard key={similarEvent.id}
                                    image={similarEvent.imageUrl}
                                    title={similarEvent.title}
                                    slug={similarEvent.slug}
                                    location={similarEvent.location}
                                    date={formatEventDate(similarEvent.startsAt)}
                                    time={formatEventTimeRange(similarEvent.startsAt, similarEvent.endsAt)}
                                />
                            )
                        )
                    }
                </div>
            </section>
        </Suspense>
    )
}
