# Parking Quick Scan (pilot)

A mobility quick scan for the SO phase: from an address and a programme to the number of car spaces a
project needs under the municipal parking rules, the measures that lower it, and what that saves.
Pilot; indicative, not a permit decision. Rules: Rotterdam (Beleidsregel Parkeernormen
auto en fiets 2025) and Den Haag. Every scan starts empty. Saved scenarios stay in your own browser; the app sends only locations to the public map and data services.

## Run

No build step. Serve the folder with any static server, for example:

```bash
python -m http.server 8765 --directory .
```

Then open http://localhost:8765. The page calls public APIs from the browser, so it needs internet.

## How it fits together

| File | Role |
|---|---|
| `js/rules/rotterdam.js` | Rule card: everything specific to Rotterdam (norms, reductions, presence table), plus national Bbl rules and parking-type cost defaults |
| `js/calc.js` | Generic calculator; names no city |
| `js/location.js` | Live lookups: PDOK Locatieserver (address), OpenFreeMap tiles (stops), RDW Open Data Parkeren (paid parking), CBS via PDOK (cars per household) |
| `js/main.js` | Screens and wiring |
| `js/report.js` | SO memo |

A new municipality means a new rule card with the same shape, not a change to `calc.js`.

## Known gaps

- Rotterdam's zone borders exist only as a map image (Bijlage 1), so the user confirms the zone.
- The Tabel 5 column order is garbled in the online text and inferred as A, B, C.
- Assumptions flagged in the app: the location bonus applies to non-residential uses; 1 shared car per
  5 spaces also for art. 12b/12c; totals rounded up; old homes netted at the 65–85 m² norm.
- Cost defaults: only the underground (about €30,000) and surface (€1,000–5,000) figures have a source
  (Gemeente Wijchen, informatienota 28 Jan 2024); the others are placeholders.
