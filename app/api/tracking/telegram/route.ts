import { NextRequest, NextResponse } from 'next/server';
import { withTracking } from '@/app/lib/tracking/persistence';
export async function POST(req: NextRequest) {
  const secret = process.env.TRACKING_WEBHOOK_SECRET;
  if (
    process.env.TRACKING_MODE !== 'live' ||
    !secret ||
    req.headers.get('x-telegram-bot-api-secret-token') !== secret
  )
    return new NextResponse(null, { status: 403 });
  const { message } = await req.json();
  const code = message?.text?.match?.(/^\/start ([a-f0-9-]{36})$/)?.[1];
  if (message?.chat?.type === 'private' && code && Number.isSafeInteger(message.chat.id)) {
    await withTracking({ view: 'pair', key: code }, (store) => {
      const record = store.get<{ person: string; expires: number }>('pair', code);
      if (record && record.expires > Date.now()) {
        store.put('telegram', record.person, String(message.chat.id));
        store.remove('pair', code);
      }
    });
  }
  return NextResponse.json({ ok: true });
}
