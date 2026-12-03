// Line icons for the measure cards and parking tiles. Decorative only (aria-hidden where used).
// They draw in currentColor, so CSS sets the colour per card and per theme.
const icon = inner => `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const tile = inner => `<svg viewBox="0 0 48 32" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const P = (x, y) => `<path d="M${x} ${y + 8}V${y}h3.5a2.5 2.5 0 0 1 0 5H${x}"/>`;

export const ART = {
  loc: icon(`<rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 9h14M8.5 14.5h.01M15.5 14.5h.01M8 18l-1.5 3M16 18l1.5 3"/>`),
  bike: icon(`<circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16 9 9h7l2.5 7M9 9l3.5 7H5.5M12.5 16 16 9M8 6.5h3M15 9l-1-3h2.5"/>`),
  car: icon(`<path d="M3 16v-3.5L5.5 8h13l2.5 4.5V16z"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/><path d="M3 12.5h18"/><path d="M17 3.5l2 2M20.5 2.5l-1.5 3"/>`),
  app: icon(`<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3M9.5 12.5v-2l1.2-2h2.6l1.2 2v2z"/>`),
  cargo: icon(`<rect x="3" y="8" width="8" height="6" rx="1"/><circle cx="6" cy="17.5" r="2.5"/><circle cx="18.5" cy="17.5" r="2.5"/><path d="M11 14h7.5l-2.5-6h2M14 14l-1.5-6"/>`),
  hub: icon(`<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><path d="M9.5 12V8l2.5 3 2.5-3v4"/>`),
  garage: icon(`<path d="M3 20V9l9-5 9 5v11"/><path d="M7 20v-7h10v7M7 16h10"/>`)
};

export const PARK_ART = {
  underground: tile(`<path d="M2 12h44"/><rect x="9" y="16" width="30" height="13" rx="2"/>${P(22, 18.5)}<path d="M11 12V8h6v4"/>`),
  halfSunken: tile(`<path d="M2 18h7M39 18h7"/><rect x="9" y="9" width="30" height="20" rx="2"/><path d="M9 18h30" stroke-dasharray="2.5 2.5"/>${P(22, 11)}`),
  deck: tile(`<path d="M2 29h44"/><rect x="11" y="4" width="26" height="25" rx="1.5"/><path d="M11 12.5h26M11 21h26"/>${P(22, 22)}`),
  surface: tile(`<path d="M2 28h44M8 28v-7M18 28v-7M28 28v-7M38 28v-7"/><path d="M10 26v-3l2-3h4l2 3v3zM30 26v-3l2-3h4l2 3v3z"/>`),
  offsite: tile(`<rect x="28" y="5" width="16" height="23" rx="1.5"/>${P(33, 11)}<path d="M2 28h44M4 17h17m-4-4 4 4-4 4"/>`)
};
