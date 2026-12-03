// Rule card for Den Haag. Source: Nota Parkeernormen Den Haag 2024 (CVDR734438, Gemeenteblad 2025 nr. 24284),
// in force since 22 January 2025. Values read from the gemeenteblad PDF on 3 November 2026.
// The PDF text runs right to left in the tables; columns were matched on the headers and checked for
// consistency (centre lowest, post-war highest). Not covered: CID and Binckhorst, which have their own nota.
import { ROUND, gboOf, sizeOf } from "./national.js";

// Bijlage 5 (CROW 317), eight moments.
const SLOTS = ["Weekday morning", "Weekday afternoon", "Weekday evening", "Weekday night", "Shopping evening",
  "Saturday afternoon", "Saturday evening", "Sunday afternoon"];
const PR = {
  office:    [100, 100, 5, 0, 5, 0, 0, 0],
  services:  [100, 100, 5, 0, 75, 0, 0, 0],
  retail:    [30, 60, 10, 0, 75, 100, 0, 0],
  large:     [30, 60, 70, 0, 80, 100, 0, 0],
  super:     [30, 60, 40, 0, 80, 100, 40, 60],
  sportIn:   [50, 50, 100, 0, 100, 100, 100, 75],
  sportOut:  [25, 25, 50, 0, 50, 100, 25, 100],
  horeca:    [30, 40, 90, 0, 95, 70, 100, 70],
  culture:   [5, 25, 90, 0, 90, 40, 100, 40],
  medical:   [100, 75, 10, 0, 10, 10, 10, 10],
  nursing:   [100, 100, 50, 25, 50, 100, 100, 100],
  hospital:  [60, 100, 60, 5, 60, 60, 60, 60],
  dayEdu:    [100, 100, 0, 0, 0, 0, 0, 0],
  eveEdu:    [0, 0, 100, 0, 100, 0, 0, 0]
};

// Bijlage 3: per home, [visitors, owner-occupied, rented] per zone. N = post-war, V = pre-war, C = centre.
const SIZES = [
  { key: "lt40", label: "Under 40 m²", min: 0 }, { key: "40_70", label: "40 to 70 m²", min: 40 },
  { key: "70_100", label: "70 to 100 m²", min: 70 }, { key: "100_160", label: "100 to 160 m²", min: 100 },
  { key: "ge160", label: "160 m² or more", min: 160 }
];
const HOMES = {
  apartment: {
    lt40:    { N: [0.15, 0.33, 0.33], V: [0.10, 0.20, 0.20], C: [0.05, 0.20, 0.10] },
    "40_70": { N: [0.15, 0.66, 0.40], V: [0.10, 0.50, 0.33], C: [0.05, 0.33, 0.20] },
    "70_100":{ N: [0.15, 0.80, 0.66], V: [0.10, 0.75, 0.50], C: [0.10, 0.50, 0.33] },
    "100_160":{ N: [0.15, 1.00, 0.75], V: [0.10, 1.00, 0.50], C: [0.10, 0.75, 0.40] },
    ge160:   { N: [0.15, 1.00, 1.00], V: [0.10, 1.00, 1.00], C: [0.10, 1.00, 0.50] }
  },
  house: {
    lt40:    { N: [0.15, 0.50, 0.50], V: [0.10, 0.40, 0.33], C: [0.05, 0.25, 0.20] },
    "40_70": { N: [0.15, 0.66, 0.66], V: [0.10, 0.50, 0.50], C: [0.05, 0.50, 0.33] },
    "70_100":{ N: [0.20, 1.00, 0.75], V: [0.15, 0.80, 0.66], C: [0.10, 0.75, 0.40] },
    "100_160":{ N: [0.20, 1.50, 1.00], V: [0.15, 1.00, 0.75], C: [0.10, 1.00, 0.50] },
    ge160:   { N: [0.20, 2.00, 1.00], V: [0.15, 1.00, 0.75], C: [0.10, 1.00, 0.60] }
  }
};
// Care, rooms and student rows: [visitors, residents] per zone. These rows are garbled in the PDF text.
const OTHER = {
  care:     { N: [0.20, 0.30], V: [0.15, 0.20], C: [0.10, 0.10] },
  careHigh: { N: [0.20, 0], V: [0.15, 0], C: [0.10, 0] },
  rooms:    { N: [0.05, 0.10], V: [0, 0.05], C: [0, 0] },
  student:  { N: [0.05, 0], V: [0, 0], C: [0, 0] }
};
const TENURE = { owner: 1, private: 2, mid: 2, social: 2 };
const STATIONS = /moerwijk|mariahoeve|ypenburg|laan van n(ieuw )?o(ost)?\.? ?i(ndi[eë])?|leidschenveen/i;

export const DENHAAG = {
  id: "denhaag",
  municipality: "Den Haag",
  gemeentecode: "0518",
  policy: "Nota Parkeernormen Den Haag 2024",
  url: "https://lokaleregelgeving.overheid.nl/CVDR734438",
  inForce: "2025-01-22",
  checked: "2026-11-03",
  // Article anchors on lokaleregelgeving.overheid.nl could not be checked, so links open the nota itself.
  article: () => "https://lokaleregelgeving.overheid.nl/CVDR734438",
  artLabel: n => String(n).startsWith("bijlage") ? "Bijlage " + String(n).split("_")[1] : `Art. ${n}`,

  zones: {
    C: { short: "Centre", label: "Centrummilieus (centre)" },
    V: { short: "Pre-war", label: "Vooroorlogse stadswijken (pre-war districts)" },
    N: { short: "Post-war", label: "Naoorlogse buitenwijken (post-war suburbs)" }
  },
  defaultZone: "V",
  zoneMap: "bijlage_2",
  zoneNote: "Den Haag publishes the area division as a map (Bijlage 2), so you confirm the area yourself.",
  slots: SLOTS,
  residentsPresence: [50, 50, 90, 100, 80, 60, 80, 70],
  visitorsPresence: [10, 20, 80, 0, 70, 60, 100, 70],
  homesMeasure: "m² per home (the nota does not say gbo or bvo; this scan uses gbo)",
  round: ROUND.half,
  roundNote: "rounded to the nearest whole space (art. 1:6)",
  contractYears: 5,
  combinedCap: 75,
  walkResidents: { C: 800, V: 500, N: 300 },
  bikeNorm: false,
  distanceBonus: false,
  bikeRuleNote: "The parking nota has no bicycle norm for homes; Den Haag sets storage rules in the Beleidsregel bergingen nieuwe woongebouwen Den Haag 2017. This scan assumes 2 bicycles per home until you enter the real number.",
  regulatedLabel: "regulated parking area",

  categories: {
    owner:    { label: "Owner-occupied (koop)" },
    private:  { label: "Private rent (vrije sector)" },
    mid:      { label: "Mid-rent (middenhuur)" },
    social:   { label: "Social rent" },
    care:     { label: "Care home, up to ZZP 3" },
    careHigh: { label: "Care home, ZZP 4 to 10" },
    rooms:    { label: "Rooms (kamerverhuur, not self-contained)" },
    student:  { label: "Student housing (campus contract)" }
  },
  categoryNote: "Den Haag splits owner-occupied (koop) and rented (huur) homes, apartments and single-family houses, and adds a norm for visitors on top. All rented homes, including social and mid-rent, use the rent column.",

  homeNorm(row, ctx) {
    const gbo = gboOf(row, ctx.project), size = sizeOf(SIZES, gbo), z = ctx.zone;
    const cat = row.cat in this.categories ? row.cat : "owner";
    if (OTHER[cat]) { const [visit, car] = OTHER[cat][z]; return { car, visit, bike: null, sizeLabel: this.categories[cat].label, gboEach: gbo, note: "" }; }
    const v = HOMES[row.form === "house" ? "house" : "apartment"][size.key][z];
    return { car: v[TENURE[cat]], visit: v[0], bike: null, sizeLabel: size.label, gboEach: gbo, note: "" };
  },
  homeTable() {
    const z = Object.keys(this.zones), f = x => x.toFixed(2);
    const rows = [];
    for (const [form, label] of [["apartment", "Apartment"], ["house", "Single-family house"]])
      SIZES.forEach(s => rows.push([`${label}, ${s.label}`, ...z.map(k => { const v = HOMES[form][s.key][k]; return `${f(v[1])} / ${f(v[2])} + ${f(v[0])}`; })]));
    Object.entries(OTHER).forEach(([k, o]) => rows.push([this.categories[k].label, ...z.map(x => `${f(o[x][1])} + ${f(o[x][0])}`)]));
    return { head: ["Home (m²)", ...z.map(x => this.zones[x].short + ": koop / huur + visitors")], rows,
      note: "Bijlage 3. Care, rooms and student rows are garbled in the PDF text; check them in the gemeenteblad." };
  },
  oldHomeNorm: zone => HOMES.apartment["70_100"][zone][2] + HOMES.apartment["70_100"][zone][0],

  // Bijlage 4, car spaces per unit, with the CROW presence profile from Bijlage 5.
  // Profiles marked "assumed" are not in Bijlage 5; the closest one is used.
  nonRes: {
    office:      { group: "Work", label: "Office without counter", unit: "m² bvo", per: 100, car: { N: 2.20, V: 1.00, C: 0.60 }, presence: PR.office, office: true },
    services:    { group: "Work", label: "Office with a counter", unit: "m² bvo", per: 100, car: { N: 1.40, V: 1.10, C: 0.90 }, presence: PR.services },
    business:    { group: "Work", label: "Business", unit: "m² bvo", per: 100, car: { N: 1.45, V: 0.70, C: 0.45 }, presence: PR.office },
    workspace:   { group: "Work", label: "Business centre (bedrijfsverzamelgebouw)", unit: "m² bvo", per: 100, car: { N: 1.10, V: 0.90, C: 0.60 }, presence: PR.office },
    warehouse:   { group: "Work", label: "Warehouse", unit: "m² bvo", per: 100, car: { N: 0.25, V: 0.25, C: 0.25 }, presence: PR.office },
    retail:      { group: "Shops", label: "Shop", unit: "m² bvo", per: 100, car: { N: 2.30, V: 1.75, C: 1.55 }, presence: PR.retail },
    supermarket: { group: "Shops", label: "Supermarket", unit: "m² bvo", per: 100, car: { N: 2.90, V: 2.20, C: 1.50 }, presence: PR.super },
    showroom:    { group: "Shops", label: "Showroom", unit: "m² bvo", per: 100, car: { N: 1.30, V: 0.65, C: 0.30 }, presence: PR.large },
    wholesale:   { group: "Shops", label: "Wholesale", unit: "m² bvo", per: 100, car: { N: 0.55, V: 0.25, C: 0.15 }, presence: PR.large },
    cafe:        { group: "Food and drink", label: "Café, bar, beach pavilion", unit: "m² bvo", per: 100, car: { N: 5, V: 3.5, C: 2 }, presence: PR.horeca },
    snackbar:    { group: "Food and drink", label: "Cafetaria, lunchroom", unit: "m² bvo", per: 100, car: { N: 5, V: 3.5, C: 2 }, presence: PR.horeca },
    restaurant:  { group: "Food and drink", label: "Restaurant", unit: "m² bvo", per: 100, car: { N: 5, V: 3.5, C: 2 }, presence: PR.horeca },
    hotel:       { group: "Food and drink", label: "Hotel, B&B (guests)", unit: "rooms", per: 1, car: { N: 0.5, V: 0.5, C: 0.25 }, presence: PR.horeca, assumed: true },
    hotelStaff:  { group: "Food and drink", label: "Hotel or hostel staff", unit: "m² bvo", per: 100, car: { N: 0.5, V: 0.2, C: 0.1 }, presence: PR.office, assumed: true },
    hostel:      { group: "Food and drink", label: "Hostel (guests)", unit: "beds", per: 1, car: { N: 0.1, V: 0.1, C: 0.05 }, presence: PR.horeca, assumed: true },
    museum:      { group: "Culture", label: "Museum", unit: "m² bvo", per: 100, car: { N: 0.9, V: 0.5, C: 0.3 }, presence: PR.retail, assumed: true },
    library:     { group: "Culture", label: "Library", unit: "m² bvo", per: 100, car: { N: 0.6, V: 0.4, C: 0.1 }, presence: PR.retail, assumed: true },
    worship:     { group: "Culture", label: "Place of worship", unit: "seats", per: 1, car: { N: 0.15, V: 0.1, C: 0.05 }, presence: PR.culture, assumed: true },
    theatre:     { group: "Culture", label: "Cinema, theatre, congress", unit: "m² bvo", per: 100, car: { N: 4.5, V: 2.2, C: 2.1 }, presence: PR.culture },
    community:   { group: "Culture", label: "Community centre", unit: "m² bvo", per: 100, car: { N: 1, V: 1, C: 1 }, presence: PR.culture, assumed: true },
    fitness:     { group: "Sport", label: "Gym, fitness centre", unit: "m² bvo", per: 100, car: { N: 2.7, V: 2.0, C: 0.6 }, presence: PR.sportIn },
    gym:         { group: "Sport", label: "Sports hall", unit: "m² bvo", per: 100, car: { N: 2.3, V: 1.8, C: 1.15 }, presence: PR.sportIn },
    sportsField: { group: "Sport", label: "Sports field", unit: "100 m² field", per: 1, car: { N: 0.15, V: 0.15, C: 0.15 }, presence: PR.sportOut },
    hospital:    { group: "Care", label: "Hospital, medical centre", unit: "m² bvo", per: 100, car: { N: 4.3, V: 3.45, C: 3.15 }, presence: PR.hospital },
    nursing:     { group: "Care", label: "Nursing home", unit: "m² bvo", per: 100, car: { N: 1.4, V: 0.65, C: 0.55 }, presence: PR.nursing },
    gp:          { group: "Care", label: "Doctor's practice", unit: "m² bvo", per: 100, car: { N: 2.85, V: 2.85, C: 2.85 }, presence: PR.medical },
    daycare:     { group: "Education", label: "Daycare", unit: "m² bvo", per: 100, car: { N: 1, V: 0.5, C: 0.5 }, presence: PR.dayEdu },
    primary:     { group: "Education", label: "Primary school incl. gym", unit: "m² bvo", per: 100, car: { N: 0.5, V: 0.25, C: 0.1 }, presence: PR.dayEdu },
    secondary:   { group: "Education", label: "Secondary school", unit: "m² bvo", per: 100, car: { N: 0.4, V: 0.15, C: 0.1 }, presence: PR.dayEdu },
    roc:         { group: "Education", label: "Vocational college (ROC)", unit: "m² bvo", per: 100, car: { N: 1.3, V: 0.6, C: 0.3 }, presence: PR.dayEdu },
    higherEd:    { group: "Education", label: "University (HBO/WO)", unit: "m² bvo", per: 100, car: { N: 2.5, V: 1.05, C: 0.5 }, presence: PR.dayEdu },
    evening:     { group: "Education", label: "Evening classes", unit: "students", per: 10, car: { N: 0.5, V: 0.5, C: 0.5 }, presence: PR.eveEdu }
  },

  // Art. 2:1 and 2:2: small plans are exempt when the demand after netting is below 3.5 (new build)
  // or 10.5 (conversion), in a regulated area with mobility alternatives within 400 m.
  smallBefore: () => ({ homes: false, nonRes: false }),
  smallAfter(ctx, demand) {
    if (ctx.flags.pedestrian) return "No parking requirement: only reachable through the pedestrian area or beach (art. 2:4).";
    if (!ctx.paid) return null;
    const limit = ctx.project.type === "new" || ctx.project.type === "demolish" ? 3.5 : 10.5;
    return demand < limit ? `Demand ${demand.toFixed(2)} is below ${limit}: the plan can be exempt (art. ${limit === 3.5 ? "2:1" : "2:2"}), if a transit stop and shared mobility are within 400 m walking.` : null;
  },

  excluded: (loc, flags = {}) => flags.cid ? "CID and Binckhorst follow the Nota parkeernormen CID en Binckhorst 2020, not these rules." : null,
  flags: [
    { id: "station", label: "The plot lies in a station area (Moerwijk, Mariahoeve, Ypenburg, Laan van NOI or Leidschenveen)", art: "3:1",
      hint: loc => (loc.stops || []).find(s => s.kind !== "bus" && s.d <= 800 && STATIONS.test(s.name)) },
    { id: "zuidwest", label: "The plot lies in transformation area Zuidwest (shared cars capped at 30%)", art: "3:1" },
    { id: "pedestrian", label: "Only reachable through the city-centre pedestrian area or the beach", art: "2:4" },
    { id: "cid", label: "The plot lies in CID or Binckhorst (separate nota)", art: null }
  ],

  // Art. 3:1a: 25% off the normative demand in the station areas of Bijlage 2.
  locationBonus(ctx) {
    const on = !!ctx.flags.station;
    return { pct: on ? 25 : 0, best: null, stops: (ctx.loc.stops || []).map(s => ({ ...s, pct: 0 })), art: "3:1",
      text: on ? "Station area: 25% off the demand (art. 3:1a)." : "Only the five station areas of Bijlage 2 give a bonus. Tick the box under the location if the plot lies in one." };
  },
  stopType: s => ({ train: "Train", metro: "Metro or RandstadRail", tram: "Tram", bus: "Bus" })[s.kind],
  bonusTable() {
    return { title: "Location bonus (art. 3:1a)", head: ["Area", "Reduction"],
      rows: [["Station areas Moerwijk, Mariahoeve, Ypenburg, Laan van NOI (outside CID), Leidschenveen (Bijlage 2)", "25%"], ["Elsewhere", "0%"]] };
  },
  bonusDetails: "Den Haag has no distance bands. The 25% applies only inside the five station areas drawn on the map in Bijlage 2 (art. 3:1a).",

  // Art. 3:1b–d. Caps depend on whether the plot lies in a regulated parking area.
  measures: {
    sharedCar: { label: "Shared cars for residents", art: "car", levels: [10, 20, 30, 40, 50], ratio: 4, adds: true,
      cap: c => c.paid ? (c.flags.zuidwest ? 30 : 50) : 10,
      unit: "shared cars", kind: "car", articles: ["3:1"],
      commit: "shared cars on reserved spaces, 24/7, for at least 5 years, with a signed agreement.",
      details: "One shared car with its space replaces 4 ordinary spaces. Up to 50% of the residents' demand in a regulated area (30% in Zuidwest), 10% outside. Public shared cars already on the street do not count. Usage data is shared with the municipality (art. 3:1b)." },
    cargoBike: { label: "Shared e-cargo bikes", art: "cargo", levels: [5, 10], ratio: 1, adds: false,
      cap: c => c.paid ? 10 : 5,
      unit: "shared cargo bikes", kind: "cargo", articles: ["3:1"],
      commit: "shared e-cargo bikes on the plot for at least 5 years, on 1 × 2 m spaces with charging.",
      details: "One shared e-cargo bike with its space replaces 1 car space. Up to 10% of the demand in a regulated area, 5% outside (art. 3:1c)." },
    other: { label: "Other mobility alternative", art: "app", levels: [5, 10], ratio: 0, adds: false,
      cap: c => c.paid ? 10 : 0, lock: "needs a regulated parking area",
      unit: "", kind: "other", articles: ["3:1"],
      commit: "a high-quality alternative (e.g. e-bikes, a mobility budget) for at least 5 years, with evidence of its effect.",
      details: "A new mobility idea that demonstrably lowers car demand, decided case by case by the municipality. Up to 10% in a regulated area (art. 3:1d)." }
  },
  defaultMeasures: { levels: { sharedCar: 30 }, openToAll: true },
  garage: { art: "3:2", details: "Spaces used by several uses at different times, on the CROW presence profiles of Bijlage 5. Spaces may not be sold or rented to others or assigned to one user (art. 3:2). Together with the other measures, at most 75% off the residents' demand (art. 3:3)." },
  cardsNote: "Shared cars, cargo bikes and other alternatives lower the residents' demand. Caps are higher in a regulated parking area. Mobility alternatives and the shared garage together may remove at most 75% of the residents' demand (art. 3:3).",

  commitments(r, ctx) {
    const c = [], get = id => r.measuresOut.find(m => m.id === id && m.pct > 0);
    if (r.transit) c.push("Show that the plot lies inside the station area on the map of Bijlage 2 (art. 3:1a).");
    const car = get("sharedCar"), cargo = get("cargoBike"), other = get("other");
    if (car) c.push(`${car.units} shared car${car.units > 1 ? "s" : ""} on reserved spaces (own plot, a garage within ${this.walkResidents[r.zone]} m, or the street if parking pressure allows), available 24/7 for at least 5 years, with charge points if electric (art. 3:1b).`);
    if (car) c.push("An agreement signed by the applicant, owner and shared-car operator, the transfer of the cars to the users or the VvE, and usage data shared with the municipality (art. 3:1b).");
    if (cargo) c.push(`${cargo.units} shared e-cargo bike${cargo.units > 1 ? "s" : ""} on the plot for at least 5 years, on spaces of at least 1 × 2 m with charging (art. 3:1c).`);
    if (other) c.push("A description and evidence of the other mobility alternative, and its transfer to the users or the VvE (art. 3:1d).");
    if (r.chosenKey === "mixed") c.push("Shared parking: spaces not sold or rented to others and not assigned to one user (art. 3:2).");
    if (r.resPct > 0 || r.chosenKey === "mixed") c.push("A plan describing the intended effect, how the measures work, how use is monitored and evaluated, and a plan B if the effect falls short (toelichting art. 3:1).");
    c.push("Residents get no parking permit where reductions or exemptions are applied (art. 1:3).");
    return c;
  },

  checks(r, ctx) {
    const out = [];
    out.push(["warn", "The home size table does not say gbo or bvo. This scan uses gbo; confirm with the municipality.", "bijlage_3"]);
    if (ctx.loc.paidPlanned && !ctx.loc.paid) out.push(["warn", "Regulated parking is assumed to apply or be planned. Confirm it with the municipality.", "3:1"]);
    else if (ctx.loc.status === "ready" && !ctx.loc.paid && !ctx.loc.errors.paid) out.push(["warn", "No regulated parking found: shared-car reductions are capped at 10% and cargo bikes at 5%.", "3:1"]);
    const hint = this.flags[0].hint(ctx.loc);
    if (hint && !ctx.flags.station) out.push(["warn", `${hint.name} is ${Math.round(hint.d)} m away. Check whether the plot lies in its station area (25% off).`, "bijlage_2"]);
    if (r.smallAll) out.push(["ok", r.smallAll, r.smallAll.includes("2:4") ? "2:4" : "2:1"]);
    if (r.capped) out.push(["warn", "The 75% cap on the residents' demand is reached; extra measures add nothing (art. 3:3).", "3:3"]);
    if (r.grossVisit && r.visitSpaces < 10) out.push(["ok", `Fewer than 10 visitor spaces (${r.visitSpaces.toFixed(1)}): they may be allocated to the public space (art. 2:3).`, "2:3"]);
    if (r.uses.some(u => u.def && u.def.assumed)) out.push(["warn", "Some uses have no presence profile in Bijlage 5; the closest one is used.", "bijlage_5"]);
    if (r.hasNon) out.push(["warn", "The shopping evening counts as a busy moment only where most shops are open until 21:00 (Bijlage 5).", "bijlage_5"]);
    if (r.homes.some(h => ["care", "careHigh", "rooms", "student"].includes(h.cat))) out.push(["warn", "Care, rooms and student norms are read from a garbled table; check them in the gemeenteblad.", "bijlage_3"]);
    if ((ctx.project.type === "transform" || ctx.project.type === "demolish") && r.streetCredit) out.push(["warn", `Netting: ${r.streetCredit.toFixed(1)} spaces from the last legal use; the old spaces must still exist and the building may not have been empty for 5 years (art. 4:1).`, "4:1"]);
    return out;
  },

  planNotes: [
    "Den Haag asks for a plan with the intended effect, how the measures work, monitoring and evaluation, and a plan B (toelichting art. 3:1).",
    "Mobility alternatives run for at least 5 years from first use, with a signed agreement and transfer to the users or the VvE (art. 3:1).",
    "Shared-car usage data is shared with the municipality (art. 3:1b)."
  ]
};
