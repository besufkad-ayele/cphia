'use client';
import { useState, useRef, useEffect } from 'react';
import type { Map as LeafMap, Marker, LayerGroup, Circle } from 'leaflet';
import { IncidentLayer } from '@/components/alerts/floor';
import 'leaflet/dist/leaflet.css';
import { useBasemap } from './basemap';
import { ZoneEditor } from './zone-editor';
import { zoneColor } from '@/app/lib/tracking/geometry';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { clock, colors, type BoardZone, type Row, type Zone } from '@/app/lib/tracking/model';
import { need } from '@/app/lib/tracking/attention';
import { AICC, demoPoint, venueName } from '@/app/lib/tracking/venue';
import { Maximize, Minimize, LocateFixed, Layers, Pause, Play, X } from 'lucide-react';
const mapButton = cn(
  buttonVariants({ variant: 'outline' }),
  'cursor-pointer border-white/15 bg-zinc-950 text-white shadow-md hover:bg-zinc-800 hover:text-white aria-pressed:border-[#e7c15a] aria-pressed:bg-[#352c14] aria-pressed:text-[#e7c15a]',
);
export default function MapView({
  personal = false,
  practiceOnly = false,
  groups: staffing,
  rows,
  zones,
  selected,
  onSelect,
  draw,
  polygon,
  change,
  sample,
  onRequest,
}: {
  personal?: boolean;
  practiceOnly?: boolean;
  groups: ReturnType<typeof import('@/app/lib/tracking/automation').coverage>;
  rows: Row[];
  zones: Zone[];
  selected: string;
  onSelect: (id: string) => void;
  draw: Zone | null;
  polygon: boolean;
  change: (z: Zone) => void;
  sample: boolean;
  onRequest?: (r: Row) => void;
}) {
  const [heat, setHeat] = useState(false);
  const node = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LeafMap>();
  const [full, setFull] = useState(false);
  const { satellite, controls } = useBasemap(map);
  useEffect(() => {
    if (!full) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [full]);
  const [zoom, setZoom] = useState(17),
    [showZones, setZones] = useState(true),
    [playing, setPlaying] = useState(true);
  const [follow, setFollow] = useState(false);
  const [showNames, names] = useState(false);
  // With hundreds of people on the map: show only those needing attention, or one captain's.
  const [problems, setProblems] = useState(false);
  const [captain, setCaptain] = useState('');
  const captains = [...new Set(rows.map((r) => r.captain).filter((c): c is string => !!c))].sort();
  const layer = useRef<LayerGroup | null>(null);
  const first = useRef(true);
  const people = useRef(new Map<string, { marker: Marker; row: Row; ring?: Circle }>());
  const elapsed = useRef(0);
  const chosen = rows.find((r) => r.id === selected);
  useEffect(() => {
    let active = true,
      instance: LeafMap | undefined,
      obs: ResizeObserver | undefined;
    import('leaflet').then((L) => {
      if (!active || !node.current) return;
      const m = (instance = L.map(node.current, { zoomControl: true }).setView(AICC, 17));
      L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(m);
      L.circleMarker(AICC, {
        radius: 5,
        weight: 2,
        color: '#fff',
        fillColor: '#0e303e',
        fillOpacity: 1,
        interactive: false,
      })
        .addTo(m)
        .bindTooltip('AICC', { permanent: true, direction: 'top', className: 'venue-label' });
      m.on('zoomend', () => setZoom(m.getZoom()));
      m.on('dragstart', () => setFollow(false));
      layer.current = L.layerGroup().addTo(m);
      obs = new ResizeObserver(() => m.invalidateSize());
      obs.observe(node.current);
      setMap(m);
    });
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false);
    };
    window.addEventListener('keydown', close);
    return () => {
      active = false;
      obs?.disconnect();
      instance?.remove();
      window.removeEventListener('keydown', close);
    };
  }, []);
  useEffect(() => {
    if (!map) return;
    let active = true;
    import('leaflet').then((L) => {
      if (!active || !layer.current) return;
      const group = layer.current;
      group.clearLayers();
      people.current.clear();
      for (const z of showZones ? zones : []) {
        if (z.id === draw?.id) continue;
        if (!z.points.length) continue;
        const g = heat && !draw ? staffing.find(g => g.team === z.team) : undefined;
        const tint = !g || g.required === undefined ? undefined :
          g.gap ? '#ba4f4b' : g.inside < g.required ? '#ba8525' : '#318274';
        const review = ['proposed', 'endorsed'].includes((z as BoardZone).state ?? '');
        const options = {
          className: 'tracking-zone',
          color: tint ?? zoneColor(z),
          weight: z.kind === 'sub' ? 1.5 : 2,
          fillOpacity: tint ? 0.32 : review ? 0.04 : z.kind === 'sub' ? 0.07 : 0.11,
          dashArray: review ? '2 6' : z.kind === 'sub' ? '3 3' : '6 5',
          interactive: false,
        };
        const shape =
          z.points.length === 1
            ? L.circle(z.points[0], { ...options, radius: z.radius })
            : L.polygon(z.points, options);
        shape.addTo(group);
        const title = document.createElement('span');
        title.textContent = z.name + (g && g.required !== undefined ? ' · Team ' + g.inside + '/' + g.required : '') + (z.locked ? ' · Locked' : '') + (review ? ' · In review' : z.kind === 'sub' ? ' · Posting' : '');
        title.style.borderLeft = '4px solid ' + zoneColor(z);
        title.style.paddingLeft = '5px';
        if (z.name) shape.bindTooltip(title, { permanent: true, direction: 'top', className: 'area-label' });
      }
      if (draw) return;
      const now = Date.now();
      const valid = rows.filter(
        (r) =>
          r.last?.fix &&
          (!problems || r.role !== 'Volunteer' || need(r, now).rank <= 3 || r.id === selected) &&
          (!captain || r.captain === captain || r.id === selected),
      );
      if (first.current && valid.length && !sample) {
        first.current = false;
        map.fitBounds(L.latLngBounds(valid.map((r) => r.last!.fix!)), { padding: [40, 40], maxZoom: 18 });
      }
      const groups = new Map<string, Row[]>();
      for (const r of valid) {
        const p = map.project(r.last!.fix!, zoom);
        const k = zoom >= 17 || r.id === selected ? r.id : Math.round(p.x / 42) + ':' + Math.round(p.y / 42);
        const g = groups.get(k) || [];
        g.push(r);
        groups.set(k, g);
      }
      for (const g of groups.values()) {
        const r = g[0],
          f = r.last!.fix!,
          cluster = g.length > 1;
        const iconNode = document.createElement('span');
        iconNode.className = 'person-pin' + (selected === r.id ? ' is-selected' : '');
        // A group takes the colour of its most urgent person, so problems stay visible zoomed out.
        const urgent = cluster ? g.filter((x) => x.role === 'Volunteer' && need(x, now).rank <= 1).length : 0;
        const waiting = cluster ? g.filter((x) => x.role === 'Volunteer' && need(x, now).rank <= 3).length : 0;
        iconNode.style.background = cluster
          ? urgent
            ? '#dc2626'
            : waiting
              ? '#ca8a04'
              : '#123e4c'
          : colors[r.monitor ?? r.status] || '#64748b';
        iconNode.textContent = cluster
          ? String(g.length)
          : r.role === 'Supervisor'
            ? '★'
            : r.role === 'Zone captain'
              ? '◆'
              : '●';
        const label = document.createElement('span');
        label.textContent = cluster
          ? g.length + ' people' + (waiting ? ' · ' + waiting + ' need attention' : '')
          : r.name + ' · ' + (r.monitor ?? r.status) + ' · ' + clock(f.captured);
        const icon = L.divIcon({ className: '', iconSize: [30, 30], html: iconNode });
        const marker = L.marker(f, {
          icon,
          interactive: !draw,
          title: label.textContent,
          zIndexOffset: selected === r.id ? 900 : 0,
        })
          .addTo(group)
          .bindTooltip(label, { permanent: showNames && !cluster, direction: 'top', offset: [0, -13] })
          .on('click', () => (cluster ? map.setView(f, Math.min(19, zoom + 2)) : onSelect(r.id)));
        if (cluster) continue;
        const ring =
          selected === r.id
            ? L.circle(f, {
                radius: f.accuracy,
                interactive: false,
                color: '#155e75',
                weight: 2,
                fillOpacity: 0.2,
              }).addTo(group)
            : undefined;
        people.current.set(r.id, { row: r, marker, ring });
        if (sample && r.stream !== false && !r.pending) {
          const pos = demoPoint(f, r.person, elapsed.current);
          marker.setLatLng(pos);
          ring?.setLatLng(pos);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [map, staffing, heat, rows, zones, selected, onSelect, draw, zoom, showZones, showNames, sample, problems, captain]);
  useEffect(() => {
    if (!map || !sample || !playing || draw) return;
    const id = setInterval(() => {
      if (document.hidden) return;
      elapsed.current += 0.25;
      for (const [key, { row, marker, ring }] of people.current) {
        if (row.pending || row.stream === false) continue;
        const point = demoPoint(row.last!.fix!, row.person, elapsed.current);
        marker.setLatLng(point);
        ring?.setLatLng(point);
        if (follow && key === selected) map.panTo(point, { animate: false });
      }
    }, 250);
    return () => clearInterval(id);
  }, [map, sample, playing, follow, selected, draw]);
  const focus = chosen?.last?.fix;
  useEffect(() => {
    if (!map || !focus || draw) return;
    map.setView(focus, Math.max(map.getZoom(), 17));
  }, [map, selected, !!focus, !!draw]);
  useEffect(() => {
    if (follow && focus && map && !draw && !sample) map.panTo(focus);
  }, [follow, focus?.lat, focus?.lng, map, draw, sample]);
  const fit = () => {
    setFollow(false);
    const pts = rows.flatMap((r) =>
      r.last?.fix ? [[r.last.fix.lat, r.last.fix.lng] as [number, number]] : [],
    );
    if (pts.length) map?.fitBounds(pts, { padding: [50, 50], maxZoom: 18 });
  };
  return (
    <div
      data-imagery={satellite}
      className={
        full
          ? 'fixed inset-0 z-[9999]'
          : 'relative isolate ring-1 ring-white/10 min-h-[500px] overflow-hidden rounded-xl'
      }
    >
      <div
        ref={node}
        className="absolute inset-0 h-full w-full"
        style={{ backgroundColor: '#d9e6e1', cursor: draw ? 'crosshair' : undefined }}
      />
      <div className="map-tools absolute right-2 top-2 z-[1000] flex max-w-[calc(100%-65px)] flex-wrap justify-end gap-1">
        {controls}
        {practiceOnly && <span className="rounded-lg bg-amber-200 px-2 py-1 text-sm font-semibold text-zinc-950">Practice</span>}
        {!personal && (
          <>
            {!draw && staffing.length > 0 && <button className={mapButton} aria-pressed={heat}
              onClick={() => { setHeat(!heat); setZones(true); }}>Coverage</button>}
            <button
              className={mapButton}
              title={'Center on ' + venueName}
              onClick={() => {
                setFollow(false);
                map?.setView(AICC, 17);
              }}
            >
              AICC
            </button>
            {!draw && !practiceOnly && <IncidentLayer map={map} className={mapButton} />}
          </>
        )}
        <button type="button" className={mapButton} aria-label={personal ? 'Center on my last shared location' : 'Fit locations'} title="Fit locations" onClick={fit}>
          <LocateFixed size={16} />
        </button>
        {!personal && (
          <>
            <button
              className={mapButton}
              title="Toggle team boundaries"
              aria-pressed={showZones}
              onClick={() => setZones(!showZones)}
            >
              <Layers size={16} />
            </button>
            <button className={mapButton} aria-pressed={showNames} onClick={() => names(!showNames)}>
              Names
            </button>
            {!draw && (
              <button className={mapButton} aria-pressed={problems} onClick={() => setProblems(!problems)}>
                Problems
              </button>
            )}
            {!draw && captains.length > 1 && (
              <select
                className={cn(mapButton, 'max-w-40')}
                aria-label="Show one captain's volunteers"
                value={captain}
                onChange={(e) => setCaptain(e.target.value)}
              >
                <option value="">All captains</option>
                {captains.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            {sample && (
              <button
                className={mapButton}
                title={playing ? 'Pause demo movement' : 'Resume demo movement'}
                onClick={() => setPlaying(!playing)}
              >
                {playing ? <Pause size={15} /> : <Play size={15} />} Demo
              </button>
            )}
          </>
        )}
        <button
          type="button"
          className={mapButton}
          aria-label={full ? 'Exit full screen' : 'Full screen'}
          title={full ? 'Exit full screen' : 'Full screen'}
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>
      </div>
      {map && draw && <ZoneEditor map={map} draft={draw} polygon={polygon} change={change} />}
      {chosen && !draw && (
        <div className="absolute bottom-7 left-2 right-2 z-[1001] max-w-sm rounded-xl border border-white/20 bg-zinc-950/95 p-3 text-white shadow-xl">
          <div className="flex items-center justify-between gap-1">
            <strong>
              {chosen.name} · {chosen.status}
            </strong>
            <button
              className={mapButton}
              title="Close person"
              onClick={() => {
                onSelect('');
                setFollow(false);
              }}
            >
              <X size={14} />
            </button>
          </div>
          <small>
            {chosen.role} · {chosen.space}
          </small>
          <small>
            {sample ? 'Simulated · ' : ''}
            {focus
              ? 'Last report ' + clock(focus.captured) + ' EAT · ±' + Math.ceil(focus.accuracy) + ' m'
              : 'No location available'}
          </small>
          <div className="map-tools mt-2 flex flex-wrap gap-2">
            {focus && (
              <button
                className={mapButton}
                aria-pressed={follow}
                onClick={() => {
                  setFollow(!follow);
                  if (!follow) map?.setView(focus, 18);
                }}
              >
                {follow ? 'Stop following' : 'Follow'}
              </button>
            )}
            {onRequest && chosen.consent !== false && chosen.duty !== 'Break' && (
              <button
                className={mapButton}
                disabled={!practiceOnly && !!chosen.pending && chosen.pending.escalate > Date.now()}
                onClick={() => onRequest(chosen)}
              >
                {practiceOnly && chosen.pending ? 'Simulate reply' : chosen.pending && chosen.pending.escalate > Date.now()
                  ? 'Check pending'
                  : 'Request location'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function PersonalMap({ row }: { row: Row }) {
  const [selected, select] = useState('');
  return (
    <div className="live-desk min-w-0">
      <MapView personal groups={[]} rows={[row]} zones={[]} selected={selected}
        onSelect={select} draw={null} polygon={false} change={() => {}} sample={false} />
    </div>
  );
}
