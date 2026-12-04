import { CARDS, cardFor, NATIONAL as N, PARKING_TYPES as T, WIJCHEN_URL, MPG, UBC_URL, SLO_URL, PBL_URL } from "./rules/index.js";
import { compute, num, up, carbon, bikes } from "./calc.js";
import * as geo from "./location.js";
import * as draw from "./drawing.js";
import { loadZones, zoneAt } from "./zones.js";
import { renderReport, reportText } from "./report.js";
import { renderPlan, planText } from "./plan.js";
import { ART, PARK_ART } from "./art.js";
import { todScore, nodePlace, greenCheck, advisedMeasures, MEASURES, UN_HABITAT_RES_HA, ITDP_METRICS, PRINCIPLES, LOCATION_MAX, bandText } from "./tod.js";
import { FUNDING_CHECKED } from "./rules/funding.js";

// The active rule card. It switches when the address lies in another municipality with a card.
let R = CARDS[0];

/* ---------- State: every scan starts empty ---------- */
const NO_MEASURES = () => ({ levels: {}, openToAll: false });
const state = {
  project: {
    name: "",
    type: "new",
    sizeUnit: "gbo", bvoFactor: 0.8,
    homes: [{ n: "", form: "apartment", m2: "", cat: "owner" }],
    nonRes: [],
    oldUses: [],
    existingOnSite: 0, vacant5y: false, noOnSiteParking: false, canNet: false
  },
  loc: { status: "idle", plot: null, zone: R.defaultZone, zoneConfirmed: false, flags: {}, paid: false, stops: [], errors: {} },
  measures: NO_MEASURES(),
  parking: {
    spaces: Object.fromEntries(Object.keys(T).map(k => [k, ""])),
    cost: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.cost])),
    area: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.area])),
    mode: "spaces", m2: {},
    co2: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.co2m2]))
  },
  bikes: { count: "", design: "", designSpaces: "", mode: "m2", aisle: "", twoTier: false },
  carbon: { shadowPrice: MPG.shadowPrice },
  tod: { m: {}, climate: { heat: null, flood: null }, roofM2: "", unpavedM2: "" },
  reach: null,
  checked: {} // checks the advisor ticked off, by their text
};
const BANDS = [400, 800, 1200]; // rings drawn on the map, in metres

/* ---------- Helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const f1 = x => (Math.round(x * 10) / 10).toLocaleString("en-GB");
const fi = x => (Math.round(x) || 0).toLocaleString("en-GB");
const eur = x => "€" + Math.round(x).toLocaleString("en-GB");
const eurShort = x => x >= 1e6 ? `€${(x / 1e6).toFixed(2)}M` : eur(x);
const chip = (k, t) => `<span class="chip ${k}">${esc(t)}</span>`;
const opts = (obj, sel, lab = v => v.label ?? v) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${esc(lab(v))}</option>`).join("");
const more = (html, label = "See details") => `<details class="more"><summary>${label}</summary><div>${html}</div></details>`;
const link = (n, text) => `<a href="${n == null ? R.url : R.article(n)}" target="_blank" rel="noopener">${text}</a>`;
const art = n => link(n, R.artLabel(n).replace("Art.", "art."));
const ext = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
const stepHead = (n, title, sub) => `<div class="step">${typeof n === "number" ? `<span class="num">${String(n).padStart(2, "0")}</span>` : ""}<div><h2>${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ""}</div></div>`;
const KIND = { train: "Train", metro: "Metro", tram: "Tram", bus: "Bus" };
const KIND_COLOR = { train: "#e0533b", metro: "#2563eb", tram: "#0d9488", bus: "#94a3b8" };

function useOptions(sel) {
  const groups = {};
  Object.entries(R.nonRes).forEach(([k, v]) => { (groups[v.group] ||= []).push([k, v]); });
  return Object.entries(groups).map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(([k, v]) =>
    `<option value="${k}"${k === sel ? " selected" : ""}>${esc(v.label)}</option>`).join("")}</optgroup>`).join("");
}

/* ---------- 1. Location ---------- */
let map, marker, ringLayer, stopLayer, zoneLayer, garageLayer, plotLayer, greenLayer, policyLayer, policyFor = null;
let drawing = null; // corner points while the plot outline is being drawn
let closeSugg = () => {};
let locSeq = 0; // newest location request; older answers are dropped

function renderLocationShell() {
  $("#location").innerHTML = `
    ${stepHead(1, "Site and location", "Search an address or click the map. The scan finds stops, paid parking and car ownership.")}
    <div class="loc-grid">
      <div>
        <div class="search">
          <input type="search" id="addr" placeholder="Search an address (street, number, town)" autocomplete="off" aria-label="Address"
            role="combobox" aria-autocomplete="list" aria-controls="sugg" aria-expanded="false">
          <div class="sugg" id="sugg" role="listbox" hidden></div>
        </div>
        <div class="drawbar" id="drawbar"></div>
        <div id="map" role="application" aria-label="Map: click to set the plot location or draw its outline"></div>
        <div class="legend"><span><i style="background:${KIND_COLOR.train}"></i>Train</span><span><i style="background:${KIND_COLOR.metro}"></i>Metro</span>
          <span><i style="background:${KIND_COLOR.tram}"></i>Tram</span><span><i style="background:${KIND_COLOR.bus}"></i>Bus</span>
          <span>Rings: 400, 800 and 1,200 m</span></div>
      </div>
      <div id="facts"></div>
    </div>`;

  map = L.map("map", { zoomControl: true }).setView([52.15, 5.3], 7);
  L.tileLayer("https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: 'Kaart © <a href="https://www.pdok.nl/">PDOK</a> BRT-Achtergrondkaart'
  }).addTo(map);
  policyLayer = L.layerGroup().addTo(map);
  ringLayer = L.layerGroup().addTo(map); stopLayer = L.layerGroup().addTo(map);
  zoneLayer = L.layerGroup().addTo(map); garageLayer = L.layerGroup().addTo(map);
  plotLayer = L.layerGroup().addTo(map); greenLayer = L.layerGroup().addTo(map);
  map.on("click", e => {
    closeSugg();
    if (mapPick) { mapPick(e.latlng); return; }
    if (picking) { toggleParcel(e.latlng.lat, e.latlng.lng); return; }
    if (drawing) { drawing.push({ lat: e.latlng.lat, lon: e.latlng.lng }); paintDrawing(); return; }
    setPoint(e.latlng.lat, e.latlng.lng);
  });
  map.on("zoomend", () => { if (picking) renderDrawbar(); });
  map.on("dblclick", () => { if (drawing && drawing.length >= 3) finishDrawing(); });
  $("#drawbar").addEventListener("click", e => {
    const a = e.target.closest("[data-draw]"); if (!a) return;
    const act = a.dataset.draw;
    if (act === "parcels") { drawing = null; setPicking([]); geo.preloadTurf(); if (map.getZoom() < PARCEL_ZOOM + 1 && state.loc.lat != null) map.setView([state.loc.lat, state.loc.lon], PARCEL_ZOOM + 2); paintParcels();
      if (state.loc.lat != null) toggleParcel(state.loc.lat, state.loc.lon, true); } // start with the parcel under the address
    else if (act === "p-undo") { picking.pop(); paintParcels(); }
    else if (act === "p-use") useParcels();
    else if (act === "p-cancel") { setPicking(null); paintPlot(); }
    else if (act === "start") { setPicking(null); drawing = []; map.doubleClickZoom.disable(); paintDrawing(); }
    else if (act === "undo") { drawing.pop(); paintDrawing(); }
    else if (act === "finish") finishDrawing();
    else if (act === "cancel") { drawing = null; map.doubleClickZoom.enable(); paintPlot(); }
    else if (act === "clear") { state.loc.plot = null; paintPlot(); const l = state.loc; if (l.lat != null) applyAddress({ ...l, label: l.address }, true); }
  });
  renderDrawbar();
  bindSearch();
}

// Address search. Every keystroke, pick, Escape or click elsewhere bumps `seq`, so a slow
// answer from an older query can never reopen the list over the map.
function bindSearch() {
  const input = $("#addr"), box = $("#sugg");
  let timer = null, seq = 0, items = [], active = -1;
  const close = () => {
    seq++; clearTimeout(timer); items = []; active = -1;
    box.hidden = true; box.innerHTML = ""; input.setAttribute("aria-expanded", "false");
  };
  closeSugg = close;
  const show = html => { box.innerHTML = html; box.hidden = false; input.setAttribute("aria-expanded", "true"); };
  const paint = () => $$("button", box).forEach((b, i) => { b.classList.toggle("active", i === active); b.setAttribute("aria-selected", String(i === active)); });
  const pick = async i => {
    const s = items[i]; if (!s) return;
    close(); input.value = s.label;
    if (state.loc.plot) { state.loc.plot = null; paintPlot(); }
    try { const a = await geo.lookup(s.id); if (a) applyAddress(a); }
    catch { state.loc.errors.address = "This address could not be loaded."; renderFacts(); }
  };
  input.addEventListener("input", () => {
    const q = input.value.trim();
    if (q.length < 3) { close(); return; }
    clearTimeout(timer);
    const my = ++seq;
    timer = setTimeout(async () => {
      let list;
      try { list = await geo.suggest(q); }
      catch { if (my === seq) show(`<span class="hint" style="padding:6px 10px">Address search is not reachable.</span>`); return; }
      if (my !== seq) return;
      items = list; active = -1;
      show(list.length ? list.map((s, i) => `<button type="button" role="option" data-i="${i}">${esc(s.label)}</button>`).join("")
        : `<span class="hint" style="padding:6px 10px">No address found.</span>`);
    }, 220);
  });
  input.addEventListener("keydown", e => {
    if (e.key === "Escape") { close(); return; }
    if (box.hidden || !items.length) return;
    if (e.key === "ArrowDown") { active = (active + 1) % items.length; paint(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { active = (active - 1 + items.length) % items.length; paint(); e.preventDefault(); }
    else if (e.key === "Enter") { pick(active < 0 ? 0 : active); e.preventDefault(); }
  });
  box.addEventListener("mousedown", e => e.preventDefault()); // keep focus in the input until the click lands
  box.addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (b) pick(+b.dataset.i); });
  input.addEventListener("blur", close);
  document.addEventListener("pointerdown", e => { if (!e.target.closest(".search")) close(); }, true);
}

/* Plot outline: click the corners, then Finish (or double-click). */
function renderDrawbar() {
  const plot = state.loc.plot, parcels = state.loc.parcels;
  if (picking) {
    const m2 = picking.reduce((a, p) => a + p.m2, 0);
    const far = map.getZoom() < PARCEL_ZOOM;
    $("#drawbar").innerHTML = `<span><b>${far ? "Zoom in to the plot, or click it, to see the parcels" : "Click the parcels of the plot"}</b> · ${picking.length ? `${picking.length} parcel${picking.length === 1 ? "" : "s"}, ${fi(m2)} m² (Kadaster)` : "click again to remove one"}</span>
      <button type="button" class="btn small ghost" data-draw="p-undo" ${picking.length ? "" : "disabled"}>Undo</button>
      <button type="button" class="btn small" data-draw="p-use" ${picking.length ? "" : "disabled"}>Use these parcels</button>
      <button type="button" class="btn small ghost" data-draw="p-cancel">Cancel</button>
      <span class="soft" id="p-msg"></span>`;
    return;
  }
  $("#drawbar").innerHTML = drawing
    ? `<span><b>Click the corners of the plot</b> · ${drawing.length} point${drawing.length === 1 ? "" : "s"}</span>
       <button type="button" class="btn small ghost" data-draw="undo" ${drawing.length ? "" : "disabled"}>Undo point</button>
       <button type="button" class="btn small" data-draw="finish" ${drawing.length >= 3 ? "" : "disabled"}>Finish</button>
       <button type="button" class="btn small ghost" data-draw="cancel">Cancel</button>`
    : `<button type="button" class="btn small" data-draw="parcels">Pick cadastral parcels</button>
       <button type="button" class="btn small ghost" data-draw="start">${plot ? "Redraw" : "Draw"} the outline</button>
       ${plot ? `<span class="soft"><b>${fi(parcels ? parcels.m2 : geo.plotArea(plot))} m²</b> plot${parcels ? ` (Kadaster: ${esc(parcels.list.map(p => p.label).join(", "))})` : ""}${parcels && !parcels.joined ? " · the parcels do not touch; the outline joins them" : ""} · distances measured from its edge</span>
       <button type="button" class="btn small ghost" data-draw="clear">Use a single point</button>` : `<span class="soft">or use one point (address or map click)</span>`}
`;
}

/* Plot from cadastral parcels (Kadaster BRK via PDOK): click parcels, then use their outline and official size. */
let picking = null; // parcels chosen so far
const PARCEL_ZOOM = 16; // Kadaster shows parcel lines and numbers from about this zoom
let parcelWms = null;
function setPicking(v) {
  picking = v;
  parcelWms ||= L.tileLayer.wms("https://service.pdok.nl/kadaster/kadastralekaart/wms/v5_0", {
    layers: "Perceel", format: "image/png", transparent: true, minZoom: PARCEL_ZOOM, maxZoom: 21,
    attribution: 'Percelen © <a href="https://www.kadaster.nl/">Kadaster</a>' });
  if (v && !map.hasLayer(parcelWms)) parcelWms.addTo(map);
  if (!v && map.hasLayer(parcelWms)) map.removeLayer(parcelWms);
}
function paintParcels() {
  plotLayer.clearLayers();
  picking.forEach(p => L.geoJSON(p.geometry, { style: { color: "#0f172a", weight: 2, fillColor: "#f59e0b", fillOpacity: 0.4 } })
    .bindTooltip(`${esc(p.label)} · ${fi(p.m2)} m²`).addTo(plotLayer));
  renderDrawbar();
}
async function toggleParcel(lat, lon, atAddress) {
  const msg = t => { const el = $("#p-msg"); if (el) el.textContent = t; };
  if (!atAddress && map.getZoom() < PARCEL_ZOOM) { map.setView([lat, lon], PARCEL_ZOOM + 2); return; }
  msg("Looking up the parcel…");
  let p;
  try { p = await geo.parcelAt(lat, lon); } catch { msg("The cadastral map is not reachable."); return; }
  if (!picking) return;
  if (!p) { msg("No parcel here (public road or water?)."); return; }
  const i = picking.findIndex(x => x.id === p.id);
  if (i >= 0) picking.splice(i, 1); else picking.push(p);
  paintParcels();
}
async function useParcels() {
  if (!picking || !picking.length) return;
  const list = picking;
  let out;
  try { out = await geo.parcelOutline(list); } catch { $("#p-msg").textContent = "The outline could not be made."; return; }
  setPicking(null);
  state.loc.plot = out.plot; state.loc.plotFrom = null;
  state.loc.parcels = { list: list.map(({ id, label, m2 }) => ({ id, label, m2 })), m2: list.reduce((a, p) => a + p.m2, 0), joined: out.joined };
  paintPlot();
  const c = geo.plotCentroid(state.loc.plot);
  setPoint(c.lat, c.lon, true);
}
function paintDrawing() {
  plotLayer.clearLayers();
  if (drawing.length) L.polyline(drawing.map(p => [p.lat, p.lon]).concat(drawing.length > 2 ? [[drawing[0].lat, drawing[0].lon]] : []),
    { color: "#0f172a", weight: 3, dashArray: "6 6" }).addTo(plotLayer);
  drawing.forEach(p => L.circleMarker([p.lat, p.lon], { radius: 5, color: "#ffffff", weight: 2, fillColor: "#f59e0b", fillOpacity: 1 }).addTo(plotLayer));
  renderDrawbar();
}
function paintPlot() {
  plotLayer.clearLayers();
  const plot = state.loc.plot;
  if (!plot) state.loc.parcels = null;
  if (plot) L.polygon(plot.map(p => [p.lat, p.lon]), { color: "#0f172a", weight: 3, fillColor: "#f59e0b", fillOpacity: 0.45 }).addTo(plotLayer);
  renderDrawbar();
}
function finishDrawing() {
  if (!drawing || drawing.length < 3) return;
  state.loc.plot = drawing; state.loc.plotFrom = null; state.loc.parcels = null; drawing = null; map.doubleClickZoom.enable();
  paintPlot();
  const c = geo.plotCentroid(state.loc.plot);
  setPoint(c.lat, c.lon, true);
}

async function setPoint(lat, lon, keepPlot) {
  if (!keepPlot && state.loc.plot) { state.loc.plot = null; paintPlot(); }
  const my = ++locSeq;
  state.loc = { ...state.loc, status: "loading", lat, lon, errors: {} };
  renderFacts();
  try {
    const a = await geo.reverse(lat, lon);
    if (my !== locSeq) return;
    if (!a) throw new Error("no address");
    applyAddress({ ...a, lat, lon }, true);
  } catch {
    if (my !== locSeq) return;
    state.loc.errors.address = "No address found at this point.";
    state.loc.status = "ready"; renderFacts();
  }
}

async function applyAddress(a, keepView) {
  const my = ++locSeq;
  const loc = state.loc;
  Object.assign(loc, { address: a.label, lat: a.lat, lon: a.lon, gemeente: a.gemeente, gemeentecode: a.gemeentecode, woonplaats: a.woonplaats,
    wijk: a.wijk, buurt: a.buurt, buurtcode: a.buurtcode, status: "loading", errors: {}, zoneConfirmed: false,
    stops: [], paid: undefined, paidPlanned: false, paidZone: "", garages: [], cbs: null, green: null, flags: {} });
  const card = cardFor(a.gemeentecode);
  if (card && card !== R) setCard(card);
  $("#addr").value = a.label;
  if (!marker) {
    marker = L.marker([a.lat, a.lon], { draggable: true }).addTo(map);
    marker.on("dragend", () => { const p = marker.getLatLng(); setPoint(p.lat, p.lng); });
  } else marker.setLatLng([a.lat, a.lon]);
  if (!keepView) map.setView([a.lat, a.lon], 15);
  ringLayer.clearLayers(); stopLayer.clearLayers(); zoneLayer.clearLayers(); garageLayer.clearLayers(); greenLayer.clearLayers();
  const plot = loc.plot;
  const ringStyle = i => ({ color: "#0f172a", weight: 2, opacity: 0.75 - i * 0.2, fill: false, dashArray: i ? "6 6" : null });
  if (plot) geo.plotRings(plot, BANDS).then(rings => { if (my === locSeq) rings.forEach((g, i) => L.geoJSON(g, { style: ringStyle(i) }).addTo(ringLayer)); }).catch(() => {});
  else BANDS.forEach((r, i) => L.circle([a.lat, a.lon], { radius: r, ...ringStyle(i) }).addTo(ringLayer));
  if (marker && plot) marker.setOpacity(0.5); else if (marker) marker.setOpacity(1);
  loc.zoneFromMap = false; loc.sub = null; loc.zoneEdge = null;
  if (R.zoneData) {
    try {
      const fc = await loadZones(R.zoneData);
      if (my !== locSeq) return;
      paintPolicyZones(fc);
      const z = zoneAt(fc, a.lat, a.lon);
      if (z.zone && R.zones[z.zone]) {
        Object.assign(loc, { zone: z.zone, zoneFromMap: true, sub: z.sub, zoneEdge: Math.round(z.edge), subEdge: Math.round(z.subEdge), approxSub: z.approxSub });
        loc.zoneConfirmed = z.edge >= ZONE_EDGE_M && (z.subEdge >= SUB_EDGE_M || !z.approxSub);
      }
    } catch { loc.errors.zone = "The zone map could not be loaded; pick the zone yourself."; }
  }
  update(); renderFacts();

  const pt = { lat: a.lat, lon: a.lon };
  const walk = R.walkResidents[loc.zone] || 400;
  const fresh = () => my === locSeq;
  await Promise.all([
    geo.stopsNear(pt, 1300 + (plot ? geo.plotRadius(plot) : 0)).then(list => {
      if (!fresh()) return;
      // With a drawn plot, distance runs from the nearest edge of the plot.
      loc.stops = list.map(s => ({ ...s, d: plot ? Math.round(geo.plotDistance(plot, s)) : s.d }))
        .filter(s => s.d <= 1300).sort((x, y) => x.d - y.d);
      loc.stops.forEach(s => L.circleMarker([s.lat, s.lon], { radius: s.kind === "bus" ? 4 : 7, color: "#ffffff", weight: 2, fillColor: KIND_COLOR[s.kind], fillOpacity: 1 })
        .bindTooltip(`${esc(s.name)} · ${KIND[s.kind]} · ${fi(s.d)} m`).addTo(stopLayer));
    }).catch(() => { if (fresh()) { loc.errors.stops = "Transit stops could not be loaded (OpenFreeMap)."; loc.stops = []; } }),
    geo.parkingAt(pt, a.gemeentecode, walk).then(p => {
      if (!fresh()) return;
      loc.paid = p.paid; loc.paidZone = p.zone; loc.garages = p.garages; loc.rdwChecked = p.areasChecked;
      if (p.ring) L.polygon(p.ring.map(([x, y]) => [y, x]), { color: "#ff6b4a", weight: 2, fillOpacity: 0.06 }).addTo(zoneLayer);
      p.garages.forEach(g => L.marker([g.lat, g.lon], { icon: L.divIcon({ className: "", html: `<div class="gpin">P</div>` }) })
        .bindTooltip(`${esc(g.name)} · ${fi(g.d)} m`).addTo(garageLayer));
    }).catch(() => { if (fresh()) { loc.errors.paid = "Paid-parking areas could not be loaded (RDW)."; loc.paid = false; } }),
    geo.greenNear(pt, plot, 1000).then(g => {
      if (!fresh()) return;
      loc.green = g;
      g.parks.filter(p => p.ha >= 0.5).forEach(p => L.geoJSON(p.shape, { style: { color: "#2f8f5b", weight: 1.5, fillColor: "#5cc98a", fillOpacity: 0.25 } })
        .bindTooltip(`${esc(p.name || "Park")} · ${p.ha.toFixed(1)} ha · ${fi(p.d)} m`).addTo(greenLayer));
    }).catch(() => { if (fresh()) loc.errors.green = "Green space could not be loaded (OpenFreeMap)."; }),
    a.buurtcode ? geo.carsInBuurt(a.buurtcode).then(c => { if (fresh()) loc.cbs = c; }).catch(() => { if (fresh()) loc.errors.cbs = "CBS figures could not be loaded."; }) : Promise.resolve()
  ]);
  if (!fresh()) return;
  loc.status = "ready";
  update(); renderFacts();
}

// Within these distances of a border the zone is shown, but you confirm it on the map.
const ZONE_EDGE_M = 25, SUB_EDGE_M = 60;
const ZONE_STYLE = { A: { color: "#d9480f", fillColor: "#f08c4a" }, B: { color: "#5c8a2e", fillColor: "#9cc46a" }, C: { color: "#b08900", fillColor: "#f2d27a" } };
function paintPolicyZones(fc) {
  if (policyFor === R.id) return;
  policyFor = R.id; policyLayer.clearLayers();
  L.geoJSON(fc, { interactive: false, style: f => f.properties.zone.length === 1
    ? { ...ZONE_STYLE[f.properties.zone], weight: 1.5, opacity: 0.7, fillOpacity: 0.07 }
    : { color: "#7c2d12", weight: 2, dashArray: "5 5", fill: false, opacity: 0.8 } }).addTo(policyLayer);
}

function fact(k, tag, body, details) {
  return `<div class="fact"><div class="head"><span class="k">${k}</span>${tag || ""}</div>${body ? `<div class="v">${body}</div>` : ""}${details ? more(details) : ""}</div>`;
}

function renderFacts() {
  const loc = state.loc, el = $("#facts");
  if (loc.status === "idle") { el.innerHTML = `<p class="hint">Search an address, click the map, or pick the cadastral parcels to start. The facts about the location appear here.</p>`; return; }
  const loading = loc.status === "loading";
  const wait = `<span class="spin" aria-label="Loading"></span>`;
  const hasCard = loc.gemeentecode === R.gemeentecode;
  const r = lastResult;
  const rail = (loc.stops || []).filter(s => s.kind !== "bus");
  const busCount = (loc.stops || []).filter(s => s.kind === "bus" && s.d <= 400).length;
  const bonus = r && r.bonus;
  const best = r && r.best && r.transit ? r.best : null;
  const pctOf = s => { const x = r && r.stops.find(y => y.name === s.name && y.kind === s.kind); return x ? x.pct : 0; };
  el.innerHTML = `
    <div class="facts">
      ${fact("Address", loading ? wait : "", `<b>${esc(loc.address || "–")}</b>${loc.errors.address ? `<div class="soft">${esc(loc.errors.address)}</div>` : ""}`,
        `Source: PDOK Locatieserver (BAG). ${esc(loc.wijk || "")}${loc.buurt ? " · " + esc(loc.buurt) : ""}`)}
      ${fact("Municipality", loc.gemeente ? (hasCard ? chip("ok", "Rules available") : chip("no", "No rules for this municipality yet")) : "", `<b>${esc(loc.gemeente || "–")}</b>`,
        `Municipal rules in this pilot: ${CARDS.map(c => esc(c.municipality)).join(", ")}. The rules switch by themselves when the address lies in one of these municipalities.`)}
      ${fact("Parking area", loc.zoneFromMap ? (loc.zoneConfirmed ? chip("ok", "From the zone map") : chip("warn", "Near a border: confirm")) : loc.zoneConfirmed ? chip("ok", "Checked") : chip("warn", "Confirm on the map"),
        `<div class="zone-pick" role="radiogroup" aria-label="Parking area">${Object.entries(R.zones).map(([z, v]) => `<label><input type="radio" name="zone" value="${z}" ${loc.zone === z ? "checked" : ""}>${esc(v.short)}</label>`).join("")}</div>
         ${loc.zoneFromMap ? `<div class="soft">${esc(R.zones[loc.zone].label)}${loc.sub && R.subZones ? ` · <b>${esc(R.subZones[loc.sub].label)}</b>` : ""}. ${loc.zoneEdge < ZONE_EDGE_M ? `${fi(loc.zoneEdge)} m from a zone border. ` : ""}${loc.approxSub && loc.subEdge < SUB_EDGE_M ? `${fi(loc.subEdge)} m from the Centrum border, which is traced and accurate to about 50 m. ` : ""}</div>` : ""}
         ${loc.errors.zone ? `<div class="soft">${esc(loc.errors.zone)}</div>` : ""}
         <label class="check"><input type="checkbox" id="zone-ok" ${loc.zoneConfirmed ? "checked" : ""}> ${loc.zoneFromMap ? "Zone confirmed" : "I checked it"} on the ${link(R.zoneMap, `area map (${R.artLabel(R.zoneMap)})`)}</label>`,
        `${esc(R.zones[loc.zone] ? R.zones[loc.zone].label : "")}. ${esc(R.zoneNote)}${R.zoneData ? " The zones are drawn on the map: orange A, green B, yellow C; the dashed line is the Centrum subarea." : ""}`)}
      ${R.flags.length ? fact("Policy areas", "", R.flags.map(f => { const h = f.hint && f.hint(loc);
        return `<label class="check"><input type="checkbox" data-flag="${f.id}" ${loc.flags[f.id] ? "checked" : ""}> ${esc(f.label)}${h && !loc.flags[f.id] ? ` <span class="soft">(${esc(h.name)} is ${fi(h.d)} m away)</span>` : ""}</label>`; }).join(""),
        `These areas are drawn only on the policy maps, so you tick them yourself. ${R.flags.filter(f => f.art).map(f => art(f.art)).filter((x, i, a) => a.indexOf(x) === i).join(", ")}.`) : ""}
      ${fact(`${R.regulatedLabel[0].toUpperCase()}${R.regulatedLabel.slice(1)}`, loading && loc.paid === undefined ? wait : loc.paid ? chip("ok", "Yes") : loc.paidPlanned ? chip("warn", "Assumed") : loc.errors.paid ? chip("warn", "Unknown") : chip("no", "None found"),
        loc.paid ? esc(loc.paidZone || "") : `${loc.errors.paid ? `<div class="soft">${esc(loc.errors.paid)}</div>` : ""}${loc.paid === undefined && loading ? "" : `<label class="check"><input type="checkbox" id="paid-planned" ${loc.paidPlanned ? "checked" : ""}> It applies or is planned here (confirm with the municipality). This opens the shared-car and bicycle measures.</label>`}`,
        `Sets which measures are allowed and how far they go. Source: RDW Open Data Parkeren, ${fi(loc.rdwChecked || 0)} areas of this municipality checked.`)}
      ${r && r.excluded ? fact("Excluded area", chip("no", "No reductions"), esc(r.excluded)) : ""}
      ${fact("Location bonus", bonus && bonus.pct ? chip("ok", `${bonus.pct}% off`) : loading ? wait : chip("mute", "No bonus"),
        bonus ? (best ? `<b>${esc(best.name)}</b> · ${esc(R.stopType(best))} · ${fi(best.d)} m` : esc(bonus.text)) : loc.errors.stops ? esc(loc.errors.stops) : "",
        rail.length ? `<div class="tbl-wrap"><table><thead><tr><th>Stop</th><th>Type</th><th class="n">Distance</th>${R.distanceBonus ? `<th class="n">Bonus</th>` : ""}</tr></thead><tbody>
          ${rail.slice(0, 8).map(s => `<tr class="${best && best.name === s.name && best.kind === s.kind ? "best" : ""}"><td>${esc(s.name)}</td><td>${esc(R.stopType(s))}</td><td class="n">${fi(s.d)} m</td>${R.distanceBonus ? `<td class="n">${pctOf(s)}%</td>` : ""}</tr>`).join("")}
          </tbody></table></div>
          <span>${busCount} bus stops within 400 m. ${esc(R.bonusDetails)} Straight-line distance. Stops: OpenStreetMap via OpenFreeMap.</span>` : esc(R.bonusDetails))}
      ${connectionsFact(loc)}
      ${fact("Car ownership nearby", "", loc.cbs && loc.cbs.perHousehold != null ? `<b>${f1(loc.cbs.perHousehold)} cars per household</b> in ${esc(loc.cbs.buurt)}` : loc.errors.cbs ? esc(loc.errors.cbs) : loading ? wait : "Not published for this neighbourhood",
        "Source: CBS Kerncijfers wijken en buurten 2024. Useful to argue that residents here own fewer cars than the norm assumes.")}
      ${fact("Garages nearby", "", (loc.garages || []).length ? loc.garages.slice(0, 3).map(g => `${esc(g.name)} · ${fi(g.d)} m`).join("<br>") : loading ? wait : "None registered within walking distance",
        `RDW garages within ${fi(R.walkResidents[loc.zone] || 400)} m, the walking distance ${esc(R.municipality)} accepts for residents: options to park or place shared cars elsewhere.`)}
    </div>`;
  $$("input[name=zone]", el).forEach(i => i.addEventListener("change", e => { loc.zone = e.target.value; loc.zoneConfirmed = false; loc.zoneFromMap = false; loc.sub = null; update(); renderFacts(); }));
  $("#zone-ok", el).addEventListener("change", e => { loc.zoneConfirmed = e.target.checked; update(); renderFacts(); });
  const pp = $("#paid-planned", el);
  if (pp) pp.addEventListener("change", e => { loc.paidPlanned = e.target.checked; update(); renderFacts(); });
  $$("[data-flag]", el).forEach(i => i.addEventListener("change", e => { loc.flags[e.target.dataset.flag] = e.target.checked; update(); renderFacts(); }));
}

// Every rail, metro and tram stop near the plot. Rule cards differ in how stops count,
// but more stops and more modes always make a stronger mobility plan.
function connectionsFact(loc) {
  const rail = (loc.stops || []).filter(s => s.kind !== "bus");
  if (!rail.length) return "";
  const [b1, b2, b3] = BANDS;
  const near = rail.filter(s => s.d <= b2), modes = new Set(near.map(s => s.kind));
  const row = (lo, hi) => { const l = rail.filter(s => s.d > lo && s.d <= hi);
    return `<tr><td>${fi(Math.max(lo, 0))}–${fi(hi)} m</td>${["train", "metro", "tram"].map(k => `<td class="n">${l.filter(s => s.kind === k).length || "–"}</td>`).join("")}</tr>`; };
  return fact("Transit connections", chip(modes.size >= 2 ? "ok" : "info", `${near.length} stop${near.length === 1 ? "" : "s"}, ${modes.size} mode${modes.size === 1 ? "" : "s"} within ${fi(b2)} m`),
    `<div class="tbl-wrap"><table><thead><tr><th>Distance</th><th class="n">Train</th><th class="n">Metro</th><th class="n">Tram</th></tr></thead>
      <tbody>${row(-1, b1)}${row(b1, b2)}${row(b2, b3)}</tbody></table></div>`,
    `Extra stops and modes add no percentage, but they back up the mobility plan and the case that residents need fewer cars. See the Reach tab for walking and cycling areas.
     ${loc.plot ? "Distances run from the nearest edge of the drawn plot." : "Draw the plot outline to measure from its edge instead of from one point."}`);
}

// Switch the active rule card. Inputs that have no meaning in the new card fall back to safe defaults.
function setCard(card) {
  R = card;
  const loc = state.loc, p = state.project;
  loc.zone = R.defaultZone; loc.zoneConfirmed = false; loc.zoneFromMap = false; loc.sub = null; loc.flags = {};
  if (policyLayer) { policyLayer.clearLayers(); policyFor = null; }
  state.measures = NO_MEASURES();
  p.nonRes.forEach(u => { if (!R.nonRes[u.use]) u.use = "office"; });
  p.oldUses.forEach(u => { if (u.use !== "homes" && !R.nonRes[u.use]) u.use = "office"; });
  p.homes.forEach(h => { if (!(h.cat in R.categories)) h.cat = "owner"; });
  renderProject(); renderRules(); renderMethod(); renderMeta();
}

function renderMeta() {
  $("#meta").innerHTML = `Rules: ${esc(R.municipality)} · ${esc(R.policy)} · checked ${esc(R.checked)} ${chip("warn", "Pilot · indicative")}`;
}

/* ---------- 2. Project ---------- */
const PROJECT_TYPES = {
  new: { label: "New build", hint: "Empty or cleared plot" },
  transform: { label: "Transformation", hint: "Change of use" },
  demolish: { label: "Demolish and rebuild", hint: "Known last use" },
  topup: { label: "Extra floors", hint: "Optopping" }
};

function renderProject() {
  const p = state.project;
  const netting = p.type === "transform" || p.type === "demolish";
  const bvo = p.sizeUnit === "bvo";
  $("#project").innerHTML = `
    ${stepHead(2, "Project programme", "What will be built, and how much.")}
    <div class="proj-grid">
      <div>
        <label class="f">Project name<input type="text" id="p-name" value="${esc(p.name)}"></label>
        <div class="types" role="radiogroup" aria-label="Project type">${Object.entries(PROJECT_TYPES).map(([k, v]) =>
          `<label><input type="radio" name="ptype" value="${k}" ${p.type === k ? "checked" : ""}><b>${v.label}</b><span>${v.hint}</span></label>`).join("")}</div>
        ${more("Renovating without adding homes or changing the use usually creates no new parking requirement. This scan is for projects that add homes or change the use.")}
        ${netting ? `<div class="box">
          <h3>What is there now</h3>
          ${p.oldUses.map((u, i) => `<div class="use-row">
            <select data-old="${i}" data-k="use" aria-label="Last legal use"><option value="homes"${u.use === "homes" ? " selected" : ""}>Homes (count)</option>${useOptions(u.use)}</select>
            <input type="number" min="0" value="${esc(u.qty)}" data-old="${i}" data-k="qty" aria-label="Quantity">
            <span class="unit">${u.use === "homes" ? "homes" : esc((R.nonRes[u.use] || {}).unit)}</span>
            <button class="x" data-delold="${i}" aria-label="Remove">×</button></div>`).join("")}
          <button class="add" id="add-old">+ Add a last use</button>
          <label class="f">Existing car spaces on the plot that stay<input type="number" min="0" id="p-onsite" value="${esc(p.existingOnSite)}"></label>
          <label class="check"><input type="checkbox" id="p-vacant" ${p.vacant5y ? "checked" : ""}> Vacant for five years in a row</label>
          ${p.type === "transform" && p.homes.some(h => h.cat === "student") ? `<label class="check"><input type="checkbox" id="p-noparking" ${p.noOnSiteParking ? "checked" : ""}> No car parking possible on the plot (student housing)</label>` : ""}
          ${more(`The last legal use is netted against the new requirement, counted at the new project's busiest moment. A building empty for five years in a row gives no credit. Check the netting rules in the ${link(null, esc(R.policy))}.`)}
        </div>` : ""}
        ${p.type === "topup" ? more(`<b>Extra floors.</b> If the measures are not enough and no parking fits on the plot or nearby, the municipality can deviate. The developer then shows the effect on street parking.`) : ""}
      </div>
      <div>
        <div class="inline"><h3>Homes</h3>
          <div class="seg" role="radiogroup" aria-label="Floor area you enter">
            <label><input type="radio" name="sunit" value="gbo" ${bvo ? "" : "checked"}>m² gbo</label><label><input type="radio" name="sunit" value="bvo" ${bvo ? "checked" : ""}>m² bvo</label></div>
          ${bvo ? `<label class="inline" style="font-size:13.5px;font-weight:700">gbo = bvo ×<input type="number" id="p-factor" step="0.01" min="0.5" max="1" value="${esc(p.bvoFactor)}" style="width:84px"></label>` : ""}
        </div>
        ${more(`<span><b>Homes:</b> ${esc(R.municipality)} sets the car norm by ${esc(R.homesMeasure)}. Gbo is the usable floor area inside the home (NEN 2580); bvo is the gross floor area including walls. Offices, shops and the other uses go by m² bvo or by unit.</span>
          <span>If you only have bvo for the homes, switch to bvo: the scan converts it with the factor (default 0.8, an assumption; typical is 0.75 to 0.85). Check the size class against the architect's gbo before the VO.</span>
          <span><b>Categories.</b> ${esc(R.categoryNote)}</span>`)}
        <div class="rows">
          <div class="home-row head"><span class="colhead">Homes</span><span class="colhead">Form</span><span class="colhead">m² ${bvo ? "bvo" : "gbo"} each</span><span></span></div>
          ${p.homes.map((h, i) => `<div class="home-row">
            <input type="number" min="0" value="${esc(h.n)}" data-home="${i}" data-k="n" aria-label="Number of homes">
            <select data-home="${i}" data-k="form" aria-label="Building form"><option value="apartment"${h.form === "apartment" ? " selected" : ""}>Apartment</option><option value="house"${h.form === "house" ? " selected" : ""}>House</option></select>
            <input type="number" min="0" value="${esc(h.m2)}" data-home="${i}" data-k="m2" aria-label="Floor area per home">
            <button class="x" data-delhome="${i}" aria-label="Remove row">×</button>
            <select class="cat" data-home="${i}" data-k="cat" aria-label="Category">${opts(R.categories, h.cat)}</select>
            <span class="cls" data-cls="${i}"></span></div>`).join("")}
          <button class="add" id="add-home">+ Add homes</button>
        </div>
        <h3>Other uses <span class="soft" style="font-size:13px">(m² bvo)</span></h3>
        <div class="rows">
          ${p.nonRes.map((u, i) => `<div class="use-row">
            <select data-use="${i}" data-k="use" aria-label="Use">${useOptions(u.use)}</select>
            <input type="number" min="0" value="${esc(u.qty)}" data-use="${i}" data-k="qty" aria-label="Quantity">
            <span class="unit">${esc((R.nonRes[u.use] || {}).unit)}</span>
            <button class="x" data-deluse="${i}" aria-label="Remove use">×</button></div>`).join("")}
          <button class="add" id="add-use">+ Add a use</button>
        </div>
      </div>
    </div>`;
  bindProject();
}

function bindProject() {
  const p = state.project, el = $("#project");
  const on = (sel, ev, fn) => { const x = $(sel, el); if (x) x.addEventListener(ev, fn); };
  on("#p-name", "input", e => { p.name = e.target.value; update(); });
  $$("input[name=ptype]", el).forEach(i => i.addEventListener("change", e => { p.type = e.target.value; renderProject(); update(); }));
  // Switching gbo/bvo converts the numbers, so the result stays the same.
  $$("input[name=sunit]", el).forEach(i => i.addEventListener("change", e => {
    const f = num(p.bvoFactor) || 0.8, toBvo = e.target.value === "bvo";
    p.homes.forEach(h => { h.m2 = Math.round(toBvo ? num(h.m2) / f : num(h.m2) * f); });
    p.sizeUnit = e.target.value; renderProject(); update();
  }));
  on("#p-factor", "input", e => { p.bvoFactor = e.target.value; update(); });
  $$("[data-home]", el).forEach(i => i.addEventListener(i.tagName === "SELECT" ? "change" : "input", e => {
    p.homes[+e.target.dataset.home][e.target.dataset.k] = e.target.value;
    if (e.target.dataset.k === "cat") renderProject(); update();
  }));
  $$("[data-delhome]", el).forEach(b => b.addEventListener("click", () => { p.homes.splice(+b.dataset.delhome, 1); renderProject(); update(); }));
  on("#add-home", "click", () => { p.homes.push({ n: 10, form: "apartment", m2: p.sizeUnit === "bvo" ? 94 : 75, cat: "owner" }); renderProject(); update(); });
  $$("[data-use]", el).forEach(i => i.addEventListener(i.tagName === "SELECT" ? "change" : "input", e => {
    p.nonRes[+e.target.dataset.use][e.target.dataset.k] = e.target.value;
    if (e.target.dataset.k === "use") renderProject(); update();
  }));
  $$("[data-deluse]", el).forEach(b => b.addEventListener("click", () => { p.nonRes.splice(+b.dataset.deluse, 1); renderProject(); update(); }));
  on("#add-use", "click", () => { p.nonRes.push({ use: "retail", qty: 300 }); renderProject(); update(); });
  $$("[data-old]", el).forEach(i => i.addEventListener(i.tagName === "SELECT" ? "change" : "input", e => {
    p.oldUses[+e.target.dataset.old][e.target.dataset.k] = e.target.value;
    if (e.target.dataset.k === "use") renderProject(); update();
  }));
  $$("[data-delold]", el).forEach(b => b.addEventListener("click", () => { p.oldUses.splice(+b.dataset.delold, 1); renderProject(); update(); }));
  on("#add-old", "click", () => { p.oldUses.push({ use: "office", qty: 1000 }); renderProject(); update(); });
  on("#p-onsite", "input", e => { p.existingOnSite = e.target.value; update(); });
  on("#p-vacant", "change", e => { p.vacant5y = e.target.checked; update(); });
  on("#p-noparking", "change", e => { p.noOnSiteParking = e.target.checked; update(); });
}

function updateProjectLines(r) {
  const bvo = state.project.sizeUnit === "bvo";
  r.homes.forEach((h, i) => {
    const el = $(`[data-cls="${i}"]`); if (!el) return;
    el.textContent = `→ ${h.sizeLabel}${bvo ? ` (${fi(h.gboEach)} m² gbo)` : ""} · ${h.car.toFixed(2)} car spaces per home${h.visit ? ` + ${h.visit.toFixed(2)} for visitors` : ""} in ${R.zones[r.zone].short}${h.note ? " · " + h.note : ""}`;
  });
}

/* ---------- 3. Mobility measures, by category ---------- */
// Category per kind of measure. Measures that share a `group` in the rule card exclude each other.
const CATEGORY = { car: "Shared cars", bikes: "Bicycles", cargo: "Bicycles", other: "Other measures" };
const CAT_ORDER = ["Shared cars", "Bicycles", "Other measures"];
const CAT_CLS = { car: "c-car", bikes: "c-bike", cargo: "c-cargo", other: "c-app" };

function levelButtons(id, levels, cur, locked) {
  return `<div class="levels" role="group" aria-label="Reduction">${[0, ...levels].map(v =>
    `<button type="button" data-card="${id}" data-level="${v}" aria-pressed="${cur === v}" ${locked ? "disabled" : ""}>${v ? v + "%" : "Off"}</button>`).join("")}</div>`;
}
function mRow(o) {
  return `<div class="mrow${o.on ? " on" : ""}${o.locked ? " locked" : ""}">
    <div class="micon ${o.cls}" aria-hidden="true">${o.art}</div>
    <div class="mtext"><b>${esc(o.title)}</b><span>${o.text}</span>${o.details ? more(o.details) : ""}</div>
    <div class="mctl">${o.ctl}</div>
    <div class="mres"><span class="v">${o.res}</span><span class="s">car spaces</span></div></div>`;
}

function renderCards(r) {
  const lv = state.measures.levels, base = r.grossRes;
  const locCut = (r.grossRes + r.grossVisit + r.grossNon) * r.transit / 100;
  const sp = x => `${f1(x)} space${Math.abs(x - 1) < 1e-9 ? "" : "s"}`;

  const loc = mRow({ cls: "c-loc", art: ART.loc, title: "Location bonus", on: r.transit > 0,
    text: r.transit ? `${esc(r.bonus.text.replace(/\.?$/, "."))} ${r.transit}% off every use (homes, visitors and other uses): ${sp(locCut)}.` : esc(r.bonus.text),
    details: `${esc(R.bonusDetails)}${r.bonus.art != null ? ` See ${art(r.bonus.art)}.` : ""} You show the location against the policy map in the mobility plan.`,
    ctl: chip(r.transit ? "info" : "mute", r.transit ? "Set by the location" : "No stop in range"), res: r.transit ? `−${f1(locCut)}` : "0" });

  const cats = {};
  r.measuresOut.forEach(x => {
    const m = x.m, cur = num(lv[x.id]), on = cur > 0 && x.pct > 0, locked = x.cap <= 0;
    const levels = m.levels.filter(v => v <= x.cap).length ? m.levels.filter(v => v <= x.cap) : m.levels;
    const net = x.replaced - x.added;
    let text;
    if (locked) text = `Not available here: ${esc(r.excluded || m.lock || "not allowed at this location")}.`;
    else if (!on) text = `Up to ${x.cap}% of the residents' requirement. You commit to ${esc(m.commit.replace(/\.$/, ""))}.`;
    else {
      text = `${f1(x.pct)}% × ${f1(base)} spaces = ${sp(x.replaced)} fewer.`;
      if (x.units && m.inTotal) text += ` Needs ${x.units} ${esc(m.unit)}${m.carPart && x.pct > m.carPart ? ` for the first ${m.carPart}%, the rest comes from the MaaS app` : ""}. Each shared car replaces ${m.ratio} spaces and keeps 1 of them as its own marked space (${m.ratio - 1} net); those ${x.units} spaces stay in the requirement.`;
      else if (x.units && m.unit) text += m.adds ? ` Needs ${x.units} ${esc(m.unit)}, each on its own space: net ${sp(net)} fewer.` : ` Needs ${x.units} ${esc(m.unit)}.`;
      if (x.pct + 1e-9 < Math.min(cur, x.cap)) text += ` Scaled down to ${f1(x.pct)}% by the combined cap.`;
    }
    const cat = CATEGORY[m.kind] || "Other measures";
    (cats[cat] ||= { rows: [], groups: new Set() }).rows.push(mRow({ cls: CAT_CLS[m.kind] || "c-app", art: ART[m.art] || ART.app, title: m.label, on, locked, text,
      details: `${esc(m.details)} See ${m.articles.map(a => art(a)).join(", ")}.`,
      ctl: levelButtons(x.id, levels, on ? cur : 0, locked), res: on ? `−${f1(net)}` : "0" }));
    if (m.group) cats[cat].groups.add(m.group);
  });

  const gCut = r.mixedOk ? r.raw.separate - r.raw.mixed : r.raw.separate - (r.peak.total + Math.max(0, r.grossRes * (1 - R.combinedCap / 100) - r.peak.res - r.peak.sh));
  const gOn = r.mixedOk && r.chosenKey === "mixed";
  const open = !!state.measures.openToAll, pres = R.residentsPresence;
  // Homes only: the residents' own peak sets the garage, but their absence by day frees spaces for others.
  const low = pres ? Math.min(...pres) : null, lowAt = pres ? R.slots[pres.indexOf(low)].toLowerCase() : "";
  const spare = pres ? Math.floor(r.privRes * (1 - low / 100)) : 0;
  const homesOnly = !r.hasNon;
  const garage = mRow({ cls: "c-garage", art: ART.garage, title: "One shared garage, open to the public", on: gOn || (homesOnly && open), locked: false,
    text: homesOnly
      ? (open
        ? `With homes only, the garage is sized on the residents' own peak (${pres ? `${Math.max(...pres)}% present at night` : "at night"}), so opening it does not lower the requirement (${art(R.garage.art)}). ${spare ? `It does leave about <b>${fi(spare)} spaces free</b> in the ${esc(lowAt)} (${low}% of residents present)${R.altArt ? `: rent them to neighbours, offices or visitors, or offer them to another development as an alternative facility (${art(R.altArt)}). Residents must always find a space.` : ". Check with the municipality whether those spaces may be rented to others."}` : ""}`
        : "With homes only, opening the garage to the public does not lower the requirement, but the spaces residents leave empty by day can be rented out. Add an office, a shop or another use in step 2 to share the spaces between uses and lower the requirement.")
      : `Uses peak at different times, so one garage open to all is sized on the busiest moment (${esc(R.slots[r.peak.i].toLowerCase())}). You commit to spaces that are not sold or assigned per home.`,
    details: `${esc(R.garage.details)} See ${art(R.garage.art)}. A new building can always open its garage to the public; the requirement only drops when uses with different peaks share it.`,
    ctl: `<div class="levels" role="group" aria-label="Shared garage"><button type="button" data-garage="0" aria-pressed="${!open}">Off</button><button type="button" data-garage="1" aria-pressed="${open}">On</button></div>`,
    res: gOn ? `−${f1(Math.max(0, gCut))}` : "0" });

  const section = (title, note, rows) => `<div class="mcat"><div class="mcat-h"><h3>${title}</h3>${note ? `<span class="soft">${note}</span>` : ""}</div>${rows}</div>`;
  $("#cards").innerHTML = `
    ${stepHead(3, "Mobility measures", "Each measure lowers the car requirement in exchange for a commitment the developer keeps for years.")}
    <p class="hint">${base > 0 ? `Percentages are taken from the <b>residents' car requirement: ${sp(base)}</b> under the norm for these homes. They are a share of spaces, not of the parking area. The location bonus also applies to visitors and other uses.`
      : "Add homes in step 2 to see what each measure removes. Percentages are a share of the residents' car requirement, not of the parking area."}</p>
    ${r.capped ? `<div class="banner">The combined cap of ${R.combinedCap}% on the residents' requirement is reached; the measures are scaled down to fit.</div>` : ""}
    ${section("Location", "Automatic", loc)}
    ${CAT_ORDER.filter(c => cats[c]).map(c => section(c, cats[c].groups.size ? "Choose one" : "", cats[c].rows.join(""))).join("")}
    ${section("Garage", "", garage)}
    <div class="mtotal"><span>Total removed by the measures</span><b class="n">−${fi(r.saved)} car spaces</b></div>
    ${more(`${esc(R.cardsNote)} The municipality decides on every reduction; the mobility plan shows how the commitments are kept after handover.`)}`;
}

function bindCards() {
  $("#cards").addEventListener("click", e => {
    const m = state.measures, lv = m.levels;
    const b = e.target.closest("[data-level]"), g = e.target.closest("[data-garage]");
    if (b) {
      const id = b.dataset.card, v = +b.dataset.level, grp = R.measures[id].group;
      if (grp && v > 0) Object.keys(R.measures).forEach(k => { if (k !== id && R.measures[k].group === grp) lv[k] = 0; });
      lv[id] = v;
    } else if (g) m.openToAll = g.dataset.garage === "1";
    else return;
    update();
  });
}

/* ---------- 4. Parking provision: spaces per type, area follows ---------- */
function renderParking() {
  const pk = state.parking;
  pk.spaces ||= {}; pk.m2 ||= {}; pk.mode ||= "spaces";
  const byM2 = pk.mode === "m2";
  $("#parking").innerHTML = `
    ${stepHead(4, "Parking provision", "Place the required car spaces by type, as a number of spaces or as m² of parking. The other follows from the m² per space.")}
    <div class="seg" role="radiogroup" aria-label="Enter parking as">${[["spaces", "By car spaces"], ["m2", "By m² of parking"]].map(([v, l]) =>
      `<label><input type="radio" name="pk-mode" value="${v}" ${pk.mode === v ? "checked" : ""}>${l}</label>`).join("")}</div>
    <div class="need" id="pk-need"></div>
    <div class="alloc" id="alloc" role="img" aria-label="Spaces placed per parking type"></div>
    <div class="tbl-wrap"><table class="ptable"><thead><tr><th>Parking type</th><th class="n">Spaces</th><th class="n">m² per space</th><th class="n">${byM2 ? "Area (m²)" : "Area"}</th><th class="n">€ per space</th><th class="n">Cost</th><th></th></tr></thead><tbody>
      ${Object.entries(T).map(([k, t]) => `<tr data-tile="${k}">
        <td><span class="dot t-${k}"></span>${esc(t.label)}<div class="src">${t.freesPlot ? "Takes plot area" : "Garage floor"}</div></td>
        <td class="n">${byM2 ? `<span data-spn="${k}"></span>` : `<input type="number" min="0" step="1" data-sp="${k}" value="${esc(pk.spaces[k] ?? "")}" placeholder="0" aria-label="Spaces: ${esc(t.label)}">`}</td>
        <td class="n"><input type="number" min="0" step="1" data-area="${k}" value="${esc(pk.area[k])}" aria-label="m² per space: ${esc(t.label)}"></td>
        <td class="n">${byM2 ? `<input type="number" min="0" step="10" data-m2="${k}" value="${esc(pk.m2[k] ?? "")}" placeholder="0" class="wide" aria-label="m² of parking: ${esc(t.label)}">` : `<span data-pm2="${k}"></span>`}</td>
        <td class="n"><input type="number" min="0" step="500" data-cost="${k}" value="${esc(pk.cost[k])}" class="wide" aria-label="€ per space: ${esc(t.label)}"></td>
        <td class="n" data-pcost="${k}"></td>
        <td class="n"><button type="button" class="btn small ghost" data-rest="${k}" title="Put the spaces still to place in this type">+ rest</button></td></tr>`).join("")}
      <tr class="total"><td>Total</td><td class="n" id="pk-placed"></td><td></td><td class="n" id="pk-m2"></td><td></td><td class="n" id="pk-cost"></td><td></td></tr>
    </tbody></table></div>
    <p class="hint" id="pk-removed"></p>
    ${more(`<ol class="plain">
        <li><b>The project's own cost estimate</b> (raming per NEN 2699): the best source, with a cost per space or per m² of garage.</li>
        <li><b>Your own past projects:</b> keep the realised cost per space per type; after a few projects this becomes an in-house benchmark.</li>
        <li><b>Public references:</b> ${ext(WIJCHEN_URL, "Gemeente Wijchen (2024)")} gives about €30,000 per underground space as a Dutch average and €1,000 to €5,000 per new surface space. Check whether VAT and land are included.</li>
        <li><b>Garage operators</b> for spaces elsewhere: ask for a purchase price or a rent over the contract term.</li>
        <li><b>m² per space</b> includes the driving aisles and ramps; the defaults are typical figures, replace them with the design.</li></ol>
      <div class="tbl-wrap"><table><thead><tr><th>Embodied carbon</th><th class="n">kg CO₂e per m²</th></tr></thead><tbody>
        ${Object.entries(T).map(([k, t]) => `<tr><td>${esc(t.label)}</td><td class="n"><input type="number" min="0" step="1" data-co2="${k}" value="${esc(pk.co2[k])}" aria-label="kg CO₂e per m²: ${esc(t.label)}"></td></tr>`).join("")}
      </tbody></table></div>
      <span>Carbon figures from a ${ext(UBC_URL, "UBC study of parking structures (2022)")}; for a half-sunken garage, the ${ext(SLO_URL, "Ljubljana garage comparison")}. Replace them with the project's own LCA once the VO is drawn.</span>`, "Where do the cost, area and carbon figures come from?")}`;
  const el = $("#parking");
  // By m²: the spaces are the whole spaces that fit in the area.
  const fromM2 = k => { const a = num(pk.area[k]); pk.spaces[k] = pk.m2[k] === "" || pk.m2[k] == null ? "" : String(a > 0 ? Math.floor(num(pk.m2[k]) / a + 1e-9) : 0); };
  $$("input[name=pk-mode]", el).forEach(i => i.addEventListener("change", e => {
    pk.mode = e.target.value;
    if (pk.mode === "m2") Object.keys(T).forEach(k => { pk.m2[k] = num(pk.spaces[k]) ? String(Math.round(num(pk.spaces[k]) * num(pk.area[k]))) : ""; });
    renderParking(); update();
  }));
  $$("[data-m2]", el).forEach(i => i.addEventListener("input", e => { const k = e.target.dataset.m2; pk.m2[k] = e.target.value; fromM2(k); update(); }));
  $$("[data-sp]", el).forEach(i => i.addEventListener("input", e => { pk.spaces[e.target.dataset.sp] = e.target.value; update(); }));
  $$("[data-cost]", el).forEach(i => i.addEventListener("input", e => { pk.cost[e.target.dataset.cost] = e.target.value; update(); }));
  $$("[data-area]", el).forEach(i => i.addEventListener("input", e => { const k = e.target.dataset.area; pk.area[k] = e.target.value; if (pk.mode === "m2") fromM2(k); update(); }));
  $$("[data-co2]", el).forEach(i => i.addEventListener("input", e => { pk.co2[e.target.dataset.co2] = e.target.value; update(); }));
  $$("[data-rest]", el).forEach(b => b.addEventListener("click", () => {
    const k = b.dataset.rest, rest = lastResult ? lastResult.cost.toPlace : 0;
    pk.spaces[k] = String(Math.max(0, Math.round(num(pk.spaces[k]) + rest)));
    if (pk.mode === "m2") { pk.m2[k] = String(Math.round(num(pk.spaces[k]) * num(pk.area[k]))); $(`[data-m2="${k}"]`, el).value = pk.m2[k]; }
    else $(`[data-sp="${k}"]`, el).value = pk.spaces[k];
    update();
  }));
}

function updateParking(r) {
  const c = r.cost, el = $("#parking");
  const parts = [[r.privRes, "residents"], [r.sharedCars, "shared cars"], [r.visitNet, "visitors"], [r.netNon, "other uses"]].filter(([v]) => v > 0.05);
  const status = !c.required ? chip("mute", "Nothing to place yet")
    : c.toPlace === 0 ? chip("ok", "All spaces placed")
    : c.toPlace > 0 ? chip("warn", `${fi(c.toPlace)} still to place`) : chip("info", `${fi(-c.toPlace)} more than required`);
  $("#pk-need", el).innerHTML = `<div><span class="k">Required after the measures</span><span class="v">${fi(c.required)} car spaces</span>
    <span class="s">${parts.length ? "Of which " + parts.map(([v, l]) => `${f1(v)} ${l}`).join(", ") + "." : "Add homes or other uses in step 2."}${r.chosenKey === "mixed" ? " One shared garage: sized on the busiest moment, so the total is lower than the sum." : ""}${r.sharedCars ? " The shared cars need spaces of their own; they are part of this total." : ""}${r.streetCredit + r.onSite > 0 ? ` Existing situation netted: −${f1(r.streetCredit + r.onSite)}.` : ""}</span></div>
    <div>${status}</div>`;
  Object.keys(T).forEach(k => {
    const row = c.rows.find(x => x.key === k), n = row ? row.after : 0;
    $(`[data-tile="${k}"]`, el).classList.toggle("on", n > 0);
    const pm2 = $(`[data-pm2="${k}"]`, el), spn = $(`[data-spn="${k}"]`, el);
    if (pm2) pm2.textContent = n ? `${fi(n * num(state.parking.area[k]))} m²` : "–";
    if (spn) { const m = num(state.parking.m2[k]), used = n * num(state.parking.area[k]); spn.innerHTML = m ? `${fi(n)}${m - used >= 1 ? `<div class="src">${fi(m - used)} m² left over</div>` : ""}` : "–"; }
    $(`[data-pcost="${k}"]`, el).textContent = n ? eurShort(n * num(state.parking.cost[k])) : "–";
    $(`[data-rest="${k}"]`, el).disabled = c.toPlace <= 0;
  });
  $("#pk-placed", el).textContent = `${fi(c.placed)} / ${fi(c.required)}`;
  $("#pk-m2", el).textContent = `${fi(c.plannedM2)} m²`;
  $("#pk-cost", el).textContent = eurShort(c.plannedCost);
  const scale = Math.max(c.required, c.placed, 1);
  $("#alloc", el).innerHTML = c.rows.filter(x => x.after > 0).map(x =>
    `<span class="t-${x.key}" style="width:${(x.after / scale * 100).toFixed(2)}%" title="${esc(x.label)}: ${fi(x.after)}">${fi(x.after)}</span>`).join("")
    + (c.toPlace > 0 ? `<span class="rest" style="width:${(c.toPlace / scale * 100).toFixed(2)}%">${fi(c.toPlace)} to place</span>` : "");
  $("#pk-removed", el).textContent = r.saved > 0
    ? `The ${fi(r.saved)} spaces the measures remove are valued at the ${c.removedLabel.toLowerCase()} (${eur(c.removedUnitCost)} each), the most expensive type ${c.assumedType ? "available; no type is planned yet" : "in this plan"}: ${eurShort(c.saved)} not built.`
    : "";
}

/* ---------- 5. Bicycle storage: required spaces by size category, against the storage in the design ---------- */
const GENERIC_AISLES = [3.0, 2.5, 2.0, 1.8];
function renderBikesShell() {
  const s = state.bikes;
  s.mode ||= "m2";
  const byM2 = s.mode !== "spaces";
  $("#bikes").innerHTML = `
    ${stepHead(5, "Bicycle storage", "The bicycle spaces the rules require, split by size category, against the storage in the design.")}
    <div class="seg" role="radiogroup" aria-label="Enter the design as">${[["m2", "By m² of storage"], ["spaces", "By bicycle spaces"]].map(([v, l]) =>
      `<label><input type="radio" name="bk-mode" value="${v}" ${s.mode === v ? "checked" : ""}>${l}</label>`).join("")}</div>
    <div class="bk-in">
      <label class="f">Bicycle spaces required<input type="number" id="bk-count" min="0" step="1" value="${esc(s.count)}"></label>
      ${byM2
        ? `<label class="f">Dedicated bicycle storage in the design (m²)<span class="with-btn"><input type="number" id="bk-design" min="0" step="1" value="${esc(s.design ?? "")}" placeholder="from the drawing"><button type="button" class="btn small ghost" id="bk-fit" title="Set the storage to the area the required spaces need">Fit to need</button></span></label>`
        : `<label class="f">Bicycle spaces in the design<span class="with-btn"><input type="number" id="bk-dspaces" min="0" step="1" value="${esc(s.designSpaces ?? "")}" placeholder="from the drawing"><button type="button" class="btn small ghost" id="bk-fit" title="Set the spaces to the number required">Fit to need</button></span></label>`}
      <label class="f">Aisle width<select id="bk-aisle"></select></label>
      <label class="f" id="bk-aisle-own"${s.aisleOwn ? "" : " hidden"}>Own aisle width (m)<input type="number" id="bk-aisle-v" min="1" max="5" step="0.1" value="${esc(s.aisle)}"></label>
    </div>
    <label class="check"><input type="checkbox" id="bk-tier" ${s.twoTier ? "checked" : ""}> Two-tier racks for the regular spaces (needs a free height of 2.9 m)</label>
    <p class="hint" id="bk-base"></p>
    <div class="need" id="bk-need"></div>
    <div class="tbl-wrap"><table><thead><tr><th>Category</th><th class="n">Share</th><th class="n">Spaces</th><th class="n">Minimum size</th><th class="n">m² per space</th><th class="n">Area</th></tr></thead>
      <tbody id="bk-rows"></tbody></table></div>
    ${more(`<span id="bk-note"></span>
      <span><b>How the area is estimated.</b> Each space takes its minimum width × (its length + half the aisle), with rows on both sides of the aisle. Two-tier racks halve the floor area of the regular spaces. Walls, columns, doors, ramps and charging points come on top, so treat the estimate as the minimum and the design area as the check.</span>
      <span><b>Fit to need</b> fills in the minimum the required spaces take; the drawn storage still has to fit the routing and the quality rules.</span>
      <span>The shared cargo bikes from the measures get bays of 1.0 × 2.7 m.</span>`, "Rules and method")}`;
  const el = $("#bikes");
  $$("input[name=bk-mode]", el).forEach(i => i.addEventListener("change", e => { s.mode = e.target.value; renderBikesShell(); update(); }));
  $("#bk-count", el).addEventListener("input", e => { s.count = e.target.value; update(); });
  const d = $("#bk-design", el), ds = $("#bk-dspaces", el);
  if (d) d.addEventListener("input", e => { s.design = e.target.value; update(); });
  if (ds) ds.addEventListener("input", e => { s.designSpaces = e.target.value; update(); });
  $("#bk-fit", el).addEventListener("click", () => {
    if (!lastBikes) return;
    if (byM2) { s.design = String(Math.ceil(lastBikes.need)); d.value = s.design; }
    else { s.designSpaces = String(lastBikes.total); ds.value = s.designSpaces; }
    update();
  });
  $("#bk-aisle", el).addEventListener("change", e => {
    const own = e.target.value === "own";
    s.aisleOwn = own;
    $("#bk-aisle-own", el).hidden = !own;
    if (!own) { s.aisle = e.target.value; update(); } else $("#bk-aisle-v", el).focus();
  });
  $("#bk-aisle-v", el).addEventListener("input", e => { s.aisle = e.target.value; update(); });
  $("#bk-tier", el).addEventListener("change", e => { s.twoTier = e.target.checked; update(); });
}

let lastBikes = null;
function updateBikes(bk) {
  lastBikes = bk;
  const el = $("#bikes"), s = state.bikes;
  $("#bk-count", el).placeholder = fi(bk.base);
  const ruled = !!R.bikeAisle, aisles = R.bikeAisle || GENERIC_AISLES;
  const isStd = aisles.some(a => Math.abs(bk.aisle - a) < 1e-9);
  const ownOpen = !!s.aisleOwn || !isStd;
  $("#bk-aisle", el).innerHTML = aisles.map((a, i) => `<option value="${a}" ${isStd && !ownOpen && Math.abs(bk.aisle - a) < 1e-9 ? "selected" : ""}>${a.toFixed(1)} m${ruled ? (i ? " (with the municipality's consent)" : " (the rule)") : ""}</option>`).join("")
    + `<option value="own" ${!isStd || ownOpen ? "selected" : ""}>Other width…</option>`;
  $("#bk-aisle-own", el).hidden = !ownOpen;
  $("#bk-base", el).innerHTML = (bk.normBased
    ? `From the norm: ${fi(bk.base)} spaces (Tabel 6${lastResult.extraBikes ? `, plus ${fi(lastResult.extraBikes)} extra for the bicycle discount` : ""}). Leave the field empty to use it.`
    : `${esc(R.municipality)} has no bicycle norm in these rules: ${fi(bk.base)} assumed (2 per home). Enter the real number.`)
    + (ruled ? ` Aisle width: ${esc(R.municipality)}'s rule (${art(R.bikeAisleArt || 22)}).` : ` ${esc(R.municipality)} sets no aisle width in these rules: pick the width of the rack system.`);
  const short = bk.bySpaces ? bk.total - bk.designSpaces : bk.need - bk.design;
  const status = !bk.count ? chip("mute", "No bicycles required yet")
    : bk.ok == null ? chip("warn", bk.bySpaces ? "Enter the spaces from the design" : "Enter the area from the design")
    : bk.ok ? chip("ok", bk.bySpaces ? `Enough: ${fi(Math.max(0, -short))} spaces to spare` : `Enough: ${fi(Math.max(0, -short))} m² to spare`)
    : chip("no", bk.bySpaces ? `${fi(short)} spaces short` : `${fi(short)} m² short`);
  $("#bk-need", el).innerHTML = `<div><span class="k">${bk.bySpaces ? "Spaces needed" : "Storage needed (estimate)"}</span><span class="v">${bk.bySpaces ? `${fi(bk.total)} spaces` : `${fi(bk.need)} m²`}</span>
    <span class="s">${fi(bk.count)} bicycle spaces${bk.cargo ? ` + ${fi(bk.cargo)} shared cargo bikes` : ""} · aisle ${bk.aisle.toFixed(1)} m${bk.twoTier ? " · two-tier regular racks" : ""}${bk.bySpaces ? ` · about ${fi(bk.need)} m² of storage` : ""}${!bk.bySpaces && bk.design ? ` · in the design: ${fi(bk.design)} m²` : ""}${bk.bySpaces && bk.designSpaces ? ` · in the design: ${fi(bk.designSpaces)} spaces` : ""}${lastResult.nHomes ? ` · ${f1(bk.need / lastResult.nHomes)} m² per home` : ""}</span></div>
    <div>${status}</div>`;
  $("#bk-rows", el).innerHTML = bk.rows.map(x => `<tr><td>${esc(x.label)}</td><td class="n">${Math.round(x.share * 100)}%</td><td class="n">${fi(x.n)}</td>
      <td class="n">${x.w.toFixed(1)} × ${x.l.toFixed(1)} m</td><td class="n">${x.m2.toFixed(2)}</td><td class="n">${fi(x.area)} m²</td></tr>`).join("")
    + (bk.cargo ? `<tr><td>Shared cargo bikes (from the measures)</td><td></td><td class="n">${fi(bk.cargo)}</td><td class="n">1.0 × 2.7 m</td><td class="n">${bk.cargoEach.toFixed(2)}</td><td class="n">${fi(bk.cargoArea)} m²</td></tr>` : "")
    + `<tr class="total"><td>Total</td><td></td><td class="n">${fi(bk.count + bk.cargo)}</td><td></td><td></td><td class="n">${fi(bk.need)} m²</td></tr>`;
  $("#bk-note", el).textContent = R.bikeRuleNote || "";
}

/* ---------- Outcome ---------- */
// Each check links to the article it rests on (null = the policy as a whole).
function checks(r) {
  const loc = state.loc, p = state.project, out = [];
  if (loc.gemeentecode && loc.gemeentecode !== R.gemeentecode) out.push(["no", `No rules for ${loc.gemeente} yet; the numbers use ${R.municipality}'s rules for illustration only.`, null]);
  if (!loc.zoneConfirmed) out.push(["warn", `${R.zones[r.zone].short} is not confirmed. Check it on the area map.`, R.zoneMap]);
  if (r.excluded) out.push(["no", r.excluded, null]);
  if (p.sizeUnit === "bvo") out.push(["warn", `Home sizes converted from bvo with factor ${num(p.bvoFactor) || 0.8}. Check the size classes against the architect's gbo.`, null]);
  r.homes.filter(h => h.note).forEach(h => out.push(["warn", h.note, null]));
  r.uses.filter(u => u.missing).forEach(u => out.push(["no", `One use is not in the ${R.municipality} rules; pick another use in step 2.`, null]));
  r.uses.filter(u => u.notAllowed).forEach(u => out.push(["no", `${u.def.label} has no norm in ${R.zones[r.zone].short}; it is not foreseen there.`, null]));
  if (r.hasNon && !state.measures.openToAll) out.push(["warn", "One shared garage needs spaces open to all users.", R.garage.art]);
  out.push(...R.checks(r, r.ctx));
  const cars = loc.cbs && loc.cbs.perHousehold;
  if (cars != null && r.normPerHome) out.push([cars < r.normPerHome ? "ok" : "warn", `Residents nearby own ${f1(cars)} cars per household; the norm here is ${f1(r.normPerHome)} per home.`, null]);
  return out;
}

// Waterfall in columns: the baseline, each measure taking spaces off, and the new required spaces.
function waterfall(r) {
  const credit = r.streetCredit + r.onSite, rows = [];
  let cur = r.raw.baseline;
  if (credit) {
    rows.push({ label: "Norm before netting", from: 0, to: cur, kind: "total", n: fi(R.round(cur)) });
    const to = Math.max(0, cur - credit); rows.push({ label: "What is there now", from: to, to: cur, kind: "cut", n: "−" + f1(cur - to) }); cur = to;
  }
  rows.push({ label: "Baseline required spaces", from: 0, to: cur, kind: "total", n: fi(r.build.baseline) });
  const cut = (label, v) => { if (v <= 1e-6) return; const to = Math.max(0, cur - v); rows.push({ label, from: to, to: cur, kind: "cut", n: "−" + f1(cur - to) }); cur = to; };
  const add = (label, v) => { if (v <= 1e-6) return; rows.push({ label, from: cur, to: cur + v, kind: "add", n: "+" + f1(v) }); cur += v; };
  cut("Location bonus", (r.grossRes + r.grossVisit + r.grossNon) * r.transit / 100);
  r.measuresOut.forEach(x => cut(x.m.label, x.replaced));
  add("Spaces for shared cars", r.measuresOut.reduce((a, x) => a + x.added, 0));
  if (r.chosenKey === "mixed") { const d = r.raw.separate - r.raw.mixed; if (d >= 0) cut("One shared garage", d); else add("Shared garage, cap floor", -d); }
  const final = r.build[r.chosenKey];
  if (Math.abs(final - cur) >= 0.05) rows.push({ label: "Rounding", from: Math.min(cur, final), to: Math.max(cur, final), kind: final > cur ? "add" : "cut", n: (final > cur ? "+" : "−") + f1(Math.abs(final - cur)) });
  rows.push({ label: "New required spaces", from: 0, to: final, kind: "final", n: fi(final) });
  const max = Math.max(...rows.map(x => x.to), 1), pc = v => (v / max * 100).toFixed(2) + "%";
  const removed = r.build.baseline - final;
  return `<p class="wf-sum"><b>${fi(r.build.baseline)}</b> baseline ${removed >= 0 ? "−" : "+"} <b>${fi(Math.abs(removed))}</b> by location and measures = <b class="accent">${fi(final)}</b> new required spaces</p>
    <div class="wfv" role="img" aria-label="From ${fi(r.build.baseline)} baseline required spaces to ${fi(final)} new required spaces">${rows.map((x, i) => {
      const next = rows[i + 1], link = next && x.kind !== "final" ? (x.kind === "add" ? x.to : x.kind === "cut" ? x.from : x.to) : null;
      return `<div class="wfc ${x.kind}"><div class="wft">
        ${link != null ? `<span class="wfl" style="bottom:${pc(link)}"></span>` : ""}
        <span class="wfb" style="bottom:${pc(x.from)};height:${pc(Math.max(x.to - x.from, max * 0.004))}"></span>
        <b class="wfn" style="bottom:${pc(x.to)}">${x.n}</b></div>
        <div class="wfx">${esc(x.label)}</div></div>`; }).join("")}</div>`;
}
function renderOutcome(r, co) {
  const loc = state.loc;
  const maxBar = Math.max(r.raw.separate, ...r.slots.map(s => s.total), 1), w = x => (x / maxBar * 100).toFixed(2) + "%";
  const officeIdx = r.uses.map((u, i) => u.def && u.def.office ? i : -1).filter(i => i >= 0);
  const artLabel = n => n == null ? "Policy" : R.artLabel(n);
  const pct = (a, t) => (a / t * 100 || 0).toFixed(2) + "%";
  $("#outcome").innerHTML = `
    ${stepHead("", "Result", "What the measures did, what the client saves, and what to check.")}
    ${loc.gemeentecode && loc.gemeentecode !== R.gemeentecode ? `<div class="banner">${esc(loc.gemeente)} has no rules in the scan yet. The numbers use ${esc(R.municipality)}'s rules for illustration only.</div>` : ""}
    <div class="out-grid">
      <div>
        <h3>How the measures remove spaces</h3>
        ${waterfall(r)}
        <div class="legend"><span><i style="background:var(--sand)"></i>Baseline</span><span><i style="background:var(--coral)"></i>Removed by a measure</span><span><i style="background:var(--leaf)"></i>Added back</span><span><i style="background:var(--accent)"></i>New required</span></div>
        ${more(`Start from the baseline required spaces (the full norm of the ${link(null, esc(R.policy))}). Each applied measure removes spaces. Shared cars still need spaces of their own, so those are added back. With one shared garage, the busiest moment of the day sets the size. The total is ${esc(R.roundNote)}.`)}
        ${r.hasNon ? `<h3>Spaces in use through the day</h3>
          <div class="bars">${r.slots.map(s => { const off = officeIdx.reduce((a, i) => a + s.parts[i], 0), oth = s.non - off, rv = s.res + s.visit;
            return `<div class="bar ${s === r.peak ? "peak" : ""}"><span class="lab">${esc(R.slots[s.i])}</span>
              <div class="track"><div class="fill" style="width:${w(s.total)}">
                <span class="f-res" style="width:${pct(rv, s.total)}"></span><span class="f-sh" style="width:${pct(s.sh, s.total)}"></span><span class="f-off" style="width:${pct(off, s.total)}"></span><span class="f-oth" style="width:${pct(oth, s.total)}"></span>
              </div><span class="ref" style="left:${w(r.raw.separate)}"></span></div><span class="n">${f1(s.total)}</span></div>`; }).join("")}</div>
          <div class="legend"><span><i class="f-res"></i>Residents${R.visitorsPresence ? " and visitors" : ""}</span><span><i class="f-sh"></i>Shared cars</span><span><i class="f-off"></i>Office</span><span><i class="f-oth"></i>Other uses</span></div>
          ${more(`${r.mixedOk ? `One garage open to all needs ${fi(r.required.mixed)} spaces, set by the ${esc(R.slots[r.peak.i].toLowerCase())} (underlined).` : "Shown for information: the shared garage is off, so each use keeps its own spaces."} The dashed line is separate parking per use (${f1(r.raw.separate)} spaces). Presence per moment from the rules (${art(R.garage.art)}).`)}` : ""}
      </div>
      <div>
        <h3>What the client saves</h3>
        <div class="kv">
          <div><span class="k">Spaces removed</span><span class="v">${fi(r.saved)}</span><span class="s">of ${fi(r.build.baseline)} baseline</span></div>
          <div><span class="k">m² removed</span><span class="v">${fi(r.cost.m2Removed)}</span><span class="s">${fi(r.cost.floorFreed)} garage floor · ${fi(r.cost.plotFreed)} plot</span></div>
          <div><span class="k">Cost saved</span><span class="v">${eurShort(r.cost.saved)}</span><span class="s">${eurShort(r.cost.before)} → ${eurShort(r.cost.after)}</span></div>
          <div><span class="k">CO₂ avoided</span><span class="v">${f1(co.kg / 1000)} t</span><span class="s">embodied, in construction</span></div>
        </div>
        ${more(`<div class="tbl-wrap"><table>
          <thead><tr><th>Parking type</th><th class="n">Baseline</th><th class="n">Planned</th><th class="n">€ per space</th><th class="n">Saved</th></tr></thead>
          <tbody>${r.cost.rows.map(x => `<tr><td>${esc(x.label)}</td><td class="n">${fi(x.before)}</td><td class="n">${fi(x.after)}</td><td class="n">${eur(x.unitCost)}</td><td class="n">${eur((x.before - x.after) * x.unitCost)}</td></tr>`).join("")}
          <tr class="total"><td>Total</td><td class="n">${fi(r.cost.rows.reduce((a, x) => a + x.before, 0))}</td><td class="n">${fi(r.cost.placed)}</td><td></td><td class="n">${eur(r.cost.saved)}</td></tr></tbody></table></div>
          <span>m² removed uses the m² per space of each type (step 4).</span>`)}
        ${more(`<span><b>Embodied carbon.</b> ${fi(r.cost.m2Removed)} m² of parking not built × kg CO₂e per m² of each type (step 4): about ${fi(co.kg)} kg CO₂e. Defaults from ${ext(UBC_URL, "UBC (2022)")} and ${ext(SLO_URL, "Ljubljana")}; replace them with the project's LCA.</span>
          <span><b>MPG, indicative.</b> Spread over ${fi(co.bvo)} m² bvo and ${MPG.years} years at a shadow price of
            <input type="number" id="co-price" min="0" step="0.01" value="${esc(state.carbon.shadowPrice)}" style="width:80px" aria-label="Shadow price per kg CO₂e"> € per kg CO₂e,
            the climate share of the MPG improves by about <b>${co.mpg.toFixed(3)} €/m² bvo per year</b> (limit for homes: ${MPG.limitHomes}). This covers only the climate category; the full MPG needs the MPG calculation.</span>
          ${co.carsNotOwned ? `<span><b>Car use.</b> Shared-car users emit 175 to 265 kg less CO₂ per person per year (${ext(PBL_URL, "PBL")}). With one regular user per replaced car space, about ${fi(co.userKg[0])} to ${fi(co.userKg[1])} kg a year here: an order of magnitude, not a promise.</span>` : ""}`, "How is CO₂ estimated?")}
        <h3>Mobility package</h3>
        <div class="kv">
          <div><span class="k">Shared cars</span><span class="v">${r.sharedCars}</span><span class="s">at least ${R.contractYears} years</span></div>
          ${r.cargoBikes ? `<div><span class="k">Shared cargo bikes</span><span class="v">${r.cargoBikes}</span><span class="s">1 × 2 m spaces with charging</span></div>` : ""}
          ${R.bikeNorm ? `<div><span class="k">Bicycle spaces</span><span class="v">${fi(r.bikeBase + r.extraBikes)}</span><span class="s">${fi(r.bikeBase)} norm + ${r.extraBikes} extra</span></div>`
            : `<div><span class="k">Bicycle spaces</span><span class="v">${fi(lastBikes.count)}</span><span class="s">see step 5</span></div>`}
          <div><span class="k">EV charging points</span><span class="v">${r.ev.cp}</span><span class="s">${r.ev.pre} pre-cabled · ${r.ev.duct} ducts</span></div>
        </div>
        ${more(`EV charging follows the Bbl (since 29 May 2026) on the spaces built, split by use, and is indicative (${ext(N.ev.url, "RVO")}). Bicycle norms for the other uses are not in this pilot.`)}
        <h3>Check before advising</h3>
        ${(() => { const list = checks(r), open = list.filter(([k, t]) => k !== "ok" && !state.checked[t]).length;
          return `<p class="hint">${open ? `${open} to check. Tick each one off once you have checked it.` : "Everything checked."}</p>
        <ul class="checks">${list.map(([k, t, n]) => { const done = k !== "ok" && !!state.checked[t];
          return `<li class="${done ? "done" : ""}"><span class="row">${done ? chip("ok", "Checked") : chip(k, k === "ok" ? "OK" : k === "no" ? "Issue" : "Check")}<span>${esc(t)}</span>
            <a class="art" href="${n == null ? R.url : R.article(n)}" target="_blank" rel="noopener">${esc(artLabel(n))} ↗</a>
            ${k !== "ok" ? `<button type="button" class="btn small ${done ? "ghost" : ""}" data-check="${esc(t)}" aria-pressed="${done}">${done ? "Undo" : "Mark checked"}</button>` : ""}</span></li>`; }).join("")}</ul>`; })()}
      </div>
    </div>`;
  const cp = $("#co-price");
  if (cp) cp.addEventListener("change", e => { state.carbon.shadowPrice = num(e.target.value); update(); });
  $$("[data-check]", $("#outcome")).forEach(b => b.addEventListener("click", () => {
    const t = b.dataset.check; if (state.checked[t]) delete state.checked[t]; else state.checked[t] = true; update();
  }));
}

function renderScore(r) {
  const credit = r.streetCredit + r.onSite;
  $("#score").innerHTML = `
    <div class="tile base"><span class="k">Baseline required spaces</span><span class="v">${fi(r.build.baseline)}</span><span class="s">${credit ? "Full norm, after netting" : "Full norm, no measures"}</span></div>
    <div class="tile removed"><span class="k">Spaces removed</span><span class="v">−${fi(r.saved)}</span><span class="s">${fi(r.cost.m2Removed)} m² removed</span></div>
    <div class="tile required"><span class="k">Required spaces</span><span class="v">${fi(r.build[r.chosenKey])}</span><span class="s">${r.chosenKey === "mixed" ? "In one shared garage" : "With measures"}</span></div>
    <div class="tile money"><span class="k">Cost saved</span><span class="v">${eurShort(r.cost.saved)}</span><span class="s">at your cost per space</span></div>`;
}

/* ---------- Rule card and method tabs ---------- */
const shortSlot = s => s.replace("Weekday ", "Wd ").replace("Saturday ", "Sat ").replace("Sunday ", "Sun ").replace("Shopping evening", "Shop eve");
const table = (head, rows, numFrom = 1) => `<div class="tbl-wrap"><table><thead><tr>${head.map((h, i) => `<th${i >= numFrom ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i >= numFrom ? ' class="n"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

function renderRules() {
  const z = Object.keys(R.zones), ht = R.homeTable(), bt = R.bonusTable();
  const nonRows = Object.values(R.nonRes).map(v => [v.label, v.per === 100 ? "100 m² bvo" : v.unit, ...z.map(x => v.car[x] ?? "–"), ...v.presence]);
  nonRows.push(["Residents", "", ...z.map(() => ""), ...R.residentsPresence]);
  if (R.visitorsPresence) nonRows.push(["Visitors of homes", "", ...z.map(() => ""), ...R.visitorsPresence]);
  $("#rules").innerHTML = `
    <div class="board"><h2>${esc(R.municipality)}: municipal rules</h2>
      <p class="hint">Everything specific to ${esc(R.municipality)} lives in this card; the calculator is the same for every municipality. Source: ${link(null, esc(R.policy))}, in force since ${esc(R.inForce)}, checked ${esc(R.checked)}. Other cards: ${CARDS.filter(c => c !== R).map(c => esc(c.municipality)).join(", ") || "none"}; the card follows the address.</p></div>
    <div class="board"><h3>Car spaces per home</h3>${table(ht.head, ht.rows)}${ht.note ? more(esc(ht.note)) : ""}</div>
    <div class="board"><h3>Other uses (car spaces per unit) and presence through the day (%)</h3>
      ${table(["Use", "Unit", ...z.map(x => R.zones[x].short), ...R.slots.map(shortSlot)], nonRows, 2)}</div>
    <div class="board"><h3>${esc(bt.title)}</h3>${table(bt.head, bt.rows)}${more(esc(R.bonusDetails))}</div>
    <div class="board"><h3>Mobility measures</h3>
      ${table(["Measure", "Max % off residents' demand", "One unit replaces", "Commitment"], Object.values(R.measures).map(m => [m.label, `${m.cap({ paid: true, flags: {} })}% (${m.cap({ paid: false, flags: {} })}% outside a ${R.regulatedLabel})`, m.ratio ? `${m.ratio} car spaces` : "–", m.commit]), 9)}
      ${more(`Combined cap on the residents' demand: ${R.combinedCap}%. Contract term: at least ${R.contractYears} years. Totals ${esc(R.roundNote)}.`)}</div>
    <div class="board"><h3>The rules as data</h3>${more(`<pre class="json">${esc(JSON.stringify(R, (k, v) => typeof v === "function" ? "[function]" : v, 2))}</pre>`, "Show the JSON")}</div>`;
}

function renderMethod() {
  $("#method").innerHTML = `
    <div class="board"><h2>Where each value comes from</h2><div class="tbl-wrap"><table>
      <thead><tr><th>Value</th><th>Source</th><th>How</th></tr></thead><tbody>
      <tr><td>Address, municipality, neighbourhood</td><td>${ext("https://api.pdok.nl/bzk/locatieserver/search/v3_1/ui/", "PDOK Locatieserver")} (BAG)</td><td>Search or nearest address to the map click; the municipality picks the rules</td></tr>
      <tr><td>Cadastral parcels</td><td>${ext("https://www.pdok.nl/introductie/-/article/kadastrale-kaart", "Kadaster BRK, Kadastrale Kaart")} via PDOK</td><td>Plot outline from the parcels you pick, joined into one shape; the plot size is the official parcel size (kadastrale grootte)</td></tr>
      <tr><td>Train, metro, tram and bus stops; amenities</td><td>OpenStreetMap via ${ext("https://openfreemap.org/", "OpenFreeMap")} vector tiles</td><td>Points of interest near the plot, straight-line distance or inside the reach areas</td></tr>
      <tr><td>Paid or permit parking, garages</td><td>${ext("https://opendata.rdw.nl/", "RDW Open Data Parkeren")}</td><td>Point inside an active paid or permit area of the municipality</td></tr>
      <tr><td>Cars per household</td><td>${ext("https://www.pdok.nl/", "CBS Kerncijfers wijken en buurten 2024")} via PDOK</td><td>Neighbourhood (buurt) of the address</td></tr>
      <tr><td>Parking area, policy areas</td><td>${link(R.zoneMap, `${esc(R.municipality)} area map (${R.artLabel(R.zoneMap)})`)}</td><td>${R.zoneData ? "Read from the zone layer; the Centrum subarea traced from the policy map (about 50 m). You confirm it near a border." : "You confirm it: no open data exists for the borders"}</td></tr>
      <tr><td>Norms, reductions, presence</td><td>${link(null, esc(R.policy))}</td><td>Municipal rules</td></tr>
      <tr><td>Walking and cycling reach</td><td>Valhalla route planner (FOSSGIS), OpenStreetMap</td><td>Isochrones at 5 and 15 km/h, editable</td></tr>
      <tr><td>EV charging</td><td>${ext(N.ev.url, "RVO")} (Bbl)</td><td>On the spaces built</td></tr>
      <tr><td>Cost per space</td><td>Project estimate, own benchmarks from past projects, ${ext(WIJCHEN_URL, "Wijchen 2024")}</td><td>Defaults are placeholders</td></tr>
      <tr><td>Embodied CO₂ per m² of parking</td><td>${ext(UBC_URL, "UBC 2022")}, ${ext(SLO_URL, "Ljubljana")}</td><td>Defaults per parking type, editable</td></tr>
      <tr><td>CO₂ of shared-car users</td><td>${ext(PBL_URL, "PBL")}</td><td>175 to 265 kg per user per year</td></tr>
      <tr><td>TOD scorecard</td><td>${ext("https://itdp.org/publication/tod-standard/", "ITDP TOD Standard (2017)")}, scoring tables for a development; Dimas (2025)</td><td>All 25 metrics and 100 points. Scored by the scan: transit requirement, local services, parks, affordable homes, mix of uses, density, cycle parking, parking area, transit options. You enter the metrics that need the drawing (walkways, frontage, blocks, roads). Distances are straight lines; ITDP measures walking routes. The density baseline falls back to UN-Habitat (2014) until you enter a local best-practice project.</td></tr>
      <tr><td>Site plan import</td><td>Your DXF or GeoJSON; RD New to WGS84 with the approximation formulas of Schreutelkamp and Strang van Hees (about 0.25 m)</td><td>Plot outline, areas per layer and the ITDP metrics 1.B.1, 1.B.2, 3.A.1 and 8.A.3. Local drawings are placed with two matched points (scale, rotation, shift). Hatches, text and curves are not read.</td></tr>
      <tr><td>Node-place position</td><td>Bertolini (1999)</td><td>Simplified app index from stops, reach, daily needs and density</td></tr>
      <tr><td>Density benchmark, urbanity, household size</td><td>UN-Habitat (2014): 150 residents per ha; CBS 2024</td><td>Residents per ha of plot; CBS class of the neighbourhood</td></tr>
      <tr><td>Parks and green cover</td><td>OpenStreetMap via OpenFreeMap; 3-30-300 rule (Konijnendijk 2022)</td><td>Parks of 0.5 ha or more, distance from the plot; green share in 300 m</td></tr>
      <tr><td>Funding and tax schemes</td><td>RVO (MIA\\Vamil, EIA, groenprojecten, Woningbouwimpuls), Rotterdam and Den Haag regulations</td><td>Matched to the advised measures; checked ${FUNDING_CHECKED}</td></tr>
      </tbody></table></div></div>
    <div class="board"><h2>The calculation</h2><ol class="plain">
      <li>Baseline required spaces: homes × norm per home (by size, category and area), plus visitors where the rules have a visitor norm, plus other uses × norm per unit. Small projects are exempt where the rules say so.</li>
      <li>Location bonus: by the municipal rule (distance to one stop in Rotterdam, station areas in Den Haag), applied to all uses.</li>
      <li>Measures lower the residents' car requirement by their percentage, within each measure's cap and the combined cap. Units = spaces replaced ÷ the measure's ratio, rounded up; shared cars get spaces of their own back.</li>
      <li>One shared garage: the highest total over the moments of the day in the rules, only with spaces open to all users.</li>
      <li>Netting: the last legal use at the new busiest moment, plus existing spaces that stay, are subtracted. Then the total is rounded by the municipal rule.</li>
      <li>Cost, m² and CO₂: the spaces are split over the parking types; removed spaces come off the most expensive type first, or evenly.</li>
    </ol></div>
    <div class="board"><h2>Not in this pilot</h2><ul class="plain">
      <li>Area maps as data (ask the municipalities for the maps as GIS); rules for more municipalities.</li>
      <li>Service frequency per stop (GTFS); deviations and hardship rules beyond a note.</li>
      <li>Bicycle norms for non-residential uses; a full MPG or LCA calculation.</li>
    </ul></div>`;
}

/* ---------- Reach tab: walking and cycling areas ---------- */
const reachState = { minutes: 15, walk: geo.SPEEDS.pedestrian.walking_speed, bike: geo.SPEEDS.bicycle.cycling_speed, key: null, res: null };
let reachMap, reachLayer;

function renderReachShell() {
  const rs = reachState;
  $("#reach").innerHTML = `<div class="board">
    ${stepHead("⏱", "Reach in minutes", "How far residents get on foot and by bike, along real streets and paths.")}
    <div class="inline">
      <div class="seg" role="radiogroup" aria-label="Minutes">${[5, 10, 15, 20].map(m => `<label><input type="radio" name="rmin" value="${m}" ${m === rs.minutes ? "checked" : ""}>${m} min</label>`).join("")}</div>
      <label class="inline" style="font-weight:700;font-size:13.5px">Walking km/h<input type="number" id="r-walk" min="2" max="8" step="0.5" value="${rs.walk}" style="width:76px"></label>
      <label class="inline" style="font-weight:700;font-size:13.5px">Cycling km/h<input type="number" id="r-bike" min="8" max="30" step="1" value="${rs.bike}" style="width:76px"></label>
      <button type="button" class="btn small" id="r-go">Recalculate</button>
      <button type="button" class="btn small ghost" id="r-dl" disabled>Download GeoJSON</button>
      <span class="soft" id="r-status" aria-live="polite"></span>
    </div>
    <div class="loc-grid">
      <div><div id="reach-map" role="img" aria-label="Map of the walking and cycling areas"></div>
        <div class="legend"><span><i style="background:#1e40af;opacity:.7"></i>Walking</span><span><i style="background:#2563eb;opacity:.3"></i>Cycling</span>
          <span><i style="background:#f59e0b"></i>Plot</span><span><i style="background:${KIND_COLOR.train}"></i>Train</span><span><i style="background:${KIND_COLOR.metro}"></i>Metro</span><span><i style="background:${KIND_COLOR.tram}"></i>Tram</span></div></div>
      <div id="reach-facts"><p class="hint">Pick a location in the scan, then open this tab.</p></div>
    </div>
    ${more(`<span>Areas follow the street and path network of OpenStreetMap, computed by the Valhalla route planner on the public FOSSGIS server (fair use, no key). Speeds are assumptions you can change: 5 km/h walking, 15 km/h cycling.</span>
      <span>With a drawn plot, the area is computed from its centre and up to six corners and merged. With one point, from that point.</span>
      <span>This is network reach, not the straight-line distances of the parking policy. Use it to show the client and the municipality what residents reach without a car. Download the GeoJSON to open it in QGIS.</span>`)}
  </div>`;
  const el = $("#reach");
  $$("input[name=rmin]", el).forEach(i => i.addEventListener("change", e => { rs.minutes = +e.target.value; computeReach(); }));
  $("#r-walk", el).addEventListener("change", e => { rs.walk = num(e.target.value) || 5; computeReach(); });
  $("#r-bike", el).addEventListener("change", e => { rs.bike = num(e.target.value) || 15; computeReach(); });
  $("#r-go", el).addEventListener("click", () => computeReach(true));
  $("#r-dl", el).addEventListener("click", downloadReach);
}

const reachKey = () => JSON.stringify([state.loc.lat, state.loc.lon, state.loc.plot, reachState.minutes, reachState.walk, reachState.bike]);

function openReach() {
  if (!reachMap) {
    reachMap = L.map("reach-map").setView([51.9016, 4.4974], 13);
    L.tileLayer("https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: 'Kaart © <a href="https://www.pdok.nl/">PDOK</a> · Routes © OpenStreetMap, Valhalla (FOSSGIS)'
    }).addTo(reachMap);
    reachLayer = L.layerGroup().addTo(reachMap);
  }
  setTimeout(() => { reachMap.invalidateSize(); if (reachKey() === reachState.key && reachState.res) paintReachMap(); }, 0);
  if (reachKey() !== reachState.key) computeReach();
}

async function computeReach(force) {
  const loc = state.loc, rs = reachState, status = $("#r-status");
  if (loc.lat == null) { status.textContent = "Pick a location in the scan first."; return; }
  const key = reachKey();
  if (!force && key === rs.key && rs.res) return;
  rs.key = key;
  status.innerHTML = `<span class="spin" aria-hidden="true"></span> Computing walking and cycling areas…`;
  const centre = { lat: loc.lat, lon: loc.lon };
  const origins = geo.reachOrigins(centre, loc.plot);
  try {
    const walk = await geo.reach(origins, "pedestrian", rs.minutes, rs.walk);
    const bike = await geo.reach(origins, "bicycle", rs.minutes, rs.bike);
    if (key !== rs.key) return;
    const g = bike.shape.geometry, pts = g.type === "Polygon" ? g.coordinates.flat() : g.coordinates.flat(2);
    const radius = Math.min(6000, Math.max(...pts.map(([lon, lat]) => geo.metres(centre, { lat, lon }))));
    const stops = (await geo.stopsNear(centre, radius)).map(s => ({ ...s, walk: walk.has(s), bike: bike.has(s) })).filter(s => s.bike || s.walk);
    if (key !== rs.key) return;
    // Amenities are a bonus: if the tiles fail, the reach still shows.
    status.innerHTML = `<span class="spin" aria-hidden="true"></span> Counting shops, schools and other amenities…`;
    const pois = await geo.amenitiesNear(centre, radius).then(list => list.map(p => ({ ...p, walk: walk.has(p), bike: bike.has(p) }))).catch(() => null);
    if (key !== rs.key) return;
    const amenities = pois && Object.entries(geo.AMENITIES).map(([k, a]) => ({ key: k, label: a.label,
      walk: pois.filter(p => p.kind === k && p.walk).length, bike: pois.filter(p => p.kind === k && p.bike).length }));
    rs.res = { walk, bike, stops, minutes: rs.minutes, amenities };
    state.reach = { minutes: rs.minutes, walkKm2: walk.area / 1e6, bikeKm2: bike.area / 1e6,
      walkRail: stops.filter(s => s.walk && s.kind !== "bus").length, bikeTrain: [...new Set(stops.filter(s => s.bike && s.kind === "train").map(s => s.name))],
      amenities, amenityScore: amenities ? amenities.filter(a => a.walk).length : null, amenityGroups: amenities ? amenities.length : 0,
      near: pois && Object.fromEntries(Object.keys(geo.AMENITIES).map(k => { const d = pois.filter(p => p.kind === k).map(p => p.d); return [k, d.length ? Math.min(...d) : null]; })) };
    status.textContent = "";
    paintReach(); update();
  } catch {
    if (key !== rs.key) return;
    rs.key = null;
    status.textContent = "The route planner is not reachable right now (FOSSGIS Valhalla). Try Recalculate in a minute.";
  }
}

function paintReach() {
  const { walk, bike, stops, minutes, amenities } = reachState.res, loc = state.loc;
  if (reachMap) paintReachMap();
  renderReachFacts(walk, bike, stops, minutes, amenities);
}

function paintReachMap() {
  const { walk, bike, stops } = reachState.res, loc = state.loc;
  reachLayer.clearLayers();
  const b = L.geoJSON(bike.shape, { style: { color: "#2563eb", weight: 2, fillColor: "#2563eb", fillOpacity: 0.16 } }).addTo(reachLayer);
  L.geoJSON(walk.shape, { style: { color: "#1e40af", weight: 2, fillColor: "#1e40af", fillOpacity: 0.35 } }).addTo(reachLayer);
  if (loc.plot) L.polygon(loc.plot.map(p => [p.lat, p.lon]), { color: "#0f172a", weight: 3, fillColor: "#f59e0b", fillOpacity: 0.9 }).addTo(reachLayer);
  else L.circleMarker([loc.lat, loc.lon], { radius: 8, color: "#0f172a", weight: 3, fillColor: "#f59e0b", fillOpacity: 1 }).addTo(reachLayer);
  stops.filter(s => s.kind !== "bus").forEach(s => L.circleMarker([s.lat, s.lon], { radius: 6, color: "#ffffff", weight: 2, fillColor: KIND_COLOR[s.kind], fillOpacity: 1 })
    .bindTooltip(`${esc(s.name)} · ${KIND[s.kind]} · ${s.walk ? "on foot" : "by bike"}`).addTo(reachLayer));
  reachMap.fitBounds(b.getBounds(), { padding: [16, 16] });
}

function renderReachFacts(walk, bike, stops, minutes, amenities) {
  $("#r-dl").disabled = false;

  const count = (k, m) => stops.filter(s => s.kind === k && s[m]).length;
  const names = (k, m) => [...new Set(stops.filter(s => s.kind === k && s[m]).map(s => s.name))];
  const list = (k, m) => { const n = names(k, m); return n.length ? esc(n.slice(0, 8).join(", ")) + (n.length > 8 ? ` and ${n.length - 8} more` : "") : "None"; };
  $("#reach-facts").innerHTML = `<div class="facts">
    <div class="kv">
      <div><span class="k">Walking ${minutes} min</span><span class="v">${f1(walk.area / 1e6)} km²</span><span class="s">at ${reachState.walk} km/h</span></div>
      <div><span class="k">Cycling ${minutes} min</span><span class="v">${f1(bike.area / 1e6)} km²</span><span class="s">at ${reachState.bike} km/h</span></div>
    </div>
    ${fact("Stops within reach", "", `<div class="tbl-wrap"><table><thead><tr><th>Type</th><th class="n">Walking</th><th class="n">Cycling</th></tr></thead><tbody>
      ${["train", "metro", "tram", "bus"].map(k => `<tr><td>${KIND[k]}</td><td class="n">${count(k, "walk")}</td><td class="n">${count(k, "bike")}</td></tr>`).join("")}</tbody></table></div>`,
      "Stops from OpenStreetMap (OpenFreeMap). A stop counts when it lies inside the area; stops with the same name count once per type.")}
    ${fact("Train stations by bike", "", list("train", "bike"))}
    ${fact("Metro and tram on foot", "", `${list("metro", "walk")}${names("tram", "walk").length ? `<br>${list("tram", "walk")}` : ""}`)}
    ${amenities ? fact("Daily needs within reach", chip(amenities.filter(a => a.walk).length >= 6 ? "ok" : "warn", `${amenities.filter(a => a.walk).length} of ${amenities.length} on foot`),
      `<div class="tbl-wrap"><table><thead><tr><th>Amenity</th><th class="n">Walking</th><th class="n">Cycling</th></tr></thead><tbody>
        ${amenities.map(a => `<tr><td>${esc(a.label)}</td><td class="n">${a.walk || "–"}</td><td class="n">${a.bike || "–"}</td></tr>`).join("")}</tbody></table></div>`,
      `Points of interest from OpenStreetMap (OpenFreeMap tiles at zoom 14, which leave out some small places), counted inside each area. A group counts as "on foot" with at least one place inside the walking area. Use it to argue that daily trips need no car; check the map for gaps.`)
      : fact("Daily needs within reach", chip("warn", "Not loaded"), "The amenity tiles could not be loaded. Try Recalculate.")}
  </div>`;
}

function downloadReach() {
  const { walk, bike, minutes } = reachState.res, loc = state.loc;
  const fc = { type: "FeatureCollection", features: [
    { ...walk.shape, properties: { mode: "walking", minutes, kmh: reachState.walk, area_m2: Math.round(walk.area) } },
    { ...bike.shape, properties: { mode: "cycling", minutes, kmh: reachState.bike, area_m2: Math.round(bike.area) } },
    loc.plot ? { type: "Feature", properties: { name: "plot" }, geometry: { type: "Polygon", coordinates: [[...loc.plot.map(p => [p.lon, p.lat]), [loc.plot[0].lon, loc.plot[0].lat]]] } }
      : { type: "Feature", properties: { name: "location" }, geometry: { type: "Point", coordinates: [loc.lon, loc.lat] } }
  ] };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(fc)], { type: "application/geo+json" }));
  a.download = `reach-${minutes}min.geojson`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- TOD tab: ITDP scorecard, node-place, green check, measures and funding ---------- */
const ITDP_NO = { walk: 1, cycle: 2, connect: 3, transit: 4, mix: 5, densify: 6, compact: 7, shift: 8 };
const domId = id => id.replace(/\./g, "");
const SRC_LABEL = { "open data": "Open data", project: "From this scan", drawing: "From the drawing", check: "You check it" };
const bar = (v, max) => `<span class="pbar" aria-hidden="true"><i style="width:${max ? Math.round(v / max * 100) : 0}%"></i></span>`;

function metricInput(d) {
  const t = state.tod.m, v = t[d.id] ?? "", inp = d.input;
  if (d.nl && !d.nlKeepInput) return `<span class="soft">Not measured: NL standard</span>`;
  if (!inp) return `<span class="soft">Scored by the scan</span>`;
  const none = inp.role === "override" ? "Use the scan's value" : "Not answered";
  const field = inp.kind === "sel"
    ? `<select data-tm="${d.id}"><option value="">${none}</option>${inp.options.map(([k, l]) => `<option value="${k}" ${String(v) === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`
    : `<input type="number" min="0" ${inp.kind === "pct" ? 'max="100"' : ""} step="any" data-tm="${d.id}" value="${esc(v)}" placeholder="${inp.role === "override" ? "Scan's value" : "–"}">`;
  return `<label class="f tm-f">${esc(inp.label)}${field}</label>`;
}

function renderTodShell() {
  const t = state.tod;
  const tri = (k, label) => `<div class="inline" style="font-size:13.5px"><b>${label}</b><div class="seg" role="radiogroup" aria-label="${label}">
    ${[["", "Not checked"], ["1", "Yes"], ["0", "No"]].map(([v, l]) => `<label><input type="radio" name="clim-${k}" value="${v}" ${String(t.climate[k] == null ? "" : +t.climate[k]) === v ? "checked" : ""}>${l}</label>`).join("")}</div></div>`;
  $("#tod").innerHTML = `
    <div class="score" id="tod-score" aria-live="polite"></div>
    <section class="board">
      ${stepHead("T", "TOD scan of the location and the design", "ITDP TOD Standard (2017), 100 points, set up for new development areas in the Netherlands. Five metrics are covered by Dutch standards or do not apply to new land and count as met. The scan scores what open data and this project can tell; you add what only the drawing shows (see the measuring guide).")}
      <p class="hint">${ext("tod-measuring-guide.pdf", "Measuring guide (PDF)")}: what to measure on the plot drawing for each open metric.</p>
      <div class="inline"><button type="button" class="btn small" id="tod-reach">Compute walking and cycling reach</button><span class="soft" id="tod-status" aria-live="polite"></span></div>
      <div class="tod-grid" id="tod-cards"></div>
      ${more(`<span>Two labels. <b>Location</b> is what the site brings (${LOCATION_MAX} points: stations, services, parks, urban site, transit options); the design cannot change it. <b>Location + design</b> is the full score out of 100.</span>
        <span>ITDP bands: Gold 86 to 100, Silver 71 to 85, Bronze 56 to 70. Gold also needs full points on housing preservation (5.B.2) and at least 2 points on affordable housing (5.B.1). No band without metric 4.A.1 (transit within walking distance).</span>
        <span>Open metrics count as 0 until you measure them, so the band shown is the lowest possible. The scan also says the highest band you can still reach.</span>
        <span>This is a quick scan in the spirit of the Standard, not an ITDP certification. Distances are straight lines from the plot; ITDP measures walking routes.</span>`, "How the score works")}
    </section>
    <section class="board">
      <h3>ITDP scorecard</h3>
      <p class="hint">Fill in the metrics marked <i>From the drawing</i> from the site plan (situatietekening). Values save as you type.</p>
      <div class="tbl-wrap"><table class="tm"><thead><tr><th>Metric</th><th>Your input</th><th>Result</th><th class="n">Points</th></tr></thead><tbody>
        ${PRINCIPLES.map(([key, label, max]) => `<tr class="grp"><td colspan="4">${ITDP_NO[key]}. ${esc(label)}${max ? ` <span class="soft">(${max} points)</span>` : ` <span class="soft">(requirement)</span>`}</td></tr>
          ${ITDP_METRICS.filter(d => d.p === key).map(d => `<tr>
            <td><b>${d.id} ${esc(d.name)}</b><br>${chip(d.scope === "location" ? "mute" : "ok", d.scope === "location" ? "Location" : "Design")} <span class="soft">${SRC_LABEL[d.src]}</span>${more(esc(d.how), "Scoring")}</td>
            <td>${metricInput(d)}</td><td id="tm-txt-${domId(d.id)}"></td><td class="n" id="tm-pts-${domId(d.id)}"></td></tr>`).join("")}`).join("")}
      </tbody></table></div>
    </section>
    <section class="board">
      <div class="out-grid">
        <div><h3>Node and place</h3><div id="tod-np"></div></div>
        <div><h3>Green and climate</h3><div id="tod-green"></div>
          <div class="inline">
            <label class="f" style="max-width:190px">Green roof (m²)<input type="number" min="0" step="10" id="t-roof" value="${esc(t.roofM2)}"></label>
            <label class="f" style="max-width:190px">Unpaved, planted ground (m²)<input type="number" min="0" step="10" id="t-unpaved" value="${esc(t.unpavedM2)}"></label>
          </div>
          ${tri("heat", "Heat stress here?")}${tri("flood", "Water nuisance here?")}
          ${more(`<span>Check heat and water nuisance for the plot on the ${ext("https://www.klimaateffectatlas.nl/", "Klimaateffectatlas")}, and noise and air quality on the ${ext("https://www.atlasleefomgeving.nl/", "Atlas Leefomgeving")}. The scan does not read these maps yet.</span>
            <span>Parks and green cover come from OpenStreetMap (OpenFreeMap tiles). The 3-30-300 rule (Konijnendijk 2022) asks for a park within 300 m and 30% tree canopy; OpenStreetMap does not map canopy, so all mapped green counts here.</span>`)}
        </div>
      </div>
    </section>
    <section class="board">
      <h3>Advised measures and how to fund them</h3>
      <div id="tod-measures"></div>
      ${more(`<span>Schemes change every year. Each was checked on ${FUNDING_CHECKED}; check the conditions, the budget left and who may apply before you advise. Amounts are quoted from the schemes, not promised.</span>
        <span>Municipal schemes appear for the municipality of the address only.</span>`)}
    </section>`;
  const el = $("#tod");
  $$("[data-tm]", el).forEach(i => i.addEventListener(i.tagName === "SELECT" ? "change" : "input", e => { t.m[e.target.dataset.tm] = e.target.value; update(); }));
  $("#t-roof", el).addEventListener("input", e => { t.roofM2 = e.target.value; update(); });
  $("#t-unpaved", el).addEventListener("input", e => { t.unpavedM2 = e.target.value; update(); });
  ["heat", "flood"].forEach(k => $$(`input[name=clim-${k}]`, el).forEach(i => i.addEventListener("change", e => { t.climate[k] = e.target.value === "" ? null : e.target.value === "1"; update(); })));
  $("#tod-reach", el).addEventListener("click", async () => { $("#tod-status").textContent = "Computing… this takes up to a minute."; await computeReach(); $("#tod-status").textContent = state.reach ? "" : "Pick a location first, or try again."; });
}

// Node-place chart: the five situations as coloured areas, the site without and with the project,
// and next to it every ingredient of both values, so a change in the inputs shows where it lands.
function npChart(np) {
  const S = 300, P = 34, U = S - P - 10, x = v => P + v * U, y = v => S - P - v * U;
  const poly = (pts, cls) => `<path class="${cls}" d="${pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join("")}z"/>`;
  const label = (a, b, t, rot) => `<text x="${x(a)}" y="${y(b)}" text-anchor="middle" class="np-lab"${rot ? ` transform="rotate(-45 ${x(a)} ${y(b)})"` : ""}>${t}</text>`;
  const moved = np.placeBefore != null && Math.abs(np.place - np.placeBefore) > 0.005;
  const ax = x(np.placeBefore ?? np.place), bx = x(np.place), py = y(np.node);
  const chart = `<svg viewBox="0 0 ${S} ${S}" class="np" role="img" aria-label="Node value ${np.node.toFixed(2)}, place value ${np.place.toFixed(2)}: ${np.kind}">
    ${poly([[0, 0.2], [0.8, 1], [0, 1]], "np-node")}${poly([[0.2, 0], [1, 0], [1, 0.8]], "np-place")}
    ${poly([[0, 0], [0.2, 0], [1, 0.8], [1, 1], [0.8, 1], [0, 0.2]], "np-bal")}
    ${poly([[0, 0], [0.35, 0], [0.35, 0.35], [0, 0.35]], "np-dep")}${poly([[0.8, 0.8], [1, 0.8], [1, 1], [0.8, 1]], "np-str")}
    <rect x="${x(0)}" y="${y(1)}" width="${U}" height="${U}" fill="none" stroke="var(--border-strong)"/>
    ${label(0.2, 0.75, "Strong node")}${label(0.8, 0.22, "Strong place")}${label(0.55, 0.52, "Balanced", true)}
    ${label(0.175, 0.15, "Dependence")}${label(0.9, 0.91, "Stress")}
    ${[0, 0.5, 1].map(v => `<text x="${x(v)}" y="${S - P + 14}" text-anchor="middle" class="np-tick">${v}</text><text x="${P - 6}" y="${y(v) + 4}" text-anchor="end" class="np-tick">${v}</text>`).join("")}
    <text x="${x(0.5)}" y="${S - 4}" text-anchor="middle" class="np-axis">Place value →</text>
    <text x="10" y="${y(0.5)}" text-anchor="middle" class="np-axis" transform="rotate(-90 10 ${y(0.5)})">Node value →</text>
    ${moved ? `<circle cx="${ax}" cy="${py}" r="6" fill="var(--surface)" stroke="var(--muted)" stroke-width="2" stroke-dasharray="2 2"/>
      <line x1="${ax}" y1="${py}" x2="${bx + (bx > ax ? -9 : 9)}" y2="${py}" stroke="var(--ink)" stroke-width="1.5" marker-end="url(#np-arrow)"/>` : ""}
    <defs><marker id="np-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--ink)"/></marker></defs>
    <circle cx="${bx}" cy="${py}" r="8" fill="var(--accent)" stroke="var(--surface)" stroke-width="3"/></svg>`;
  const part = x => `<li><span class="np-pl">${esc(x.label)}${x.project ? ` <span class="chip info">project</span>` : ""}</span>
    <span class="np-pb"><i style="width:${(x.v * 100).toFixed(1)}%"></i></span><span class="np-pv">${esc(x.raw)}</span></li>`;
  return `<div class="np-wrap">${chart}
    <div class="np-parts">
      <h4>Node ${np.node.toFixed(2)} <span class="soft">transit, set by the location</span></h4><ul>${np.nodeParts.map(part).join("")}</ul>
      <h4>Place ${np.place.toFixed(2)} <span class="soft">${moved ? `${np.placeBefore.toFixed(2)} without the project` : "activity"}</span></h4><ul>${np.placeParts.map(part).join("")}</ul>${np.noPlot ? `<p class="hint"><span class="chip warn">No plot yet</span> The project parts (residents per ha and floor area ratio) need the plot: pick the cadastral parcels or draw the outline in step 1. With a single point the chart shows the location only and does not move with the homes.</p>` : ""}
      <p class="hint">Each value is the average of its bars. The parts marked <b>project</b> change with the homes, the floor area and the plot in step 2: the open circle is the site without them, the arrow shows where the project moves it. Each bar is full at the value after "of".</p>
    </div></div>`;
}
let todCtx = null;
// TOD, node-place, green and measures for one set of inputs (st is the state or a scenario on the same location).
function todEval(st, r, bk) {
  const loc = st.loc;
  const plotM2 = loc.plot ? (loc.parcels ? loc.parcels.m2 : geo.plotArea(loc.plot)) : null;
  const floor = r.gbo / (num(st.project.bvoFactor) || 0.8) + r.bvo;
  const i = { r, state: st, reach: st.reach, cbs: loc.cbs, green: loc.green, bikes: bk, walkKmh: reachState.walk, plotM2, fsi: plotM2 ? floor / plotM2 : null };
  const tod = todScore(i), np = nodePlace(i), gc = greenCheck(i);
  const extra = [r.build[r.chosenKey] > 0 && "evCharging", "sustainableBuilding"].filter(Boolean);
  return { tod, np, gc, adv: advisedMeasures(tod, gc, loc.gemeentecode, extra) };
}

function renderTod(r, bk) {
  todCtx = todEval(state, r, bk);
  const { tod, np, gc, adv } = todCtx;
  if (!$("#tod-cards")) return todCtx;

  $("#tod-score").innerHTML = `
    <div class="tile base"><span class="k">Location + design</span><span class="v">${tod.total} / 100</span><span class="s">${esc(bandText(tod))}</span></div>
    <div class="tile removed"><span class="k">Location</span><span class="v">${tod.location.got} / ${tod.location.max}</span><span class="s">${tod.req == null ? "Transit not checked yet" : tod.req ? "Transit requirement met" : "Transit requirement not met"}${tod.location.measured < tod.location.max ? ` · ${tod.location.max - tod.location.measured} open` : ""}</span></div>
    <div class="tile required"><span class="k">Node-place</span><span class="v" style="font-size:22px">${np ? esc({ balance: "Balanced", node: "Strong node", place: "Strong place", stress: "Stress", dependence: "Dependence" }[np.kind]) : "–"}</span><span class="s">${np ? `node ${np.node.toFixed(2)} · place ${np.place.toFixed(2)}` : "Needs the reach"}</span></div>
    <div class="tile money"><span class="k">Green checks met</span><span class="v">${gc.items.filter(g => g.ok).length} / ${gc.items.filter(g => g.ok != null).length}</span><span class="s">${adv.length} measures advised, ${adv.filter(m => m.funding.length).length} with a scheme</span></div>`;
  $("#tod-cards").innerHTML = tod.principles.map(p => {
    const req = p.metrics[0].req ? p.metrics[0] : null;
    return `<article class="tcard${p.score == null && !(req && req.met != null) ? " nodata" : ""}">
      <div class="thead"><span class="no">${ITDP_NO[p.key]}</span><h3>${esc(p.label)}</h3>${req ? chip(req.met == null ? "mute" : req.met ? "ok" : "warn", req.met == null ? "Open" : req.met ? "Met" : "Not met") : `<b>${p.score ?? 0} / ${p.max}</b>`}</div>
      ${req ? `<p style="margin:0">${esc(req.text)}</p>` : `${bar(p.score || 0, p.max)}<ul class="plain">${p.metrics.map(m => `<li>${m.points == null ? `<span class="soft">${esc(m.name)}: open</span>` : `${esc(m.name)}: ${m.points} of ${m.max}${m.nlDone ? " (NL standard)" : m.assumed ? " (assumed)" : ""}`}</li>`).join("")}</ul>`}
      ${p.advice.length ? `<div class="tadv"><b>Improve:</b> ${p.advice.map(a => esc(MEASURES[a].label)).join("; ")}</div>` : ""}</article>`;
  }).join("");
  tod.metrics.forEach(m => {
    const k = domId(m.id);
    $(`#tm-txt-${k}`).textContent = m.text;
    $(`#tm-pts-${k}`).innerHTML = m.req ? chip(m.met == null ? "mute" : m.met ? "ok" : "warn", m.met == null ? "Open" : m.met ? "Met" : "Not met") : m.points == null ? `<span class="soft">– / ${m.max}</span>` : `<b>${m.points}</b> / ${m.max}`;
  });
  const npIntro = `<p class="hint">A location has two sides. The <b>node</b> is how well it is connected by public transport. The <b>place</b> is how much happens there: homes, shops, services, people. Good TOD sites score about equally on both. A strong node with a weak place wastes the station; a strong place with a weak node leads to car use.</p>`;
  $("#tod-np").innerHTML = np ? `${npIntro}${npChart(np)}<p>${esc(np.text)}</p>${more(`<ul class="plain">
      <li><b>Balance:</b> node and place match. Low parking norms are easy to defend.</li>
      <li><b>Strong node, weak place:</b> good transit, little around it. Add homes and daily services; parking can still be low.</li>
      <li><b>Strong place, weak node:</b> busy area, poor transit. Car use stays high unless shared mobility and cycling fill the gap.</li>
      <li><b>Stress:</b> both very high; space is under pressure, so parking on the plot is costly.</li>
      <li><b>Dependence:</b> both low; residents depend on the car, so a strong parking reduction is hard to defend.</li></ul>
      <span>Method, after Bertolini (1999). Node value: rapid transit within 1 km, number and kinds of rail, metro and tram stops within 800 m, train stations by bike. Place value: daily needs on foot, address density around (CBS), residents per ha on the plot against ${UN_HABITAT_RES_HA} and the floor area ratio (FSI) on the plot against 2.5. Both run from 0 to 1. This is a simplified index, not a provincial node model.</span>`, "What do the positions mean?")}`
    : `${npIntro}<p class="hint">Compute the walking and cycling reach first (button above).</p>`;
  $("#tod-green").innerHTML = `<ul class="checks">${gc.items.map(g => `<li><span class="row">${chip(g.ok == null ? "mute" : g.ok ? "ok" : "warn", g.ok == null ? "Open" : g.ok ? "OK" : "Improve")}<span><b>${esc(g.label)}</b><br>${esc(g.text)}</span></span></li>`).join("")}</ul>
    ${gc.parks.length ? more(`<div class="tbl-wrap"><table><thead><tr><th>Green space</th><th class="n">ha</th><th class="n">Distance</th></tr></thead><tbody>
      ${gc.parks.filter(p => p.ha >= 0.5).slice(0, 8).map(p => `<tr><td>${esc(p.name || "Unnamed")}</td><td class="n">${p.ha.toFixed(1)}</td><td class="n">${fi(p.d)} m</td></tr>`).join("")}</tbody></table></div>`, "Parks within 1 km") : ""}`;
  $("#tod-measures").innerHTML = adv.length ? `<div class="tbl-wrap"><table><thead><tr><th>Measure</th><th>Why</th><th>Environment</th><th>Economy</th><th>Possible funding</th></tr></thead><tbody>
    ${adv.map(m => `<tr><td><b>${esc(m.label)}</b></td><td>${esc(m.from.join(", ") || "Standard advice")}</td><td>${esc(m.env)}</td><td>${esc(m.econ)}</td>
      <td>${m.funding.length ? m.funding.map(f => `${ext(f.url, esc(f.name))} <span class="soft">(${esc(f.level)})</span>${more(`<span>${esc(f.what)}</span><span><b>Who:</b> ${esc(f.who)}</span><span><b>Check:</b> ${esc(f.check)}</span><span>Sources: ${f.sources.map(([t, u]) => ext(u, esc(t))).join(", ")}</span>`, "Details")}`).join("") : `<span class="soft">No scheme found</span>`}</td></tr>`).join("")}</tbody></table></div>`
    : `<p class="hint">Nothing to advise yet: the location scores well on every measured metric.</p>`;
  return todCtx;
}

/* ---------- Wiring ---------- */
let lastResult = null;
function update() {
  const r = compute(R, N, T, state.project, state.loc, state.measures, state.parking);
  lastResult = r;
  const bk = lastBikes = bikes(r, R, state.bikes);
  const co = carbon(r, state.project, state.carbon);
  renderScore(r); updateProjectLines(r); renderCards(r); updateParking(r); updateBikes(bk); renderOutcome(r, co);
  const tctx = renderTod(r, bk);
  const ctx = { R, T, N, bk, co, ...tctx, scen: scenarios.length ? scenarioTable() : null };
  renderReport($("#report"), r, state, ctx);
  renderPlan($("#plan"), r, state, ctx);
}

/* ---------- Scenarios: save the design, compare on the same location ---------- */
// A scenario keeps the design inputs (project, measures, parking, bikes, carbon, TOD inputs).
// The location, plot and reach stay those of the current scan, so every scenario is scored on the same site.
const SCEN_KEYS = ["project", "measures", "parking", "bikes", "carbon", "tod"];
const SCEN_STORE = "pqs-scenarios-v1";
let scenarios = [];
try { scenarios = JSON.parse(localStorage.getItem(SCEN_STORE) || "[]"); if (!Array.isArray(scenarios)) scenarios = []; } catch { scenarios = []; }
const saveScenarios = () => { try { localStorage.setItem(SCEN_STORE, JSON.stringify(scenarios)); return true; } catch { return false; } };

function snapshot() { return Object.fromEntries(SCEN_KEYS.map(k => [k, structuredClone(state[k])])); }

// Results for one set of design inputs, on the current location and rule card.
function evalDesign(snap) {
  const st = { ...state, ...structuredClone(snap), loc: state.loc, reach: state.reach };
  const r = compute(R, N, T, st.project, st.loc, st.measures, st.parking);
  const bk = bikes(r, R, st.bikes), co = carbon(r, st.project, st.carbon);
  return { r, bk, co, ...todEval(st, r, bk) };
}

// Rows of the comparison: label, value for display, number to rank (null = no ranking), better = "low" | "high".
const SCEN_ROWS = [
  ["Homes", e => fi(e.r.nHomes), null],
  ["Non-residential floor area (m² bvo)", e => fi(e.r.bvo), null],
  ["Baseline required car spaces", e => fi(e.r.build.baseline), null],
  ["Car spaces required", e => fi(e.r.build[e.r.chosenKey]), e => e.r.build[e.r.chosenKey], "low"],
  ["Car spaces per home", e => e.r.nHomes ? (e.r.resSpaces / e.r.nHomes).toFixed(2) : "–", e => e.r.nHomes ? Math.round(e.r.resSpaces / e.r.nHomes * 100) / 100 : null, "low"],
  ["Parking area removed (m²)", e => fi(e.r.cost.m2Removed), e => e.r.cost.m2Removed, "high"],
  ["Construction cost saved", e => eurShort(e.r.cost.saved), e => e.r.cost.saved, "high"],
  ["Embodied carbon avoided (t CO₂e)", e => f1(e.co.kg / 1000), e => Math.round(e.co.kg / 100), "high"],
  ["Bicycle spaces", e => fi(e.bk.count), e => e.bk.count, "high"],
  ["Shared cars", e => fi(e.r.sharedCars || 0), null],
  ["EV charging points (indicative)", e => fi(e.r.ev.cp), null],
  ["ITDP TOD score (of 100)", e => String(e.tod.total), e => e.tod.total, "high"],
  ["ITDP band", e => e.tod.req === false ? "No band" : e.tod.low || "Below Bronze", null],
  ["Best band still possible", e => e.tod.req === false ? "No band" : e.tod.high || "Below Bronze", null],
  ["Location points (of 15)", e => String(e.tod.location.got), null],
  ["Green checks met", e => `${e.gc.items.filter(g => g.ok).length} of ${e.gc.items.filter(g => g.ok != null).length}`, e => e.gc.items.filter(g => g.ok).length, "high"],
  ["Measures still advised", e => String(e.adv.length), e => e.adv.length, "low"]
];

// The comparison as plain data, for the tab and the report.
function scenarioTable() {
  const cols = [{ name: "Current scan", current: true, e: evalDesign(snapshot()) },
    ...scenarios.map(s => ({ name: s.name, id: s.id, saved: s.saved, card: s.card, e: evalDesign(s.snap) }))];
  const rows = SCEN_ROWS.map(([label, show, rank, better]) => {
    const vals = cols.map(c => show(c.e)), nums = rank ? cols.map(c => rank(c.e)) : null;
    let best = [];
    if (nums && cols.length > 1) {
      const ok = nums.filter(x => x != null), target = better === "low" ? Math.min(...ok) : Math.max(...ok);
      if (ok.length && !ok.every(x => x === ok[0])) best = nums.map((x, k) => x === target ? k : -1).filter(k => k >= 0);
    }
    return { label, vals, best };
  });
  return { cols, rows };
}

function renderScenarios() {
  const el = $("#scen"); if (!el) return;
  const t = scenarioTable(), other = t.cols.filter(c => c.card && c.card !== R.municipality);
  el.innerHTML = `
    <section class="board">
      ${stepHead("S", "Compare design scenarios", "Save the scan as a scenario, change the design, save again, and compare. Every scenario is scored on the current location and plot.")}
      <div class="inline">
        <label class="f" style="max-width:320px">Scenario name<input type="text" id="scen-name" maxlength="60" placeholder="e.g. Variant B: shared garage, 0.4 per home"></label>
        <button type="button" class="btn" id="scen-save">Save the current scan as a scenario</button>
        <span class="soft" id="scen-msg" aria-live="polite"></span>
      </div>
      ${more(`<span>A scenario keeps the design inputs: homes and other uses, measures, parking type and costs, bicycle storage, carbon price and the TOD scorecard inputs. The address, plot and reach are not part of it.</span>
        <span>Load puts a scenario back into the scan and replaces what is there; save the current scan first if you want to keep it.</span>
        <span>Scenarios are kept in this browser only. Use "Copy comparison as text" to share them; the SO report lists them too.</span>`, "What a scenario keeps")}
    </section>
    <section class="board">
      ${t.cols.length < 2 ? `<p class="hint">No scenarios saved yet. Save the current scan, change something in the scan (for example the measures or the parking type), and save it again.</p>` : `
      ${other.length ? `<p class="tadv">${other.map(c => esc(c.name)).join(", ")} ${other.length > 1 ? "were" : "was"} saved under the ${esc(other[0].card)} rule card; the location now uses ${esc(R.municipality)}. Measures may not carry over.</p>` : ""}
      <div class="toolbar"><button type="button" class="btn small" id="scen-copy">Copy comparison as text</button><span class="soft" id="scen-copy-msg" aria-live="polite"></span></div>
      <div class="tbl-wrap"><table class="scen"><thead><tr><th>Result</th>${t.cols.map((c, k) => `<th class="n">${esc(c.name)}${c.current ? "" : `<br><span class="soft">${esc(c.saved)}</span>`}
          ${c.current ? "" : `<div class="scen-act"><button type="button" class="btn small ghost" data-sload="${c.id}">Load</button><button type="button" class="btn small ghost" data-sdel="${c.id}" aria-label="Delete ${esc(c.name)}">Delete</button></div>`}</th>`).join("")}</tr></thead>
        <tbody>${t.rows.map(row => `<tr><td>${esc(row.label)}</td>${row.vals.map((v, k) => `<td class="n${row.best.includes(k) ? " win" : ""}">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="hint">Highlighted: the best value in each row. Indicative, like the rest of the scan.</p>`}
    </section>`;
  $("#scen-save", el).addEventListener("click", () => {
    const name = ($("#scen-name", el).value || "").trim() || `Scenario ${scenarios.length + 1}`;
    scenarios.push({ id: Date.now().toString(36), name, saved: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }), card: R.municipality, snap: snapshot() });
    const ok = saveScenarios(); renderScenarios(); update();
    $("#scen-msg").textContent = ok ? `Saved "${name}".` : `Saved "${name}" for this session; the browser blocked storage, so it is gone after a reload.`;
  });
  $$("[data-sdel]", el).forEach(b => b.addEventListener("click", () => { scenarios = scenarios.filter(s => s.id !== b.dataset.sdel); saveScenarios(); renderScenarios(); update(); }));
  $$("[data-sload]", el).forEach(b => b.addEventListener("click", () => {
    const s = scenarios.find(x => x.id === b.dataset.sload); if (!s) return;
    // Replace in place, so listeners that hold these objects keep working.
    SCEN_KEYS.forEach(k => { const v = structuredClone(s.snap[k]); if (v && typeof v === "object" && !Array.isArray(v)) { Object.keys(state[k]).forEach(x => delete state[k][x]); Object.assign(state[k], v); } else state[k] = v; });
    renderProject(); renderParking(); renderBikesShell(); renderTodShell(); update(); renderScenarios();
    $("#scen-msg").textContent = `Loaded "${s.name}" into the scan.`;
  }));
  const cp = $("#scen-copy", el);
  if (cp) cp.addEventListener("click", () => {
    const txt = [["Result", ...t.cols.map(c => c.name)].join(" | "), ...t.rows.map(r => [r.label, ...r.vals].join(" | "))].join("\n");
    navigator.clipboard.writeText(txt).then(() => { $("#scen-copy-msg").textContent = "Comparison copied."; })
      .catch(() => { $("#scen-copy-msg").textContent = "Copy was blocked. Select the table and press Ctrl+C."; });
  });
}

/* ---------- Site plan import (DXF or GeoJSON) ---------- */
// The drawing belongs to the site, so it is not part of a scenario. It lives for this session only.
let dwg = null;      // { name, d, mapping, align: { pairs: [], step }, place, m }
let dwgLayer = null; // map layer with the placed drawing
let mapPick = null;  // when set, the next map click goes here instead of moving the location

function renderDrawingShell() {
  $("#drawing").innerHTML = `
    ${stepHead("D", "Import the site plan (optional)", "Read the situatietekening as DXF or GeoJSON. The scan takes the plot outline, the areas and several ITDP metrics from it.")}
    <div class="inline">
      <label class="btn small" for="dwg-file" style="cursor:pointer">Choose a DXF or GeoJSON file</label>
      <input type="file" id="dwg-file" accept=".dxf,.geojson,.json" class="sr-only">
      <span class="soft" id="dwg-msg" aria-live="polite"></span>
    </div>
    ${more(`<span><b>DXF</b> (from AutoCAD, BricsCAD, Vectorworks or Revit): lines, polylines, points and blocks are read; hatches, text and curves are not. Ask the architect for the DWG of the situatietekening and save it as DXF; the free ODA File Converter can do that too.</span>
      <span><b>GeoJSON</b> (from QGIS): polygons, lines and points. The layer comes from a property called layer, category, type or name.</span>
      <span>A drawing in Dutch RD coordinates (EPSG:28992) is placed by itself. A drawing in local coordinates is placed by clicking two points on the drawing and the same two points on the map.</span>
      <span>Give each layer a meaning below. If the drawing has no such layers, add a few schematic ones in CAD before you export: plot, buildings, road, green, façade along walkways, active façade, entrances.</span>
      <span>The file stays in your browser; nothing is uploaded.</span>`, "Which files work?")}
    <div id="dwg-body"></div>`;
  $("#dwg-file").addEventListener("change", async e => {
    const f = e.target.files[0]; if (!f) return;
    const msg = $("#dwg-msg");
    try {
      const text = await f.text();
      const d = /\.dxf$/i.test(f.name) ? draw.parseDXF(text) : draw.parseGeoJSON(JSON.parse(text));
      const layers = [...new Set(d.ents.map(x => x.layer))];
      dwg = { name: f.name, d, mapping: Object.fromEntries(layers.map(l => [l, draw.guessCategory(l)])), align: { pairs: [], step: 0 } };
      msg.textContent = "";
      refreshDrawing(true);
    } catch (err) { dwg = null; refreshDrawing(); msg.textContent = `Could not read ${f.name}: ${err.message}`; }
    e.target.value = "";
  });
}

function refreshDrawing(fit) {
  if (dwg) { dwg.place = draw.placer(dwg.d, dwg.align); dwg.m = draw.measure(dwg.d, dwg.mapping); }
  paintDrawingLayer(fit);
  renderDrawing();
}

function paintDrawingLayer(fit) {
  if (!dwgLayer) dwgLayer = L.layerGroup().addTo(map);
  dwgLayer.clearLayers();
  if (!dwg || !dwg.place) return;
  const ll = ([x, y]) => { const p = dwg.place.toLL(x, y); return [p.lat, p.lon]; };
  for (const e of dwg.d.ents) {
    const cat = dwg.mapping[e.layer]; if (cat === "ignore") continue;
    const color = draw.CATS[cat].color, pts = e.pts.map(ll);
    if (e.kind === "ring") L.polygon(pts, { color, weight: cat === "plot" ? 3 : 1.5, fillColor: color, fillOpacity: cat === "plot" ? 0 : 0.3, interactive: false }).addTo(dwgLayer);
    else if (e.kind === "line") L.polyline(pts, { color, weight: cat === "active" || cat === "facade" ? 4 : 2, interactive: false }).addTo(dwgLayer);
    else L.circleMarker(pts[0], { radius: 4, color: "#0f172a", weight: 1, fillColor: color, fillOpacity: 1, interactive: false }).addTo(dwgLayer);
  }
  if (fit) { const all = dwg.d.ents.flatMap(e => e.pts.map(ll)); if (all.length) map.fitBounds(all, { maxZoom: 18, padding: [20, 20] }); }
}

// Drawing preview for the two-point alignment; y is flipped so north is up.
function drawingSvg() {
  const all = dwg.d.ents.flatMap(e => e.pts), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = Math.max(x1 - x0, 1), h = Math.max(y1 - y0, 1), pad = Math.max(w, h) * 0.04;
  const P = ([x, y]) => `${(x - x0).toFixed(2)},${(y1 - y).toFixed(2)}`, sw = Math.max(w, h) / 400;
  const shapes = dwg.d.ents.map(e => {
    const c = draw.CATS[dwg.mapping[e.layer]].color;
    return e.kind === "point" ? `<circle cx="${(e.pts[0][0] - x0).toFixed(2)}" cy="${(y1 - e.pts[0][1]).toFixed(2)}" r="${sw * 3}" fill="${c}"/>`
      : `<${e.kind === "ring" ? "polygon" : "polyline"} points="${e.pts.map(P).join(" ")}" fill="${e.kind === "ring" && dwg.mapping[e.layer] !== "plot" ? c + "40" : "none"}" stroke="${c}" stroke-width="${sw * 1.5}"/>`;
  }).join("");
  const marks = dwg.align.pairs.map((p, k) => `<g><circle cx="${(p.draw[0] - x0).toFixed(2)}" cy="${(y1 - p.draw[1]).toFixed(2)}" r="${sw * 7}" fill="#f59e0b" stroke="#0f172a" stroke-width="${sw * 2}"/>
    <text x="${(p.draw[0] - x0).toFixed(2)}" y="${(y1 - p.draw[1] + sw * 3.5).toFixed(2)}" font-size="${sw * 10}" text-anchor="middle" font-weight="700">${k + 1}</text></g>`).join("");
  return { svg: `<svg id="dwg-svg" viewBox="${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}" role="img" aria-label="Preview of the drawing; click a corner to pick an alignment point">${shapes}${marks}</svg>`, x0, y1, snap: Math.max(w, h) * 0.03 };
}

function renderDrawing() {
  const el = $("#dwg-body"); if (!el) return;
  if (!dwg) { el.innerHTML = ""; return; }
  const d = dwg.d, m = dwg.m, place = dwg.place, layers = Object.keys(dwg.mapping);
  const count = l => { const e = d.ents.filter(x => x.layer === l); return ["ring", "line", "point"].map(k => [k, e.filter(x => x.kind === k).length]).filter(x => x[1]).map(([k, n]) => `${n} ${k === "ring" ? "closed" : k === "line" ? "open" : "point"}`).join(", "); };
  const skipped = Object.entries(d.skipped).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(", ");
  const local = d.frame === "local", a = dwg.align;
  const stepText = ["Click point 1 on the drawing (a sharp corner you can also find on the map).", "Now click the same point 1 on the map.", "Click point 2 on the drawing, far from point 1.", "Now click the same point 2 on the map."][a.pairs.length * 2 + (a.pending ? 1 : 0)];
  const scaleOff = place && local ? Math.abs(place.scale - 1) * 100 : 0;
  const fm = x => Math.round(x).toLocaleString("en-GB"), row = (k, v) => `<tr><td>${k}</td><td class="n">${v}</td></tr>`;
  const prev = local ? drawingSvg() : null;
  el.innerHTML = `
    <p><b>${esc(dwg.name)}</b> · ${d.format} · ${d.ents.length} shapes on ${layers.length} layers. ${esc(d.unitNote)}${skipped ? ` Not read: ${esc(skipped)}.` : ""}</p>
    <div class="out-grid">
      <div>
        <h3>Layers</h3>
        <div class="tbl-wrap"><table><thead><tr><th>Layer</th><th>Shapes</th><th>Meaning</th></tr></thead><tbody>
          ${layers.map(l => `<tr><td><span class="swatch" style="background:${draw.CATS[dwg.mapping[l]].color}"></span>${esc(l)}</td><td>${count(l)}</td>
            <td><select data-dlayer="${esc(l)}" aria-label="Meaning of layer ${esc(l)}">${Object.entries(draw.CATS).map(([k, c]) => `<option value="${k}" ${dwg.mapping[l] === k ? "selected" : ""}>${c.label}</option>`).join("")}</select></td></tr>`).join("")}
        </tbody></table></div>
        <h3>Placement</h3>
        ${!local ? `<p>${chip("ok", "Placed")} ${d.frame === "rd" ? "RD New coordinates, converted with the RD-WGS84 approximation (about 0.25 m)." : "Longitude/latitude coordinates."}</p>`
          : `${place ? `<p>${chip(scaleOff > 2 ? "warn" : "ok", scaleOff > 2 ? "Check" : "Placed")} Placed with two points. ${scaleOff > 2 ? `The map distance differs ${scaleOff.toFixed(0)}% from the drawing: a point is off, or the units are wrong. Lengths and areas use the drawing's own units.` : `Map and drawing agree within ${scaleOff.toFixed(1)}%.`}</p>`
            : `<p>${chip("warn", "Not placed")} <b>${stepText}</b></p>`}
            <div class="dwg-prev">${prev.svg}</div>
            <div class="inline"><button type="button" class="btn small ghost" id="dwg-realign">${place ? "Place again" : "Start again"}</button><span class="soft">Zoom in on the map for an exact click. The yellow points show the picks.</span></div>`}
      </div>
      <div>
        <h3>Measured from the drawing</h3>
        <div class="tbl-wrap"><table><tbody>
          ${row("Plot area", m.plotM2 ? `${fm(m.plotM2)} m²` : "no plot layer")}
          ${row("Building footprint", `${fm(m.building)} m²${m.plotM2 ? ` (${Math.round(m.building / m.plotM2 * 100)}% of the plot)` : ""}`)}
          ${row("Road for cars", `${fm(m.road)} m²`)}
          ${row("Parking", `${fm(m.parking)} m²`)}
          ${row("Unpaved green", `${fm(m.green)} m²`)}
          ${row("Green roof", `${fm(m.greenRoof)} m²`)}
          ${row("Footpaths, cycle paths", `${fm(m.footpath)} m, ${fm(m.cycle)} m`)}
          ${row("Façade on walkways, of which active", `${fm(m.facade)} m, ${fm(m.active)} m`)}
          ${row("Entrances", fm(m.entrances))}
          ${row("Longest block", m.blockLen ? `${fm(m.blockLen)} m${m.blockFrom === "building" ? " (from buildings)" : ""}` : "–")}
        </tbody></table></div>
        <h3>For the ITDP scorecard</h3>
        ${Object.keys(m.itdp).length ? `<ul class="plain">${Object.entries(m.itdp).map(([id, v]) => `<li><b>${id}</b> ${esc(ITDP_METRICS.find(x => x.id === id).name)}: ${v}${["1.B.1", "8.A.3"].includes(id) ? "%" : id === "3.A.1" ? " m" : " per 100 m"}</li>`).join("")}</ul>` : `<p class="hint">Map at least a plot, façade or building layer.</p>`}
        <div class="inline"><button type="button" class="btn" id="dwg-use" ${place || !m.plot ? "" : "disabled"}>Use in the scan</button><button type="button" class="btn small ghost" id="dwg-remove">Remove drawing</button></div>
        <p class="soft" id="dwg-used" aria-live="polite"></p>
        ${more(`<span>Plot: the largest closed shape on the plot layer becomes the plot outline of the scan (replaces a drawn plot). Unpaved green and green roof fill the green check.</span>
          <span>1.B.1: active façade ÷ façade on walkways. 1.B.2: entrances per 100 m of that façade. 3.A.1: longest side of the smallest rectangle around each block (or building, if no block layer). 8.A.3: road for cars ÷ plot.</span>
          <span>Areas count closed shapes only; loose lines are joined when their ends meet. Shapes outside the plot are counted too, so keep the export to the plan area.</span>`, "How the drawing is measured")}
      </div>
    </div>`;
  $$("[data-dlayer]", el).forEach(s => s.addEventListener("change", e => { dwg.mapping[e.target.dataset.dlayer] = e.target.value; refreshDrawing(); }));
  $("#dwg-remove", el).addEventListener("click", () => { dwg = null; mapPick = null; refreshDrawing(); });
  $("#dwg-use", el).addEventListener("click", useDrawing);
  if (local) {
    $("#dwg-realign", el).addEventListener("click", () => { dwg.align = { pairs: [], step: 0 }; mapPick = null; refreshDrawing(); });
    const svg = $("#dwg-svg", el);
    svg.addEventListener("click", e => {
      if (dwg.place || dwg.align.pending) return;
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const q = pt.matrixTransform(svg.getScreenCTM().inverse()), x = q.x + prev.x0, y = prev.y1 - q.y;
      let best = null;
      for (const s of dwg.d.ents) for (const v of s.pts) { const dd = Math.hypot(v[0] - x, v[1] - y); if (!best || dd < best.dd) best = { dd, v }; }
      dwg.align.pending = best && best.dd <= prev.snap ? best.v : [x, y];
      mapPick = ll => { dwg.align.pairs.push({ draw: dwg.align.pending, map: { lat: ll.lat, lon: ll.lng } }); dwg.align.pending = null; mapPick = null; refreshDrawing(dwg.align.pairs.length === 2); };
      renderDrawing();
      $("#map").scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }
}

function useDrawing() {
  const m = dwg.m, t = state.tod, done = [];
  if (m.plot && dwg.place) {
    state.loc.plot = m.plot.pts.map(([x, y]) => dwg.place.toLL(x, y)); state.loc.plotFrom = dwg.name;
    paintPlot();
    const c = geo.plotCentroid(state.loc.plot);
    setPoint(c.lat, c.lon, true);
    done.push(`plot outline (${Math.round(m.plotM2).toLocaleString("en-GB")} m²)`);
  }
  if (m.green) { t.unpavedM2 = String(Math.round(m.green)); done.push("unpaved green"); }
  if (m.greenRoof) { t.roofM2 = String(Math.round(m.greenRoof)); done.push("green roof"); }
  Object.entries(m.itdp).forEach(([id, v]) => { t.m[id] = String(v); done.push(id); });
  renderTodShell(); update();
  $("#dwg-used").textContent = done.length ? `Used: ${done.join(", ")}. Check the TOD tab; you can still change every value there.` : "Nothing to use yet: map a plot, green, façade or building layer.";
}

renderMeta();
$$("nav.tabs button").forEach(b => b.addEventListener("click", () => {
  $$("nav.tabs button").forEach(x => { x.setAttribute("aria-selected", String(x === b)); $("#view-" + x.dataset.view).hidden = x !== b; });
  if (b.dataset.view === "scan" && map) setTimeout(() => map.invalidateSize(), 0);
  if (b.dataset.view === "reach") openReach();
  if (b.dataset.view === "tod" && state.loc.lat != null) computeReach(); // no-op when the reach is current
  if (b.dataset.view === "scen") renderScenarios();
}));
const copyButton = (btn, msgId, el, toText, what) => $(btn).addEventListener("click", () => {
  const msg = $(msgId);
  navigator.clipboard.writeText(toText($(el))).then(() => { msg.textContent = `${what} copied.`; })
    .catch(() => { msg.textContent = `Copy was blocked. Select the ${what.toLowerCase()} and press Ctrl+C.`; });
});
copyButton("#copy-report", "#copy-msg", "#report", reportText, "Report");
copyButton("#copy-plan", "#plan-msg", "#plan", planText, "Mobility plan");

renderLocationShell(); renderDrawingShell(); renderFacts(); renderProject(); renderParking(); renderBikesShell(); renderRules(); renderMethod(); renderReachShell(); renderTodShell(); bindCards();
update();
