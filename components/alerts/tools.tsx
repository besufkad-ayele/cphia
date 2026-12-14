import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { priorities, type Settings, type View, type Priority } from '@/app/lib/alerts/model';
import type { Send } from './compose';

export function SettingsForm({ config, send }: { config: Settings; send: Send }) {
  const [extra, edit] = useState(config.extra);
  function change(index: number, value: Partial<Settings['extra'][number]>) {
    edit(extra.map((item, n) => (n === index ? { ...item, ...value } : item)));
  }
  return (
    <Card>
      <CardContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send({
              action: 'Settings',
              settings: {
                procedure: new FormData(e.currentTarget).get('procedure'),
                phone: new FormData(e.currentTarget).get('phone'),
                extra,
              },
            });
          }}
        >
          <h2 className="text-lg font-semibold">Global alert settings</h2>
          <label>
            Event desk phone
            <input name="phone" defaultValue={config.phone} maxLength={30} />
          </label>
          <label>
            Reporting instructions
            <textarea name="procedure" defaultValue={config.procedure} rows={3} maxLength={600} />
          </label>
          <p>
            Additional categories for all events. Built-in emergency and safeguarding routes stay available.
          </p>
          {extra.map((o, n) => (
            <div key={n} className="flex flex-wrap items-end gap-2">
              <label className="flex-1">
                Category
                <input
                  required
                  maxLength={65}
                  value={o.label}
                  onChange={(e) => change(n, { label: e.target.value })}
                />
              </label>
              <label>
                Minimum priority
                <select
                  value={o.priority}
                  onChange={(e) => change(n, { priority: e.target.value as Priority })}
                >
                  {priorities.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <Button type="button" variant="outline" onClick={() => edit(extra.filter((_, i) => i !== n))}>
                Remove
              </Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={extra.length >= 30}
              onClick={() => edit([...extra, { priority: 'Normal', label: '' }])}
            >
              Add category
            </Button>
            <Button type="submit">Save settings</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
export function Locations({ items, choose }: { items: View[]; choose: (id: string) => void }) {
  const points = items.flatMap((i) => (i.point ? [i.point] : []));
  const xs = points.map((p) => p.lng),
    ys = points.map((p) => p.lat);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const scale = Math.max(0.0005, (Math.max(...xs) - Math.min(...xs)) / 2, Math.max(...ys) - Math.min(...ys));
  return (
    <Card>
      <CardContent className="grid gap-3">
        <h2 className="text-lg font-semibold">Open alerts by location</h2>
        {points.length > 0 && (
          <>
            <p>Relative GPS positions · North up · Nearby pins can overlap</p>
            <div
              className="relative aspect-[2] rounded-xl border border-white/10 bg-black/30"
              style={{
                backgroundImage:
                  'linear-gradient(#ffffff0d 1px, transparent 1px),linear-gradient(90deg,#ffffff0d 1px,transparent 1px)',
                backgroundSize: '10% 20%',
              }}
            >
              {items.map(
                (i, n) =>
                  i.point && (
                    <button
                      key={i.id}
                      title={i.category}
                      className={
                        'absolute -translate-x-1/2 -translate-y-1/2 rounded-full border bg-zinc-900 px-2 py-1 ' +
                        (i.priority === 'Critical' ? 'text-rose-300' : 'text-amber-200')
                      }
                      style={{
                        left: 50 + (40 * (i.point.lng - cx)) / scale + '%',
                        top: 50 - (40 * (i.point.lat - cy)) / scale + '%',
                      }}
                      onClick={() => choose(i.id)}
                    >
                      {n + 1}
                    </button>
                  ),
              )}
            </div>
          </>
        )}
        {items.map((i, n) => (
          <button className="border-b border-white/10 py-2 text-left" key={i.id} onClick={() => choose(i.id)}>
            {n + 1}. {i.area.name} · {i.place || 'GPS'} · {i.category}
          </button>
        ))}
        {!items.length && <p>No open operational alerts.</p>}
      </CardContent>
    </Card>
  );
}
