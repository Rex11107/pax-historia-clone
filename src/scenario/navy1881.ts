// Le marine del 1881 e le navi fino al 1914 (blocco D1).
//
// L'unità è la divisione: navi simili che operano insieme (2 corazzate, 3 incrociatori, 3 guardacoste, 10 cannoniere,
// 8 torpediniere). Lo scafo ha una serie che non cambia mai: una corazzata della prima serie non diventa una policalibro.
// Quello che si può fare in porto è montarle gli aggiornamenti della sua epoca, o darle un altro mestiere (l'incrociatore
// che diventa torpediniere), secondo le ricerche conosciute.
//
// Prezzi in milioni di franchi oro per divisione (1 sterlina = 25,22). Fonti:
//  [V] E. W. Very, «Navies of the World», New York 1880 (Project Gutenberg 74406): navi non corazzate, guardacoste.
//  [H] Hansard, 31 agosto 1880: corazzate per classe e per stazione navale.
//  [C] tabelle di naval-history.net da Conway's, 1897-1914: controllo della crescita.
//  Dreadnought: 1.785.683 sterline (45 Mfr); le altre cifre sono ordini di grandezza [~].
//  [~] = divisioni stimate: la fonte conta le navi, non quelle davvero pronte.
import type { Tag } from '../engine/types';

export type ShipClass = 'corazzata' | 'costiera' | 'incrociatore' | 'cannoniera' | 'torpediniera';

export interface Hull {
  name: string;
  plural: string;
  year: number;
  /** ricerca che permette di impostarla (senza = tutti) */
  tech?: string;
  price: number;
  weeks: number;
  power: number;
  upkeep: number;
  /** nodi in servizio (non alle prove) */
  knots: number;
}

export const SHIP_CLASSES: Record<ShipClass, { label: string; ships: number; coastal?: boolean; hulls: Hull[] }> = {
  corazzata: { label: 'Corazzate', ships: 2, hulls: [
    { name: 'corazzate di prima serie', plural: 'Corazzate di prima serie', year: 1860, price: 26, weeks: 130, power: 10, upkeep: 6, knots: 9 },
    { name: 'corazzate a grossi calibri', plural: 'Corazzate a grossi calibri', year: 1879, tech: 'corazze_composte', price: 40, weeks: 200, power: 16, upkeep: 8, knots: 10 },
    { name: 'corazzate policalibro', plural: 'Corazzate policalibro', year: 1892, tech: 'policalibro', price: 50, weeks: 170, power: 28, upkeep: 9, knots: 11 },
    { name: 'dreadnought', plural: 'Dreadnought', year: 1906, tech: 'monocalibro', price: 90, weeks: 120, power: 60, upkeep: 14, knots: 14 },
  ] },
  costiera: { label: 'Guardacoste', ships: 3, coastal: true, hulls: [
    { name: 'monitori', plural: 'Monitori e guardacoste', year: 1862, price: 12, weeks: 80, power: 4, upkeep: 3, knots: 6 },
    { name: 'guardacoste d\'acciaio', plural: 'Guardacoste d\'acciaio', year: 1885, tech: 'guardacoste', price: 24, weeks: 110, power: 8, upkeep: 4, knots: 9 },
  ] },
  incrociatore: { label: 'Incrociatori', ships: 3, hulls: [
    { name: 'corvette e fregate', plural: 'Corvette e fregate a vapore', year: 1860, price: 8, weeks: 80, power: 4, upkeep: 4, knots: 9 },
    { name: 'incrociatori protetti', plural: 'Incrociatori protetti', year: 1883, tech: 'incrociatore_protetto', price: 19, weeks: 110, power: 8, upkeep: 5, knots: 12 },
    { name: 'incrociatori corazzati', plural: 'Incrociatori corazzati', year: 1895, tech: 'incrociatore_corazzato', price: 54, weeks: 150, power: 18, upkeep: 8, knots: 13 },
  ] },
  cannoniera: { label: 'Cannoniere', ships: 10, hulls: [
    { name: 'cannoniere', plural: 'Cannoniere', year: 1860, price: 8, weeks: 50, power: 1.5, upkeep: 3, knots: 8 },
    { name: 'cannoniere d\'acciaio', plural: 'Cannoniere d\'acciaio', year: 1886, tech: 'guardacoste', price: 14, weeks: 60, power: 2.5, upkeep: 3.5, knots: 10 },
  ] },
  torpediniera: { label: 'Siluranti', ships: 8, coastal: true, hulls: [
    { name: 'torpediniere', plural: 'Torpediniere costiere', year: 1877, tech: 'siluro', price: 2, weeks: 40, power: 1, upkeep: 0.8, knots: 12 },
    { name: 'torpediniere d\'altura', plural: 'Torpediniere d\'altura', year: 1885, tech: 'torpediniera_altura', price: 4, weeks: 45, power: 2, upkeep: 1.2, knots: 13 },
    { name: 'cacciatorpediniere', plural: 'Cacciatorpediniere', year: 1893, tech: 'cacciatorpediniere', price: 7.5, weeks: 60, power: 4, upkeep: 2, knots: 15 },
  ] },
};

/** Lavori che si fanno in porto su uno scafo già fatto. `role` = cambia il mestiere della nave (uno solo per divisione). */
export interface Refit {
  id: string;
  name: string;
  tech: string;
  /** classe → serie che lo possono ricevere */
  on: Partial<Record<ShipClass, number[]>>;
  /** costo come quota del prezzo dello scafo, e settimane */
  share: number;
  weeks: number;
  power: number;
  upkeep: number;
  knots?: number;
  needs?: string;
  role?: { name: Partial<Record<ShipClass, string>>; coastal?: boolean };
}

export const REFITS: Refit[] = [
  { id: 'tiro_rapido', name: 'Cannoni a tiro rapido', tech: 'cannoni_navali_rapidi', on: { corazzata: [2, 3], costiera: [2], incrociatore: [1, 2, 3], cannoniera: [1, 2], torpediniera: [2, 3] }, share: 0.1, weeks: 14, power: 1.2, upkeep: 1.03 },
  { id: 'harvey', name: 'Corazze Harvey', tech: 'corazza_harvey', on: { corazzata: [3], incrociatore: [3] }, share: 0.14, weeks: 30, power: 1.15, upkeep: 1.02 },
  { id: 'krupp', name: 'Corazze Krupp', tech: 'corazza_krupp', on: { corazzata: [3], incrociatore: [3] }, share: 0.14, weeks: 30, power: 1.15, upkeep: 1.02, needs: 'harvey' },
  { id: 'caldaie', name: 'Caldaie a tubi d\'acqua', tech: 'caldaie_tubi', on: { corazzata: [2, 3], incrociatore: [2, 3], torpediniera: [2, 3] }, share: 0.12, weeks: 26, power: 1.05, upkeep: 0.95, knots: 1 },
  { id: 'direzione', name: 'Direzione centrale del tiro', tech: 'direzione_tiro', on: { corazzata: [3, 4], incrociatore: [3] }, share: 0.06, weeks: 16, power: 1.2, upkeep: 1.03 },
  { id: 'torpediniere', name: 'Trasforma in torpediniere', tech: 'incrociatore_torpediniere', on: { incrociatore: [1, 2], cannoniera: [1, 2] }, share: 0.25, weeks: 24, power: 1.3, upkeep: 1.05, knots: 2,
    role: { name: { incrociatore: 'incrociatori torpedinieri', cannoniera: 'cannoniere torpediniere' } } },
  { id: 'batteria', name: 'Trasforma in guardacoste', tech: 'guardacoste', on: { corazzata: [1, 2] }, share: 0.08, weeks: 20, power: 0.85, upkeep: 0.55,
    role: { name: { corazzata: 'vecchie corazzate guardacoste' }, coastal: true } },
  { id: 'posamine', name: 'Trasforma in posamine', tech: 'siluro', on: { torpediniera: [1] }, share: 0.3, weeks: 10, power: 1.4, upkeep: 0.9,
    role: { name: { torpediniera: 'posamine' }, coastal: true } },
];

export type Mission = 'porto' | 'dominio' | 'riserva' | 'scorta' | 'corsa';
export const MISSIONS: Record<Mission, { label: string; desc: string; here: number; near: number }> = {
  dominio: { label: 'Dominio', desc: 'Pattuglia e tiene il mare: tutta la sua forza conta qui.', here: 1, near: 0 },
  riserva: { label: 'Riunita', desc: 'Resta riunita e accorre: metà forza qui e metà in ogni mare vicino.', here: 0.5, near: 0.5 },
  scorta: { label: 'Scorta', desc: 'Accompagna i mercantili: contro i corsari vale doppio, nel dominio del mare metà.', here: 0.5, near: 0 },
  corsa: { label: 'Corsa', desc: 'Colpisce i mercantili nemici, toglie entrate e porta bottino. Sfugge alle squadre e non conta nel dominio del mare.', here: 0, near: 0 },
  porto: { label: 'In porto', desc: 'Si ripara in fretta e può entrare in arsenale. Non conta nel dominio del mare.', here: 0, near: 0 },
};

/** Basi navali e depositi di carbone che non sono porti di commercio [lon, lat]: basi per chi ne controlla la provincia. */
export const STATIONS: [string, number, number][] = [
  ['Malta', 14.45, 35.89], ['Cipro', 33.2, 35.0], ['Halifax', -63.6, 44.7], ['Esquimalt', -123.5, 48.6], ['Falkland', -59, -51.7],
  ['La Spezia', 9.85, 44.15], ['Numea', 165.8, -21.7], ['Saigon', 106.7, 10.6], ['Dakar', -17.3, 14.7],
];

/** Divisioni di partenza: [corazzate, corazzate a grossi calibri, guardacoste, incrociatori, cannoniere, torpediniere]. */
type Comp = [number, number, number, number, number, number];
export interface Start { name: string; sea: string; mission: Mission; ships: Comp }
const q = (name: string, sea: string, mission: Mission, ...ships: Comp): Start => ({ name, sea, mission, ships });

export const FLEETS_1881: Record<Tag, Start[]> = {
  // [H] 62 corazzate sulla carta, 30 efficienti: 4 alla Manica, 6 nel Mediterraneo, 2 in Cina, 2 nel Pacifico, 1 in America
  GBR: [
    q('Channel Squadron', 'manica', 'dominio', 2, 1, 0, 1, 0, 0), q('Mediterranean Fleet', 'levante', 'riserva', 3, 1, 0, 2, 1, 0),
    q('Home Reserve', 'nord', 'porto', 6, 0, 4, 2, 1, 2), q('North America and West Indies Station', 'caraibi', 'dominio', 1, 0, 0, 2, 0, 0),
    q('China Station', 'cina_sud', 'dominio', 1, 0, 0, 2, 2, 0), q('East Indies Station', 'arabico', 'dominio', 0, 0, 0, 2, 1, 0),
    q('Cape and West Africa Station', 'capo', 'scorta', 0, 0, 0, 1, 1, 0), q('Australia Station', 'tasmania', 'scorta', 0, 0, 0, 1, 1, 0),
    q('Pacific Station', 'california', 'dominio', 0, 0, 0, 1, 0, 0),
  ],
  FRA: [
    q('Escadre de la Méditerranée', 'med_ovest', 'riserva', 5, 1, 0, 3, 2, 1), q('Division de la Manche', 'manica', 'dominio', 3, 0, 4, 1, 1, 0),
    q('Réserve de Brest', 'biscaglia', 'porto', 2, 0, 4, 2, 1, 0), q('Division des mers de Chine', 'cina_sud', 'dominio', 0, 0, 0, 2, 1, 0),
    q('Division de l\'Atlantique', 'senegal', 'scorta', 0, 0, 0, 2, 0, 0),
  ],
  RUS: [q('Squadra del Baltico', 'baltico', 'riserva', 4, 1, 2, 3, 1, 1), q('Difesa di Kronstadt', 'baltico', 'porto', 0, 0, 4, 0, 1, 0), q('Squadra del Mar Nero', 'nero', 'dominio', 0, 0, 1, 1, 0, 1), q('Squadra del Pacifico', 'giappone', 'scorta', 0, 0, 0, 1, 1, 0)], // [~]
  ITA: [q('Squadra permanente', 'tirreno', 'riserva', 2, 1, 1, 1, 1, 0), q('Divisione di Venezia', 'adriatico', 'dominio', 0, 0, 2, 1, 0, 0)],
  GER: [q('Squadra di Wilhelmshaven', 'nord', 'riserva', 3, 1, 2, 1, 3, 0), q('Squadra di Kiel', 'baltico', 'dominio', 0, 0, 2, 2, 2, 0)],
  AUH: [q('Squadra di Pola', 'adriatico', 'riserva', 3, 0, 1, 2, 1, 0), q('Riserva di Pola', 'adriatico', 'porto', 0, 0, 1, 2, 0, 0)],
  TUR: [q('Squadra di Costantinopoli', 'egeo', 'porto', 3, 0, 3, 2, 1, 0), q('Squadra del Bosforo', 'nero', 'porto', 0, 0, 2, 1, 0, 0)],
  SPA: [q('Escuadra de instrucción', 'med_ovest', 'riserva', 3, 0, 1, 2, 2, 0), q('Apostadero de La Habana', 'caraibi', 'dominio', 0, 0, 0, 2, 3, 0), q('Apostadero de Filipinas', 'cina_sud', 'dominio', 0, 0, 0, 2, 3, 0)],
  NED: [q('Squadra di Den Helder', 'nord', 'riserva', 1, 0, 7, 1, 0, 0), q('Squadra delle Indie', 'giava', 'dominio', 0, 0, 0, 2, 1, 0)],
  DEN: [q('Squadra di Copenaghen', 'baltico', 'dominio', 0, 0, 2, 2, 1, 0)],
  SWE: [q('Squadra di Karlskrona', 'baltico', 'dominio', 0, 0, 5, 2, 2, 0), q('Squadra di Horten', 'norvegia', 'dominio', 0, 0, 0, 1, 1, 0)],
  GRE: [q('Squadra di Salamina', 'egeo', 'dominio', 0, 0, 1, 1, 0, 0)],
  POR: [q('Squadra di Lisbona', 'iberico', 'dominio', 0, 0, 1, 2, 0, 0), q('Stazione dell\'Angola', 'guinea', 'scorta', 0, 0, 0, 1, 1, 0)],
  USA: [q('North Atlantic Squadron', 'usa_est', 'dominio', 0, 0, 7, 4, 1, 0), q('Pacific Squadron', 'california', 'dominio', 0, 0, 0, 3, 0, 0), q('Asiatic Squadron', 'cina_est', 'scorta', 0, 0, 0, 2, 0, 0), q('South Atlantic Squadron', 'brasile', 'scorta', 0, 0, 0, 1, 0, 0)],
  JAP: [q('Flotta imperiale', 'nippon', 'dominio', 1, 0, 0, 1, 1, 0)],
  CHI: [q('Squadra del Nord', 'giallo', 'dominio', 0, 0, 0, 1, 1, 0)],
  CHL: [q('Escuadra', 'peru', 'dominio', 1, 0, 1, 3, 0, 0)],
  ARG: [q('Squadra del Plata', 'plata', 'dominio', 0, 0, 1, 0, 2, 0)],
  BRA: [q('Squadra di Rio', 'brasile', 'dominio', 0, 0, 6, 4, 0, 0), q('Divisione del Sud', 'plata', 'scorta', 0, 0, 0, 2, 0, 0)],
};

/** I programmi navali storici (passo 4 di D1). Dall'anno `da`, e fino alla voce successiva:
 *  - `bb`, `inc`: quante divisioni di corazzate e di incrociatori cerca l'IA; oltre quel numero non ne aggiunge e radia le
 *    più vecchie;  `mod`: quante policalibro al più, oltre alle `dn` dreadnought;
 *  - `fondi`: quota delle entrate che l'IA aggiunge alle costruzioni (le leggi navali tedesche, il piano giapponese);
 *  - `posti`: divisioni che gli arsenali reggono almeno (vale per tutti);
 *  - `estero`: si ordinano nei cantieri inglesi gli scafi che non si sanno ancora progettare (vale per tutti, +10%).
 * Il giocatore non è legato a `bb`, `inc`, `mod`, `dn` e `fondi`.
 * Taratura sulle proporzioni di tonnellaggio fra le potenze del 1890, 1900, 1910 e 1914 (P. Kennedy, «The Rise and Fall of
 * the Great Powers», tabella 20; Hansard, 25 luglio 1910, per Germania e Stati Uniti). I numeri di divisioni sono nostri [~].
 */
export interface Program { da: number; bb: number; inc: number; mod: number; dn: number; fondi?: number; posti?: number; estero?: boolean }
const p = (da: number, bb: number, inc: number, mod: number, dn: number, extra: Partial<Program> = {}): Program => ({ da, bb, inc, mod, dn, ...extra });

export const PROGRAMS: Record<Tag, Program[]> = {
  FRA: [p(1881, 11, 10, 0, 0), p(1890, 10, 9, 4, 0), p(1898, 9, 8, 7, 0), p(1909, 8, 7, 6, 2)],
  ITA: [p(1881, 5, 5, 0, 0), p(1892, 5, 5, 2, 0), p(1900, 4, 4, 3, 0), p(1909, 4, 4, 2, 2)],
  RUS: [p(1881, 6, 6, 0, 0), p(1892, 8, 6, 4, 0), p(1905, 6, 5, 4, 0), p(1909, 5, 5, 3, 2)],
  USA: [p(1881, 0, 10, 0, 0), p(1886, 3, 8, 0, 0), p(1895, 4, 8, 2, 0), p(1903, 9, 7, 6, 0), p(1908, 8, 7, 5, 3)],
  GER: [p(1881, 6, 6, 0, 0), p(1890, 6, 7, 2, 0), p(1898, 11, 7, 6, 0, { fondi: 0.05, posti: 34 }), p(1908, 11, 7, 6, 5, { fondi: 0.06, posti: 38 })],
  AUH: [p(1881, 5, 5, 0, 0), p(1900, 6, 6, 3, 0), p(1909, 6, 6, 3, 1)],
  JAP: [p(1881, 1, 2, 0, 0), p(1885, 1, 4, 0, 0, { fondi: 0.03, estero: true, posti: 12 }),
    p(1894, 3, 5, 3, 0, { fondi: 0.09, estero: true, posti: 18 }), p(1906, 5, 5, 3, 2, { fondi: 0.09, estero: true, posti: 20 })],
};
