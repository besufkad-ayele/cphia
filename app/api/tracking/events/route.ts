import { NextRequest } from 'next/server';
import { access } from '@/app/lib/tracking/access';
import { withTracking } from '@/app/lib/tracking/persistence';
import { enabled } from '@/app/lib/tracking/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Send invalidations only. The board request checks permissions and device
// revocation again before it returns any person, position or team information.
export async function GET(req: NextRequest) {
  if (!enabled || !(await access(req, 'desk').catch(() => null))) return new Response(null, { status: 403 });
  const read = () =>
    withTracking({ view: 'revision' }, (store) => store.get<string>('config', 'board-revision'));
  let last = await read(),
    end = () => {};
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let stopped = false,
        ticks = 0;
      let reading = false;
      const timer = setInterval(async () => {
        if (reading || stopped) return;
        reading = true;
        try {
          const current = await read();
          if (stopped) return;
          if (current !== last) {
            last = current;
            controller.enqueue(encoder.encode('data: changed\n\n'));
          }
          if (++ticks % 20 === 0) controller.enqueue(encoder.encode(': heartbeat\n\n'));
          if (ticks >= 300) end();
        } catch {
          end();
        } finally {
          reading = false;
        }
      }, 750);
      end = () => {
        if (stopped) return;
        stopped = true;
        clearInterval(timer);
        req.signal.removeEventListener('abort', end);
        try {
          controller.close();
        } catch {
          /* connection already closed */
        }
      };
      req.signal.addEventListener('abort', end, { once: true });
      if (req.signal.aborted) return end();
      controller.enqueue(encoder.encode('retry: 2500\ndata: ready\n\n'));
    },
    cancel() {
      end();
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-cache, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
