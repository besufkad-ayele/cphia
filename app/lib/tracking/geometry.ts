import type { Point, Zone } from './model';

export const palette = ['#047a72', '#7c3aed', '#2563eb', '#c2410c', '#be185d', '#475569'];
export function zoneColor(z: Zone) {
  return (
    z.color ??
    palette[Array.from(z.team).reduce((n, c) => (n * 33 + c.charCodeAt(0)) >>> 0, 0) % palette.length]
  );
}
export function moveZone(z: Zone, from: Point, to: Point) {
  return {
    ...z,
    points: z.points.map((p) => ({ lat: p.lat + (to.lat - from.lat), lng: p.lng + (to.lng - from.lng) })),
  };
}
// Same local metre projection as the attendance-independent boundary check.
export function measure(z: Zone, polygon = z.points.length !== 1) {
  if (!polygon) return { area: Math.PI * z.radius ** 2, perimeter: 2 * Math.PI * z.radius };
  const origin = z.points[0];
  const xy = z.points.map((p) => ({
    x: (p.lng - origin.lng) * 111195 * Math.cos((origin.lat * Math.PI) / 180),
    y: (p.lat - origin.lat) * 111195,
  }));
  let area = 0,
    perimeter = 0;
  xy.forEach((a, i) => {
    const b = xy[(i + 1) % xy.length];
    area += a.x * b.y - b.x * a.y;
    perimeter += Math.hypot(a.x - b.x, a.y - b.y);
  });
  return { area: Math.abs(area) / 2, perimeter };
}
export function dimensions(z: Zone, polygon = z.points.length !== 1) {
  const { area, perimeter } = measure(z, polygon);
  const fmt = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return (
    (polygon ? z.points.length + ' corners' : 'Radius ' + fmt(z.radius) + ' m') +
    ' · Perimeter ' +
    fmt(perimeter) +
    ' m · Area ' +
    fmt(area) +
    ' m²'
  );
}
export function validPolygon(z: Zone) {
  const pts = z.points,
    n = pts.length;
  if (n < 3 || n > 100 || new Set(pts.map((p) => p.lat + ',' + p.lng)).size !== n || measure(z).area < 0.01)
    return false;
  function side(a: Point, b: Point, c: Point) {
    return (b.lng - a.lng) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lng - a.lng);
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i],
      b = pts[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = pts[j],
        d = pts[(j + 1) % n];
      if (
        (['lat', 'lng'] as const).some(
          (k) => Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k]),
        )
      )
        continue;
      if (side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0) return false;
    }
  }
  return true;
}
