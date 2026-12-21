import { useEffect, useRef, useState } from 'react';
import type { Map as LeafMap } from 'leaflet';
import type { Zone, Point } from '@/app/lib/tracking/model';
import { dimensions, moveZone, zoneColor } from '@/app/lib/tracking/geometry';

export function ZoneEditor({
  map,
  draft,
  polygon,
  change,
}: {
  map: LeafMap;
  draft: Zone;
  polygon: boolean;
  change: (zone: Zone) => void;
}) {
  const [preview, setPreview] = useState<Zone>();
  const focused = useRef(false);
  useEffect(() => {
    let active = true;
    const layer = import('leaflet').then((L) => {
      if (!active) return;
      const group = L.layerGroup().addTo(map);
      const pts = draft.points;
      const click = (e: import('leaflet').LeafletMouseEvent) => {
        const { lat, lng } = e.latlng;
        if (!polygon || pts.length < 100)
          change({ ...draft, points: polygon ? [...pts, { lat, lng }] : [{ lat, lng }] });
      };
      map.on('click', click);
      const cleanup = () => {
        map.off('click', click);
        group.remove();
      };
      if (!pts.length) return cleanup;
      const opts = { className: 'tracking-zone', color: zoneColor(draft), weight: 3, fillOpacity: 0.2, interactive: false };
      const circle = !polygon
        ? L.circle(pts[0], { ...opts, radius: Math.max(0, draft.radius) }).addTo(group)
        : null;
      const poly = polygon ? L.polygon(pts, opts).addTo(group) : null;
      if (!focused.current && draft.id) {
        focused.current = true;
        map.fitBounds((circle || poly)!.getBounds(), { padding: [55, 90], maxZoom: 19, animate: false });
      }
      function handle(pos: Point, text: string, title: string, update?: (p: Point) => Zone) {
        const marker = L.marker(pos, {
          title,
          draggable: !!update,
          zIndexOffset: 3000,
          autoPan: true,
          icon: L.divIcon({ className: 'zone-handle', html: text, iconSize: [26, 26] }),
        }).addTo(group);
        if (update) {
          const read = () => {
            const { lat, lng } = marker.getLatLng();
            return update({ lat, lng });
          };
          marker.on('drag', () => {
            const z = read();
            poly?.setLatLngs(z.points);
            circle?.setLatLng(z.points[0]).setRadius(Math.max(0, z.radius));
            setPreview(z);
          });
          marker.on('dragend', () => {
            setPreview(undefined);
            change(read());
          });
        }
        return marker;
      }
      if (polygon) {
        pts.forEach((p, i) => {
          handle(p, String(i + 1), 'Move corner ' + (i + 1), (q) => ({
            ...draft,
            points: pts.map((a, j) => (i === j ? q : a)),
          }));
          if (pts.length < 3 || pts.length >= 100) return;
          const b = pts[(i + 1) % pts.length];
          const mid = { lat: (p.lat + b.lat) / 2, lng: (p.lng + b.lng) / 2 };
          handle(mid, '+', 'Insert after corner ' + (i + 1)).on('click', () =>
            change({ ...draft, points: [...pts.slice(0, i + 1), mid, ...pts.slice(i + 1)] }),
          );
        });
      } else {
        const edge = {
          lat: pts[0].lat,
          lng: pts[0].lng + draft.radius / (111195 * Math.cos((pts[0].lat * Math.PI) / 180)),
        };
        handle(edge, '↔', 'Resize radius', (q) => ({
          ...draft,
          radius: Math.min(20000, Math.max(10, Math.round(map.distance(pts[0], q)))),
        }));
      }
      if (!polygon || pts.length >= 3) {
        const center = polygon
          ? pts.reduce(
              (avg, p) => ({ lat: avg.lat + p.lat / pts.length, lng: avg.lng + p.lng / pts.length }),
              { lat: 0, lng: 0 },
            )
          : pts[0];
        handle(center, '✥', 'Move entire zone', (q) => moveZone(draft, center, q));
      }
      return cleanup;
    });
    return () => {
      active = false;
      void layer.then((dispose) => dispose?.());
    };
  }, [map, draft, polygon, change]);
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-7 z-[1001] mx-auto w-fit max-w-[94%] rounded-lg bg-zinc-950/95 px-3 py-2 text-center text-xs text-white shadow">
      {polygon && draft.points.length < 3
        ? 'Click the map to add corners · ' + draft.points.length + ' / 3 minimum'
        : dimensions(preview ?? draft, polygon)}
    </div>
  );
}
