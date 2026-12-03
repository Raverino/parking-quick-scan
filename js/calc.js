// The calculator: generic for every municipality. All numbers come from the rule card (C),
// the national rules (N) and the parking types (T); nothing here names a city.
import { num, ROUND, MPG, SHARED_USER_KG } from "./rules/national.js";

export { num };
export const up = ROUND.up;

export function compute(C, N, T, project, loc, measures, parking) {
  const zone = loc.zone in C.zones ? loc.zone : C.defaultZone;
  const flags = loc.flags || {};
  const ctx = { zone, loc, project, flags, paid: !!(loc.paid || loc.paidPlanned) };
  const excluded = C.excluded(loc, flags);

  const homes = project.homes.map(row => { const n = num(row.n), h = C.homeNorm(row, ctx); return { ...row, ...h, n, cars: n * h.car, visits: n * h.visit, bikes: n * (h.bike || 0) }; });
  const nHomes = homes.reduce((a, h) => a + h.n, 0);
  const gbo = homes.reduce((a, h) => a + h.n * h.gboEach, 0);
  const uses = project.nonRes.map(u => {
    const def = C.nonRes[u.use], qty = num(u.qty);
    if (!def) return { ...u, def: null, qty, norm: null, gross: 0, missing: true };
    const norm = def.car[zone];
    return { ...u, def, qty, norm, gross: norm == null ? 0 : qty / def.per * norm, notAllowed: norm == null };
  });
  const small = C.smallBefore(ctx, homes, uses);
  const grossRes = small.homes ? 0 : homes.reduce((a, h) => a + h.cars, 0);
  const grossVisit = small.homes ? 0 : homes.reduce((a, h) => a + h.visits, 0);
  if (small.nonRes) uses.forEach(u => { u.gross = 0; });
  const grossNon = uses.reduce((a, u) => a + u.gross, 0);

  // Location bonus, then the played measure cards (on the residents' demand).
  const bonus = excluded ? { pct: 0, best: null, stops: [], text: excluded } : C.locationBonus(ctx);
  const transit = bonus.pct;
  const levels = measures.levels || {};
  let measuresOut = Object.entries(C.measures).map(([id, m]) => {
    const cap = excluded ? 0 : m.cap(ctx);
    return { id, m, cap, level: num(levels[id]), pct: Math.min(num(levels[id]), cap) };
  });
  const mSum = measuresOut.reduce((a, x) => a + x.pct, 0);
  const resPct = Math.min(C.combinedCap, transit + mSum);
  const scale = mSum > 0 ? Math.max(0, resPct - transit) / mSum : 0;
  const capped = transit + mSum > C.combinedCap;
  measuresOut = measuresOut.map(x => {
    const pct = x.pct * scale, replaced = grossRes * pct / 100;
    if (x.m.inTotal) {
      // Rotterdam art. 12: one shared-car space replaces `ratio` spaces and is itself part of the requirement,
      // so each shared car removes ratio − 1 spaces net. Only the first carPart % needs cars; the rest is MaaS.
      const carRepl = grossRes * Math.min(pct, x.m.carPart ?? pct) / 100;
      const units = carRepl > 0 ? up(carRepl / (x.m.ratio - 1) - 1e-9) : 0;
      return { ...x, pct, replaced, units, added: 0, inside: units };
    }
    const units = pct > 0 && x.m.ratio ? up(replaced / x.m.ratio - 1e-9) : 0;
    return { ...x, pct, replaced, units, added: x.m.adds ? units : 0, inside: 0 };
  });
  const replaced = measuresOut.reduce((a, x) => a + x.replaced, 0);
  const sharedInside = measuresOut.reduce((a, x) => a + x.inside, 0);
  const sharedCars = measuresOut.reduce((a, x) => a + x.added, 0) + sharedInside;
  const extraBikes = measuresOut.filter(x => x.m.kind === "bikes").reduce((a, x) => a + x.units, 0);
  const cargoBikes = measuresOut.filter(x => x.m.kind === "cargo").reduce((a, x) => a + x.units, 0);
  const privRes = Math.max(0, grossRes * (1 - resPct / 100) - sharedInside);
  const visitNet = grossVisit * (1 - transit / 100);
  uses.forEach(u => { u.net = u.gross * (1 - transit / 100); });
  const netNon = uses.reduce((a, u) => a + u.net, 0);

  // Presence through the day. Shared cars count at 100% in every slot.
  const vp = C.visitorsPresence || C.slots.map(() => 0);
  const slotsFor = (res, visit, sh, list, key) => C.residentsPresence.map((p, i) => {
    const r = res * p / 100, v = visit * vp[i] / 100;
    const parts = list.map(u => u.def ? u[key] * u.def.presence[i] / 100 : 0);
    const n = parts.reduce((a, b) => a + b, 0);
    return { i, res: r, visit: v, sh, non: n, total: r + v + sh + n, parts };
  });
  const slots = slotsFor(privRes, visitNet, sharedCars, uses, "net");
  const peak = slots.reduce((a, b) => (b.total > a.total ? b : a), slots[0]);
  const hasNon = grossNon > 0 || grossVisit > 0;
  const mixedOk = hasNon && !!measures.openToAll;

  // Netting against the existing situation.
  let streetCredit = 0, onSite = 0, oldReq = 0;
  if (project.type === "transform" || project.type === "demolish") {
    onSite = num(project.existingOnSite);
    if (!project.vacant5y) {
      const old = (project.oldUses || []).map(o => {
        if (o.use === "homes") return { req: num(o.qty) * C.oldHomeNorm(zone), presence: C.residentsPresence };
        const d = C.nonRes[o.use]; if (!d) return { req: 0, presence: C.residentsPresence };
        return { req: num(o.qty) / d.per * (d.car[zone] || 0), presence: d.presence };
      });
      oldReq = old.reduce((a, o) => a + o.req, 0);
      // Old requirement counted at the new project's busiest moment.
      streetCredit = old.reduce((a, o) => a + o.req * o.presence[peak.i] / 100, 0);
    }
  }

  // With a combined cap (Den Haag art. 3:3), the shared garage cannot push the residents below it.
  let mixed = mixedOk ? peak.total : null;
  if (mixed != null && C.combinedCap < 100) {
    const floor = grossRes * (1 - C.combinedCap / 100) - (peak.res + peak.sh);
    if (floor > 0) mixed += floor;
  }
  const baselineSlots = slotsFor(grossRes, grossVisit, 0, uses, "gross");
  const raw = { baseline: grossRes + grossVisit + grossNon, separate: privRes + sharedCars + visitNet + netNon, mixed };
  const chosenRaw = mixed != null && mixed <= raw.separate ? mixed : raw.separate;
  const smallAll = C.smallAfter(ctx, Math.max(0, (mixed ?? peak.total) - streetCredit - onSite));
  const R0 = C.round;
  const toBuild = v => v == null ? null : smallAll ? 0 : R0(Math.max(0, v - streetCredit - onSite));
  const required = { baseline: R0(raw.baseline), separate: R0(raw.separate), mixed: mixed == null ? null : R0(mixed) };
  const build = { baseline: toBuild(raw.baseline), separate: toBuild(raw.separate), mixed: toBuild(mixed) };
  const chosenKey = build.mixed != null && build.mixed <= build.separate && mixed <= raw.separate ? "mixed" : "separate";
  const saved = build.baseline - build[chosenKey];

  const cost = costs(T, parking, build.baseline, build[chosenKey]);
  cost.m2Removed = cost.plotFreed + cost.floorFreed;

  // EV charging (Bbl) on the spaces that are built, split by use.
  const chosen = build[chosenKey];
  const resShare = raw.separate > 0 ? (privRes + sharedCars + visitNet) / raw.separate : 1;
  const resSpaces = Math.round(chosen * resShare), nonSpaces = chosen - resSpaces;
  const officeNet = uses.filter(u => u.def && u.def.office).reduce((a, u) => a + u.net, 0);
  const officeSpaces = netNon > 0 ? Math.round(nonSpaces * officeNet / netNon) : 0;
  const E = N.ev;
  const evRes = resSpaces > E.res.over ? { cp: E.res.chargePoints, pre: up(resSpaces * E.res.preCabled) } : { cp: 0, pre: 0 };
  evRes.duct = Math.max(0, resSpaces - evRes.cp - evRes.pre);
  const evNon = { cp: 0, pre: 0 };
  if (nonSpaces > E.nonRes.over) {
    evNon.cp = up(officeSpaces / E.nonRes.officePerSpaces) + up((nonSpaces - officeSpaces) / E.nonRes.perSpaces);
    evNon.pre = Math.max(0, up(nonSpaces * E.nonRes.preCabled) - evNon.cp);
  }
  evNon.duct = Math.max(0, nonSpaces - evNon.cp - evNon.pre);
  const ev = { cp: evRes.cp + evNon.cp, pre: evRes.pre + evNon.pre, duct: evRes.duct + evNon.duct };

  const bikeBase = homes.reduce((a, h) => a + h.bikes, 0);
  const normPerHome = nHomes ? grossRes / nHomes : 0;
  const bvo = uses.reduce((a, u) => a + (u.def && u.def.unit === "m² bvo" ? u.qty : 0), 0);

  return { zone, ctx, excluded, homes, nHomes, gbo, bvo, smallHomes: small.homes, smallNonRes: small.nonRes, smallAll,
    grossRes, grossVisit, uses, grossNon, bonus, best: bonus.best, stops: bonus.stops, transit, measuresOut, capped,
    resPct, privRes, replaced, sharedCars, extraBikes, cargoBikes, visitNet, visitSpaces: visitNet, netNon, slots, baselineSlots, peak,
    hasNon, mixedOk, streetCredit, onSite, oldReq, raw, required, build, chosenKey, saved, cost, ev, resSpaces, nonSpaces,
    bikeBase, normPerHome, art9: homes.some(h => h.art9) };
}

// The planned spaces per parking type come from the user (in spaces; m² follow from m² per space).
// The spaces the measures remove are valued at the most expensive type in the plan: without the
// measures, those spaces would have been built there. With nothing planned yet, the first type is assumed.
export function costs(T, parking, baseN, chosenN) {
  const keys = Object.keys(T);
  const after = keys.map(k => Math.round(num((parking.spaces || {})[k])));
  const placed = after.reduce((a, b) => a + b, 0);
  const used = keys.map((k, i) => i).filter(i => after[i] > 0);
  const removedIdx = (used.length ? used : [0]).reduce((a, i) => num(parking.cost[keys[i]]) > num(parking.cost[keys[a]]) ? i : a);
  const removed = Math.max(0, baseN - chosenN);
  const before = after.map((n, i) => n + (i === removedIdx ? removed : 0));
  const rows = keys.map((k, i) => ({ key: k, label: T[k].label, before: before[i], after: after[i],
    unitCost: num(parking.cost[k]), unitArea: num(parking.area[k]), co2m2: num((parking.co2 || {})[k] ?? T[k].co2m2), freesPlot: T[k].freesPlot }))
    .filter(r => r.before > 0 || r.after > 0);
  const total = f => rows.reduce((a, r) => a + f(r), 0);
  return {
    rows, placed, required: chosenN, toPlace: chosenN - placed, removedKey: keys[removedIdx], removedLabel: T[keys[removedIdx]].label,
    removedUnitCost: num(parking.cost[keys[removedIdx]]), assumedType: !used.length,
    plannedM2: total(r => r.after * r.unitArea), plannedCost: total(r => r.after * r.unitCost),
    before: total(r => r.before * r.unitCost),
    after: total(r => r.after * r.unitCost),
    saved: total(r => (r.before - r.after) * r.unitCost),
    plotFreed: total(r => r.freesPlot ? (r.before - r.after) * r.unitArea : 0),
    floorFreed: total(r => !r.freesPlot ? (r.before - r.after) * r.unitArea : 0),
    co2Saved: total(r => (r.before - r.after) * r.unitArea * r.co2m2)
  };
}

// Embodied carbon avoided and its indicative effect on the climate share of the MPG.
export function carbon(r, project, opts = {}) {
  const kg = r.cost.co2Saved;
  const price = opts.shadowPrice ?? MPG.shadowPrice;
  const homesBvo = r.gbo / (num(project.bvoFactor) || 0.8);
  const bvo = homesBvo + r.bvo;
  const mpg = bvo > 0 ? kg * price / (bvo * MPG.years) : 0;
  const carsNotOwned = r.measuresOut.filter(m => m.m.kind === "car").reduce((a, m) => a + m.replaced, 0);
  return { kg, mpg, bvo, price, carsNotOwned, userKg: SHARED_USER_KG.map(x => x * carsNotOwned) };
}

// Shared-mobility business case: what the measures may cost before they cost more than the parking they replace.
export function business(r, C, opts = {}) {
  const years = num(opts.years) || C.contractYears, months = years * 12;
  const rate = num(opts.rate) / 100, mr = Math.pow(1 + rate, 1 / 12) - 1;
  const annuity = mr > 0 ? (1 - Math.pow(1 + mr, -months)) / mr : months; // present value of €1 per month
  const units = r.measuresOut.filter(m => m.units > 0 && m.m.kind !== "bikes").map(m => ({ id: m.id, label: m.m.label, unit: m.m.unit, kind: m.m.kind, n: m.units, quote: num((opts.quotes || {})[m.id]) }));
  const vehicles = units.reduce((a, u) => a + u.n, 0);
  // Only the spaces these vehicles replace (net of their own spaces), at the average cost of a removed space.
  const perSpace = r.saved ? r.cost.saved / r.saved : 0;
  const spaces = r.measuresOut.filter(m => m.units > 0 && m.m.kind !== "bikes").reduce((a, m) => a + m.replaced - m.added, 0);
  const saved = Math.max(0, spaces) * perSpace;
  const breakEven = vehicles ? saved / (vehicles * annuity) : null;
  const app = r.measuresOut.some(m => m.pct > 0 && m.m.app) ? num(opts.appQuote) : 0;
  const quoted = units.length && units.every(u => u.quote > 0);
  const monthly = units.reduce((a, u) => a + u.n * u.quote, 0) + app;
  const contractPV = monthly * annuity;
  return { years, months, rate: rate * 100, annuity, units, vehicles, spaces, perSpace, saved, breakEven, quoted, monthly, contractPV,
    net: saved - contractPV, perHome: r.nHomes ? monthly / r.nHomes : 0, app };
}

// Bicycle storage: the required spaces split by the municipality's size categories, an estimate of the
// floor area they need (space + half the aisle, rows on both sides), checked against the area in the design.
const GENERIC_BIKE_CATS = [
  { key: "regular", label: "Regular space (rack)", share: 0.9, w: 0.4, l: 2.0, tiers: true },
  { key: "wide", label: "Wide space (cargo bike, bike with trailer)", share: 0.1, w: 1.0, l: 2.0 }
];
export function bikes(r, C, opts = {}) {
  const base = C.bikeNorm ? r.bikeBase + r.extraBikes : r.nHomes * 2;
  const count = Math.round(num(opts.count) || base);
  const cats = C.bikeCategories || GENERIC_BIKE_CATS;
  const aisle = num(opts.aisle) || (C.bikeAisle ? C.bikeAisle[0] : 3.0);
  const twoTier = !!opts.twoTier;
  // Wider categories round up, so their minimum share is never missed; regular spaces take the rest.
  const ns = cats.map(c => c.share >= 0.5 ? 0 : Math.max(0, Math.ceil(count * c.share - 1e-9)));
  const fill = cats.findIndex(c => c.share >= 0.5);
  if (fill >= 0) ns[fill] = Math.max(0, count - ns.reduce((a, b) => a + b, 0));
  const rows = cats.map((c, i) => {
    const each = c.w * (c.l + aisle / 2) / (twoTier && c.tiers ? 2 : 1);
    return { key: c.key, label: c.label, share: c.share, w: c.w, l: c.l, n: ns[i], m2: each, area: ns[i] * each };
  });
  const cargoEach = 1.0 * (2.7 + aisle / 2);
  const cargoArea = r.cargoBikes * cargoEach;
  const need = rows.reduce((a, x) => a + x.area, 0) + cargoArea;
  const design = num(opts.design);
  return { base, count, placed: count, toPlace: 0, normBased: C.bikeNorm, rows, cargo: r.cargoBikes, cargoEach, cargoArea,
    aisle, twoTier, need, design, ok: design ? design >= need - 0.5 : null, area: design || need };
}
