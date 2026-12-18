import EventCard from './EventCard';
import type { EventWithDetails } from '../lib/actions/event.actions';
import { formatEventDate, formatEventTimeRange } from '../lib/datetime';
import { getAvailabilityBadge } from '../lib/events/availability';

type EventsGridProps = {
    events: EventWithDetails[];
    bookingCounts?: Record<string, number>;
    heading?: string | null;
    emptyMessage?: string;
    showBadges?: boolean;
    id?: string;
};

export default function EventsGrid({
    events,
    bookingCounts = {},
    heading = 'Próximos eventos',
    emptyMessage = 'Todavía no hay eventos próximos. Volvé pronto.',
    showBadges = true,
    id = 'events',
}: EventsGridProps) {
    return (
        <div id={id} className="mt-20 space-y-7">
            {heading && <h3>{heading}</h3>}
            {events.length === 0 ? (
                <p className="text-center text-sm">
                    {emptyMessage}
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
                                badge={
                                    showBadges
                                        ? getAvailabilityBadge(bookingCounts[event.id] ?? 0, event.capacity)
                                        : null
                                }
                            />
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
