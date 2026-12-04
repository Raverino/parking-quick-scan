// Rule card for Rotterdam. Everything municipality-specific lives here; calc.js is generic.
// Source: Beleidsregel Parkeernormen auto en fiets gemeente Rotterdam 2025 (CVDR738708),
// in force since 30 April 2025. Values read from the official text on 2 November 2026 and
// re-checked against the articles and the worked examples (toelichting) on 2 December 2026.
import { ROUND, gboOf, sizeOf } from "./national.js";

const SLOTS = ["Weekday morning", "Weekday afternoon", "Weekday evening", "Shopping evening",
  "Saturday afternoon", "Saturday evening", "Night"];

// Tabel 5 (car, per home, by gbo) and Tabel 6 (bicycle), Bijlage 2.
const SIZES = [
  { key: "lt40",   label: "Under 40 m²",    min: 0,   car: { A: 0.1, B: 0.1, C: 0.1 }, bike: 2 },
  { key: "40_65",  label: "40 to 65 m²",    min: 40,  car: { A: 0.4, B: 0.5, C: 0.6 }, bike: 2 },
  { key: "65_85",  label: "65 to 85 m²",    min: 65,  car: { A: 0.6, B: 0.8, C: 1.0 }, bike: 3 },
  { key: "85_120", label: "85 to 120 m²",   min: 85,  car: { A: 1.0, B: 1.0, C: 1.4 }, bike: 3 },
  { key: "ge120",  label: "120 m² or more", min: 120, car: { A: 1.2, B: 1.2, C: 1.8 }, bike: 4 }
];
const HOUSE_BIKE = 5, STUDENT_BIKE = 1;

// Art. 10, Tabel 2: straight-line distance bands to one stop; highest percentage counts.
const TRANSIT = {
  bands: [400, 800, 1200],
  types: {
    rc:     { label: "Rotterdam Centraal", pct: { A: [50, 40, 30], B: [50, 40, 30], C: [50, 40, 30] } },
    major:  { label: "Beurs, Blaak, Alexander or Schiedam Centrum", pct: { A: [40, 30, 20], B: [40, 30, 20], C: [40, 30, 20] } },
    train:  { label: "Other train station", pct: { A: [30, 20, 10], B: [30, 20, 10], C: [30, 20, 10] } },
    metro:  { label: "Metro or RandstadRail", pct: { A: [30, 20, 10], B: [30, 20, 10], C: [20, 10, 5] } },
    nessel: { label: "Metro Nesselande", pct: { A: [10, 5, 0], B: [10, 5, 0], C: [10, 5, 0] } },
    tram:   { label: "Tram stop", pct: { A: [30, 20, 10], B: [20, 10, 5], C: [10, 5, 0] } },
    bus:    { label: "Bus stop (no reduction)", pct: { A: [0, 0, 0], B: [0, 0, 0], C: [0, 0, 0] } }
  }
};
function classify(stop) {
  const n = (stop.name || "").toLowerCase();
  if (stop.kind === "bus") return "bus";
  if (/rotterdam centraal/.test(n)) return "rc";
  if (/^(rotterdam )?(blaak|alexander)$|^beurs$|^schiedam centrum$/.test(n)) return "major";
  if (stop.kind === "metro" && /nesselande/.test(n)) return "nessel";
  if (stop.kind === "train") return "train";
  if (stop.kind === "metro") return "metro";
  if (stop.kind === "tram") return "tram";
  return "bus";
}
function stopPct(stop, zone) {
  const t = TRANSIT.types[classify(stop)], b = TRANSIT.bands;
  const i = stop.d <= b[0] ? 0 : stop.d <= b[1] ? 1 : stop.d <= b[2] ? 2 : -1;
  return i < 0 ? 0 : t.pct[zone][i];
}

const P = { office: [100, 100, 5, 5, 0, 0, 0] };
export const ROTTERDAM = {
  id: "rotterdam",
  municipality: "Rotterdam",
  gemeentecode: "0599",
  policy: "Beleidsregel Parkeernormen auto en fiets gemeente Rotterdam 2025",
  url: "https://lokaleregelgeving.overheid.nl/CVDR738708/",
  inForce: "2025-04-30",
  checked: "2026-11-02",
  article: n => `https://lokaleregelgeving.overheid.nl/CVDR738708/1#${String(n).startsWith("bijlage") ? n : "artikel_" + String(n).replace(/[a-z]$/, "")}`,
  artLabel: n => String(n).startsWith("bijlage") ? "Bijlage 1" : `Art. ${n}`,

  // Art. 5: zone borders from Rotterdam's GIS layer "Parkeernormen gebiedstypen 2022" (the 2025 map in
  // Bijlage 1 shows the same borders); the Centrum subarea is traced from Bijlage 1 (approximate).
  zones: {
    A: { short: "Zone A", label: "A · Hoogstedelijk (high-density urban)" },
    B: { short: "Zone B", label: "B · Stadswijken (city districts)" },
    C: { short: "Zone C", label: "C · Overig (other areas)" }
  },
  defaultZone: "B",
  zoneMap: "bijlage_1",
  zoneNote: "The zone is read from Rotterdam's zone layer (Parkeernormen gebiedstypen, Gemeente Rotterdam); its borders match the 2025 map in Bijlage 1. The Centrum subarea is traced from that map and is accurate to about 50 m.",
  zoneData: "data/rotterdam_zones.json",
  subZones: { centrum: { label: "Centrum subarea", short: "Centrum" } },
  slots: SLOTS,
  residentsPresence: [50, 50, 90, 80, 60, 80, 100],
  visitorsPresence: null,
  homesMeasure: "m² gbo per home (Tabel 5)",
  round: ROUND.half,
  roundNote: "rounded to whole spaces after adding all uses: 0.50 and up rounds up (art. 3, third and fourth paragraph)",
  contractYears: 10,
  combinedCap: 100,
  walkResidents: { A: 600, B: 400, C: 100 }, // Tabel 3; other uses 900/600/300 m, bicycles 150/100/50 m
  bikeNorm: true,
  distanceBonus: true,
  bikeRuleNote: "Rotterdam sets quality rules for long-stay bicycle storage (art. 22): logical routing, roofed, closed at the sides, lockable with an easy opener, separate from non-residential users, free height 2.9 m for two-tier and 2.3 m for single-tier racks, aisles 3.0 m wide (2.1 m with consent) and at most 75 m long. The categories and their sizes must show on the drawings (art. 21).",
  // Art. 21, Tabel 4: share of the bicycle requirement per category, minimum width × length in m.
  bikeCategories: [
    { key: "regular", label: "Regular space (rack)", share: 0.6, w: 0.4, l: 2.0, tiers: true },
    { key: "wider", label: "Somewhat wider space (rack or bay)", share: 0.3, w: 0.5, l: 2.0 },
    { key: "wide", label: "Wide bay (cargo bike, scooter)", share: 0.1, w: 1.0, l: 2.0 }
  ],
  bikeAisle: [3.0, 2.1], // art. 22 g: 3.0 m, or 2.1 m with the municipality's consent
  regulatedLabel: "paid-parking area",

  // The policy has no koop/huur split. Only social rent and care homes have their own car norm;
  // student housing has its own bicycle norm and art. 9.
  categories: {
    owner:   { label: "Owner-occupied (koop)" },
    private: { label: "Private rent (vrije sector)" },
    mid:     { label: "Mid-rent (middenhuur)" },
    social:  { label: "Social rent (below the liberalisation limit)" },
    care:    { label: "Care or sheltered home, up to 100 m² gbo" },
    student: { label: "Student housing (per room)" }
  },
  categoryNote: "The norm is the same for owner-occupied, private rent and mid-rent. Only social rent (0.6), care homes up to 100 m² gbo (0.6) and student housing differ.",

  homeNorm(row, ctx) {
    const gbo = gboOf(row, ctx.project), size = sizeOf(SIZES, gbo), cat = row.cat in this.categories ? row.cat : "owner";
    let car = size.car[ctx.zone], note = "", art9 = false;
    if (cat === "social" || cat === "care") car = 0.6;
    if (cat === "care" && gbo > 100) { car = size.car[ctx.zone]; note = `Care homes above 100 m² gbo use the normal norm (${car.toFixed(2)} per home).`; }
    if (cat === "student" && ctx.project.type === "transform" && ctx.loc.paid && ctx.project.noOnSiteParking) { car = 0; art9 = true; }
    const bike = cat === "student" ? STUDENT_BIKE : row.form === "house" ? HOUSE_BIKE : size.bike;
    return { car, visit: 0, bike, sizeLabel: size.label, gboEach: gbo, note, art9 };
  },
  homeTable() {
    const z = Object.keys(this.zones);
    return {
      head: ["Size (gbo per home)", ...z.map(x => `Zone ${x}`), "Bicycles"],
      rows: [...SIZES.map(s => [s.label, ...z.map(x => s.car[x].toFixed(2)), s.bike]),
        ["Social rent; care home up to 100 m²", ...z.map(() => "0.60"), ""],
        ["House (terraced or detached)", ...z.map(() => ""), HOUSE_BIKE],
        ["Student housing (per room)", ...z.map(() => ""), STUDENT_BIKE]],
      note: "Values as in Tabel 5 of Bijlage 2; the norm rises from zone A to C."
    };
  },
  oldHomeNorm: zone => SIZES[2].car[zone],

  // Tabel 7 (car) with Tabel 9 presence percentages per time slot. unit: per 100 m² bvo unless stated.
  nonRes: {
    office:      { group: "Work", label: "Office", unit: "m² bvo", per: 100, car: { A: 0.76, B: 1.0, C: 1.2 }, presence: P.office, office: true },
    workspace:   { group: "Work", label: "Business centre or studios", unit: "m² bvo", per: 100, car: { A: 0.72, B: 0.8, C: 0.8 }, presence: P.office },
    bizIntens:   { group: "Work", label: "Business, many staff, few visitors", unit: "m² bvo", per: 100, car: { A: 0.67, B: 1.2, C: 2.0 }, presence: P.office },
    bizExtens:   { group: "Work", label: "Business, few staff, few visitors", unit: "m² bvo", per: 100, car: { A: 0.19, B: 0.3, C: 0.6 }, presence: [100, 100, 5, 5, 10, 0, 0] },
    services:    { group: "Shops", label: "Commercial services, offices with a counter", unit: "m² bvo", per: 100, car: { A: 1.2, B: 2.0, C: 2.5 }, presence: [100, 100, 5, 75, 0, 0, 0] },
    retail:      { group: "Shops", label: "Shop (incl. second-hand shop, pharmacy)", unit: "m² bvo", per: 100, car: { A: 0.38, B: 2.5, C: 2.5 }, presence: [30, 60, 10, 75, 100, 0, 0] },
    supermarket: { group: "Shops", label: "Supermarket", unit: "m² bvo", per: 100, car: { A: 0.38, B: 2.5, C: 2.8 }, presence: [30, 60, 40, 80, 100, 40, 0] },
    basketSuper: { group: "Shops", label: "Basket supermarket (max. 500 m² bvo)", unit: "m² bvo", per: 100, car: { A: 0, B: 0, C: 0 }, presence: [30, 60, 40, 80, 100, 40, 0] },
    largeRetail: { group: "Shops", label: "Large-scale retail", unit: "m² bvo", per: 100, car: { A: null, B: 4.5, C: 5.5 }, presence: [30, 60, 70, 80, 100, 40, 0] },
    diy:         { group: "Shops", label: "DIY store, garden centre", unit: "m² bvo", per: 100, car: { A: null, B: 2.2, C: 2.2 }, presence: [30, 60, 70, 80, 100, 40, 0] },
    showroom:    { group: "Shops", label: "Showroom, furniture store", unit: "m² bvo", per: 100, car: { A: 0.26, B: 0.6, C: 0.6 }, presence: [30, 60, 70, 80, 100, 40, 0] },
    gym:         { group: "Sport", label: "Gym hall, indoor sports hall", unit: "m² bvo", per: 100, car: { A: 0.08, B: 1.7, C: 2.0 }, presence: [50, 50, 100, 100, 100, 100, 0] },
    fitness:     { group: "Sport", label: "Dance studio, fitness centre", unit: "m² bvo", per: 100, car: { A: 0.1, B: 2.0, C: 3.0 }, presence: [50, 50, 100, 100, 100, 100, 0] },
    sportsField: { group: "Sport", label: "Outdoor sports field", unit: "ha net", per: 1, car: { A: 0.65, B: 13, C: 13 }, presence: [25, 25, 50, 50, 100, 25, 0] },
    museum:      { group: "Culture", label: "Museum", unit: "m² bvo", per: 100, car: { A: 0.02, B: 0.4, C: 0.7 }, presence: [20, 45, 0, 0, 100, 0, 0] },
    library:     { group: "Culture", label: "Library", unit: "m² bvo", per: 100, car: { A: 0.01, B: 0.5, C: 0.9 }, presence: [30, 70, 100, 70, 75, 0, 0] },
    theatre:     { group: "Culture", label: "Cinema, theatre", unit: "seats", per: 1, car: { A: 0.01, B: 0.1, C: 0.2 }, presence: [5, 25, 90, 90, 40, 100, 0] },
    community:   { group: "Culture", label: "Community centre", unit: "m² bvo", per: 100, car: { A: 0.1, B: 0.9, C: 1.0 }, presence: [10, 40, 100, 100, 60, 90, 0] },
    worship:     { group: "Culture", label: "Place of worship", unit: "visitor places", per: 1, car: { A: 0.01, B: 0.1, C: 0.15 }, presence: [10, 10, 30, 30, 100, 10, 0] },
    snackbar:    { group: "Food and drink", label: "Snack bar", unit: "m² bvo", per: 100, car: { A: 0.4, B: 4.0, C: 6.0 }, presence: [0, 50, 80, 80, 50, 100, 0], horeca: true },
    cafe:        { group: "Food and drink", label: "Café, bar", unit: "m² bvo", per: 100, car: { A: 0.4, B: 4.0, C: 6.0 }, presence: [30, 40, 90, 85, 70, 100, 0], horeca: true },
    restaurant:  { group: "Food and drink", label: "Restaurant", unit: "m² bvo", per: 100, car: { A: 1.6, B: 8.0, C: 12.0 }, presence: [30, 40, 90, 95, 70, 100, 0], horeca: true },
    hotel:       { group: "Food and drink", label: "Hotel", unit: "rooms", per: 1, car: { A: 0.5, B: 0.7, C: 0.9 }, presence: [100, 50, 70, 70, 50, 100, 0], horeca: true },
    daycare:     { group: "Education", label: "Daycare, playgroup", unit: "m² bvo", per: 100, car: { A: 0.8, B: 0.9, C: 1.0 }, presence: [100, 100, 0, 0, 0, 0, 0] },
    primary:     { group: "Education", label: "Primary school", unit: "classrooms", per: 1, car: { A: 0.4, B: 0.45, C: 0.5 }, presence: [100, 100, 0, 0, 0, 0, 0] },
    higherEd:    { group: "Education", label: "Vocational or university education", unit: "classrooms", per: 1, car: { A: 0.5, B: 2.0, C: 3.0 }, presence: [100, 100, 30, 30, 0, 0, 0] },
    nursing:     { group: "Care", label: "Nursing home, hospice", unit: "units", per: 1, car: { A: 0.4, B: 0.45, C: 0.5 }, presence: [50, 50, 100, 100, 60, 80, 0] },
    gp:          { group: "Care", label: "Health centre (GP, physio)", unit: "treatment rooms", per: 1, car: { A: 0.53, B: 1.7, C: 2.0 }, presence: [100, 75, 10, 10, 10, 10, 0] }
  },

  // Art. 4, Tabel 1: no car requirement below these sizes.
  smallBefore(ctx, homes, uses) {
    const nHomes = homes.reduce((a, h) => a + h.n, 0), gbo = homes.reduce((a, h) => a + h.n * h.gboEach, 0);
    const bvo = uses.reduce((a, u) => a + (u.def && u.def.unit === "m² bvo" ? u.qty : 0), 0);
    const horeca = uses.reduce((a, u) => a + (u.def && u.def.horeca ? u.qty : 0), 0);
    return {
      homes: nHomes > 0 && gbo <= 300,
      nonRes: uses.length > 0 && uses.every(u => u.def && u.def.unit === "m² bvo") && bvo <= 600 && horeca <= 200
    };
  },
  smallAfter: () => null,

  excluded: loc => ["Hoek van Holland", "Rozenburg"].includes(loc.woonplaats) || loc.wijk === "Pernis"
    ? "No reductions in Hoek van Holland, Pernis or Rozenburg (art. 13)." : null,
  flags: [],

  // Location bonus (art. 10): applied to every use in this scan (an assumption to confirm).
  locationBonus(ctx) {
    const stops = (ctx.loc.stops || []).map(s => ({ ...s, cat: classify(s), pct: stopPct(s, ctx.zone) }));
    const best = stops.reduce((a, s) => (s.pct > (a ? a.pct : 0) ? s : a), null);
    return { pct: best ? best.pct : 0, best, stops, art: 10,
      text: best ? `${best.name}, ${Math.round(best.d)} m away` : "No train, metro or tram stop gives a bonus here." };
  },
  stopType: s => TRANSIT.types[classify(s)].label,
  bonusTable() {
    const z = Object.keys(this.zones);
    return { title: "Location bonus (art. 10, Tabel 2)", head: ["Stop", ...z.map(x => `Zone ${x}: 400 / 800 / 1,200 m`)],
      rows: Object.values(TRANSIT.types).map(t => [t.label, ...z.map(x => t.pct[x].join(" / ") + "%")]) };
  },
  bonusDetails: "The stop type and the straight-line distance band (400, 800 or 1,200 m) set the percentage; only one stop counts (art. 10).",

  // Art. 11 (any development) and art. 12 (housing): only in an existing or planned paid-parking area.
  // The percentages are taken from the homes' requirement, as in the worked examples of the toelichting.
  measures: {
    bike: { label: "Extra bicycle parking", art: "bike", levels: [5, 10], cap: c => c.paid ? 10 : 0, ratio: 0.5, adds: false,
      unit: "extra bicycle spaces", kind: "bikes", articles: [11, 22], lock: "needs a paid-parking area",
      commit: "2 extra long-stay bicycle spaces per car space removed, on top of the bicycle requirement.",
      details: "In an existing or planned paid-parking area. The extra spaces are on the own plot, for parking longer than 90 minutes, added to the bicycle requirement, and meet the design rules of art. 22." },
    onPlot: { group: "shared", label: "Shared cars for residents", art: "car", levels: [5, 10, 15, 20], cap: c => c.paid ? 20 : 0, ratio: 5, inTotal: true,
      unit: "shared cars", kind: "car", articles: ["12a", 13], lock: "needs a paid-parking area",
      commit: "a shared-car operator for at least 10 years.",
      details: "Shared cars for the residents only, offered commercially for at least 10 years, on marked spaces on the own plot or in an alternative facility within the walking distance of Tabel 3. One shared-car space replaces 5 ordinary spaces and is itself part of the requirement, so each shared car removes 4 spaces net (toelichting, example 2)." },
    maas: { group: "shared", label: "Public shared cars with MaaS", art: "app", levels: [10, 20, 30, 40], cap: c => c.paid ? 40 : 0, ratio: 5, inTotal: true, carPart: 20,
      unit: "shared cars", kind: "car", app: true, articles: ["12b", 13], lock: "needs a paid-parking area",
      commit: "public shared cars and a MaaS app, both for at least 10 years.",
      details: "Up to 40%: 20% for the public shared cars (each removes 4 spaces net) plus 20% for making them available through a MaaS app. Offered commercially, on marked spaces within the walking distance of Tabel 3, for at least 10 years." },
    hub: { group: "shared", label: "Mobility hub with MaaS", art: "hub", levels: [10, 20, 30, 40], cap: c => c.paid ? 40 : 0, ratio: 5, inTotal: true, carPart: 20,
      unit: "shared cars", kind: "car", app: true, articles: ["12c", 13], lock: "needs a paid-parking area",
      commit: "a public hub with shared cars and at least one other kind of shared vehicle in a MaaS app, for at least 10 years.",
      details: "Up to 40%: 20% for the public shared cars (each removes 4 spaces net) plus 20% for the MaaS app. The hub offers at least two kinds of shared vehicle (shared cars and shared two-wheelers); their marked spaces count towards the car or bicycle requirement." }
  },
  defaultMeasures: { levels: { bike: 10, onPlot: 20 }, openToAll: true },
  altArt: 15, // alternative parking facility for another development
  garage: { art: 7, details: "Each use is present at different times (Tabel 9). With one garage open to all, the garage needs only the highest total over the seven moments (art. 7)." },
  cardsNote: "Bicycle and shared-car discounts need an existing or planned paid-parking area (art. 11, 12). All discounts add up (art. 13). They apply only to buildings with their own, assigned or alternative car parking; residents then get no street permit (art. 13, 18).",

  commitments(r, ctx) {
    const c = [], has = id => r.measuresOut.some(m => m.id === id && m.pct > 0);
    if (r.transit) c.push(`Show the straight-line distance to ${r.bonus.best.name} (${Math.round(r.bonus.best.d)} m) in the mobility plan (art. 10).`);
    if (r.extraBikes) c.push(`${r.extraBikes} extra long-stay bicycle spaces on the plot, on top of the bicycle norm, to Rotterdam's quality rules (art. 11, 22).`);
    if (r.sharedCars) c.push(`${r.sharedCars} shared car${r.sharedCars > 1 ? "s" : ""} from a commercial operator for at least 10 years, on marked spaces within ${this.walkResidents[r.zone]} m walking distance (art. 12).`);
    if (has("maas") || has("hub")) c.push("A MaaS app for residents, available for at least 10 years (art. 12).");
    if (has("hub")) c.push("A mobility hub with at least two kinds of shared vehicle in the app (art. 12c).");
    if (r.chosenKey === "mixed") c.push("One garage open to all users: no spaces sold or assigned to individual homes (art. 7).");
    if (has("onPlot") || has("maas") || has("hub")) c.push("A mobility plan with an implementation, a communication and a continuation section (art. 13, third paragraph).");
    c.push("A letter telling buyers or tenants they get no street parking permit, copied to the municipality (art. 18).");
    return c;
  },

  checks(r, ctx) {
    const out = [], loc = ctx.loc, has = id => r.measuresOut.some(m => m.id === id && m.pct > 0);
    out.push(["warn", "Check the omgevingsplan for an area-specific parking rule; it overrides the policy.", 5]);
    if (!loc.paid && loc.paidPlanned) out.push(["warn", "Paid parking is assumed to apply or be planned. Confirm it with the municipality: the bicycle and shared-car reductions depend on it.", 11]);
    else if (!loc.paid && !loc.errors.paid && loc.status === "ready") out.push(["no", "No paid-parking area found: the bicycle and shared-car measures are not available. If paid parking is planned, tick it under Paid-parking area.", 11]);
    if (r.smallHomes) out.push(["ok", "Homes total 300 m² gbo or less: no car requirement for the homes.", 4]);
    if (r.smallNonRes) out.push(["ok", "Other uses total 600 m² bvo or less: no car requirement for them.", 4]);
    if (r.resPct > 0 || r.transit > 0) out.push(["warn", "Discounts apply only with car parking on the own plot, assigned to the building or in an alternative facility; no street parking (art. 13, fourth paragraph).", 13]);
    const offsite = (r.cost.rows.find(x => x.key === "offsite") || {}).after || 0;
    if (offsite) out.push(["warn", `${offsite} spaces in another garage: allowed as an alternative facility for at least 10 years, within ${this.walkResidents[r.zone]} m walking for homes (Tabel 3), shown with an agreement or letter of intent (art. 15).`, 15]);
    const nonCentre = r.uses.some(u => u.def && !["Work", "Education", "Care"].includes(u.def.group));
    if (loc.sub === "centrum" && nonCentre) out.push(["warn", "Centrum subarea: the car norms for shops, sport, culture and food and drink are maxima and can drop to 0 by discounts (art. 6). This scan uses them as the requirement.", 6]);
    else if (r.zone === "A" && nonCentre && !loc.zoneFromMap) out.push(["warn", "If the plot lies in the Centrum subarea, the norms for shops, sport, culture and food and drink are maxima (art. 6). Check the map.", 6]);
    if (r.homes.some(h => h.cat === "student") && !r.art9) out.push(["warn", "Student housing uses the size-class norm here; a norm of 0 only applies to a transformation in a paid-parking area without parking on the plot.", 9]);
    if ((ctx.project.type === "transform" || ctx.project.type === "demolish") && r.streetCredit) out.push(["warn", `Netting: ${r.streetCredit.toFixed(1)} spaces credited from the last use at the new busiest moment. The old use must have been legal and in use in the last five years.`, 8]);
    out.push(["ok", "Totals are rounded to whole spaces after adding all uses; 0.50 and up rounds up (art. 3).", 3]);
    return out;
  },

  planNotes: [
    "Rotterdam asks for a mobility plan covering implementation, communication and continuation after handover (art. 13).",
    "Shared cars, the hub and the MaaS app are offered commercially for at least 10 years (art. 12).",
    "New residents get no street parking permit (art. 18)."
  ]
};
