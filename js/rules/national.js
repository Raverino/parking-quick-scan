// National rules and shared assumptions, the same in every municipality.

// EV charging (Bbl), explained by RVO; in force since 29 May 2026.
export const NATIONAL = {
  ev: {
    source: "Bbl, explained by RVO; in force since 29 May 2026",
    url: "https://www.rvo.nl/onderwerpen/wetten-en-regels-gebouwen/laadinfrastructuur-elektrisch-vervoer",
    res: { over: 3, chargePoints: 1, preCabled: 0.5 },
    nonRes: { over: 5, perSpaces: 5, officePerSpaces: 2, preCabled: 0.5 }
  }
};

export const WIJCHEN_URL = "https://wijchen.bestuurlijkeinformatie.nl/Document/View/a1194837-2919-48c6-a240-aa0e21c67c06";
export const UBC_URL = "https://sustain.ubc.ca/sites/default/files/2022-057_Estimating%20the%20carbon%20contribution%20of%20parking%20spaces_Ayres%20Rebello.pdf";
export const SLO_URL = "https://repozitorij.uni-lj.si/IzpisGradiva.php?id=179020";
export const PBL_URL = "https://www.pbl.nl/node/6534";

// Parking types: cost, area and embodied carbon per m² of parking area.
// Carbon: underground 250 kg CO2e/m² is the middle of 167–335 kg/m² measured for six Vancouver garages
// (Ayres Rebello, UBC 2022). The other types are scaled per space with the ratios of a Slovenian study of
// seven apartment buildings: underground ≈ 1.33 × building-integrated base floor, 1.8 × above-ground garage,
// 10 × surface lot. All are assumptions to replace with the project's own MPG calculation.
export const PARKING_TYPES = {
  underground: { label: "Underground garage", cost: 30000, area: 30, freesPlot: false, co2m2: 250,
    source: "About €30,000 per space, Dutch average (Gemeente Wijchen, informatienota 28 Jan 2024)" },
  halfSunken:  { label: "Half-sunken garage or under a podium", cost: 20000, area: 28, freesPlot: false, co2m2: 201,
    source: "Assumption, no source: get the cost consultant's figure" },
  deck:        { label: "Parking deck or above-ground garage", cost: 20000, area: 28, freesPlot: false, co2m2: 149,
    source: "Assumption, no source: get the cost consultant's figure" },
  surface:     { label: "Surface parking on the plot", cost: 3000, area: 25, freesPlot: true, co2m2: 30,
    source: "€1,000 to €5,000 per new space (Gemeente Wijchen, informatienota 28 Jan 2024)" },
  offsite:     { label: "Spaces rented or bought in an existing garage", cost: 15000, area: 0, freesPlot: false, co2m2: 0,
    source: "Assumption: purchase or 10-year rent; ask the garage operator. No new construction, so no embodied carbon." }
};

// Climate share of the MPG: shadow price per kg CO2-eq and the 75-year reference period.
// €0.05/kg is the climate shadow price of Bepalingsmethode Milieuprestatie Bouwwerken 1.1; check the
// method version the MPG calculation uses. Only the climate share is counted, so the real MPG effect is larger.
export const MPG = { shadowPrice: 0.05, years: 75, limitHomes: 0.8 };

// Shared-car users emit 175 to 265 kg less CO2 per person per year (PBL, Effecten van autodelen op mobiliteit en CO2-uitstoot).
export const SHARED_USER_KG = [175, 265];

// Bicycle parking systems: m² per bicycle including aisle. Assumptions to replace with the supplier's layout.
export const BIKE_SYSTEMS = {
  twoTier: { label: "Two-tier racks (etagerek)", m2: 0.8, share: 70,
    source: "Assumption: about half the floor of single-tier racks; check the supplier's layout (racks at 400 to 500 mm centres)." },
  single:  { label: "Single-tier racks", m2: 1.5, share: 20,
    source: "Assumption based on municipal norms of 1.50 to 1.75 m² per bicycle place in shared storage." },
  wide:    { label: "Wide spaces (cargo bikes, e-bikes with trailers)", m2: 2.0, share: 10,
    source: "1 × 2 m, the minimum for a shared cargo-bike space in Den Haag (Nota Parkeernormen 2024, art. 3:1c)." }
};

export const ROUND = {
  up: x => Math.max(0, Math.ceil(x - 1e-9)),
  half: x => Math.max(0, Math.floor(x + 0.5 + 1e-9))
};

export const num = v => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : 0; };
// Usable floor area (gbo) per home; bvo is converted with the project's factor.
export const gboOf = (row, project) => { const m2 = num(row.m2); return project.sizeUnit === "bvo" ? m2 * (num(project.bvoFactor) || 0.8) : m2; };
export const sizeOf = (classes, m2) => classes.filter(s => m2 >= s.min).pop();
