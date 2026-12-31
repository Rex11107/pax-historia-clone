// La riserva istruita (blocco D3): quanti anni sotto le armi e quanti in riserva per chi ha finito la ferma. La riserva è il
// prodotto delle classi congedate: esercito di pace ÷ anni di ferma × anni di riserva.
// Fonte: F. von Köppen, trad. Lord E. Gleichen, «The Armies of Europe», Londra 1890 (Project Gutenberg 61365): ferma e riserva di
// Germania (3 + 4, poi la Landwehr), Austria-Ungheria (3 + 7), Italia (3 + 5), Francia (3 + 7), Russia (6 + 9); piede di guerra di
// Grecia (80.000), Romania (150.000), Serbia (130.000), Bulgaria (61.000), Montenegro (35.000), Svizzera (100.000), Turchia (612.000).
// Controllo: la Russia darebbe 750.000 + 1.125.000 uomini contro gli 1,8 milioni del libro. Il 1890 vale per il 1881 [~].
// Dove il libro dà solo il piede di guerra, gli anni sono ricavati da quello.
// Seconda fonte: tabella degli eserciti nei Pamphlets di Sir Robert Stout, vol. 14 (NZETC, tei-Stout14-t15-body-d56): Belgio 8 anni di
// cui due terzi in congedo, 138.845 uomini di guerra; Grecia 3 + 6; Romania 4 + 4, più 6 di milizia; Austria 3 + 7; Francia della legge
// del 1872 5 + 4, ma molti servivano un anno solo: resta la misura del 1889. Danimarca: 50.500 uomini con la seconda leva, «Otago
// Daily Times», 29 gennaio 1887. [~] = scelto fra il piede di pace e quello di guerra, senza una fonte sugli anni.

import type { Tag } from '../engine/types';

export const SERVICE: Record<Tag, { colours: number; reserve: number }> = {
  GER: { colours: 3, reserve: 7 }, // 4 di riserva più i primi della Landwehr di prima classe
  FRA: { colours: 3, reserve: 7 },
  RUS: { colours: 6, reserve: 9 },
  AUH: { colours: 3, reserve: 7 },
  ITA: { colours: 3, reserve: 5 },
  GBR: { colours: 7, reserve: 3 }, // volontari: 57.000 riservisti di prima e seconda classe
  TUR: { colours: 3, reserve: 8 },
  ROM: { colours: 4, reserve: 10 }, // riserva e milizia
  SER: { colours: 2, reserve: 8 },
  BUL: { colours: 2, reserve: 4 },
  GRE: { colours: 3, reserve: 6 },
  MNE: { colours: 1, reserve: 2.5 },
  SWI: { colours: 1, reserve: 4 }, // milizia
  BEL: { colours: 2.7, reserve: 5.3 }, // otto anni, due terzi in congedo
  NED: { colours: 3, reserve: 4 }, // [~]
  SPA: { colours: 3, reserve: 4 }, // [~]
  POR: { colours: 3, reserve: 4 }, // [~]
  DEN: { colours: 8, reserve: 3.5 }, // la seconda leva porta 36.500 uomini a 50.500
  SWE: { colours: 1, reserve: 2 }, // [~]
  JAP: { colours: 3, reserve: 4 }, // coscrizione del 1873 [~]
};
/** Chi non ha coscrizione né riserva: la mobilitazione allarga solo la leva, come prima. */
export const NO_SERVICE = { colours: 5, reserve: 0 };

/** Quanto istruisce la politica della riserva, e quanto pesa sulla spesa per l'esercito. */
export const RESERVE_POLICY = {
  none: { train: 0.5, upkeep: 0.94, label: 'Riserva trascurata' },
  normal: { train: 1, upkeep: 1, label: 'Richiami ordinari' },
  large: { train: 1.4, upkeep: 1.12, label: 'Grandi manovre' },
} as const;
