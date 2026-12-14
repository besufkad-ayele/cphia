// Builds app/(public)/_landing/map-dots.json for the landing page's zoom-out
// map: dot grids and outlines for a neighbourhood in Addis Ababa, the city,
// Ethiopia and Africa, in kilometres around Meskel Square.
//
// Run once (needs network): node scripts/build-landing-map.mjs
//
// Data:
//   Natural Earth 1:50m admin-0 countries (public domain)
//   Addis Ababa boundary from OpenStreetMap via Nominatim (ODbL; credit
//   "© OpenStreetMap contributors" wherever the map is shown)

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT = 'app/(public)/_landing/map-dots.json';
const CACHE = join(tmpdir(), 'landing-map-cache');
const NE_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson';
const ADDIS_URL =
  'https://nominatim.openstreetmap.org/search?q=Addis+Ababa&countrycodes=et&featureType=state&polygon_geojson=1&polygon_threshold=0.0005&format=json&limit=1';

/* Meskel Square, the origin of the map */
const LAT0 = 9.0108;
const LON0 = 38.7613;
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111.32;
const KY = 110.57;

async function cached(name, url) {
  const file = join(CACHE, name);
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    const res = await fetch(url, { headers: { 'User-Agent': 'u-report-landing-map/1.0 (build script)' } });
    if (!res.ok) throw new Error(`${url} -> ${res.status}`);
    const text = await res.text();
    await mkdir(CACHE, { recursive: true });
    await writeFile(file, text);
    return JSON.parse(text);
  }
}

/* equirectangular around the origin; Africa sits near the equator, so the
   distortion is mild and every level shares one coordinate system */
const project = ([lon, lat]) => [(lon - LON0) * KX, -(lat - LAT0) * KY];

/* GeoJSON Polygon | MultiPolygon -> array of polygons, each an array of
   projected rings (first is the outline, the rest are holes) */
function polygonsOf(geometry) {
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polys.map((rings) => rings.map((ring) => ring.map(project)));
}

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const inPolys = (p, polys) => polys.some(([outer, ...holes]) => inRing(p, outer) && !holes.some((h) => inRing(p, h)));

function bboxOf(polys) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rings of polys)
    for (const [x, y] of rings[0]) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return [x0, y0, x1, y1];
}

/* a staggered grid, so the dots read as a woven matrix rather than squares */
function sample(bbox, spacing, keep) {
  const [x0, y0, x1, y1] = bbox;
  const rowH = spacing * 0.866;
  const dots = [];
  for (let row = 0, y = y0; y <= y1; row++, y += rowH) {
    for (let x = x0 + (row % 2 ? spacing / 2 : 0); x <= x1; x += spacing) {
      if (keep([x, y])) dots.push([x, y]);
    }
  }
  return dots;
}

/* Douglas-Peucker */
function simplify(points, tol) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let max = 0;
  let idx = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const d = Math.abs((by - ay) * px - (bx - ax) * py + bx * ay - by * ax) / len;
    if (d > max) {
      max = d;
      idx = i;
    }
  }
  if (max <= tol) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, idx + 1), tol).slice(0, -1), ...simplify(points.slice(idx), tol)];
}

const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

function pathOf(polys, tol, digits) {
  return polys
    .map(([outer]) => {
      /* rings close on themselves, so simplify each half separately */
      const mid = Math.floor(outer.length / 2);
      const pts = [...simplify(outer.slice(0, mid + 1), tol).slice(0, -1), ...simplify(outer.slice(mid), tol)];
      if (pts.length < 3) return '';
      return 'M' + pts.map(([x, y]) => `${round(x, digits)} ${round(y, digits)}`).join('L') + 'Z';
    })
    .filter(Boolean)
    .join('');
}

const ne = await cached('ne_50m_admin_0_countries.geojson', NE_URL);
const addisHit = (await cached('addis.json', ADDIS_URL))[0];
if (!addisHit?.geojson) throw new Error('No Addis Ababa polygon from Nominatim');

const africaFeatures = ne.features.filter((f) => f.properties.CONTINENT === 'Africa');
const ethiopia = polygonsOf(ne.features.find((f) => f.properties.ADMIN === 'Ethiopia').geometry);
const africa = africaFeatures.flatMap((f) => polygonsOf(f.geometry));
const addis = polygonsOf(addisHit.geojson);

/* "your community": a 3 km circle around the origin */
const COMMUNITY_R = 3;
const inCommunity = ([x, y]) => Math.hypot(x, y) <= COMMUNITY_R;

const levels = [
  {
    key: 'community',
    spacing: 0.55,
    dots: sample([-COMMUNITY_R, -COMMUNITY_R, COMMUNITY_R, COMMUNITY_R], 0.55, (p) => inCommunity(p) && Math.hypot(...p) > 0.4),
    path: '',
    bbox: [-COMMUNITY_R, -COMMUNITY_R, COMMUNITY_R, COMMUNITY_R],
    digits: 3,
  },
  {
    key: 'addis',
    spacing: 2.2,
    dots: sample(bboxOf(addis), 2.2, (p) => inPolys(p, addis) && !inCommunity(p)),
    path: pathOf(addis, 0.15, 2),
    bbox: bboxOf(addis),
    digits: 2,
  },
  {
    key: 'ethiopia',
    spacing: 48,
    dots: sample(bboxOf(ethiopia), 48, (p) => inPolys(p, ethiopia) && !inPolys(p, addis)),
    path: pathOf(ethiopia, 4, 1),
    bbox: bboxOf(ethiopia),
    digits: 1,
  },
  {
    key: 'africa',
    spacing: 190,
    dots: sample(bboxOf(africa), 190, (p) => inPolys(p, africa) && !inPolys(p, ethiopia)),
    path: africaFeatures.map((f) => pathOf(polygonsOf(f.geometry), 18, 0)).join(''),
    bbox: bboxOf(africa),
    digits: 0,
  },
];

const out = {
  note: 'Generated by scripts/build-landing-map.mjs. Kilometres from Meskel Square, Addis Ababa. Natural Earth (public domain); Addis Ababa boundary © OpenStreetMap contributors.',
  levels: levels.map(({ key, spacing, dots, path, bbox, digits }) => ({
    key,
    spacing,
    r: round(spacing * 0.26, digits + 1),
    bbox: bbox.map((v) => round(v, digits)),
    path,
    dots: dots.map(([x, y]) => [round(x, digits), round(y, digits)]),
  })),
};

await writeFile(OUT, JSON.stringify(out));
for (const l of out.levels) console.log(`${l.key.padEnd(10)} ${String(l.dots.length).padStart(5)} dots  path ${l.path.length} chars`);
console.log(`wrote ${OUT} (${(JSON.stringify(out).length / 1024).toFixed(1)} KB)`);
