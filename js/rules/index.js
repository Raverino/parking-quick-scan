// All rule cards, found by CBS municipality code (gemeentecode from PDOK).
import { ROTTERDAM } from "./rotterdam.js";
import { DENHAAG } from "./denhaag.js";

export const CARDS = [ROTTERDAM, DENHAAG];
export const cardFor = code => CARDS.find(c => c.gemeentecode === code) || null;
export { NATIONAL, PARKING_TYPES, WIJCHEN_URL, MPG, SHARED_USER_KG, BIKE_SYSTEMS, UBC_URL, SLO_URL, PBL_URL } from "./national.js";
