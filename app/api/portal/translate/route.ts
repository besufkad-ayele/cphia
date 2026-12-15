import { NextRequest, NextResponse } from 'next/server';
import { portalUnauthorized, verifyPortalSession } from '@/app/lib/portal/session';
import { LANGUAGE_CODES, MAX_TRANSLATE_CHARS } from '@/app/lib/translate/languages';

export const runtime = 'nodejs';

type Result = { ok: true; text: string } | { ok: false; status: number; error: string; message: string };

const FAILED: Result = { ok: false, status: 502, error: 'TRANSLATE_FAILED', message: 'Translation failed. Try again in a moment.' };

/* Google Cloud Translation (Basic, v2), used when GOOGLE_TRANSLATE_API_KEY is set. */
async function google(key: string, text: string, source: string, target: string): Promise<Result> {
  const response = await fetch('https://translation.googleapis.com/language/translate/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({ q: text, target, source, format: 'text' }),
  });
  const payload = await response.json().catch(() => null);
  const translated = payload?.data?.translations?.[0]?.translatedText;
  if (!response.ok || !translated) {
    console.error('portal_translate_error', 'google', response.status, payload?.error?.status);
    return FAILED;
  }
  return { ok: true, text: translated };
}

/* MyMemory: free, no key. About 5,000 characters a day per server, or 50,000 when
   MYMEMORY_EMAIL is set. It reports errors in the body, so check responseStatus,
   not the HTTP status. */
async function myMemory(text: string, source: string, target: string): Promise<Result> {
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', text);
  url.searchParams.set('langpair', `${source}|${target}`);
  const email = process.env.MYMEMORY_EMAIL?.trim();
  if (email) url.searchParams.set('de', email);

  const response = await fetch(url);
  const payload = await response.json().catch(() => null);
  const status = Number(payload?.responseStatus);
  if (status === 429 || payload?.quotaFinished) {
    return {
      ok: false,
      status: 429,
      error: 'TRANSLATE_QUOTA',
      message: "Today's free translation allowance is used up. It resets tomorrow.",
    };
  }
  const translated = payload?.responseData?.translatedText;
  if (!response.ok || status !== 200 || !translated) {
    console.error('portal_translate_error', 'mymemory', response.status, status);
    return FAILED;
  }
  return { ok: true, text: translated };
}

/** Signed-in volunteers only: translate one message, with Google when its key is set and
 *  MyMemory otherwise. The text is never logged, since it is a conversation with a guest. */
export async function POST(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return portalUnauthorized();

  const body = (await request.json().catch(() => null)) as { text?: unknown; source?: unknown; target?: unknown } | null;
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const target = String(body?.target ?? '');
  const source = String(body?.source ?? '');

  if (!text) return NextResponse.json({ error: 'EMPTY', message: 'Nothing to translate.' }, { status: 400 });
  if (text.length > MAX_TRANSLATE_CHARS) {
    return NextResponse.json(
      { error: 'TOO_LONG', message: `Keep it under ${MAX_TRANSLATE_CHARS} characters.` },
      { status: 400 },
    );
  }
  if (!LANGUAGE_CODES.has(target) || !LANGUAGE_CODES.has(source)) {
    return NextResponse.json({ error: 'BAD_LANGUAGE', message: 'Pick a language from the list.' }, { status: 400 });
  }

  const key = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
  const result = key ? await google(key, text, source, target) : await myMemory(text, source, target);
  if (!result.ok) {
    return NextResponse.json({ error: result.error, message: result.message }, { status: result.status });
  }
  return NextResponse.json({ translatedText: result.text, detectedSource: source });
}
