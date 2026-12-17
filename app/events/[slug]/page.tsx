import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import BookEvent from "../../../components/BookEvent";
import EventAgenda from "../../../components/EventAgenda";
import EventCard from "../../../components/EventCard";
import EventDetails from "../../../components/EventDetails";
import EventTags from "../../../components/EventTags";
import { getEventDetailBySlug, getSimilarEventsBySlug } from "../../../lib/actions/event.actions";
import { getConfirmedBookingCount, getMyBookingForEvent } from "../../../lib/actions/booking.actions";
import { getCurrentUser } from "../../../lib/auth/session";
import { can } from "../../../lib/auth/permissions";
import { formatEventDate, formatEventTimeRange, isEventPast } from "../../../lib/datetime";

type RouteParams = {
    params: Promise<{ slug: string }>
}

export default async function EventDetailsPage({ params }: RouteParams) {
    const { slug } = await params;

    const event = await getEventDetailBySlug(slug);
    if (!event) return notFound();

    const user = await getCurrentUser();
    const [bookingCount, myBooking] = await Promise.all([
        getConfirmedBookingCount(event.id),
        getMyBookingForEvent(event.id),
    ]);
    const isPast = isEventPast(event.startsAt);
    const canBook = Boolean(user && can(user.role, 'booking:create'));
    const canManage = Boolean(
        user &&
            (can(user.role, 'event:manage:any') ||
                (can(user.role, 'event:update') && event.organizerId === user.id)),
    );
    const similarEvents = await getSimilarEventsBySlug(slug);

    return (
        <Suspense fallback={<p>Cargando</p>}>
            <section id="event" className="animate-fade-in-up">
                <div className="header">
                    <h1>Event Details :<br /> {slug}</h1>
                    <p className="mt-2">{event.description}</p>
                    {canManage && (
                        <Link
                            href={`/panel/events/${event.id}`}
                            className="mt-2 inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100"
                        >
                            Gestionar evento
                        </Link>
                    )}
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
                            <h2>Reservá una plaza</h2>
                            {bookingCount > 0 ? (
                                <p className="text-sm">
                                    Ya reservaron su plaza {bookingCount}{' '}
                                    {bookingCount === 1 ? 'persona' : 'personas'}.
                                </p>
                            ) : (
                                <p className="text-sm">Sé la primera persona en reservar.</p>
                            )}
                            {event.capacity !== null && (
                                <p className="text-sm text-light-200">
                                    Lugares confirmados: {bookingCount} de {event.capacity}.
                                </p>
                            )}

                            <BookEvent
                                key={`${myBooking?.id ?? 'none'}-${myBooking?.status ?? 'none'}`}
                                eventId={event.id}
                                slug={event.slug}
                                userEmail={user?.email ?? null}
                                canBook={canBook}
                                bookingCount={bookingCount}
                                capacity={event.capacity}
                                isPast={isPast}
                                myBooking={
                                    myBooking
                                        ? { id: myBooking.id, status: myBooking.status }
                                        : null
                                }
                            />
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
