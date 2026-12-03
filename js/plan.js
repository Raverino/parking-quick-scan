import { bandText } from "./tod.js";
// Draft mobility plan: the document the municipality asks for when reductions are used.
// Built from the scan; [square brackets] mark what the advisor or developer still fills in.
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fi = x => Math.round(x).toLocaleString("en-GB");
const f1 = x => (Math.round(x * 10) / 10).toLocaleString("en-GB");
const eur = x => "€" + Math.round(x).toLocaleString("en-GB");
const ph = t => `<span class="ph">[${esc(t)}]</span>`;
const li = list => `<ul class="plain">${list.map(t => `<li>${t}</li>`).join("")}</ul>`;

export function renderPlan(el, r, state, { R, biz, bk, co, tod, np, gc, adv }) {
  const p = state.project, loc = state.loc, Y = R.contractYears;
  const played = r.measuresOut.filter(m => m.pct > 0);
  const vehicles = played.filter(m => m.units > 0 && m.m.kind !== "bikes");
  const chosen = r.build[r.chosenKey];
  const reach = state.reach;

  const effect = [
    `${fi(r.build.baseline)} car spaces under the full norm; ${fi(chosen)} with this plan: <b>${fi(r.saved)} fewer</b>.`,
    ...played.map(m => `${esc(m.m.label)}: ${f1(m.pct)}% of the residents' demand, ${f1(m.replaced)} car spaces fewer${m.units ? `, with ${m.units} ${esc(m.m.unit)}` : ""}.`),
    r.transit ? `Location bonus: ${r.transit}% off (${esc(r.bonus.text)}).` : "",
    r.chosenKey === "mixed" ? `One shared garage sized on the busiest moment (${esc(R.slots[r.peak.i].toLowerCase())}).` : ""
  ].filter(Boolean);

  const works = [
    ...vehicles.map(m => `${m.units} ${esc(m.m.unit)} from ${ph("operator")}, parked at ${ph("location: own plot or an alternative garage within walking distance")}, available 24 hours a day, 7 days a week.`),
    r.extraBikes ? `${r.extraBikes} extra long-stay bicycle spaces in ${ph("bicycle storage location")}.` : "",
    played.some(m => m.m.app) ? `A resident app from ${ph("MaaS provider")} that books the shared vehicles and shows public transport.` : "",
    r.chosenKey === "mixed" ? "Garage spaces are not sold or assigned to homes. Residents, staff and visitors use the same spaces at different times." : "",
    `Residents get access through ${ph("subscription included in service costs / individual membership")}; the costs per home are ${biz.quoted ? eur(biz.perHome) + " per month at the quoted prices" : ph("to be agreed with the operator")}.`
  ].filter(Boolean);

  const phases = [
    ["SO (sketch design)", "Run this scan; choose the measures; check the zone and the parking rules in the omgevingsplan with the municipality."],
    ["VO (preliminary design)", `Fix the garage size (${fi(chosen)} spaces) and the bicycle storage (${fi(bk.area)} m²); ask two or three operators for quotes; recalculate the MPG with the smaller garage.`],
    ["DO and permit application", `Sign the agreement with the operator for at least ${Y} years; submit this mobility plan with the permit application.`],
    ["Construction", "Build the reserved shared-mobility spaces with charging, the bicycle storage and the signage; prepare the welcome package."],
    ["Handover (oplevering)", "Transfer the contracts to the VvE or landlord; hand residents the welcome package and the no-permit letter; start the shared vehicles from the first move-in."],
    [`Years 1 to ${Y}`, `Monitor use every year and report to the municipality; adjust the number of vehicles; after ${Y} years the reserved spaces stay available to residents.`]
  ];

  el.innerHTML = `
    <div><p class="hint">Mobility plan · draft from the quick scan · ${esc(R.municipality)}</p><h1>${esc(p.name)}</h1>
      <p class="hint">${esc(loc.address || "Location not set")} · ${esc(R.policy)} · fill in every ${ph("bracket")} before submitting</p></div>

    <h2>1. Purpose</h2>
    <p>This plan explains how ${esc(p.name)} lowers its car parking demand with mobility measures, and how these measures are kept in place after handover. It supports the permit application and the reductions requested under the ${esc(R.policy)}.</p>
    ${li(R.planNotes.map(esc))}

    <h2>2. Location and accessibility</h2>
    <p>${esc(loc.address || "")}, ${esc(R.zones[r.zone].label)}. ${loc.paid ? `The plot lies in a ${esc(R.regulatedLabel)}.` : loc.paidPlanned ? `A ${esc(R.regulatedLabel)} is assumed to apply or be planned; to be confirmed with the municipality.` : `No ${esc(R.regulatedLabel)} was found.`} ${esc(r.bonus.text)}</p>
    ${reach ? `<p>Within ${reach.minutes} minutes residents reach ${f1(reach.walkKm2)} km² on foot and ${f1(reach.bikeKm2)} km² by bike, with ${reach.walkRail} rail, metro or tram stops on foot${reach.bikeTrain.length ? ` and the train stations ${esc(reach.bikeTrain.join(", "))} by bike` : ""}.${reach.amenityScore != null ? ` ${reach.amenityScore} of ${reach.amenityGroups} daily needs are within walking reach.` : ""}</p>` : `<p>${ph("Add the walking and cycling reach from the Reach tab")}</p>`}
    ${loc.cbs && loc.cbs.perHousehold != null ? `<p>Households in ${esc(loc.cbs.buurt)} own ${f1(loc.cbs.perHousehold)} cars on average (CBS 2024).</p>` : ""}

    <h2>3. Intended effect</h2>
    ${li(effect)}

    <h2>4. How the measures work</h2>
    ${li(works)}

    <h2>5. Commitments</h2>
    ${li(R.commitments(r, r.ctx).map(esc))}

    <h2>6. Bicycle parking</h2>
    <p>${fi(bk.count)} bicycle spaces${bk.cargo ? ` plus ${bk.cargo} shared cargo-bike spaces` : ""}, about ${fi(bk.area)} m² of storage: ${bk.rows.filter(x => x.n).map(x => `${fi(x.n)} in ${esc(x.label.toLowerCase())}`).join(", ")}. ${esc(R.bikeRuleNote)}</p>

    <h2>7. Communication to residents</h2>
    ${li([
      "Sales and rental brochures state the number of parking spaces, the shared mobility on offer and that no street parking permit is available.",
      "A welcome package at handover: how to join and book the shared vehicles, the bicycle storage, public transport nearby.",
      `A letter to every buyer or tenant on parking permits, copied to the municipality.`,
      `A contact person for mobility: ${ph("VvE board member, landlord or operator")}.`
    ])}

    <h2>8. Monitoring and evaluation</h2>
    ${li([
      `Every year: bookings and kilometres per shared vehicle (from the operator), occupancy of the garage and bicycle storage, ${ph("resident survey")}.`,
      "Usage data shared with the municipality within the privacy rules (AVG).",
      `A short evaluation report after year 1 and year ${Y}.`
    ])}

    <h2>9. Plan B</h2>
    ${li([
      "If shared vehicles are booked more than the operator's target: add vehicles before adding private spaces.",
      `If garage demand exceeds supply: ${ph("rent spaces in a nearby garage / convert reserved space")}.`,
      "If a shared vehicle is barely used: swap the vehicle type (e.g. an e-cargo bike) instead of removing the offer."
    ])}

    <h2>10. Phasing</h2>
    <div class="tbl-wrap"><table><thead><tr><th>Phase</th><th>What happens</th></tr></thead><tbody>
      ${phases.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody></table></div>

    <h2>11. Costs and responsibilities</h2>
    <p>Parking construction avoided: ${eur(r.cost.saved)} (${fi(r.saved)} spaces). ${biz.vehicles ? `The shared vehicles replace ${f1(biz.spaces)} of these spaces; their contracts break even at ${eur(biz.breakEven)} per vehicle per month over ${biz.years} years.` : ""} ${biz.quoted ? `At the quoted prices the contracts cost ${eur(biz.contractPV)} over ${biz.years} years, a net result of ${eur(biz.net)}.` : ""}</p>
    ${li([
      `Developer: ${ph("contracts until handover, buy-out of the first years or not")}.`,
      `VvE or landlord: ${ph("operator contract after handover, through service costs")}.`,
      "Residents: their own trips (hourly and kilometre rates).",
      `Operator: vehicles, maintenance, insurance, booking system and usage data for ${Y} years or more.`
    ])}

    <h2>12. Environmental effect (indicative)</h2>
    <p>About ${f1(co.kg / 1000)} t CO₂e of embodied carbon avoided by the smaller garage; on the climate share of the MPG that is about ${co.mpg.toFixed(3)} €/m² bvo per year. ${co.carsNotOwned ? `Shared-car users emit 175 to 265 kg less CO₂ per person per year (PBL): roughly ${fi(co.userKg[0] / 1000)} to ${fi(co.userKg[1] / 1000)} t per year here, if each replaced car means one regular user.` : ""}</p>

    <h2>13. Location quality (TOD) and further measures</h2>
    <p>ITDP TOD Standard (2017): <b>${tod.total} of 100 points</b> (location + design), ${esc(bandText(tod))}. The location alone brings ${tod.location.got} of ${tod.location.max} points. Per principle: ${tod.principles.filter(p => p.max).map(p => `${p.label} ${p.score ?? 0}/${p.max}`).join(", ")}.${tod.missing ? ` ${tod.missing} metrics are still open: ${ph(tod.metrics.filter(m => m.points == null && !m.req).map(m => m.id).join(", "))}.` : ""}${np ? ` ${esc(np.text)}` : ""}</p>
    <p>Green: ${gc.items.filter(g => g.ok != null).map(g => `${esc(g.label.toLowerCase())}: ${g.ok ? "yes" : "no"}`).join("; ") || ph("complete the green check")}.</p>
    ${adv.length ? li(adv.map(m => `<b>${esc(m.label)}</b>: ${esc(m.env)} ${esc(m.econ)}${m.funding.length ? ` Possible funding: ${m.funding.map(f => esc(f.name)).join(", ")} (check conditions and budget).` : ""}`)) : ""}

    <p class="hint">Draft generated by the Parking Quick Scan. Indicative: the municipality decides on every reduction.</p>`;
}

export function planText(el) {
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
