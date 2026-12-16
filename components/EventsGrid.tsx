import EventCard from './EventCard';
import { getAllEvents } from '../lib/actions/event.actions';
import { formatEventDate, formatEventTimeRange } from '../lib/datetime';

export default async function EventsGrid() {
    const events = await getAllEvents()

    return (
        <div id="events" className="mt-20 space-y-7">
            <h3>Próximos eventos</h3>
            {events.length === 0 ? (
                <p className="text-center text-sm">
                    Todavía no hay eventos publicados. Volvé pronto.
                </p>
            ) : (
                <ul className="events list-none">
                    {events.map((event) => (
                        <li key={event.id} className="animate-fade-in-up flex justify-center items-center">
                            <EventCard
                                image={event.imageUrl}
                                title={event.title}
                                slug={event.slug}
                                location={event.location}
                                date={formatEventDate(event.startsAt)}
                                time={formatEventTimeRange(event.startsAt, event.endsAt)}
                            />
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
