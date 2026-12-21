'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { practiceCheck, practiceRoster, type PracticeRole } from '@/app/lib/tracking/lead-practice';
import { Button } from '@/components/ui/button';
import { clock } from '@/app/lib/tracking/model';
import './tracking.css';

const MapView = dynamic(() => import('./map'), { ssr: false, loading: () => <p>Preparing practice map…</p> });

export function LeadPractice({ role, checks }: { role: PracticeRole; checks: boolean }) {
  const [board, setBoard] = useState(() => practiceRoster(role, Date.now()));
  const [selected, select] = useState('');
  const [notice, setNotice] = useState('');
  const pending = board.rows.filter(row => row.pending).length;
  function change(id: string, action: 'request' | 'answer') {
    const now = Date.now();
    const person = board.rows.find(row => row.id === id);
    if (!person) return;
    setBoard(current => ({ ...current, rows: practiceCheck(current.rows, id, action, now) }));
    setNotice(action === 'request' ? 'Practice check sent to ' + person.name + '. Simulate a reply below.'
      : person.name + ' replied from inside the zone.');
  }
  function tab(next: string) {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(null, '', url);
  }
  return (
    <section className="live-desk grid min-w-0 gap-4" aria-label="Tracking simulation">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
        <div>
          <h2 className="font-semibold">Practice · AICC · {role === 'supervisor' ? 'Supervisor' : 'Zone captain'}</h2>
          <p className="text-sm">Fictional assignments only. No device GPS, real requests or attendance changes.</p>
        </div>
        <Button variant="outline" onClick={() => {
          setBoard(practiceRoster(role, Date.now()));
          select('');
          setNotice('Practice reset.');
        }}>Reset practice</Button>
      </div>
      <nav aria-label="Practice screens" className="flex flex-wrap gap-2">
        <Button variant={checks ? 'outline' : 'default'} aria-pressed={!checks} onClick={() => tab('map')}>Map</Button>
        <Button variant={checks ? 'default' : 'outline'} aria-pressed={checks} onClick={() => tab('checks')}>
          Location checks · {pending} pending
        </Button>
      </nav>
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {!checks && <MapView sample practiceOnly groups={[]} rows={board.rows} zones={board.zones}
        selected={selected} onSelect={select} draw={null} polygon={false} change={() => {}}
        onRequest={row => change(row.id, row.pending ? 'answer' : 'request')} />}
      <h3 className="font-semibold">My practice team · {board.rows.length}</h3>
      <ul className="grid gap-2">
        {board.rows.map(row => (
          <li key={row.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-current/15 p-3">
            <button className="grow text-left" onClick={() => { select(row.id); tab('map'); }}>
              <strong>{row.name}</strong> · {row.role}
              <span className="block text-sm">{row.space}{row.captain && ' · Captain ' + row.captain}</span>
              <span className="block text-sm">{row.status} · {clock(row.pending?.due ?? row.last!.received!)} EAT</span>
            </button>
            <Button variant="outline" onClick={() => change(row.id, row.pending ? 'answer' : 'request')}>
              {row.pending ? 'Simulate reply' : 'Request location'}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
