import { bandText } from "./tod.js";
// The SO memo: what the client receives. Built from the same result object as the scan.
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const f1 = x => (Math.round(x * 10) / 10).toLocaleString("en-GB");
const fi = x => Math.round(x).toLocaleString("en-GB");
const eur = x => "€" + Math.round(x).toLocaleString("en-GB");

export function renderReport(el, r, state, { R, N, biz, bk, co, tod, np, gc, adv, scen }) {
  const p = state.project, loc = state.loc, today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const types = { new: "new build", transform: "transformation of an existing building", demolish: "demolition and new build", topup: "extra floors on an existing building" };
  const homes = r.homes.filter(h => h.n).map(h => `${fi(h.n)} × ${fi(h.gboEach)} m² (${esc(h.sizeLabel)}, ${esc((R.categories[h.cat] || R.categories.owner).label.split(" (")[0].toLowerCase())}${h.form === "house" ? ", house" : ""})`).join(", ");
  const others = r.uses.filter(u => u.qty && u.def).map(u => `${fi(u.qty)} ${esc(u.def.unit)} ${esc(u.def.label.toLowerCase())}`).join(", ");
  const chosen = r.build[r.chosenKey];
  const mix = r.cost.rows.filter(x => x.after).map(x => `${fi(x.after)} ${esc(x.label.toLowerCase())}`).join(", ");
  const label = { baseline: "Baseline required spaces", separate: "Required, with measures", mixed: "Required, one shared garage" };
  const played = r.measuresOut.filter(m => m.pct > 0);
  const reach = state.reach;
  el.innerHTML = `
    <div><p class="hint">Mobility quick scan · SO phase · indicative</p><h1>${esc(p.name)}</h1>
      <p class="hint">${today} · ${esc(loc.address || "Location not set")} · ${esc(R.municipality)}, ${esc(R.policy)} (rules checked ${R.checked})</p></div>
    <p class="lead">This plan requires <b>${fi(chosen)} car spaces</b> against ${fi(r.build.baseline)} baseline required spaces. That is <b>${fi(r.saved)} spaces removed</b>, about <b>${fi(r.cost.m2Removed)} m²</b> of parking area removed, about <b>${eur(r.cost.saved)}</b> in construction cost at the costs per space in this scan, and about <b>${f1(co.kg / 1000)} t CO₂e</b> of embodied carbon avoided.</p>

    <h2>1. Project and location</h2>
    <p>A ${types[p.type]}: ${homes || "no homes"}${others ? `, plus ${others}` : ""}. Parking planned as ${mix || "not set"}.</p>
    ${loc.plot && loc.plotFrom ? `<p>Plot outline and site measurements taken from the site plan ${esc(loc.plotFrom)}.</p>` : ""}
    ${loc.plot && loc.parcels ? `<p>Plot: cadastral parcels ${esc(loc.parcels.list.map(p => p.label).join(", "))}, ${fi(loc.parcels.m2)} m² (Kadaster, BRK)${loc.parcels.joined ? "" : "; the parcels do not touch, so the outline joins them"}.</p>` : ""}
    <p>${esc(R.zones[r.zone].label)}${loc.zoneConfirmed ? ", checked on the policy map" : ", <b>not yet checked on the policy map</b>"}. ${loc.paid ? `In ${esc(R.regulatedLabel)} ${esc(loc.paidZone || "")} (RDW).` : loc.paidPlanned ? `No ${esc(R.regulatedLabel)} found (RDW); assumed to apply or be planned, to be confirmed with the municipality.` : `No ${esc(R.regulatedLabel)} found (RDW).`}
      ${r.transit ? ` Location bonus ${r.transit}%: ${esc(r.bonus.text)}` : ""}
      ${loc.cbs && loc.cbs.perHousehold != null ? ` Residents of ${esc(loc.cbs.buurt)} own ${f1(loc.cbs.perHousehold)} cars per household (CBS 2024), against a norm of ${f1(r.normPerHome)} per home.` : ""}
      ${reach ? ` Within ${reach.minutes} minutes residents reach ${f1(reach.walkKm2)} km² on foot (${reach.walkRail} rail, metro or tram stops) and ${f1(reach.bikeKm2)} km² by bike${reach.bikeTrain.length ? `, including ${reach.bikeTrain.length} train station${reach.bikeTrain.length > 1 ? "s" : ""}` : ""} (OpenStreetMap network, Valhalla).${reach.amenityScore != null ? ` ${reach.amenityScore} of ${reach.amenityGroups} groups of daily needs lie within walking reach.` : ""}` : ""}</p>

    <h2>2. Scenarios</h2>
    <div class="tbl-wrap"><table><thead><tr><th>Scenario</th><th class="n">Car spaces</th><th class="n">Spaces removed</th></tr></thead><tbody>
      ${["baseline", "separate", "mixed"].map(k => `<tr${k === r.chosenKey ? ' class="best"' : ""}><td>${label[k]}${k === r.chosenKey ? " (advised)" : ""}</td><td class="n">${r.build[k] == null ? "–" : fi(r.build[k])}</td><td class="n">${r.build[k] == null || k === "baseline" ? "" : "−" + fi(r.build.baseline - r.build[k])}</td></tr>`).join("")}
    </tbody></table></div>
    ${r.streetCredit + r.onSite ? `<p>Netting against the existing situation: ${f1(r.streetCredit)} spaces from the last use, ${fi(r.onSite)} existing spaces that stay.</p>` : ""}

    <h2>3. Reductions applied</h2>
    <div class="tbl-wrap"><table><thead><tr><th>Measure</th><th>Rule</th><th class="n">Reduction</th></tr></thead><tbody>
      <tr><td>Location bonus (all uses)</td><td>${r.bonus.art != null ? esc(R.artLabel(r.bonus.art)) : ""}</td><td class="n">${r.transit}%</td></tr>
      ${played.map(m => `<tr><td>${esc(m.m.label)} (residents)${m.units && m.m.unit ? `: ${m.units} ${esc(m.m.unit)}` : ""}</td><td>${m.m.articles.map(a => esc(R.artLabel(a))).join(", ")}</td><td class="n">${f1(m.pct)}%</td></tr>`).join("")}
      <tr><td>Total on the residents' demand</td><td>Cap ${R.combinedCap}%</td><td class="n">${f1(r.resPct)}%</td></tr>
    </tbody></table></div>
    ${r.chosenKey === "mixed" ? `<p>One garage serves all uses and is sized on the busiest moment (${esc(R.slots[r.peak.i].toLowerCase())}: ${f1(r.peak.total)} spaces in use) (${esc(R.artLabel(R.garage.art))}).</p>` : ""}

    <h2>4. Mobility package and commitments</h2>
    <ul class="plain">${R.commitments(r, r.ctx).map(t => `<li>${esc(t)}</li>`).join("")}</ul>
    <p>Bicycle spaces: ${fi(bk.count)}${bk.cargo ? ` plus ${bk.cargo} for shared cargo bikes` : ""}, about ${fi(bk.area)} m² of storage. EV charging (Bbl, since 29 May 2026), indicative: ${r.ev.cp} charging points, ${r.ev.pre} pre-cabled spaces, ${r.ev.duct} spaces with ducts.</p>
    ${biz.vehicles ? `<p>Business case: the ${biz.vehicles} shared vehicles break even at ${eur(biz.breakEven)} per vehicle per month over ${biz.years} years.${biz.quoted ? ` At the operators' quotes the contracts cost ${eur(biz.contractPV)}, a net result of ${eur(biz.net)} (${eur(biz.perHome)} per home per month if passed on).` : " Operator quotes are still needed."}</p>` : ""}

    <h2>5. Cost, space and carbon</h2>
    <div class="tbl-wrap"><table><thead><tr><th>Parking type</th><th class="n">Baseline</th><th class="n">Required</th><th class="n">€ per space</th><th class="n">Saved</th></tr></thead><tbody>
      ${r.cost.rows.map(x => `<tr><td>${esc(x.label)}</td><td class="n">${fi(x.before)}</td><td class="n">${fi(x.after)}</td><td class="n">${eur(x.unitCost)}</td><td class="n">${eur((x.before - x.after) * x.unitCost)}</td></tr>`).join("")}
      <tr class="total"><td>Total</td><td class="n">${fi(r.build.baseline)}</td><td class="n">${fi(chosen)}</td><td></td><td class="n">${eur(r.cost.saved)}</td></tr>
    </tbody></table></div>
    <p>${fi(r.cost.m2Removed)} m² removed in total${r.cost.floorFreed ? `: ${fi(r.cost.floorFreed)} m² of garage floor` : ""}${r.cost.plotFreed ? `${r.cost.floorFreed ? " and" : ":"} ${fi(r.cost.plotFreed)} m² of plot from surface parking` : ""}. Embodied carbon avoided: about ${f1(co.kg / 1000)} t CO₂e, roughly ${co.mpg.toFixed(3)} €/m² bvo per year on the climate share of the MPG (indicative; confirm with the MPG calculation in the VO).</p>

    <h2>6. Location quality and further measures</h2>
    <p>ITDP TOD Standard (2017): <b>${tod.total} of 100 points</b> for location and design, ${esc(bandText(tod))}. The location alone brings ${tod.location.got} of ${tod.location.max} points.${tod.missing ? ` ${tod.missing} of 25 metrics are still open and count as 0.` : ""}${np ? ` ${esc(np.text)}` : ""} Green checks met: ${gc.items.filter(g => g.ok).length} of ${gc.items.filter(g => g.ok != null).length}.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Principle</th><th class="n">Points</th><th>Open metrics</th></tr></thead><tbody>
      ${tod.principles.map(p => `<tr><td>${esc(p.label)}</td><td class="n">${p.max ? `${p.score ?? 0} / ${p.max}` : p.metrics[0].met == null ? "open" : p.metrics[0].met ? "met" : "not met"}</td><td>${esc(p.metrics.filter(m => m.points == null && !m.req).map(m => m.id + " " + m.name.toLowerCase()).join(", ")) || "–"}</td></tr>`).join("")}
      <tr class="total"><td>Total</td><td class="n">${tod.total} / 100</td><td></td></tr></tbody></table></div>
    ${adv.length ? `<div class="tbl-wrap"><table><thead><tr><th>Measure</th><th>Gain</th><th>Possible funding</th></tr></thead><tbody>
      ${adv.map(m => `<tr><td>${esc(m.label)}</td><td>${esc(m.env)} ${esc(m.econ)}</td><td>${m.funding.map(f => esc(f.name)).join(", ") || "–"}</td></tr>`).join("")}</tbody></table></div>` : ""}

    ${scen ? `<h2>7. Design scenarios compared</h2>
    <p>The same location scored for ${scen.cols.length - 1} saved scenario${scen.cols.length > 2 ? "s" : ""} and the current scan. Highlighted values are the best in their row.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Result</th>${scen.cols.map(c => `<th class="n">${esc(c.name)}</th>`).join("")}</tr></thead><tbody>
      ${scen.rows.map(row => `<tr><td>${esc(row.label)}</td>${row.vals.map((v, k) => `<td class="n"${row.best.includes(k) ? ' style="font-weight:700"' : ""}>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}

    <h2>${scen ? 8 : 7}. To check before the VO</h2>
    <ul class="plain">
      ${loc.zoneConfirmed ? "" : `<li>Confirm the parking area (${esc(R.zones[r.zone].short)}) on the policy map (${esc(R.artLabel(R.zoneMap))}).</li>`}
      ${R.checks(r, r.ctx).filter(([k]) => k !== "ok").map(([, t]) => `<li>${esc(t)}</li>`).join("")}
      <li>Replace the cost per space with the project's own cost estimate, and ask operators for quotes.</li>
      <li>Discuss the reductions with the municipality's parking team before the permit application.</li>
    </ul>

    <h2>Sources</h2>
    <p class="hint">${esc(R.policy)}, ${R.url}. RVO, Laadinfrastructuur voor elektrisch vervoer, ${N.ev.url}. Location data: PDOK Locatieserver (BAG), OpenStreetMap via OpenFreeMap, RDW Open Data Parkeren, CBS Kerncijfers wijken en buurten 2024. Embodied carbon: UBC (2022) and a Ljubljana garage comparison; shared-car CO₂: PBL. TOD: ITDP TOD Standard (2017), Bertolini (1999), UN-Habitat (2014), Dimas (2025); green: Konijnendijk (2022, 3-30-300). Funding schemes: RVO and municipal regulations, checked on the date of this scan. Indicative scan, not a permit decision: the municipality decides on every reduction.</p>`;
}

export function reportText(el) {
  const out = [];
  el.childNodes.forEach(n => {
    if (n.nodeType !== 1) return;
    if (n.tagName === "H2") out.push("\n" + n.textContent.toUpperCase());
    else if (n.classList.contains("tbl-wrap")) n.querySelectorAll("tr").forEach(tr => out.push([...tr.children].map(c => c.textContent.trim()).join(" | ")));
    else if (n.tagName === "UL") n.querySelectorAll("li").forEach(li => out.push("- " + li.textContent.trim()));
    else out.push(n.innerText.trim());
  });
  return out.join("\n");
}
