import { NextRequest } from 'next/server';
import { access } from '@/app/lib/tracking/access';
import { changeFeed } from '@/app/lib/tracking/persistence';
import { coalesce, concerns, subscribe } from '@/app/lib/tracking/revision-watch';
import { enabled } from '@/app/lib/tracking/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// One feed per server process, shared by every open screen.
const read = changeFeed();
// At most one "changed" per screen every 2 s; the first change is sent at once.
const gap = 2000;
const lifetime = 225000;

// Send invalidations only. The board request checks permissions and device
// revocation again before it returns any person, position or team information.
export async function GET(req: NextRequest) {
  const who = enabled ? await access(req, 'desk').catch(() => null) : null;
  if (!who) return new Response(null, { status: 403 });
  // Captains and supervisors reload only for their own teams; admins for everything.
  const scope = who.teams ? new Set(who.teams) : null;
  const encoder = new TextEncoder();
  let end = () => {};
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let stopped = false;
      const write = (text: string) => {
        if (stopped) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          end();
        }
      };
      const changes = coalesce(() => write('data: changed\n\n'), gap);
      const unsubscribe = await subscribe((teams) => {
        if (concerns(teams, scope)) changes.change();
      }, read);
      const heartbeat = setInterval(() => write(': heartbeat\n\n'), 15000);
      const expire = setTimeout(() => end(), lifetime);
      end = () => {
        if (stopped) return;
        stopped = true;
        unsubscribe();
        changes.stop();
        clearInterval(heartbeat);
        clearTimeout(expire);
        req.signal.removeEventListener('abort', end);
        try {
          controller.close();
        } catch {
          /* connection already closed */
        }
      };
      req.signal.addEventListener('abort', end, { once: true });
      if (req.signal.aborted) return end();
      write('retry: 2500\ndata: ready\n\n');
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
