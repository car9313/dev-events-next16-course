import { NextRequest, NextResponse } from 'next/server';

import { createEventFromForm, getAllEventsForApi } from '@/lib/actions/event.actions';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const result = await createEventFromForm(formData);

    if (!result.ok) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }

    return NextResponse.json(
      { message: 'Event created successfully', event: result.event },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        message: 'Event creation failed',
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}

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
