import { IEvent } from "../database/event.model"
import EventCard from "./EventCard"
import { getAllEvents } from "../lib/actions/event.actions"

export default async function EventsGrid() {
    const events = await getAllEvents()

    return (
        <div className="mt-20 space-y-7">
            <h3>Feactured Events</h3>
            <ul className="events list-none">
                {
                    events.length > 0 && events.map((event) => (
                        <li key={event.title} className="animate-fade-in-up flex justify-center items-center">
                            <EventCard {...event} />
                        </li>
                    ))
                }
            </ul>
        </div>
    )
}