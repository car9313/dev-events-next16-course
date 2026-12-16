import { NextResponse } from 'next/server';

import { getEventBySlug } from '@/lib/actions/event.actions';

type RouteParams = {
  params: Promise<{ slug: string }>;
};

export async function GET(_req: Request, { params }: RouteParams): Promise<NextResponse> {
  try {
    const { slug } = await params;

    if (!slug || typeof slug !== 'string' || slug.trim() === '') {
      return NextResponse.json({ message: 'Invalid or missing slug parameter' }, { status: 400 });
    }

    const sanitizedSlug = slug.trim().toLowerCase();
    const event = await getEventBySlug(sanitizedSlug);

    if (!event) {
      return NextResponse.json(
        { message: `Event with slug '${sanitizedSlug}' not found` },
        { status: 404 },
      );
    }

    return NextResponse.json({ message: 'Event fetched successfully', event }, { status: 200 });
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('Error fetching events by slug:', error);
    }

    return NextResponse.json(
      {
        message: 'Failed to fetch events',
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}
