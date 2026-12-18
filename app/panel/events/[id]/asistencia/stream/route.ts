import { getEventAttendance } from '@/lib/actions/checkin.actions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const POLL_INTERVAL_MS = 1000;
const HEARTBEAT_EVERY_TICKS = 15;

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * SSE interno del tablero de asistencia (protegido por sesión en el handler).
 * Cada conexión consulta la base cada segundo y emite el snapshot sólo si cambió;
 * así funciona igual en dev y en un proceso Node sin depender de memoria compartida.
 */
export async function GET(request: Request, { params }: RouteParams): Promise<Response> {
  const { id } = await params;
  const initial = await getEventAttendance(id);
  if (!initial.ok) {
    return Response.json({ message: initial.message }, { status: initial.status });
  }

  const encoder = new TextEncoder();
  let closed = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let last = JSON.stringify(initial.data);
      let ticksSinceHeartbeat = 0;

      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (timeout !== undefined) {
          clearTimeout(timeout);
          timeout = undefined;
        }
        try {
          controller.close();
        } catch {
          // el stream ya estaba cerrado
        }
      };

      request.signal.addEventListener('abort', cleanup, { once: true });

      const schedule = () => {
        if (closed) return;
        timeout = setTimeout(tick, POLL_INTERVAL_MS);
      };

      const tick = async () => {
        timeout = undefined;
        if (closed) return;
        try {
          const next = await getEventAttendance(id);
          if (closed) return;
          if (next.ok) {
            const serialized = JSON.stringify(next.data);
            if (serialized !== last) {
              last = serialized;
              write(`event: attendance\ndata: ${serialized}\n\n`);
            }
          }
        } catch {
          // un error transitorio no corta el tablero; se reintenta en el próximo tick
        }
        ticksSinceHeartbeat += 1;
        if (ticksSinceHeartbeat >= HEARTBEAT_EVERY_TICKS) {
          ticksSinceHeartbeat = 0;
          write(': ping\n\n');
        }
        schedule();
      };

      write(`event: attendance\ndata: ${last}\n\n`);
      schedule();
    },
    cancel() {
      closed = true;
      if (timeout !== undefined) {
        clearTimeout(timeout);
        timeout = undefined;
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
