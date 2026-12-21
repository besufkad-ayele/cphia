'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Board } from '@/app/lib/tracking/model';
export function useBoard(view: string, history = false, realtime = false) {
  const url = '/api/tracking?view=' + view + (history ? '&history=1' : '');
  const [data, setData] = useState<Board>();
  const [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    try {
      const r = await fetch(url, { cache: 'no-store' }),
        d = await r.json();
      if (id !== generation.current) return;
      if (!r.ok || d.disabled) {
        setData(undefined);
        setError(d.disabled && view !== 'desk' ? '' : d.message || 'Location checks are disabled.');
        return;
      }
      setError('');
      setData(d);
    } catch {
      if (id === generation.current) {
        setData(undefined);
        setError('Cannot refresh locations. Check your connection.');
      }
    }
  }, [url, view]);
  useEffect(() => {
    let stopped = false,
      running = false,
      again = false,
      lastRun = 0;
    let source: EventSource | undefined;
    let later: ReturnType<typeof setTimeout> | undefined;
    async function run() {
      if (stopped || document.hidden) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      lastRun = Date.now();
      await refresh();
      running = false;
      if (again) {
        again = false;
        void run();
      }
    }
    function connect() {
      source?.close();
      setConnected(false);
      if (document.hidden) return;
      void run();
      if (!realtime || !window.EventSource) return;
      source = new EventSource('/api/tracking/events');
      source.onmessage = (event) => {
        setConnected(true);
        if (event.data !== 'changed') return void (!running && run());
        // Under heavy GPS traffic, reload the board at most every 3 s.
        if (later) return;
        const wait = lastRun + 3000 - Date.now();
        if (wait <= 0) void run();
        else
          later = setTimeout(() => {
            later = undefined;
            void run();
          }, wait);
      };
      source.onerror = () => setConnected(false);
    }
    connect();
    // Keep deadline changes, roster and access checks current even without GPS activity.
    const timer = setInterval(run, 15000);
    document.addEventListener('visibilitychange', connect);
    return () => {
      stopped = true;
      generation.current++;
      if (later) clearTimeout(later);
      source?.close();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', connect);
    };
  }, [refresh, realtime]);
  // Why the last send failed: a lost connection or a busy server can be retried; a refusal can't.
  const failure = useRef<'retry' | 'refused' | null>(null);
  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setMessage('');
    failure.current = null;
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await r.json().catch(() => ({}));
      if (!r.ok) {
        failure.current = r.status >= 500 || r.status === 429 ? 'retry' : 'refused';
        setMessage(result.message || 'Action unavailable. Please retry.');
        return;
      }
      setMessage(result.message || 'Saved.');
      await refresh();
      return result;
    } catch {
      failure.current = 'retry';
      setMessage('Connection interrupted. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return { connected, data, message, error, busy, send, refresh, setMessage, retryable: () => failure.current === 'retry' };
}
