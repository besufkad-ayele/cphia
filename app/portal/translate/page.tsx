'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeftRight, Mic, Send, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { href } from '@/lib/app-href';
import { LANGUAGES, MAX_TRANSLATE_CHARS, type Language } from '@/app/lib/translate/languages';

type Side = 'you' | 'guest';
type Message = { id: number; side: Side; original: string; translated: string };

/* The Web Speech API is still prefixed in Chrome and missing from the DOM typings */
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const byCode = (code: string) => LANGUAGES.find((l) => l.code === code) as Language;

export default function PortalTranslatePage() {
  const router = useRouter();
  const [yourLang, setYourLang] = useState('en');
  const [guestLang, setGuestLang] = useState('fr');
  const [speaker, setSpeaker] = useState<Side>('you');
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canListen, setCanListen] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  const from = byCode(speaker === 'you' ? yourLang : guestLang);
  const to = byCode(speaker === 'you' ? guestLang : yourLang);

  useEffect(() => {
    setCanListen(Boolean(recognitionCtor()));
    fetch('/api/portal/me').then((r) => {
      if (r.status === 401) router.replace(href('/portal/login'));
    });
    return () => recognition.current?.stop();
  }, [router]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    recognition.current?.stop();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/portal/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, source: from.code, target: to.code }),
      });
      if (response.status === 401) {
        router.replace(href('/portal/login'));
        return;
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Translation failed.');
      /* the server translates the other way when the words were in the other person's
         language, so credit them to whoever actually wrote that language */
      const side: Side = payload.swapped ? (speaker === 'you' ? 'guest' : 'you') : speaker;
      setMessages((list) => [...list, { id: nextId.current++, side, original: text, translated: payload.translatedText }]);
      setDraft('');
      /* a conversation alternates, so hand the turn to the other person */
      setSpeaker(side === 'you' ? 'guest' : 'you');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Translation failed.');
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  }

  function toggleListening() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor || !from.speech) return;
    const rec = new Ctor();
    rec.lang = from.speech;
    rec.interimResults = true;
    rec.continuous = false;
    const before = draft ? draft.trimEnd() + ' ' : '';
    rec.onresult = (e) => {
      const heard = Array.from(e.results, (r) => r[0].transcript).join('');
      setDraft(before + heard);
    };
    rec.onerror = (e) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') setError('Could not hear that. Check the microphone permission and try again.');
    };
    rec.onend = () => setListening(false);
    recognition.current = rec;
    setError(null);
    setListening(true);
    rec.start();
  }

  function clearConversation() {
    recognition.current?.stop();
    setMessages([]);
    setDraft('');
    setError(null);
    setSpeaker('you');
  }

  function swapLanguages() {
    setYourLang(guestLang);
    setGuestLang(yourLang);
  }

  const voiceNote = !canListen
    ? 'Voice input needs Chrome or Edge.'
    : !from.speech
      ? `Voice input is not available for ${from.name} yet. Type instead.`
      : null;

  return (
    <main className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl text-white">Translate</h1>
        <Link href={href('/portal')} className="text-sm text-amber-200 underline">
          Back to portal
        </Link>
      </div>

      <section className="flex items-end gap-2 rounded-2xl border border-white/10 bg-black/25 p-4">
        <label className="grid min-w-0 flex-1 gap-1 text-sm">
          <span className="text-zinc-400">You speak</span>
          <select
            value={yourLang}
            onChange={(e) => setYourLang(e.target.value)}
            className="h-11 w-full min-w-0 rounded-lg border border-white/15 bg-zinc-900 px-3 text-white"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={swapLanguages}
          aria-label="Swap languages"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-white/15 text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden />
        </button>
        <label className="grid min-w-0 flex-1 gap-1 text-sm">
          <span className="text-zinc-400">Guest speaks</span>
          <select
            value={guestLang}
            onChange={(e) => setGuestLang(e.target.value)}
            className="h-11 w-full min-w-0 rounded-lg border border-white/15 bg-zinc-900 px-3 text-white"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </select>
        </label>
      </section>

      {messages.length ? (
        <div className="-mb-2 flex justify-end">
          <button type="button" onClick={clearConversation} className="text-sm text-amber-200 underline">
            Clear conversation
          </button>
        </div>
      ) : null}

      <section aria-live="polite" className="grid min-h-48 content-start gap-3 rounded-2xl border border-white/10 bg-black/25 p-4">
        {messages.length ? (
          messages.map((m) => (
            <article
              key={m.id}
              className={
                m.side === 'you'
                  ? 'ml-8 rounded-2xl rounded-br-sm border border-amber-200/25 bg-amber-200/10 p-3'
                  : 'mr-8 rounded-2xl rounded-bl-sm border border-white/10 bg-white/5 p-3'
              }
            >
              <p className="text-xs text-zinc-400">
                {m.side === 'you' ? 'You' : 'Guest'} · {m.original}
              </p>
              <p className="mt-1 text-lg leading-snug text-white">{m.translated}</p>
            </article>
          ))
        ) : (
          <p className="text-sm text-zinc-400">
            Pick both languages, then type or speak. Each message shows up translated for the other person, so you can
            turn the phone around for them to read.
          </p>
        )}
        <div ref={bottom} />
      </section>

      <form onSubmit={send} className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl border border-white/10 bg-black/25 p-4">
        <div role="radiogroup" aria-label="Who is talking" className="flex gap-1 rounded-xl border border-white/10 bg-black/25 p-1">
          {(['you', 'guest'] as Side[]).map((side) => (
            <button
              key={side}
              type="button"
              role="radio"
              aria-checked={speaker === side}
              onClick={() => setSpeaker(side)}
              className="min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-sm text-zinc-300 aria-checked:bg-amber-200 aria-checked:font-semibold aria-checked:text-black"
            >
              {side === 'you' ? `You (${byCode(yourLang).name})` : `Guest (${byCode(guestLang).name})`}
            </button>
          ))}
        </div>

        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={MAX_TRANSLATE_CHARS}
          rows={3}
          placeholder={listening ? 'Listening…' : `Write in ${from.name}`}
          aria-label={`Message in ${from.name}`}
          className="w-full resize-none rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-base text-white placeholder:text-zinc-500"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleListening}
            disabled={Boolean(voiceNote)}
            aria-pressed={listening}
            aria-label={listening ? 'Stop listening' : `Speak in ${from.name}`}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/15 text-zinc-200 transition-colors hover:bg-white/10 disabled:opacity-40 aria-pressed:border-rose-300 aria-pressed:bg-rose-700 aria-pressed:text-white"
          >
            {listening ? <Square className="h-4 w-4" aria-hidden /> : <Mic className="h-5 w-5" aria-hidden />}
          </button>
          <p className="flex-1 text-xs text-zinc-500">{voiceNote ?? `Into ${to.name}`}</p>
          <Button type="submit" className="h-11" disabled={busy || !draft.trim()}>
            {busy ? 'Translating…' : 'Translate'}
            <Send className="ml-2 h-4 w-4" aria-hidden />
          </Button>
        </div>
        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      </form>
    </main>
  );
}
