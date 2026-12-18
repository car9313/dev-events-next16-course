import Image from "next/image";
import Link from "next/link";

export type EventCardBadge = {
    label: string;
    tone: 'low' | 'full';
};

interface EventCardProps {
    title: string;
    image: string;
    slug: string;
    location: string;
    date: string;
    time: string;
    badge?: EventCardBadge | null;
}
export default function EventCard({ title, image, slug, location, date, time, badge }: EventCardProps) {
    return (
        <Link href={`/events/${slug}`} id="event-card" className="relative transition-transform duration-300 hover:scale-110">
            <div className="relative">
                <Image src={image || "/placeholder.svg"} alt={title} width={410} height={300} />
                {badge && (
                    <span
                        className={
                            badge.tone === 'full'
                                ? 'absolute top-2 right-2 rounded-full border border-red-400/40 bg-dark-100/90 px-2.5 py-1 text-xs font-medium text-red-200'
                                : 'absolute top-2 right-2 rounded-full border border-primary/40 bg-dark-100/90 px-2.5 py-1 text-xs font-medium text-primary'
                        }
                    >
                        {badge.label}
                    </span>
                )}
            </div>
            <div className="flex gap-2">
                <Image src="/icons/pin.svg" alt={location} width={14} height={14} />
                <p>{location}</p>
            </div>
            <p className="title">{title}</p>
            <div className="datetime">
                <>
                    <Image src="/icons/calendar.svg" alt={date} width={14} height={14} />
                    <p>{date}</p>
                </>
                <>
                    <Image src="/icons/clock.svg" alt={time} width={14} height={14} />
                    <p>{time}</p>
                </>
            </div>
        </Link>
    )
}
