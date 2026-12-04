// TOD quick scan: the full ITDP TOD Standard (2017) scorecard, a simplified node-place
// position (Bertolini 1999) and a green check (3-30-300). Each metric says where its number comes from.
import { fundingFor } from "./rules/funding.js";

export const UN_HABITAT_RES_HA = 150; // residents per ha, UN-Habitat (2014), as in Dimas (2025)

// Measures the scan can advise, with their gain for the environment and the business case.
export const MEASURES = {
  activePlinth: { label: "Active ground floor", env: "More walking trips and eyes on the street.", econ: "Rentable commercial space in the plinth." },
  safeCrossings: { label: "Safe crossings and footpaths to the stop", env: "Shorter, safer walks to transit.", econ: "A public measure the municipality can co-fund." },
  streetTrees: { label: "Trees along the walking routes", env: "Shade, cooler streets, more biodiversity.", econ: "Cooler, more attractive streets; check the municipality's greening grants." },
  bikeStorage: { label: "Enough bicycle storage (2 or more per home)", env: "Cycling instead of short car trips.", econ: "Cheaper per user than a car space; supports parking reductions." },
  bikeEntrance: { label: "Bicycle storage at the entrance", env: "Makes cycling the easy choice.", econ: "No extra cost if planned in the SO." },
  throughRoute: { label: "Public route through the plot", env: "Shorter walking and cycling routes for the area.", econ: "Can be part of a Woningbouwimpuls application by the municipality." },
  mobilityHub: { label: "Mobility hub with shared vehicles", env: "Fewer cars owned; see the PBL range in the scan.", econ: "Replaces car spaces; see the measures in step 3." },
  evCharging: { label: "Charging for shared and private EVs", env: "Lower exhaust emissions.", econ: "Possible MIA/EIA items for companies." },
  plinthUse: { label: "Add the missing daily needs to the plinth", env: "Daily trips on foot instead of by car.", econ: "Rental income and a more valuable location." },
  addHomes: { label: "More homes on the plot", env: "More people near transit; less land taken elsewhere.", econ: "More sellable floor area per m² of land." },
  unbundleParking: { label: "Sell or rent parking separately", env: "Residents without a car do not pay for one.", econ: "Lower home prices and fewer spaces left empty." },
  greenRoof: { label: "Green or blue roof", env: "Stores rainwater, cools the building, adds biodiversity.", econ: "Municipal grants and possible MIA items." },
  rainwater: { label: "Rainwater storage on the plot", env: "Less flooding during heavy rain.", econ: "Municipal grants per litre stored." },
  unpave: { label: "Unpaved, planted ground", env: "Water soaks in; cooler and greener.", econ: "Less sewer load; municipal grants." },
  greenLink: { label: "Green route to the nearest park, or a small public garden on the plot", env: "Green within 300 m of every home.", econ: "Higher housing value near green." },
  cycleRoute: { label: "Safe cycle route to every entrance", env: "Cycling becomes the easy choice for short trips.", econ: "A public measure the municipality can co-fund." },
  affordableHomes: { label: "More social and mid-rent homes", env: "People who rely on transit can live near it.", econ: "Often a municipal condition; check the Woningbouwimpuls." },
  sustainableBuilding: { label: "Building beyond the BENG minimum", env: "Less energy use and CO₂.", econ: "Green loan (groenverklaring) or EIA." }
};

/* ---------- ITDP TOD Standard (2017): 25 metrics, 100 points ----------
   Bands and thresholds from the scoring tables of the Standard (development scope).
   scope "location": the site decides it, the design cannot change it. scope "design": the plan decides it.
   src: "open data" (scored by the scan), "project" (from the steps of this scan), "drawing" (you measure it).
   input.role: "value" = your measured value is scored; "override" = replaces the scan's value; "param" = used by the scan. */
const bands = (v, steps) => { for (const [t, p] of steps) if (v >= t) return p; return 0; };
const fm = x => Math.round(x).toLocaleString("en-GB");
export const PRINCIPLES = [["walk", "Walk", 15], ["cycle", "Cycle", 5], ["connect", "Connect", 15], ["transit", "Transit", 0],
  ["mix", "Mix", 25], ["densify", "Densify", 15], ["compact", "Compact", 10], ["shift", "Shift", 15]];
export const LOCATION_MAX = 15;
const KEEP3 = [["none", "No homes stood on the site"], ["kept", "All kept, or residents rehoused within 250 m"], ["near", "Residents rehoused within 500 m"], ["no", "Not kept and not rehoused nearby"]];
const KEEP2 = [["none", "No businesses or services on the site"], ["kept", "All kept, or moved within 500 m"], ["no", "Not kept and not moved nearby"]];
const yn = [["1", "Yes"], ["0", "No"]];

export const ITDP_METRICS = [
  { id: "1.A.1", p: "walk", name: "Walkways", max: 3, scope: "design", src: "drawing", advice: ["safeCrossings"], nl: "Met by Dutch street design for new areas (CROW: continuous, step-free footpaths). Not measured.",
    input: { kind: "pct", label: "Building frontage with a safe, step-free walkway (%)" }, score: v => v >= 100 ? 3 : 0, how: "100% = 3 points, otherwise 0." },
  { id: "1.A.2", p: "walk", name: "Crosswalks", max: 3, scope: "design", src: "drawing", advice: ["safeCrossings"], nl: "Met by Dutch street design for new areas (30 km/h zones, safe crossings at every junction). Not measured.",
    input: { kind: "pct", label: "Intersections with safe crossings in all directions (%)" }, score: v => v >= 100 ? 3 : 0, how: "100% = 3 points, otherwise 0." },
  { id: "1.B.1", p: "walk", name: "Visually active frontage", max: 6, scope: "design", src: "drawing", advice: ["activePlinth"],
    input: { kind: "pct", label: "Walkway length with windows or entrances at ground floor (%)" }, score: v => bands(v, [[90, 6], [80, 5], [70, 4], [60, 3], [50, 2]]), how: "90% = 6, 80% = 5, 70% = 4, 60% = 3, 50% = 2 points." },
  { id: "1.B.2", p: "walk", name: "Permeable frontage", max: 2, scope: "design", src: "drawing", advice: ["activePlinth"],
    input: { kind: "num", label: "Shop and building entrances per 100 m of frontage" }, score: v => bands(v, [[5, 2], [3, 1]]), how: "5 or more = 2 points, 3 or more = 1." },
  { id: "1.C.1", p: "walk", name: "Shade and shelter", max: 1, scope: "design", src: "drawing", advice: ["streetTrees"],
    input: { kind: "pct", label: "Walkway length with trees, arcades or awnings (%)" }, score: v => v >= 75 ? 1 : 0, how: "75% or more = 1 point." },
  { id: "2.A.1", p: "cycle", name: "Cycle network", max: 2, scope: "design", src: "drawing", advice: ["cycleRoute"],
    input: { kind: "sel", label: "Safe cycling on the streets around", options: [["2", "Every street safe for cycling (cycle path or 30 km/h)"], ["1", "Every entrance within 200 m of a safe cycle route"], ["0", "Neither"]] }, score: v => +v, how: "All streets safe = 2, every entrance within 200 m of a safe route = 1." },
  { id: "2.B.1", p: "cycle", name: "Cycle parking at stations", max: 1, scope: "location", src: "check", advice: [], nl: "Dutch stations have secure bicycle parking (ProRail/NS). Not measured.",
    input: { kind: "sel", label: "Ample, secure cycle parking within 100 m of the stations", options: yn }, score: v => +v, how: "Yes = 1 point. Most Dutch stations have it; check the stations in the Reach tab." },
  { id: "2.B.2", p: "cycle", name: "Cycle parking at buildings", max: 1, scope: "design", src: "project", advice: ["bikeStorage"],
    auto: (i, c) => ({ points: c.bikesOk ? 1 : 0, text: `${fm(i.bikes.count)} bicycle spaces planned (step 5)${c.homes ? `, ${(i.bikes.count / c.homes).toFixed(1)} per home` : ""}` }), how: "Secure storage at every building = 1 point." },
  { id: "2.B.3", p: "cycle", name: "Cycle access in buildings", max: 1, scope: "design", src: "drawing", advice: ["bikeEntrance"],
    input: { kind: "sel", label: "Bicycles can reach the storage without stairs", options: yn }, score: v => +v, how: "Yes = 1 point." },
  { id: "3.A.1", p: "connect", name: "Small blocks", max: 10, scope: "design", src: "drawing", advice: ["throughRoute"],
    input: { kind: "num", label: "Longest block length between public routes (m)" }, score: v => v <= 0 ? 0 : v < 110 ? 10 : v < 130 ? 6 : v < 150 ? 2 : 0, how: "Under 110 m = 10, under 130 m = 6, under 150 m = 2 points." },
  { id: "3.B.1", p: "connect", name: "Prioritized connectivity", max: 5, scope: "design", src: "drawing", advice: ["throughRoute"],
    input: { kind: "num", label: "Walking and cycling intersections ÷ car intersections" }, score: v => v >= 2 ? 5 : v >= 1.5 ? 3 : v > 1 ? 1 : 0, how: "Ratio 2 or more = 5, 1.5 = 3, above 1 = 1 point." },
  { id: "4.A.1", p: "transit", name: "Walking distance to transit", max: 0, req: true, scope: "location", src: "open data", advice: ["mobilityHub"],
    auto: (i, c) => {
      if (!c.stops.length) return null;
      const met = !!((c.rapid && c.rapid.d <= 1000) || (c.local && c.local.d <= 500 && c.rapidNear));
      return { met, points: null, text: c.rapid && c.rapid.d <= 1000 ? `${c.rapid.name} (${c.rapid.kind}) ${fm(c.rapid.d)} m in a straight line` : c.local && c.local.d <= 500 ? `${c.local.name} (${c.local.kind}) ${fm(c.local.d)} m${c.rapidNear ? ", linking to rapid transit" : ", no rapid transit found to link to"}` : "No train or metro within 1 km, and no tram or bus stop within 500 m" };
    }, how: "Requirement, no points: rapid transit (train, metro) within 1 km walking, or another service within 500 m that links to rapid transit. ITDP also asks for a service every 15 minutes from 7:00 to 22:00; check the timetable." },
  { id: "5.A.1", p: "mix", name: "Complementary uses", max: 8, scope: "design", src: "project", advice: ["plinthUse"],
    input: { kind: "sel", role: "param", label: "The main use differs from the area around (e.g. homes in an area of mostly offices)", options: yn },
    auto: (i, c) => {
      if (!(c.resFloor + c.nonFloor)) return null;
      const share = c.resFloor / (c.resFloor + c.nonFloor), internal = share >= 0.15 && share <= 0.85, ctxOk = i.m["5.A.1"] === "1";
      return { points: internal && ctxOk ? 8 : internal ? 5 : ctxOk ? 3 : 0, text: `Homes are ${Math.round(share * 100)}% of the floor area${internal ? " (mixed: 15 to 85%)" : ""}${i.m["5.A.1"] == null || i.m["5.A.1"] === "" ? "; contrast with the area not answered" : ctxOk ? "; differs from the area" : ""}` };
    }, how: "Mixed within the project (homes 15 to 85% of floor area) and different from the area = 8; mixed only = 5; different from the area only = 3." },
  { id: "5.A.2", p: "mix", name: "Access to local services", max: 3, scope: "location", src: "open data", advice: ["plinthUse"],
    auto: (i, c) => {
      const n = c.near; if (!n) return null;
      const ok = [["fresh food", n.groceries, 500], ["school", n.childcare, 1000], ["health care or pharmacy", n.health, 1000]].map(([l, d, max]) => [l, d, d != null && d <= max]);
      return { points: ok.filter(x => x[2]).length, text: ok.map(([l, d, y]) => `${l} ${d == null ? "not found" : fm(d) + " m"}${y ? "" : " (too far)"}`).join(", ") };
    }, how: "1 point each: fresh food within 500 m, a primary school within 1 km, health care or a pharmacy within 1 km. Straight-line distance from the plot centre." },
  { id: "5.A.3", p: "mix", name: "Access to parks and playgrounds", max: 1, scope: "location", src: "open data", advice: ["greenLink"],
    auto: (i, c) => {
      const park = i.green && i.green.parks.find(p => p.ha >= 0.03 && p.d <= 500), play = c.near && c.near.green != null && c.near.green <= 500;
      if (!i.green && !c.near) return null;
      return { points: park || play ? 1 : 0, text: park ? `${park.name || "Green space"}, ${park.ha.toFixed(1)} ha, ${fm(park.d)} m` : play ? `Park or playground ${fm(c.near.green)} m` : "No park or playground of 300 m² within 500 m" };
    }, how: "A park or playground of 300 m² or more within 500 m = 1 point." },
  { id: "5.B.1", p: "mix", name: "Affordable housing", max: 8, scope: "design", src: "project", advice: ["affordableHomes"],
    auto: (i, c) => {
      if (!c.homes) return { points: 8, text: "No homes in the project (ITDP gives full points)" };
      const pct = c.affordable / c.homes * 100;
      return { points: pct >= 50 ? 8 : pct >= 35 ? 6 : pct >= 20 ? 4 : pct >= 10 ? 2 : pct >= 1 ? 1 : 0, text: `${Math.round(pct)}% social or mid-rent (${fm(c.affordable)} of ${fm(c.homes)} homes)` };
    }, how: "Share of affordable homes: 50% = 8, 35% = 6, 20% = 4, 10% = 2, 1% = 1 point. Here social rent and mid-rent count as affordable." },
  { id: "5.B.2", p: "mix", name: "Housing preservation", max: 3, scope: "design", src: "project", advice: [], nl: "New development area: no homes to preserve. Change it below only if homes stood on the site.", nlKeepInput: true,
    input: { kind: "sel", role: "override", label: "Homes on the site before", options: KEEP3 },
    auto: (i, c) => c.wasEmpty ? { points: 3, text: "Assumed: no homes stood on the site (new build or extension). Change it if they did.", assumed: true } : null,
    score: v => ({ none: 3, kept: 3, near: 2, no: 0 })[v], how: "None before, or all kept or rehoused within 250 m = 3; within 500 m = 2. Gold needs the full 3 points." },
  { id: "5.B.3", p: "mix", name: "Business and service preservation", max: 2, scope: "design", src: "project", advice: [], nl: "New development area: no businesses to preserve. Change it below only if there were.", nlKeepInput: true,
    input: { kind: "sel", role: "override", label: "Businesses on the site before", options: KEEP2 },
    auto: (i, c) => c.wasEmpty ? { points: 2, text: "Assumed: no businesses on the site. Change it if there were.", assumed: true } : null,
    score: v => ({ none: 2, kept: 2, no: 0 })[v], how: "None before, or all kept or moved within 500 m = 2 points." },
  { id: "6.A.1", p: "densify", name: "Non-residential density", max: 7, scope: "design", src: "project", advice: ["plinthUse"],
    input: { kind: "num", role: "param", label: "Best-practice non-residential FSI (a recent comparable project)" },
    auto: (i, c) => {
      if (!c.plotM2 || !(c.resFloor + c.nonFloor)) return null;
      const share = c.resFloor / (c.resFloor + c.nonFloor);
      if (share >= 0.85) return c.resPts == null ? null : { points: Math.min(7, c.resPts), text: `Homes are ${Math.round(share * 100)}% of the floor area, so ITDP takes the points of 6.A.2 (up to 7)` };
      const base = +i.m["6.A.1"], fsi = c.nonFloor / c.plotM2;
      if (!base) return { points: null, text: `Non-residential FSI ${fsi.toFixed(2)}; enter a baseline to score` };
      const hi = fsi > base, eq = fsi >= base * 0.95;
      return { points: hi ? (c.close ? 7 : 5) : eq ? (c.close ? 3 : 2) : 0, text: `Non-residential FSI ${fsi.toFixed(2)} against ${base} (${c.close ? "within" : "beyond"} 500 m of the station)` };
    }, how: "Above the baseline = 7 within 500 m of the station, 5 farther; within 5% below = 3 or 2. Projects of 85% homes or more take the 6.A.2 points." },
  { id: "6.A.2", p: "densify", name: "Residential density", max: 8, scope: "design", src: "project", advice: ["addHomes"],
    input: { kind: "num", role: "param", label: "Best-practice homes per ha (a recent comparable project)" },
    auto: (i, c) => c.resPts == null ? null : { points: c.resPts, text: c.resText }, how: "Above the baseline = 8 within 500 m of the station, 6 farther; within 5% below = 4 or 2. ITDP compares with a local best-practice project." },
  { id: "7.A.1", p: "compact", name: "Urban site", max: 8, scope: "location", src: "drawing", advice: [],
    input: { kind: "sel", label: "Sides of the plot next to built-up land (parks and water count)", options: [["4", "4 sides"], ["3", "3 sides"], ["2", "2 sides"], ["1", "1 side"], ["0", "None"]] },
    score: v => ({ 4: 8, 3: 6, 2: 4, 1: 2, 0: 0 })[v], how: "4 sides = 8, 3 = 6, 2 = 4, 1 = 2 points. Split an irregular plot into four equal parts of its boundary." },
  { id: "7.B.1", p: "compact", name: "Transit options", max: 2, scope: "location", src: "open data", advice: [],
    input: { kind: "num", role: "override", label: "Your count of other lines within 1 km (every 20 min or better)" }, score: v => Math.min(2, Math.max(0, Math.round(v))),
    auto: (i, c) => c.stops.length ? { points: Math.min(2, c.otherModes.length), text: c.otherModes.length ? `Other modes within 1 km: ${c.otherModes.join(", ")}` : "No other transit mode within 1 km" } : null,
    how: "1 point per other line within 1 km walking with a service every 20 minutes or better, up to 2. The scan counts modes, not lines, and does not check frequency." },
  { id: "8.A.1", p: "shift", name: "Off-street parking", max: 8, scope: "design", src: "project", advice: ["mobilityHub", "unbundleParking"],
    auto: (i, c) => c.plotM2 ? (pct => ({ points: pct <= 10 ? 8 : pct <= 15 ? 7 : pct <= 20 ? 6 : pct <= 25 ? 5 : pct <= 30 ? 4 : pct <= 40 ? 2 : 0, text: `${fm(c.parkM2)} m² of parking = ${Math.round(pct)}% of the plot (all garage floors count)` }))(c.parkM2 / c.plotM2 * 100) : null,
    how: "Parking area as share of the site: 10% or less = 8, 15% = 7, 20% = 6, 25% = 5, 30% = 4, 40% = 2 points. Uses the m² per space from step 4; driveways not included." },
  { id: "8.A.2", p: "shift", name: "Driveway density", max: 1, scope: "design", src: "drawing", advice: [],
    input: { kind: "num", label: "Driveways crossing the footpath per 100 m of frontage" }, score: v => v <= 2 ? 1 : 0, how: "2 or fewer per 100 m = 1 point." },
  { id: "8.A.3", p: "shift", name: "Roadway area", max: 6, scope: "design", src: "drawing", advice: ["throughRoute"],
    input: { kind: "pct", label: "Roads for motor traffic as share of the site (%)" }, score: v => v <= 15 ? 6 : v <= 20 ? 3 : 0, how: "15% or less = 6, 20% or less = 3 points." }
];
export const ITDP_BANDS = [["Gold", 86], ["Silver", 71], ["Bronze", 56]];

// i: { r, state, reach, cbs, green, bikes, walkKmh, plotM2, fsi }
export function todScore(i) {
  const { r, state, reach, cbs } = i, loc = state.loc, m = state.tod.m || {};
  const stops = loc.stops || [];
  const by = k => stops.filter(s => k.includes(s.kind)).sort((a, b) => a.d - b.d)[0];
  const rapid = by(["train", "metro"]), local = by(["tram", "bus"]);
  const primary = rapid && rapid.d <= 1000 ? rapid : local;
  const homes = r.nHomes, plotM2 = i.plotM2;
  const resFloor = r.gbo / (+state.project.bvoFactor || 0.8), nonFloor = r.bvo;
  const affordable = r.homes.filter(h => h.cat === "social" || h.cat === "mid").reduce((a, h) => a + h.n, 0);
  const close = !!(primary && primary.d <= 500);
  // 6.A.2 first: 6.A.1 may borrow its points.
  let resPts = null, resText = "";
  if (plotM2 && homes) {
    const dph = homes / (plotM2 / 1e4), hh = (cbs && cbs.householdSize) || 2.1;
    const own = +m["6.A.2"], base = own || UN_HABITAT_RES_HA / hh;
    const hi = dph > base, eq = dph >= base * 0.95;
    resPts = hi ? (close ? 8 : 6) : eq ? (close ? 4 : 2) : 0;
    resText = `${fm(dph)} homes per ha against ${own ? `your baseline of ${fm(own)}` : `${fm(base)} (fallback: ${UN_HABITAT_RES_HA} residents per ha ÷ ${hh} per home; enter a local baseline)`}, ${close ? "within" : "beyond"} 500 m of ${primary ? primary.name : "a stop"}`;
  }
  const c = { stops, rapid, local, primary, close, homes, plotM2, resFloor, nonFloor, affordable, resPts, resText,
    rapidNear: !!rapid || !!(reach && reach.bikeTrain.length),
    near: reach && reach.near, bikesOk: homes ? i.bikes.count >= homes : i.bikes.count > 0,
    wasEmpty: state.project.type === "new" || state.project.type === "topup",
    parkM2: r.cost.rows.reduce((a, x) => a + x.after * x.unitArea, 0),
    otherModes: [...new Set(stops.filter(s => s.d <= 1000 && s !== primary && s.kind !== (primary && primary.kind)).map(s => s.kind))] };

  const metrics = ITDP_METRICS.map(d => {
    const raw = m[d.id], has = raw != null && raw !== "";
    const role = d.input ? d.input.role || "value" : null;
    let res = d.auto ? d.auto({ ...i, m }, c) : null;
    // Metrics that Dutch standards already cover, or that do not apply to new areas: full points, not measured.
    if (d.nl) res = { points: d.max, text: d.nl, nl: true };
    if (has && (role === "value" || role === "override") && (!d.nl || d.nlKeepInput)) {
      const v = d.input.kind === "sel" ? raw : +raw;
      res = { points: d.score(v), text: `Your value: ${d.input.kind === "sel" ? d.input.options.find(o => o[0] === raw)[1] : raw + (d.input.kind === "pct" ? "%" : "")}`, mine: true };
    }
    if (d.req) return { ...d, points: null, met: res ? res.met : null, text: res ? res.text : "Pick a location first" };
    return { ...d, points: res && res.points != null ? res.points : null, text: res ? res.text : d.src === "drawing" ? "Measure from the drawing" : "Needs more data", assumed: !!(res && res.assumed), nlDone: !!(res && res.nl) };
  });
  const sum = a => a.reduce((x, y) => x + y, 0);
  const known = metrics.filter(x => x.points != null);
  const total = sum(known.map(x => x.points)), measured = sum(known.map(x => x.max)), open = 100 - measured;
  const req = metrics.find(x => x.req).met;
  const pts = id => metrics.find(x => x.id === id).points;
  const goldOk = pts("5.B.2") === 3 && (pts("5.B.1") || 0) >= 2;
  const band = x => req === false ? null : x >= 86 ? (goldOk ? "Gold" : "Silver") : x >= 71 ? "Silver" : x >= 56 ? "Bronze" : null;
  const locM = metrics.filter(x => x.scope === "location" && !x.req), locKnown = locM.filter(x => x.points != null);
  const principles = PRINCIPLES.map(([key, label, max]) => {
    const ms = metrics.filter(x => x.p === key), k = ms.filter(x => x.points != null);
    return { key, label, max, score: k.length ? sum(k.map(x => x.points)) : null, measured: sum(k.map(x => x.max)), metrics: ms,
      advice: [...new Set(ms.filter(x => (x.points != null && x.points < x.max) || (x.req && x.met === false)).flatMap(x => x.advice))] };
  });
  return { principles, metrics, total, measured, open, max: 100, req, goldOk, low: band(total), high: band(total + open),
    missing: metrics.filter(x => x.points == null && !x.req).length,
    location: { got: sum(locKnown.map(x => x.points)), max: LOCATION_MAX, measured: sum(locKnown.map(x => x.max)) } };
}

// Simplified node-place position: both values 0 to 1 from the scan, not the provincial models.
export function nodePlace(i) {
  const { reach, cbs, state } = i, stops = state.loc.stops || [];
  const near = stops.filter(s => s.kind !== "bus" && s.d <= 800);
  const rapid = stops.some(s => (s.kind === "train" || s.kind === "metro") && s.d <= 1000);
  const kinds = new Set(near.map(s => s.kind));
  // Each part: its 0-1 value, what it is measured from, and whether the project changes it.
  const nodeParts = [
    { label: "Train or metro within 1 km", v: rapid ? 1 : 0, raw: rapid ? "yes" : "no" },
    { label: "Rail, metro and tram stops within 800 m", v: Math.min(near.length / 10, 1), raw: `${near.length} of 10` },
    { label: "Kinds of rail transit within 800 m", v: kinds.size / 3, raw: `${kinds.size} of 3` },
    reach ? { label: "Train stations by bike", v: Math.min(reach.bikeTrain.length / 3, 1), raw: `${reach.bikeTrain.length} of 3` } : null
  ].filter(Boolean);
  const am = reach && reach.amenities;
  const resHa = i.plotM2 ? i.r.nHomes * ((cbs && cbs.householdSize) || 2.1) / (i.plotM2 / 1e4) : null;
  const placeParts = [
    am ? { label: "Daily needs on foot", v: am.filter(a => a.walk).length / am.length, raw: `${am.filter(a => a.walk).length} of ${am.length}` } : null,
    cbs && cbs.addressDensity ? { label: "Address density around (CBS)", v: Math.min(cbs.addressDensity / 2500, 1), raw: `${Math.round(cbs.addressDensity)} per km² of 2,500` } : null,
    resHa != null ? { label: "Residents per ha on the plot", v: Math.min(resHa / UN_HABITAT_RES_HA, 1), raw: `${Math.round(resHa)} of ${UN_HABITAT_RES_HA}`, project: true } : null,
    i.fsi != null ? { label: "Floor area ratio on the plot (FSI)", v: Math.min(i.fsi / FSI_FULL, 1), raw: `${i.fsi.toFixed(2)} of ${FSI_FULL}`, project: true } : null
  ].filter(Boolean);
  const avg = a => a.length ? a.reduce((x, y) => x + y.v, 0) / a.length : null;
  const n = avg(nodeParts), p = avg(placeParts);
  if (n == null || p == null) return null;
  const placeBefore = avg(placeParts.filter(x => !x.project));
  const kind = n > 0.8 && p > 0.8 ? ["stress", "Stress: busy node and busy place. Keep the station area working: space for walking and cycling, no extra car traffic."]
    : n < 0.35 && p < 0.35 ? ["dependence", "Dependence: little transit and little going on. Car use stays high; keep parking flexible and argue for better transit."]
    : n - p > 0.2 ? ["node", "Unsustained node: transit is better than the place uses. Build denser and add homes, jobs and daily needs."]
    : p - n > 0.2 ? ["place", "Unsustained place: the place asks more than transit offers. Add a mobility hub and bike links, and argue for better transit."]
    : ["balance", "Balanced: transit and place match. Keep both growing together."];
  return { node: n, place: p, placeBefore, nodeParts, placeParts, noPlot: !i.plotM2, kind: kind[0], text: kind[1] };
}
const FSI_FULL = 2.5; // floor area ratio counted as fully urban (Dutch inner-city blocks reach 2 to 4)

// Green check: park access (3-30-300 and WHO), green cover around, green on the plot, climate flags.
export function greenCheck(i) {
  const { green, state } = i, t = state.tod, failed = !green && state.loc.errors.green;
  const parks = green ? green.parks : [];
  const big = parks.find(p => p.ha >= 0.5), any = parks[0];
  const roof = +t.roofM2 || 0, unpaved = +t.unpavedM2 || 0;
  const plotM2 = i.plotM2;
  const greenPct = plotM2 ? (roof + unpaved) / plotM2 * 100 : null;
  const roofLitres = roof * 60; // example capacity of 60 litres per m², from Den Haag's rainwater subsidy page
  const items = [
    { key: "park", label: "Park of 0.5 ha or more within 300 m", ok: big ? big.d <= 300 : green ? false : null,
      text: big ? `${big.name || "Unnamed park"}, ${big.ha.toFixed(1)} ha, ${big.d} m away${any !== big ? `; nearest green of any size ${any.d} m` : ""}` : green ? "No park of 0.5 ha or more within 1 km" : failed || "Loading green space…",
      advice: green && !(big && big.d <= 300) ? ["greenLink"] : [] },
    { key: "cover", label: "30% green cover within 300 m", ok: green ? green.coverPct >= 30 : null,
      text: green ? `${green.coverPct.toFixed(0)}% green cover (OpenStreetMap; tree canopy itself is not mapped)` : failed || "Loading…",
      advice: green && green.coverPct < 30 ? ["streetTrees", "unpave"] : [] },
    { key: "plot", label: "Green on the plot", ok: greenPct == null ? null : greenPct >= 30,
      text: plotM2 ? `${greenPct.toFixed(0)}% of the plot (green roof ${roof} m² + unpaved ground ${unpaved} m²)${roof ? `; the roof stores about ${Math.round(roofLitres).toLocaleString("en-GB")} litres` : ""}` : "Draw the plot outline, then enter the green areas",
      advice: greenPct != null && greenPct < 30 ? ["greenRoof", "unpave"] : [] },
    { key: "heat", label: "Heat stress at the plot", ok: t.climate.heat == null ? null : !t.climate.heat, text: t.climate.heat == null ? "Check the Klimaateffectatlas and tick below" : t.climate.heat ? "Heat stress flagged" : "No heat stress flagged",
      advice: t.climate.heat ? ["greenRoof", "streetTrees"] : [] },
    { key: "flood", label: "Flooding after heavy rain", ok: t.climate.flood == null ? null : !t.climate.flood, text: t.climate.flood == null ? "Check the Klimaateffectatlas and tick below" : t.climate.flood ? "Water nuisance flagged" : "No water nuisance flagged",
      advice: t.climate.flood ? ["rainwater", "unpave", "greenRoof"] : [] }
  ];
  return { items, parks, big, roofLitres, greenPct };
}

// Every advised measure, once, with the schemes that may pay for it here.
export function advisedMeasures(tod, green, gemeentecode, extra = []) {
  const ids = [...new Set([...tod.principles.flatMap(p => p.advice), ...green.items.flatMap(g => g.advice), ...extra])];
  return ids.filter(id => MEASURES[id]).map(id => ({ id, ...MEASURES[id], funding: fundingFor(id, gemeentecode),
    from: [...tod.principles.filter(p => p.advice.includes(id)).map(p => p.label), ...green.items.filter(g => g.advice.includes(id)).map(g => g.label)] }));
}

// One line for the band: what it is now, and the best it can still become.
export function bandText(tod) {
  if (tod.req === false) return "No band: 4.A.1 not met (no transit within walking distance)";
  const now = tod.low || "Below Bronze";
  if (!tod.open) return tod.low ? `${tod.low}` : "Below Bronze (under 56 points)";
  return tod.high && tod.high !== tod.low ? `${now} now; ${tod.high} still possible with ${tod.open} points open` : `${now}; ${tod.open} points still open`;
}
