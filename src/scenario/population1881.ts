// Crescita annua della popolazione per territorio, 1870-1913 (Angus Maddison, «The World Economy: A Millennial Perspective»,
// OCSE 2001, tabella B-11), per codice moderno della provincia (corte 03, punto 10). Dove la tabella dà solo una regione vale la regione.
export const GROWTH: Record<string, number> = {
  AUT: 0.94, BEL: 0.95, DNK: 1.07, FIN: 1.28, FRA: 0.18, DEU: 1.18, ITA: 0.68, NLD: 1.25, NOR: 0.8, SWE: 0.7, CHE: 0.87, GBR: 0.87,
  PRT: 0.75, ESP: 0.52, LUX: 0.91, GRC: 0.91, IRL: -0.5, // Irlanda: 5,17 M nel 1881, 4,39 nel 1911 (censimenti)
  POL: 0.99, CZE: 0.99, SVK: 0.99, HUN: 0.99, ROU: 0.99, BGR: 0.99, ALB: 0.99, SRB: 0.99, MNE: 0.99, BIH: 0.99, HRV: 0.99, SVN: 0.99, MKD: 0.99, KOS: 0.99, XKX: 0.99,
  RUS: 1.33, UKR: 1.33, BLR: 1.33, MDA: 1.33, EST: 1.33, LVA: 1.33, LTU: 1.33, GEO: 1.33, ARM: 1.33, AZE: 1.33, KAZ: 1.33, UZB: 1.33, TKM: 1.33, KGZ: 1.33, TJK: 1.33,
  USA: 2.08, CAN: 2, AUS: 2, NZL: 2, MEX: 1.13,
  ARG: 1.78, BRA: 1.78, CHL: 1.78, URY: 1.78, PRY: 1.78, BOL: 1.78, PER: 1.78, ECU: 1.78, COL: 1.78, VEN: 1.78, PAN: 1.78, CRI: 1.78, NIC: 1.78, HND: 1.78, SLV: 1.78, GTM: 1.78, CUB: 1.78, DOM: 1.78, HTI: 1.78,
  IDN: 1.02, PHL: 1.02, THA: 1.02, VNM: 1.02, KHM: 1.02, LAO: 1.02, MMR: 1.02, MYS: 1.02, KOR: 1.02, PRK: 1.02, IRN: 1.02, IRQ: 1.02, SYR: 1.02, TUR: 1.02, LKA: 1.02,
  JPN: 0.95, CHN: 0.47, IND: 0.43, PAK: 0.43, BGD: 0.43,
};
/** Africa 0,75, «altra Asia» 1,02: la media mondiale (0,80) per tutto ciò che manca. */
export const GROWTH_DEFAULT = 0.8;
