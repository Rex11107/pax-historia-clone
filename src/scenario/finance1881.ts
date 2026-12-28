// Finanze degli Stati al 1° gennaio 1881, in milioni di franchi oro l'anno: è l'unità di tutto il gioco (1 sterlina =
// 25,22; 1 marco = 1,235; 1 dollaro = 5,18; 1 fiorino austriaco = 2,1; 1 rublo di carta = 2,6; tael e yen al cambio dell'argento).
//
// Fonti (corte 03, punto 6):
//  [H] Hansard, 17 maggio 1881, «National expenditure»: esercito 16,658 M£, marina 10,702 M£, servizio del debito 28,92 M£;
//      London Gazette n. 25055: entrate previste 1881-82 85,1 M£.
//  [F] Foreign Relations of the United States 1880, doc. 266 (dalla Norddeutsche Allgemeine Zeitung): spese militari e
//      navali di Russia, Francia, Regno Unito, Germania, Italia e (riga senza nome, per esclusione) Austria-Ungheria.
//  [S] Statistical Abstract of the United States 1882: anno fiscale 1881, entrate 360,8 M$, guerra 40,5, marina 15,7, interessi 82,5.
//  [C] Censimento degli Stati Uniti 1880, vol. VII, «Public indebtedness»: debiti pubblici di venti Stati.
//  [B] Chambre des représentants, budget del Belgio 1881: entrate 286,8 Mfr.
//  [W] Economy of the Empire of Brazil (entrate 1880, 128.364 contos); Ottoman public debt (21,7 M£ nel 1875; debito 191 M£ nel 1881).
//  [L] Lalor, Cyclopaedia, «Argentine Confederation»: entrate 1880 3,75 M£, interessi 1,69 M£.
//  [~] ordine di grandezza, senza una fonte riscontrata voce per voce: da ricontrollare.
//
// `surplus` non è un dato: è l'avanzo di partenza voluto dal bilanciamento (corte 03: 5-15% per le grandi potenze). Gli
// Stati Uniti veri avevano il 28%, la Russia un disavanzo.

export interface Finance1881 {
  /** entrate dello Stato (per Germania e Svizzera anche gli Stati e i cantoni) */
  income: number;
  army: number;
  navy: number;
  /** tasso medio pagato sul debito in essere */
  rate?: number;
  surplus: number;
}

export const FINANCE_1881: Record<string, Finance1881> = {
  GBR: { income: 2146, army: 420, navy: 270, rate: 0.03, surplus: 0.06 }, // [H]
  FRA: { income: 2950, army: 723, navy: 200, rate: 0.037, surplus: 0.05 }, // difesa [F], entrate [~]
  GER: { income: 2700, army: 520, navy: 48, rate: 0.04, surplus: 0.08 }, // difesa [F], entrate [~]
  RUS: { income: 1700, army: 600, navy: 80, rate: 0.03, surplus: 0.05 }, // [F] dà 783 in tutto per il 1879, ancora di guerra; entrate e tasso [~]
  AUH: { income: 1550, army: 257, navy: 20, rate: 0.048, surplus: 0.05 }, // difesa [F], entrate [~]
  ITA: { income: 1400, army: 250, navy: 50, rate: 0.046, surplus: 0.05 }, // difesa [F], entrate [~]
  USA: { income: 1869, army: 210, navy: 81, rate: 0.04, surplus: 0.15 }, // [S]
  TUR: { income: 400, army: 150, navy: 12, surplus: 0.05 }, // [~]: meno dei 21,7 M£ del 1875 [W], perduti i Balcani
  SPA: { income: 790, army: 130, navy: 30, rate: 0.04, surplus: 0.05 }, // [~]
  POR: { income: 170, army: 25, navy: 8, rate: 0.035, surplus: 0.02 }, // [~]
  BEL: { income: 287, army: 45, navy: 0, rate: 0.04, surplus: 0.05 }, // entrate [B]
  NED: { income: 240, army: 43, navy: 25, rate: 0.035, surplus: 0.03 }, // [~]
  SWI: { income: 100, army: 15, navy: 0, surplus: 0.05 }, // [~]
  SWE: { income: 160, army: 40, navy: 10, surplus: 0.05 }, // Svezia e Norvegia [~]
  DEN: { income: 75, army: 17, navy: 8, surplus: 0.05 }, // [~]
  ROM: { income: 120, army: 28, navy: 1, surplus: 0.03 }, // [~]
  GRE: { income: 60, army: 20, navy: 3, surplus: 0 }, // [~]
  SER: { income: 25, army: 8, navy: 0, surplus: 0 }, // [~]
  BUL: { income: 28, army: 10, navy: 0, surplus: 0.03 }, // [~]
  JAP: { income: 250, army: 35, navy: 10, surplus: 0.07 }, // [~]
  CHI: { income: 550, army: 250, navy: 15, surplus: 0.04 }, // [~]: circa 80 M di tael
  EGY: { income: 230, army: 12, navy: 1, rate: 0.04, surplus: 0.03 }, // [~]: legge di liquidazione del 1880, 4% sul debito unificato
  BRA: { income: 297, army: 40, navy: 28, surplus: 0.05 }, // entrate [W]
  ARG: { income: 95, army: 17, navy: 3, surplus: 0.03 }, // [L]
  CHL: { income: 120, army: 45, navy: 10, surplus: 0.02 }, // in guerra [~]
  MEX: { income: 125, army: 45, navy: 0, surplus: 0.03 }, // [~]
  CAN: { income: 153, army: 4, navy: 0, surplus: 0.05 }, // [~]
};

/**
 * Coefficienti che portano il modello ai bilanci qui sopra il 1° gennaio 1881: `fiscal` = quota della ricchezza che
 * finisce nelle entrate, `armyCost` = costo di un soldato rispetto alla base, `civil` = spese civili sulle entrate
 * ordinarie. Generati da `npx tsx scripts/sim/tara-bilanci.mts`: si rilancia se cambiano popolazioni, risorse, opere o formule.
 */
export const TARATURA: Record<string, { fiscal: number; armyCost: number; civil: number }> = {
  // <taratura>
  GBR: { fiscal: 0.3909, armyCost: 3.1215, civil: 0.1255 },
  FRA: { fiscal: 1.0086, armyCost: 1.3521, civil: 0.2133 },
  GER: { fiscal: 0.7979, armyCost: 1.1561, civil: 0.477 },
  RUS: { fiscal: 0.3363, armyCost: 0.7671, civil: 0.02 },
  AUH: { fiscal: 0.6497, armyCost: 0.8839, civil: 0.286 },
  ITA: { fiscal: 0.9052, armyCost: 1.1674, civil: 0.2327 },
  USA: { fiscal: 0.4792, armyCost: 7.0047, civil: 0.2906 },
  TUR: { fiscal: 0.2771, armyCost: 0.8633, civil: 0.346 },
  SPA: { fiscal: 0.7575, armyCost: 1.1848, civil: 0.2843 },
  POR: { fiscal: 0.5648, armyCost: 0.7353, civil: 0.1484 },
  BEL: { fiscal: 0.7165, armyCost: 0.8513, civil: 0.4325 },
  NED: { fiscal: 0.6057, armyCost: 0.9401, civil: 0.2143 },
  SWI: { fiscal: 0.6083, armyCost: 0.6517, civil: 0.6342 },
  SWE: { fiscal: 0.3647, armyCost: 0.8715, civil: 0.4284 },
  DEN: { fiscal: 0.6153, armyCost: 0.4415, civil: 0.3145 },
  ROM: { fiscal: 0.5394, armyCost: 0.6076, civil: 0.3408 },
  GRE: { fiscal: 0.6005, armyCost: 0.5501, civil: 0.1109 },
  SER: { fiscal: 0.317, armyCost: 0.281, civil: 0.071 },
  BUL: { fiscal: 0.2922, armyCost: 0.4335, civil: 0.3811 },
  JAP: { fiscal: 0.1627, armyCost: 0.6619, civil: 0.3694 },
  CHI: { fiscal: 0.0411, armyCost: 0.4819, civil: 0.2834 },
  EGY: { fiscal: 0.6085, armyCost: 0.6879, civil: 0.4137 },
  BRA: { fiscal: 0.2974, armyCost: 2.3244, civil: 0.5618 },
  ARG: { fiscal: 0.432, armyCost: 1.6902, civil: 0.6232 },
  CHL: { fiscal: 0.6369, armyCost: 0.6349, civil: 0.2684 },
  MEX: { fiscal: 0.227, armyCost: 1.359, civil: 0.4572 },
  CAN: { fiscal: 0.5334, armyCost: 1.8108, civil: 0.7443 },
  // </taratura>
};
