// Policy zone maps: which zone a point lies in, and how far it is from a zone border.
// Data files are GeoJSON in lon/lat with a `zone` property per feature (see data/).

const cache = {};
export function loadZones(url) {
  if (!cache[url]) cache[url] = fetch(url, { signal: AbortSignal.timeout(15000) })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch(e => { delete cache[url]; throw e; });
  return cache[url];
}

const polysOf = g => g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPoly = (x, y, poly) => inRing(x, y, poly[0]) && !poly.slice(1).some(h => inRing(x, y, h));

// Distance in metres from a point to the nearest edge of a geometry (local flat projection).
function edgeDistance(lon, lat, g) {
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540;
  let best = Infinity;
  for (const poly of polysOf(g)) for (const ring of poly) for (let i = 1; i < ring.length; i++) {
    const ax = (ring[i - 1][0] - lon) * kx, ay = (ring[i - 1][1] - lat) * ky;
    const bx = (ring[i][0] - lon) * kx, by = (ring[i][1] - lat) * ky;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

// { zone, sub, edge, subEdge, approxSub } for a point; zone null when outside every zone.
export function zoneAt(fc, lat, lon) {
  const main = fc.features.filter(f => f.properties.zone.length === 1);
  const subs = fc.features.filter(f => f.properties.zone.length > 1);
  const hit = main.find(f => polysOf(f.geometry).some(p => inPoly(lon, lat, p)));
  const sub = subs.find(f => polysOf(f.geometry).some(p => inPoly(lon, lat, p)));
  const edge = Math.min(...main.map(f => edgeDistance(lon, lat, f.geometry)));
  const subEdge = subs.length ? Math.min(...subs.map(f => edgeDistance(lon, lat, f.geometry))) : Infinity;
  return { zone: hit ? hit.properties.zone : null, sub: sub ? sub.properties.zone : null, edge, subEdge,
    approxSub: subs.some(f => f.properties.approx) };
}
