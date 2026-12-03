// Site-plan import: read a DXF or GeoJSON, place it on the map, and measure what the ITDP scorecard needs.
// All measuring happens in metres in the drawing's own frame; only display and the plot outline go to lat/lon.

/* ---------- Dutch RD New (EPSG:28992) <-> WGS84 ----------
   Approximation formulas of Schreutelkamp and Strang van Hees (Benaderingsformules RD-WGS84), accurate to about 0.25 m. */
const X0 = 155000, Y0 = 463000, PHI0 = 52.15517440, LAM0 = 5.38720621;
const K = [[0, 1, 3235.65389], [2, 0, -32.58297], [0, 2, -0.2475], [2, 1, -0.84978], [0, 3, -0.0655], [2, 2, -0.01709], [1, 0, -0.00738], [4, 0, 0.0053], [2, 3, -0.00039], [4, 1, 0.00033], [1, 1, -0.00012]];
const Lc = [[1, 0, 5260.52916], [1, 1, 105.94684], [1, 2, 2.45656], [3, 0, -0.81885], [1, 3, 0.05594], [3, 1, -0.05607], [0, 1, 0.01199], [3, 2, -0.00256], [1, 4, 0.00128], [0, 2, 0.00022], [2, 0, -0.00022], [5, 0, 0.00026]];
const Rc = [[0, 1, 190094.945], [1, 1, -11832.228], [2, 1, -114.221], [0, 3, -32.391], [1, 0, -0.705], [3, 1, -2.34], [1, 3, -0.608], [0, 2, -0.008], [2, 3, 0.148]];
const Sc = [[1, 0, 309056.544], [0, 2, 3638.893], [2, 0, 73.077], [1, 2, -157.984], [3, 0, 59.788], [0, 1, 0.433], [2, 2, -6.439], [1, 1, -0.032], [0, 4, 0.092], [1, 4, -0.054]];
const poly = (t, a, b) => t.reduce((s, [p, q, c]) => s + c * a ** p * b ** q, 0);
export function rdToWgs(x, y) {
  const dx = (x - X0) * 1e-5, dy = (y - Y0) * 1e-5;
  return { lat: PHI0 + poly(K, dx, dy) / 3600, lon: LAM0 + poly(Lc, dx, dy) / 3600 };
}
export function wgsToRd(lat, lon) {
  const dp = 0.36 * (lat - PHI0), dl = 0.36 * (lon - LAM0);
  return [X0 + poly(Rc, dp, dl), Y0 + poly(Sc, dp, dl)];
}
const isRd = pts => pts.length > 0 && pts.every(([x, y]) => x > -7000 && x < 300000 && y > 289000 && y < 629000);

// Local tangent plane (metres east and north of an origin).
export function tangent(o) {
  const kx = 111320 * Math.cos(o.lat * Math.PI / 180), ky = 110574;
  return { to: (lat, lon) => [(lon - o.lon) * kx, (lat - o.lat) * ky], from: (x, y) => ({ lat: o.lat + y / ky, lon: o.lon + x / kx }) };
}

/* ---------- Geometry in metres ---------- */
export const ringArea = q => Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % q.length]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const pathLength = (q, closed) => q.reduce((a, p, i) => i === 0 ? 0 : a + dist(q[i - 1], p), 0) + (closed && q.length > 2 ? dist(q[q.length - 1], q[0]) : 0);
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const x of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], x) <= 0) lo.pop(); lo.push(x); }
  for (const x of p.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], x) <= 0) up.pop(); up.push(x); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// Longest side of the smallest rectangle around a shape: the block length for ITDP 3.A.1.
export function blockLength(ring) {
  const h = hull(ring); if (h.length < 3) return 0;
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], ang = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(-ang), s = Math.sin(-ang);
    const xs = h.map(p => p[0] * c - p[1] * s), ys = h.map(p => p[0] * s + p[1] * c);
    const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
    if (!best || w * d < best.area) best = { area: w * d, len: Math.max(w, d) };
  }
  return best.len;
}

/* ---------- DXF ---------- */
const UNIT_M = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 };
const UNIT_NAME = { 1: "inches", 2: "feet", 4: "millimetres", 5: "centimetres", 6: "metres" };
const READ = ["LINE", "LWPOLYLINE", "POLYLINE", "VERTEX", "SEQEND", "POINT", "INSERT", "CIRCLE"];

// Join loose LINE pieces of one layer into polylines, and close them when the ends meet.
function chain(segs) {
  const key = p => `${Math.round(p[0] * 100)}|${Math.round(p[1] * 100)}`;
  const left = new Set(segs.map((_, i) => i)), at = new Map();
  segs.forEach((s, i) => [s[0], s[s.length - 1]].forEach(p => { const k = key(p); at.has(k) ? at.get(k).push(i) : at.set(k, [i]); }));
  const out = [];
  const take = k => { const i = (at.get(k) || []).find(j => left.has(j)); if (i == null) return null; left.delete(i); return segs[i]; };
  while (left.size) {
    const i = left.values().next().value; left.delete(i);
    let c = [...segs[i]];
    for (let grow = true; grow;) {
      grow = false;
      const endK = key(c[c.length - 1]), s = take(endK);
      if (s) { c = c.concat(key(s[0]) === endK ? s.slice(1) : [...s].reverse().slice(1)); grow = true; continue; }
      const startK = key(c[0]), t = take(startK);
      if (t) { c = (key(t[t.length - 1]) === startK ? t.slice(0, -1) : [...t].reverse().slice(0, -1)).concat(c); grow = true; }
    }
    const closed = c.length > 3 && key(c[0]) === key(c[c.length - 1]);
    out.push(closed ? { kind: "ring", pts: c.slice(0, -1) } : { kind: "line", pts: c });
  }
  return out;
}

export function parseDXF(text) {
  const L = text.split(/\r?\n/), pairs = [];
  for (let i = 0; i + 1 < L.length; i += 2) pairs.push([parseInt(L[i], 10), L[i + 1].trim()]);
  let units = 0, section = null, cur = null, pl = null;
  const raw = [], skipped = {}, segs = {};
  const addSeg = (layer, pts) => (segs[layer] ||= []).push(pts);
  const flush = () => {
    if (!cur) return;
    const c = cur; cur = null;
    const xy = c.x.map((x, i) => [x, c.y[i]]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (c.type === "LINE" && xy.length && c.x2 != null) addSeg(c.layer, [xy[0], [c.x2, c.y2]]);
    else if (c.type === "LWPOLYLINE" && xy.length > 1) (c.flags & 1) ? raw.push({ layer: c.layer, kind: "ring", pts: xy }) : addSeg(c.layer, xy);
    else if (c.type === "POLYLINE") pl = { layer: c.layer, flags: c.flags, pts: [] };
    else if (c.type === "VERTEX" && pl && xy.length) pl.pts.push(xy[0]);
    else if (c.type === "SEQEND" && pl) { if (pl.pts.length > 1) (pl.flags & 1) ? raw.push({ layer: pl.layer, kind: "ring", pts: pl.pts }) : addSeg(pl.layer, pl.pts); pl = null; }
    else if (["POINT", "INSERT", "CIRCLE"].includes(c.type) && xy.length) raw.push({ layer: c.layer, kind: "point", pts: [xy[0]] });
  };
  for (let k = 0; k < pairs.length; k++) {
    const [c, v] = pairs[k];
    if (c === 0 && v === "SECTION") { flush(); section = pairs[k + 1] && pairs[k + 1][1]; continue; }
    if (c === 0 && v === "ENDSEC") { flush(); section = null; continue; }
    if (section === "HEADER" && c === 9 && v === "$INSUNITS" && pairs[k + 1]) { units = +pairs[k + 1][1]; continue; }
    if (section !== "ENTITIES") continue;
    if (c === 0) { flush(); if (READ.includes(v)) cur = { type: v, layer: "0", x: [], y: [], x2: null, y2: null, flags: 0 }; else skipped[v] = (skipped[v] || 0) + 1; continue; }
    if (!cur) continue;
    if (c === 8) cur.layer = v; else if (c === 10) cur.x.push(+v); else if (c === 20) cur.y.push(+v);
    else if (c === 11) cur.x2 = +v; else if (c === 21) cur.y2 = +v; else if (c === 70) cur.flags = +v;
  }
  flush();
  Object.entries(segs).forEach(([layer, s]) => chain(s).forEach(e => raw.push({ layer, ...e })));
  if (!raw.length) throw new Error("No lines, polylines or points found in the ENTITIES section.");

  // Units: from the header, else a guess from the size of the drawing.
  const all = raw.flatMap(e => e.pts), span = Math.max(Math.max(...all.map(p => p[0])) - Math.min(...all.map(p => p[0])), Math.max(...all.map(p => p[1])) - Math.min(...all.map(p => p[1])));
  let scale = UNIT_M[units], unitNote;
  if (scale) unitNote = `Units from the file: ${UNIT_NAME[units]}.`;
  else if (isRd(all)) { scale = 1; unitNote = "Units not set in the file; the coordinates look like RD in metres."; }
  else if (isRd(all.map(([x, y]) => [x / 1000, y / 1000]))) { scale = 0.001; unitNote = "Units not set in the file; the coordinates look like RD in millimetres."; }
  else { scale = span > 3000 ? 0.001 : 1; unitNote = `Units not set in the file; assumed ${scale === 1 ? "metres" : "millimetres"} because the drawing spans ${Math.round(span).toLocaleString("en-GB")} units. Check the measured lengths.`; }
  const ents = raw.map(e => ({ ...e, pts: e.pts.map(([x, y]) => [x * scale, y * scale]) }));
  const rd = isRd(ents.flatMap(e => e.pts));
  return { format: "DXF", ents, unitNote, skipped, frame: rd ? "rd" : "local" };
}

/* ---------- GeoJSON ---------- */
export function parseGeoJSON(obj) {
  const feats = obj.type === "FeatureCollection" ? obj.features : obj.type === "Feature" ? [obj] : [{ type: "Feature", properties: {}, geometry: obj }];
  const raw = [];
  const layerOf = p => String((p && (p.layer ?? p.Layer ?? p.category ?? p.categorie ?? p.type ?? p.name ?? p.naam)) ?? "features");
  for (const f of feats) {
    const g = f.geometry, layer = layerOf(f.properties); if (!g) continue;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    polys.forEach(pg => raw.push({ layer, kind: "ring", pts: pg[0].slice(0, -1).map(c => [c[0], c[1]]) }));
    const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
    lines.forEach(l => raw.push({ layer, kind: "line", pts: l.map(c => [c[0], c[1]]) }));
    const pts = g.type === "Point" ? [g.coordinates] : g.type === "MultiPoint" ? g.coordinates : [];
    pts.forEach(c => raw.push({ layer, kind: "point", pts: [[c[0], c[1]]] }));
  }
  if (!raw.length) throw new Error("No polygons, lines or points in this GeoJSON.");
  const all = raw.flatMap(e => e.pts);
  if (isRd(all)) return { format: "GeoJSON", ents: raw, unitNote: "Coordinates in RD New (metres).", skipped: {}, frame: "rd" };
  if (!all.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90)) throw new Error("Coordinates are neither longitude/latitude nor Dutch RD. Export the GeoJSON in EPSG:4326 or EPSG:28992.");
  const o = { lon: all.reduce((a, p) => a + p[0], 0) / all.length, lat: all.reduce((a, p) => a + p[1], 0) / all.length }, t = tangent(o);
  return { format: "GeoJSON", ents: raw.map(e => ({ ...e, pts: e.pts.map(([lon, lat]) => t.to(lat, lon)) })), unitNote: "Coordinates in longitude/latitude (WGS84).", skipped: {}, frame: "lonlat", origin: o };
}

/* ---------- Placing on the map ---------- */
// toLL(x, y) for each frame. Local drawings need two matched points: drawing a1, a2 -> map b1, b2.
export function placer(d, align) {
  if (d.frame === "rd") return { toLL: (x, y) => rdToWgs(x, y), scale: 1 };
  if (d.frame === "lonlat") { const t = tangent(d.origin); return { toLL: (x, y) => t.from(x, y), scale: 1 }; }
  if (!align || align.pairs.length < 2) return null;
  const [p1, p2] = align.pairs, t = tangent(p1.map), b2 = t.to(p2.map.lat, p2.map.lon);
  const ax = p2.draw[0] - p1.draw[0], ay = p2.draw[1] - p1.draw[1], bx = b2[0], by = b2[1];
  const den = ax * ax + ay * ay; if (!den) return null;
  // Similarity transform as a complex number z = b / a (scale and rotation), keeping p1 fixed.
  const zr = (bx * ax + by * ay) / den, zi = (by * ax - bx * ay) / den;
  return { toLL: (x, y) => { const dx = x - p1.draw[0], dy = y - p1.draw[1]; return t.from(zr * dx - zi * dy, zi * dx + zr * dy); }, scale: Math.hypot(zr, zi) };
}

/* ---------- What each layer means ---------- */
export const CATS = {
  plot:     { label: "Plot boundary", color: "#1f2430", re: /perceel|kavel|plot|plangebied|grens|boundary|site/i },
  block:    { label: "Block between public routes", color: "#7a5cff", re: /blok|block/i },
  building: { label: "Building footprint", color: "#ff6b4a", re: /gebouw|bebouwing|footprint|building|bouwvlak|pand/i },
  road:     { label: "Road for cars", color: "#9aa3b2", re: /rijbaan|rijweg|road|weg|asfalt|carriageway|straat/i },
  parking:  { label: "Parking", color: "#5b6170", re: /parkeer|parking|pp\b/i },
  footpath: { label: "Footpath", color: "#3d7be0", re: /voet|trottoir|stoep|footpath|sidewalk|walk/i },
  cycle:    { label: "Cycle path", color: "#e0457b", re: /fiets|cycle|bike/i },
  green:    { label: "Unpaved green", color: "#2fbf9b", re: /groen|gras|green|tuin|plant|boom|tree/i },
  greenRoof:{ label: "Green roof", color: "#8bd17c", re: /dak.*groen|groen.*dak|green.?roof|sedum/i },
  facade:   { label: "Façade on a public walkway", color: "#ffb020", re: /gevel(?!.*actief)|facade|façade/i },
  active:   { label: "Active part of that façade", color: "#ffd23f", re: /actief|active|plint|plinth|etalage/i },
  entrance: { label: "Entrance (point or block)", color: "#000000", re: /entree|ingang|entrance|toegang|deur|door/i },
  ignore:   { label: "Ignore", color: "#c4c9d1", re: /^$/ }
};
// Order matters: the more specific names first.
const GUESS_ORDER = ["greenRoof", "active", "entrance", "plot", "block", "parking", "cycle", "footpath", "road", "facade", "building", "green"];
export function guessCategory(layer) { return GUESS_ORDER.find(k => CATS[k].re.test(layer)) || "ignore"; }

/* ---------- Measuring ---------- */
export function measure(d, mapping) {
  const by = k => d.ents.filter(e => mapping[e.layer] === k);
  const rings = k => by(k).filter(e => e.kind === "ring"), area = k => rings(k).reduce((a, e) => a + ringArea(e.pts), 0);
  const length = k => by(k).filter(e => e.kind !== "point").reduce((a, e) => a + pathLength(e.pts, e.kind === "ring"), 0);
  const plot = rings("plot").sort((a, b) => ringArea(b.pts) - ringArea(a.pts))[0] || null;
  const plotM2 = plot ? ringArea(plot.pts) : null;
  const blocks = rings("block").length ? rings("block") : rings("building");
  const facade = length("facade"), active = length("active");
  const entrances = by("entrance").length;
  const m = {
    plot, plotM2,
    building: area("building"), road: area("road"), parking: area("parking"), green: area("green"), greenRoof: area("greenRoof"),
    footpath: length("footpath"), cycle: length("cycle"), facade, active, entrances,
    blockLen: blocks.length ? Math.max(...blocks.map(e => blockLength(e.pts))) : null, blockFrom: rings("block").length ? "block" : rings("building").length ? "building" : null
  };
  // Values for the ITDP scorecard, only where the drawing gives them.
  m.itdp = {};
  if (facade) { m.itdp["1.B.1"] = Math.min(100, Math.round(active / facade * 100)); m.itdp["1.B.2"] = Math.round(entrances / facade * 100 * 10) / 10; }
  if (m.blockLen) m.itdp["3.A.1"] = Math.round(m.blockLen);
  if (plotM2) m.itdp["8.A.3"] = Math.round(m.road / plotM2 * 100);
  return m;
}
