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
      again = false;
    let source: EventSource | undefined;
    async function run() {
      if (stopped || document.hidden) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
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
        if (event.data === 'changed' || !running) void run();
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
      source?.close();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', connect);
    };
  }, [refresh, realtime]);
  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await r.json();
      if (!r.ok) {
        setMessage(result.message || 'Action unavailable. Please retry.');
        return;
      }
      setMessage(result.message || 'Saved.');
      await refresh();
      return result;
    } catch {
      setMessage('Connection interrupted. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return { connected, data, message, error, busy, send, refresh, setMessage };
}
