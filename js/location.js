// Live lookups for a point: address (PDOK), transit stops (OpenStreetMap via OpenFreeMap tiles),
// paid-parking areas (RDW Open Data Parkeren) and car ownership (CBS via PDOK).
import { VectorTile } from "https://cdn.jsdelivr.net/npm/@mapbox/vector-tile@3.0.0/+esm";
import { PbfReader } from "https://cdn.jsdelivr.net/npm/pbf@5.1.2/+esm";

const PDOK = "https://api.pdok.nl/bzk/locatieserver/search/v3_1";
const CBS = "https://api.pdok.nl/cbs/wijken-en-buurten-2024/ogc/v1/collections/buurten/items";
const RDW = "https://opendata.rdw.nl/resource";

async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return r.json();
}
const parsePoint = wkt => { const m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(wkt); return m ? { lon: +m[1], lat: +m[2] } : null; };

/* ---------- Address (PDOK Locatieserver) ---------- */
export async function suggest(q) {
  const d = await getJSON(`${PDOK}/suggest?q=${encodeURIComponent(q)}&fq=type:adres&rows=6`);
  return d.response.docs.map(x => ({ id: x.id, label: x.weergavenaam }));
}
export async function lookup(id) {
  const d = await getJSON(`${PDOK}/lookup?id=${encodeURIComponent(id)}`);
  return addressFrom(d.response.docs[0]);
}
export async function reverse(lat, lon) {
  const d = await getJSON(`${PDOK}/reverse?lat=${lat}&lon=${lon}&type=adres&rows=1`);
  const doc = d.response.docs[0];
  if (!doc) return null;
  const a = await lookup(doc.id);
  return { ...a, lat, lon, snapped: Math.round(doc.afstand || 0) };
}
function addressFrom(x) {
  const p = parsePoint(x.centroide_ll);
  return { label: x.weergavenaam, lat: p.lat, lon: p.lon, gemeente: x.gemeentenaam, gemeentecode: x.gemeentecode,
    woonplaats: x.woonplaatsnaam, wijk: x.wijknaam, buurt: x.buurtnaam, buurtcode: x.buurtcode };
}

/* ---------- Distances ---------- */
export function metres(a, b) {
  const R = 6371008.8, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* ---------- Transit stops (OpenFreeMap vector tiles, OpenMapTiles poi layer) ---------- */
let tileUrl = null;
const tileCache = new Map();
function stopKind(cls, sub) {
  if (cls === "railway" && sub === "subway") return "metro";
  if (cls === "railway" && /^(station|halt)$/.test(sub)) return "train";
  if (cls === "railway" && sub === "tram_stop") return "tram";
  if (cls === "bus" && /^(bus_stop|bus_station)$/.test(sub)) return "bus";
  return null;
}
async function tile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (!tileCache.has(key)) {
    tileCache.set(key, (async () => {
      if (!tileUrl) tileUrl = (await getJSON("https://tiles.openfreemap.org/planet")).tiles[0];
      const r = await fetch(tileUrl.replace("{z}", z).replace("{x}", x).replace("{y}", y), { signal: AbortSignal.timeout(15000) });
      if (!r.ok) return null;
      return new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer())));
    })());
  }
  return tileCache.get(key);
}
// Scan the OpenMapTiles poi layer around a point; `pick` returns a kind for the features to keep.
async function poisNear(pt, radius, pick) {
  const z = 14, n = 2 ** z;
  const lx = lon => ((lon + 180) / 360) * n;
  const ly = lat => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n; };
  const dLat = radius / 111320, dLon = radius / (111320 * Math.cos((pt.lat * Math.PI) / 180));
  const x0 = Math.floor(lx(pt.lon - dLon)), x1 = Math.floor(lx(pt.lon + dLon));
  const y0 = Math.floor(ly(pt.lat + dLat)), y1 = Math.floor(ly(pt.lat - dLat));
  const jobs = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(tile(z, x, y).then(t => ({ t, x, y })));
  const out = [];
  for (const { t, x, y } of await Promise.all(jobs)) {
    const L = t && t.layers.poi; if (!L) continue;
    for (let i = 0; i < L.length; i++) {
      const f = L.feature(i), p = f.properties;
      const kind = pick(p.class, p.subclass); if (!kind) continue;
      const g = f.loadGeometry()[0][0];
      const lon = ((x + g.x / L.extent) / n) * 360 - 180;
      const yy = Math.PI - (2 * Math.PI * (y + g.y / L.extent)) / n;
      const lat = (180 / Math.PI) * Math.atan(Math.sinh(yy));
      const d = metres(pt, { lat, lon });
      if (d <= radius) out.push({ name: p.name || "", kind, lat, lon, d: Math.round(d) });
    }
  }
  return out;
}

export async function stopsNear(pt, radius = 1300) {
  const best = new Map();
  for (const s of await poisNear(pt, radius, stopKind)) {
    if (!s.name) continue;
    const key = `${s.kind}|${s.name}`;
    if (!best.has(key) || best.get(key).d > s.d) best.set(key, s);
  }
  return [...best.values()].sort((a, b) => a.d - b.d);
}

/* ---------- Amenities (15-minute neighbourhood), same poi layer ---------- */
export const AMENITIES = {
  groceries: { label: "Groceries", test: (c, s) => c === "grocery" || /^(bakery|butcher)$/.test(c) || (c === "shop" && s === "convenience") },
  childcare: { label: "Childcare and schools", test: (c, s) => c === "school" || c === "college" },
  health:    { label: "GP, dentist, pharmacy", test: c => /^(doctors|dentist|pharmacy|hospital)$/.test(c) },
  green:     { label: "Parks and play", test: c => /^(park|playground|garden|dog_park)$/.test(c) },
  sport:     { label: "Sport", test: c => /^(sports_centre|pitch|swimming|swimming_pool|stadium)$/.test(c) },
  food:      { label: "Cafés and restaurants", test: c => /^(restaurant|cafe|fast_food|bar|beer)$/.test(c) },
  culture:   { label: "Library and community", test: (c, s) => c === "library" || c === "cinema" || c === "theatre" || c === "museum" || (c === "town_hall" && s === "community_centre") },
  mobility:  { label: "Bike rental and EV charging", test: (c, s) => c === "bicycle_rental" || (c === "fuel" && s === "charging_station") }
};
export async function amenitiesNear(pt, radius) {
  const pick = (c, s) => Object.keys(AMENITIES).find(k => AMENITIES[k].test(c, s)) || null;
  return poisNear(pt, radius, pick);
}

/* ---------- Paid parking (RDW Open Data Parkeren) ---------- */
const rdwCache = new Map();
function parseWkt(wkt) {
  // POLYGON ((x y, ...), (...)) or MULTIPOLYGON (((...)), ((...))) -> array of rings [[lon,lat],...]
  const rings = [];
  for (const m of wkt.matchAll(/\(([^()]+)\)/g)) rings.push(m[1].split(",").map(s => s.trim().split(/\s+/).map(Number)));
  return rings;
}
function inRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > pt.lat) !== (yj > pt.lat) && pt.lon < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
async function rdwAreas(manager) {
  if (!rdwCache.has(manager)) {
    rdwCache.set(manager, (async () => {
      const [geo, use, names] = await Promise.all([
        getJSON(`${RDW}/nsk3-v9n7.json?areamanagerid=${manager}&$limit=5000`),
        getJSON(`${RDW}/mz4f-59fw.json?areamanagerid=${manager}&$limit=5000`),
        getJSON(`${RDW}/adw6-9hsg.json?areamanagerid=${manager}&$limit=5000`)
      ]);
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const usage = new Map(), desc = new Map();
      use.forEach(u => { if (!usage.has(u.areaid)) usage.set(u.areaid, new Set()); usage.get(u.areaid).add(u.usageid); });
      names.filter(n => !n.enddatearea || n.enddatearea >= today).forEach(n => desc.set(n.areaid, n.areadesc));
      return geo.filter(g => g.areageometryastext && (!g.enddatearea || g.enddatearea.replace(/-/g, "").slice(0, 8) >= today))
        .map(g => ({ id: g.areaid, name: desc.get(g.areaid) || g.areaid, usage: [...(usage.get(g.areaid) || [])], rings: parseWkt(g.areageometryastext) }));
    })());
  }
  return rdwCache.get(manager);
}
export async function parkingAt(pt, gemeentecode, walk) {
  const manager = String(parseInt(gemeentecode, 10));
  const areas = await rdwAreas(manager);
  const hits = areas.filter(a => a.rings.some(r => inRing(pt, r)));
  const paidHit = hits.find(a => a.usage.some(u => u === "BETAALDP" || u === "VERGUNP"));
  const garages = areas.filter(a => a.usage.includes("GARAGEP")).map(a => {
    const ring = a.rings[0], c = ring.reduce((s, [x, y]) => ({ lon: s.lon + x / ring.length, lat: s.lat + y / ring.length }), { lon: 0, lat: 0 });
    return { name: a.name, d: Math.round(metres(pt, c)), lat: c.lat, lon: c.lon };
  }).filter(g => g.d <= walk).sort((a, b) => a.d - b.d);
  return { paid: !!paidHit, zone: paidHit ? paidHit.name : null, usage: paidHit ? paidHit.usage : [], ring: paidHit ? paidHit.rings[0] : null,
    garages, areasChecked: areas.length };
}

/* ---------- Car ownership (CBS Kerncijfers wijken en buurten 2024, via PDOK) ---------- */
export async function carsInBuurt(buurtcode) {
  const d = await getJSON(`${CBS}?f=json&limit=1&buurtcode=${encodeURIComponent(buurtcode)}`);
  const p = d.features[0] && d.features[0].properties;
  if (!p) return null;
  const ok = v => typeof v === "number" && v >= 0;
  return { perHousehold: ok(p.personenautos_per_huishouden) ? p.personenautos_per_huishouden : null,
    households: ok(p.aantal_huishoudens) ? p.aantal_huishoudens : null, cars: ok(p.personenautos_totaal) ? p.personenautos_totaal : null,
    buurt: p.buurtnaam,
    // Urbanity 1 (very strongly urban, 2,500+ addresses per km²) to 5 (not urban).
    urbanity: ok(p.stedelijkheid_adressen_per_km2) ? p.stedelijkheid_adressen_per_km2 : null,
    addressDensity: ok(p.omgevingsadressendichtheid) ? p.omgevingsadressendichtheid : null,
    householdSize: ok(p.gemiddelde_huishoudsgrootte) ? p.gemiddelde_huishoudsgrootte : null,
    residentsPerKm2: ok(p.bevolkingsdichtheid_inwoners_per_km2) ? p.bevolkingsdichtheid_inwoners_per_km2 : null,
    trainKm: ok(p.treinstation_gemiddelde_afstand_in_km) ? p.treinstation_gemiddelde_afstand_in_km : null };
}

/* ---------- Green space (OpenMapTiles landcover and park layers) ---------- */
// Public green: parks, gardens, recreation grounds, woods and nature. Grass verges count only towards green cover.
const PUBLIC_GREEN = /^(park|garden|recreation_ground|village_green|forest|wood|nature_reserve|dog_park|national_park|protected_area)$/;
const GREEN_COVER = /^(grass|wood|wetland|scrub|farmland)$/;
export async function greenNear(pt, plot, radius = 1000) {
  const T = await turf();
  const z = 14, n = 2 ** z;
  const lx = lon => Math.floor(((lon + 180) / 360) * n);
  const ly = lat => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n); };
  const dLat = radius / 111320, dLon = radius / (111320 * Math.cos((pt.lat * Math.PI) / 180));
  const jobs = [];
  for (let x = lx(pt.lon - dLon); x <= lx(pt.lon + dLon); x++)
    for (let y = ly(pt.lat + dLat); y <= ly(pt.lat - dLat); y++) jobs.push(tile(z, x, y).then(t => ({ t, x, y })));
  const parks = [], cover = [], labels = [];
  for (const { t, x, y } of await Promise.all(jobs)) {
    if (!t) continue;
    // Park names sit on poi points; landcover polygons carry no name.
    const P = t.layers.poi;
    if (P) for (let i = 0; i < P.length; i++) { const f = P.feature(i);
      if (f.properties.name && /^(park|garden|playground|nature_reserve)$/.test(f.properties.subclass || f.properties.class || "")) labels.push(f.toGeoJSON(x, y, z)); }
    for (const name of ["landcover", "park"]) {
      const L = t.layers[name]; if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const f = L.feature(i); if (f.type !== 3) continue;
        const c = f.properties.class, s = f.properties.subclass;
        const g = f.toGeoJSON(x, y, z);
        if (PUBLIC_GREEN.test(s || "") || PUBLIC_GREEN.test(c || "")) parks.push({ g, name: f.properties.name || "" });
        if (GREEN_COVER.test(c || "")) cover.push(g);
      }
    }
  }
  const merge = list => {
    if (!list.length) return null;
    const polys = list.flatMap(g => T.flatten(g).features).filter(f => T.area(f) > 1);
    if (!polys.length) return null;
    return polys.length > 1 ? T.union(T.featureCollection(polys)) : polys[0];
  };
  // Tiles cut parks at their edges, so pieces are merged before measuring.
  const parkShape = merge(parks.map(p => p.g));
  const origin = plot && plot.length > 2 ? plot : [pt];
  // Distance from the plot corners (or the point) to the park edge; 0 when inside.
  const dist = f => {
    const edges = T.flatten(T.polygonToLine(f)).features;
    return Math.min(...origin.map(p => { const q = T.point([p.lon, p.lat]);
      return T.booleanPointInPolygon(q, f) ? 0 : Math.min(...edges.map(e => T.pointToLineDistance(q, e, { units: "meters" }))); }));
  };
  const list = parkShape ? T.flatten(parkShape).features.map(f => {
    const c = T.centroid(f).geometry.coordinates;
    const named = parks.find(p => p.name && T.booleanPointInPolygon(T.pointOnFeature(p.g), f))
      || labels.map(l => ({ name: l.properties.name, g: l })).find(l => T.booleanPointInPolygon(l.g, f));
    return { ha: T.area(f) / 1e4, d: Math.round(dist(f)), name: named ? named.name : "", lat: c[1], lon: c[0], shape: f };
  }).filter(p => p.ha >= 0.05).sort((a, b) => a.d - b.d) : [];
  // Green cover in a 300 m ring around the plot (3-30-300 uses tree canopy; OSM green cover is a stand-in).
  const base = plot && plot.length > 2 ? T.polygon([[...plot.map(p => [p.lon, p.lat]), [plot[0].lon, plot[0].lat]]]) : T.point([pt.lon, pt.lat]);
  const ring = T.buffer(base, 300, { units: "meters" });
  const all = merge([...cover, ...parks.map(p => p.g)]);
  const hit = all ? T.intersect(T.featureCollection([ring, all])) : null;
  return { parks: list, coverPct: hit ? (T.area(hit) / T.area(ring)) * 100 : 0, ring };
}

/* ---------- Plot outline (drawn on the map) ---------- */
// Flat local metres around the plot: accurate enough at plot and neighbourhood scale.
function projector(lat0) {
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  return p => ({ x: p.lon * kx, y: p.lat * ky });
}
export function plotArea(plot) {
  const f = projector(plot[0].lat), q = plot.map(f);
  return Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % q.length]; return a + p.x * n.y - n.x * p.y; }, 0)) / 2;
}
export function plotCentroid(plot) {
  const lat = plot.reduce((a, p) => a + p.lat, 0) / plot.length, lon = plot.reduce((a, p) => a + p.lon, 0) / plot.length;
  return { lat, lon };
}
function inside(q, p) {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < ((q[j].x - q[i].x) * (p.y - q[i].y)) / (q[j].y - q[i].y) + q[i].x) c = !c;
  return c;
}
// Straight-line distance from a point to the plot: 0 inside, else to the nearest edge.
export function plotDistance(plot, pt) {
  const f = projector(plot[0].lat), q = plot.map(f), p = f(pt);
  if (inside(q, p)) return 0;
  let best = Infinity;
  q.forEach((a, i) => {
    const b = q[(i + 1) % q.length], dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  });
  return best;
}
export function plotRadius(plot) {
  const c = plotCentroid(plot);
  return Math.max(...plot.map(p => metres(c, p)));
}

/* ---------- Reach: walking and cycling isochrones (Valhalla on OpenStreetMap, FOSSGIS server) ---------- */
// The public server takes one origin per request, so a plot is reached from its centre and corners
// and the shapes are merged.
const VALHALLA = "https://valhalla1.openstreetmap.de/isochrone";
export const SPEEDS = { pedestrian: { walking_speed: 5 }, bicycle: { cycling_speed: 15 } }; // km/h, editable assumptions
let turfP = null;
const turf = () => (turfP ||= import("https://cdn.jsdelivr.net/npm/@turf/turf@7.1.0/+esm"));
const isoCache = new Map();
const wait = ms => new Promise(r => setTimeout(r, ms));

async function isoFrom(pt, costing, minutes, speed) {
  const body = { locations: [{ lat: +pt.lat.toFixed(6), lon: +pt.lon.toFixed(6) }], costing,
    costing_options: { [costing]: { [Object.keys(SPEEDS[costing])[0]]: speed } },
    contours: [{ time: minutes }], polygons: true, denoise: 0.5, generalize: 25 };
  const key = JSON.stringify(body);
  if (!isoCache.has(key)) isoCache.set(key, getJSON(`${VALHALLA}?json=${encodeURIComponent(key)}`).catch(e => { isoCache.delete(key); throw e; }));
  return isoCache.get(key);
}

// Origins: the centre, plus up to 6 corners spread over the outline when the plot is drawn.
export function reachOrigins(pt, plot) {
  if (!plot || plot.length < 3) return [pt];
  const step = Math.max(1, Math.ceil(plot.length / 6));
  return [plotCentroid(plot), ...plot.filter((_, i) => i % step === 0)];
}

export async function reach(origins, costing, minutes, speed) {
  const T = await turf();
  const polys = [];
  for (const o of origins) {
    const fc = await isoFrom(o, costing, minutes, speed);
    fc.features.forEach(f => polys.push(T.feature(f.geometry)));
    if (origins.length > 1) await wait(150); // fair use of the public server
  }
  const shape = polys.length > 1 ? T.union(T.featureCollection(polys)) : polys[0];
  return { shape, area: T.area(shape), has: p => T.booleanPointInPolygon(T.point([p.lon, p.lat]), shape) };
}

// Distance bands drawn around the plot outline instead of around one point.
export async function plotRings(plot, bands) {
  const T = await turf();
  const ring = [...plot.map(p => [p.lon, p.lat]), [plot[0].lon, plot[0].lat]];
  return bands.map(b => T.buffer(T.polygon([ring]), b, { units: "meters" }));
}

/* ---------- Cadastral parcels (Kadaster BRK via PDOK) ---------- */
const BRK = "https://api.pdok.nl/kadaster/brk-kadastrale-kaart/ogc/v1/collections/perceel/items";
// The parcel under a point, with its official size (kadastrale grootte) in m².
export async function parcelAt(lat, lon) {
  const d = 0.00003;
  const j = await getJSON(`${BRK}?f=json&limit=20&bbox=${lon - d},${lat - d},${lon + d},${lat + d}`);
  // Point in polygon on the raw coordinates (outer ring minus holes); no library needed for a click.
  const inRing = r => { let c = false; for (let i = 0, k = r.length - 1; i < r.length; k = i++)
    if ((r[i][1] > lat) !== (r[k][1] > lat) && lon < (r[k][0] - r[i][0]) * (lat - r[i][1]) / (r[k][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const polys = g => g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  const f = j.features.find(x => polys(x.geometry).some(([outer, ...holes]) => inRing(outer) && !holes.some(inRing)));
  if (!f) return null;
  const p = f.properties;
  return { id: p.identificatie_lokaal_id, label: `${p.akr_kadastrale_gemeente_code_waarde} ${p.sectie} ${p.perceelnummer}`,
    m2: num0(p.kadastrale_grootte_waarde), geometry: f.geometry };
}
const num0 = v => (Number.isFinite(+v) ? +v : 0);
// One outline for the chosen parcels. Parcels that do not touch are joined by their convex hull.
export const preloadTurf = () => turf().catch(() => {});
export async function parcelOutline(list) {
  const T = await turf();
  const feats = list.map(p => T.feature(p.geometry));
  let g = feats.length === 1 ? feats[0] : T.union(T.featureCollection(feats));
  let joined = true;
  if (g.geometry.type === "MultiPolygon" && g.geometry.coordinates.length > 1) { g = T.convex(g); joined = false; }
  const ring = g.geometry.type === "MultiPolygon" ? g.geometry.coordinates[0][0] : g.geometry.coordinates[0];
  return { plot: ring.slice(0, -1).map(([lon, lat]) => ({ lat, lon })), joined };
}
