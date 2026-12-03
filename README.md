# Parking Quick Scan (pilot)

A mobility quick scan for the SO phase: from an address and a programme to the number of car and bicycle
spaces a project needs under the municipal parking rules, the measures that lower it, and what that saves.
It also scores the location and the design against the ITDP TOD Standard, adapted for new development
areas in the Netherlands.

Pilot; indicative, not a permit decision. Rules: Rotterdam (Beleidsregel Parkeernormen auto en fiets 2025,
checked against the official text and its worked examples) and Den Haag. Every scan starts empty. Saved
scenarios stay in your own browser; the app sends only locations to the public map and data services.

## Run

No build step. Serve the folder with a static server, for example:

```bash
python serve.py 8765
```

Then open http://localhost:8765. `serve.py` sends no-cache headers so edits show at once; any static
server works too. The page calls public APIs from the browser, so it needs internet.

## How it fits together

| File | Role |
|---|---|
| `js/rules/rotterdam.js`, `js/rules/denhaag.js` | Municipal rules: norms, discounts and their conditions, checks, bicycle sizes |
| `js/rules/national.js`, `js/rules/funding.js` | National building rules and funding schemes |
| `js/calc.js` | Generic calculator for car and bicycle spaces; names no city |
| `js/location.js` | Live lookups: PDOK Locatieserver (address), Kadaster BRK (parcels), RDW Open Data Parkeren (paid parking), CBS (cars per household), OpenStreetMap (stops, green) |
| `js/tod.js` | ITDP TOD scoring, node-place check, green check, advised measures |
| `js/drawing.js` | DXF import of a site plan by layer name |
| `js/main.js` | Screens and wiring |
| `js/report.js`, `js/plan.js` | SO report and mobility plan |
| `tod-measuring-guide.pdf` | What to measure on the drawings for the TOD items |

A new municipality means a new rules file with the same shape, not a change to `calc.js`.

## Known gaps

- Rotterdam's zone borders exist only as a map image (Bijlage 1), so the user confirms the zone.
- Paid parking that is planned but not yet in RDW data is a checkbox.
- Walking distances are straight lines, not routes.
- The bicycle storage area is a minimum: walls, columns, doors and ramps come on top.
- Den Haag's rules have not been re-checked against the official text since November 2026.
- Cost defaults: only the underground (about €30,000) and surface (€1,000–5,000) figures have a source
  (Gemeente Wijchen, informatienota 28 Jan 2024); the others are placeholders.
- No automated tests yet.
