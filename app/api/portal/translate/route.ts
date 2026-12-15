import { NextRequest, NextResponse } from 'next/server';
import { portalUnauthorized, verifyPortalSession } from '@/app/lib/portal/session';
import { LANGUAGE_CODES, MAX_TRANSLATE_CHARS } from '@/app/lib/translate/languages';

export const runtime = 'nodejs';

const ENDPOINT = 'https://translation.googleapis.com/language/translate/v2';

/** Signed-in volunteers only: translate one message with Google Cloud Translation.
 *  The text is never logged, since it is a conversation with a guest. */
export async function POST(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return portalUnauthorized();

  const key = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
  if (!key) {
    return NextResponse.json(
      { error: 'TRANSLATE_NOT_CONFIGURED', message: 'Translation is not set up yet. Ask an admin to add the Google Translate key.' },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => null)) as { text?: unknown; source?: unknown; target?: unknown } | null;
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const target = String(body?.target ?? '');
  const source = body?.source ? String(body.source) : undefined;

  if (!text) return NextResponse.json({ error: 'EMPTY', message: 'Nothing to translate.' }, { status: 400 });
  if (text.length > MAX_TRANSLATE_CHARS) {
    return NextResponse.json(
      { error: 'TOO_LONG', message: `Keep it under ${MAX_TRANSLATE_CHARS} characters.` },
      { status: 400 },
    );
  }
  if (!LANGUAGE_CODES.has(target) || (source && !LANGUAGE_CODES.has(source))) {
    return NextResponse.json({ error: 'BAD_LANGUAGE', message: 'Pick a language from the list.' }, { status: 400 });
  }

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({ q: text, target, source, format: 'text' }),
  });
  const payload = await response.json().catch(() => null);
  const result = payload?.data?.translations?.[0];
  if (!response.ok || !result?.translatedText) {
    console.error('portal_translate_error', response.status, payload?.error?.status);
    return NextResponse.json(
      { error: 'TRANSLATE_FAILED', message: 'Translation failed. Try again in a moment.' },
      { status: 502 },
    );
  }

  return NextResponse.json({
    translatedText: result.translatedText as string,
    detectedSource: (result.detectedSourceLanguage as string | undefined) ?? source ?? null,
  });
}
