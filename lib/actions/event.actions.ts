'use server'

import { connectDB } from "../mongoose"
import Event, { IEvent } from "../../database/event.model"

// These actions feed server components directly, so they return plain (lean)
// documents instead of Mongoose documents. Behavior mirrors the API routes:
// newest first, and slug lookups are trimmed/lowercased.
export const getAllEvents = async (): Promise<IEvent[]> => {
    await connectDB()
    const events = await Event.find({}).sort({ createdAt: -1 }).lean()
    return events as unknown as IEvent[]
}

export const getEventBySlug = async (slug: string): Promise<IEvent | null> => {
    if (!slug || typeof slug !== 'string' || slug.trim() === '') return null

    await connectDB()
    const event = await Event.findOne({ slug: slug.trim().toLowerCase() }).lean()
    return (event as unknown as IEvent) ?? null
}

export const getSimilarEventsBySlug = async (slug: string) => {
    try {
        await connectDB()
        const event = await Event.findOne({ slug })
        return await Event.find({ _id: { $ne: event._id }, tags: { $in: event.tags } });
    } catch (error) {
        return []
    }
}
