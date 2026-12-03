// Funding and tax schemes that can pay for the advised measures. Schemes change every year:
// each entry says when it was checked and what to check before advising. Amounts are quoted, never promised.
// `gemeentecode` null = national. `tags` match the measure ids in tod.js.
export const FUNDING_CHECKED = "2026-11-06";

export const FUNDING = [
  { id: "mia", name: "MIA\\Vamil", level: "National tax scheme", gemeentecode: null, who: "Companies paying income or corporate tax (developer, investor, landlord)",
    tags: ["greenRoof", "rainwater", "mobilityHub", "evCharging"],
    what: "Extra tax deduction (MIA) and free depreciation (Vamil) for investments on the Milieulijst. 2026 budget: MIA €135 million, Vamil €20 million.",
    check: "Only items on the Milieulijst of the year of the order qualify; look up the exact item and its code, and report the investment to RVO within the deadline after the order.",
    url: "https://www.rvo.nl/subsidies-financiering/mia-vamil/milieulijst",
    sources: [["RVO Milieulijst", "https://www.rvo.nl/subsidies-financiering/mia-vamil/milieulijst"], ["EY on the Milieulijst 2026", "https://www.ey.com/nl_nl/technical/tax/tax-updates/milieulijst-2026-gepubliceerd-met-veel-wijzigingen"]] },
  { id: "eia", name: "Energie-investeringsaftrek (EIA)", level: "National tax scheme", gemeentecode: null, who: "Companies paying income or corporate tax",
    tags: ["sustainableBuilding", "evCharging"],
    what: "Tax deduction for energy-saving investments and sustainable energy on the Energielijst.",
    check: "Only items on the Energielijst of the year of the order qualify; check the item, its conditions and the reporting deadline.",
    url: "https://www.rvo.nl/subsidies-financiering/eia", sources: [["RVO EIA", "https://www.rvo.nl/subsidies-financiering/eia"]] },
  { id: "groen", name: "Regeling groenprojecten (groenverklaring)", level: "National green loan", gemeentecode: null, who: "Owner or developer, through a bank's green fund",
    tags: ["sustainableBuilding", "greenRoof"],
    what: "A loan at a lower interest rate for projects with a groenverklaring, mostly for sustainable building.",
    check: "The tax benefit for green savings ends on 1 January 2027 (Rijksoverheid), which can shrink the rate discount. Ask the bank whether its green fund still issues loans.",
    url: "https://www.rvo.nl/subsidies-financiering/regeling-groenprojecten",
    sources: [["RVO Regeling groenprojecten", "https://www.rvo.nl/subsidies-financiering/regeling-groenprojecten"], ["Rijksoverheid, groen sparen", "https://www.rijksoverheid.nl/vraag-en-antwoord/duurzame-economie/groen-sparen-in-een-groenfonds"]] },
  { id: "wbi", name: "Woningbouwimpuls", level: "National grant to the municipality", gemeentecode: null, who: "The municipality applies, for a housing project with a funding gap",
    tags: ["addHomes", "throughRoute", "safeCrossings"],
    what: "Covers part of the funding gap of public measures for housing, such as infrastructure and accessibility. 2026 budget €122 million.",
    check: "Tranche 9 was planned to open on 15 September 2026 and close on 8 October 2026. Ask the municipality about the next round and whether the project fits.",
    url: "https://www.rvo.nl/subsidies-financiering/woningbouwimpuls",
    sources: [["RVO Woningbouwimpuls", "https://www.rvo.nl/subsidies-financiering/woningbouwimpuls"], ["WBI 9 background document 2026", "https://www.rvo.nl/sites/default/files/2026-07/WBI-9-Achtergronddocument-2026.pdf"]] },
  { id: "rdamKlimaat", name: "Subsidieregeling klimaatadaptatie 2023-2026", level: "Municipal grant", gemeentecode: "0599", who: "Building owners (a separate scheme exists for housing corporations)",
    tags: ["greenRoof", "rainwater", "unpave"],
    what: "Grant for green roofs and other rainwater and greening measures of at least 20 m² of green. 2026 ceiling €500,000 (€200,000 in the corporations scheme), first come, first served.",
    check: "Runs until 31 December 2026: check whether budget is left and whether a successor scheme follows.",
    url: "https://lokaleregelgeving.overheid.nl/CVDR698238",
    sources: [["Rotterdam scheme (CVDR698238)", "https://lokaleregelgeving.overheid.nl/CVDR698238"], ["Corporations scheme (CVDR698297)", "https://lokaleregelgeving.overheid.nl/CVDR698297"]] },
  { id: "dhRegen", name: "Subsidie voor opvangen regenwater", level: "Municipal grant", gemeentecode: "0518", who: "Owners and tenants of homes in Den Haag; check whether a developer qualifies",
    tags: ["greenRoof", "rainwater"],
    what: "Up to €500 per 1,000 litres of rainwater stored, for example on a green roof. 2026 budget €200,000; the scheme closes when the money runs out.",
    check: "Check whether 2026 budget is left and whether new-build projects qualify.",
    url: "https://www.denhaag.nl/nl/subsidies/subsidie-voor-opvangen-regenwater-aanvragen/",
    sources: [["Den Haag rainwater subsidy", "https://www.denhaag.nl/nl/subsidies/subsidie-voor-opvangen-regenwater-aanvragen/"]] }
];

export const fundingFor = (tag, gemeentecode) => FUNDING.filter(f => f.tags.includes(tag) && (!f.gemeentecode || f.gemeentecode === gemeentecode));
