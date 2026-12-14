'use client';
import { useContext, useState, useEffect } from 'react';
import type { Map as LeafMap } from 'leaflet';
import { useRouter } from 'next/navigation';
import { href } from '@/lib/app-href';
import { AlertContext } from './indicator';
import { cast } from '@/app/lib/alerts/practice';
import { open, type View } from '@/app/lib/alerts/model';
import { Siren } from 'lucide-react';

export function IncidentLayer({ map, className }: { map?: LeafMap; className: string }) {
  const shared = useContext(AlertContext);
  const role = shared?.role ?? 0,
    demo = shared?.demo;
  const [items, set] = useState<View[]>([]),
    [heat, shade] = useState(false),
    [show, toggle] = useState(true),
    [enabled, allow] = useState(false);
  const router = useRouter();
  useEffect(() => {
    let active = true;
    async function update() {
      if (document.hidden) return;
      try {
        const data = demo
          ? demo(cast[role])
          : await fetch('/api/admin/alerts?map=1', {
              cache: 'no-store',
              signal: AbortSignal.timeout(9000),
            }).then((r) => (r.ok ? r.json() : null));
        if (active) {
          allow(!!data);
          set(
            (data?.items ?? []).filter(
              (i: View) => (!i.confidential && !!i.point) || (!i.confidential && !!i.position),
            ),
          );
        }
      } catch {
        if (active) {
          set([]);
          allow(false);
        }
      }
    }
    void update();
    const timer = setInterval(update, 10000);
    document.addEventListener('visibilitychange', update);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [demo, role]);
  useEffect(() => {
    if (!map || !show) return;
    let active = true,
      clear = () => {};
    import('leaflet').then((L) => {
      if (!active) return;
      const group = L.layerGroup().addTo(map);
      clear = () => {
        group.remove();
      };
      const buckets = new Map<string, { lat: number; lng: number; total: number }>();
      for (const i of items) {
        const p = i.point;
        if (heat && p && i.status !== 'Cancelled') {
          const lat = Math.round(p.lat * 5000) / 5000,
            lng = Math.round(p.lng * 5000) / 5000,
            key = lat + ',' + lng;
          buckets.set(key, { lat, lng, total: (buckets.get(key)?.total ?? 0) + 1 });
        }
        if (!open(i)) continue;
        function marker(location: { lat: number; lng: number }, label: string, color: string) {
          const text = document.createElement('span');
          text.textContent = label;
          L.circleMarker(location, {
            radius: 10,
            weight: 2,
            color: '#fff',
            fillColor: color,
            fillOpacity: 1,
            pane: 'markerPane',
          })
            .addTo(group)
            .bindTooltip(text, { direction: 'top' })
            .on('click', () => router.push(href('/admin/alerts?incident=' + encodeURIComponent(i.id))));
        }
        if (p) marker(p, i.priority + ' · ' + i.category, '#e11d48');
        if (i.position) marker(i.position, 'Responder · ' + i.category, '#0369a1');
      }
      for (const b of buckets.values())
        L.circle(b, {
          radius: 18,
          weight: 0,
          fillColor: b.total >= 3 ? '#b91c1c' : '#f97316',
          fillOpacity: Math.min(0.8, 0.18 + b.total * 0.1),
        })
          .addTo(group)
          .bindTooltip(b.total + ' reports in this cell');
    });
    return () => {
      active = false;
      clear();
    };
  }, [map, items, heat, show, router]);
  if (!enabled) return null;
  return (
    <>
      <button
        className={className}
        aria-pressed={show}
        title="Red incident pins and blue responder pins"
        onClick={() => toggle(!show)}
      >
        <Siren size={16} /> Alerts · {items.filter(open).length}
      </button>
      <button
        className={className}
        aria-pressed={heat && show}
        title="Density of mapped reports including history, excluding cancellations"
        onClick={() => {
          toggle(true);
          shade(!heat || !show);
        }}
      >
        Heatmap
      </button>
    </>
  );
}
