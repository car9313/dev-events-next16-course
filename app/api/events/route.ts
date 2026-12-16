import { NextResponse } from 'next/server';

import { getAllEventsForApi } from '@/lib/actions/event.actions';

export async function GET() {
  try {
    const events = await getAllEventsForApi();
    return NextResponse.json({ message: 'Events fetched successfully', events }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        message: 'Error fetching events',
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}
