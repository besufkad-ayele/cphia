import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mobileAction, mobileKey, type Ticket } from '@/app/lib/tracking/mobile';
import { withTracking } from '@/app/lib/tracking/persistence';
import { syncRoster } from '@/app/lib/tracking/roster';

export const runtime = 'nodejs';
const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('pair') }),
  z.object({ action: z.literal('stop') }),
  z.object({
    action: z.literal('share'),
    consent: z.literal(true),
    fix: z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      captured: z.number().int().positive(),
      accuracy: z.number().positive().max(100000),
    }),
  }),
]);
const reply = (status: number, body: unknown = {}) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });

export async function POST(req: Request) {
  if (process.env.TRACKING_MODE !== 'live' || process.env.TRACKING_MOBILE !== 'enabled') return reply(404);
  const secret = req.headers.get('authorization')?.match(/^Bearer ([A-F0-9]{20}|[a-f0-9]{64})$/)?.[1];
  if (!secret) return reply(401);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply(400);
  const body = parsed.data;
  try {
    const key = mobileKey(secret);
    const ticket = await withTracking({ view: 'pair', key }, (store) => store.get<Ticket>('pair', key));
    if (!ticket || ticket.expires <= Date.now()) return reply(403);
    const result = await withTracking({ view: 'board' }, async (store) => {
      await syncRoster(store, Date.now(), true);
      return store.transaction(() =>
        mobileAction(
          store,
          ticket,
          key,
          Date.now(),
          body.action,
          body.action === 'share' ? body.fix : undefined,
        ),
      );
    });
    return result ? reply(200, result) : reply(403);
  } catch {
    return reply(503);
  }
}
