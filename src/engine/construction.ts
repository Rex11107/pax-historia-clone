import { post } from './ledger';
import { reserveOf } from './economy';
import { maxLevel, siteLots, techEffects, unlockTech } from './research';
// Costruzione: opere per provincia (ferrovie, porti, fortezze, campi, industrie, arsenali, miniere),
// cantieri con costo e durata, industria effettiva e capacità logistica dell'esercito.

import { BUILDINGS_1881, type BuildingId } from '../scenario/buildings1881';
import { colonialWeight } from './ethnic';
import { RESOURCES, type ResourceId } from './resources';
import type { GameEvent, Tag } from './types';
import { popAt } from './population';
import { emit, newId, rand, type World } from './world';
import { placeName } from '../scenario/nomiProvince';

export type { BuildingId };

export interface Project {
  id: string;
  nation: Tag;
  province: number;
  type: BuildingId;
  /** livello che si raggiunge a fine lavori */
  level: number;
  daysLeft: number;
  total: number;
  cost: number;
}

export interface BuildingInfo {
  label: string;
  icon: string;
  max: number;
  /** costo in milioni e durata in settimane del livello n (1..max) */
  cost: (lvl: number) => number;
  weeks: (lvl: number) => number;
  desc: string;
  industrial?: boolean;
}

/**
 * Costi (milioni di franchi oro) e tempi (settimane) di un livello. Riferimenti: il piano Freycinet del 1879 stanziava circa
 * 3 miliardi per 8.800 km di ferrovie (340.000 franchi al km) e un livello vale un centinaio di km, qui scontato per non
 * fermare i paesi piccoli; i forti della Mosa di Brialmont (1888-1892) richiesero quattro anni. Le opere che rendono
 * denaro rincarano meno, per restare a un rendimento di qualche punto l'anno.
 */
export const BUILDINGS: Record<BuildingId, BuildingInfo> = {
  ferrovia: { label: 'ferrovia', icon: '🚂', max: 3, cost: (l) => 15 * l, weeks: (l) => 26 + 13 * l, desc: 'truppe più veloci fra province con ferrovia; più capienza logistica' },
  porto: { label: 'porto', icon: '⚓', max: 3, cost: (l) => 15 * l, weeks: (l) => 39 + 26 * l, desc: 'rifornimento via mare (con una marina adeguata), commercio: entrate e capienza logistica' },
  fortezza: { label: 'fortezza', icon: '🏰', max: 3, cost: (l) => 20 * l, weeks: (l) => 52 + 26 * l, desc: 'difesa +30% a livello per chi la tiene (metà contro l\'artiglieria)' },
  agricoltura: { label: 'bonifiche e campi', icon: '🌾', max: 3, cost: (l) => 6 * l, weeks: (l) => 20 + 6 * l, desc: 'entrate dalla terra, più leva e un lotto di raccolto in più' },
  tessile: { label: 'industria tessile', icon: '🧵', max: 3, cost: (l) => 9 * l, weeks: (l) => 40 + 12 * l, desc: 'entrate e industria; serve cotone, seta o bestiame (lana)', industrial: true },
  chimica: { label: 'industria chimica', icon: '⚗️', max: 3, cost: (l) => 11 * l, weeks: (l) => 40 + 12 * l, desc: 'entrate e industria; serve zolfo, sale o carbone', industrial: true },
  siderurgia: { label: 'siderurgia', icon: '🏭', max: 3, cost: (l) => 14 * l, weeks: (l) => 52 + 13 * l, desc: 'entrate e molta industria; servono carbone e ferro', industrial: true },
  bellica: { label: 'industria bellica', icon: '💣', max: 3, cost: (l) => 18 * l, weeks: (l) => 40 + 12 * l, desc: 'capacità logistica dell\'esercito, arruolamento e artiglieria meno cari; serve ferro', industrial: true },
  miniera: { label: 'miniera', icon: '⛏️', max: 3, cost: (l) => 10 * l, weeks: (l) => 40 + 12 * l, desc: 'un lotto in più a livello delle risorse minerarie della provincia' },
};

// oro e diamanti si scavano: senza di loro Kimberley, il Witwatersrand, Ballarat e la Lena avevano miniere inerti (corte 04, capo 8)
const MINERAL = new Set<ResourceId>(['carbone', 'ferro', 'metalli', 'zolfo', 'petrolio', 'sale', 'argento', 'stagno', 'nitrati', 'oro', 'diamanti']);
const INPUTS: Partial<Record<BuildingId, ResourceId[][]>> = {
  tessile: [['cotone', 'seta', 'lana', 'iuta', 'bestiame']],
  chimica: [['zolfo', 'sale', 'nitrati', 'carbone']],
  siderurgia: [['carbone'], ['ferro']],
  bellica: [['ferro']],
};

type Levels = Partial<Record<BuildingId, number>>;

/** Livelli delle opere in ogni provincia (seminati dal 1881 la prima volta). */
export function buildings(w: World): Levels[] {
  const s = w.state;
  if (s.buildings && s.buildings.length === w.map.size) return s.buildings;
  const out: Levels[] = w.map.provinces.map(() => ({}));
  // ferrovie: rete nazionale × densità della provincia. Nelle colonie abitate da altri popoli la rete della
  // madrepatria non c'è: lì valgono solo le linee esistenti nel 1881 (India, Giava, Capo…), da BUILDINGS_1881
  for (const p of w.map.provinces) {
    if (p.impassable || !p.owner) continue;
    if (colonialWeight(w, p.owner, p.id) < 1) continue;
    const pr = w.profiles[p.owner];
    if (!pr) continue;
    const dens = p.pop / Math.max(1, p.area);
    const f = Math.min(1.3, Math.max(0.25, dens / 80));
    const lvl = Math.round((pr.rail / 100) * 3 * f);
    if (lvl > 0) out[p.id].ferrovia = Math.min(3, lvl);
  }
  for (const [type, lvl, lon, lat] of BUILDINGS_1881) {
    let id = w.map.locate(lon, lat) ?? w.map.nearest(lon, lat);
    if (id === null || id < 0) continue;
    // porti fluviali (Brema, Stettino, Anversa, Galați): alla provincia costiera più vicina dello stesso stato
    if (type === 'porto' && !w.map.provinces[id].coast) {
      const own = w.map.provinces[id].owner;
      let best = -1, bd = Infinity;
      for (const q of w.map.provinces) if (q.coast && q.owner === own) { const d = Math.hypot((q.lonlat[0] - lon) * Math.cos((lat * Math.PI) / 180), q.lonlat[1] - lat); if (d < bd) { bd = d; best = q.id; } }
      if (best < 0 || bd > 1.5) continue;
      id = best;
    }
    out[id][type] = Math.max(out[id][type] ?? 0, lvl);
  }
  s.buildings = out;
  s.industryBase = {};
  for (const tag of Object.keys(s.nations)) s.industryBase[tag] = industryPoints(w, tag);
  return out;
}

export const level = (w: World, p: number, b: BuildingId) => buildings(w)[p]?.[b] ?? 0;

/** Una provincia lavora per la nazione che la possiede e la controlla. */
const works = (w: World, tag: Tag, p: number) => w.state.owner[p] === tag && w.state.controller[p] === tag;

// Cache per nazione, rinnovata quando cambia il giorno, un id (contratti, cantieri) o un'opera finita.
let version = 0;
export const touchBuildings = () => { version++; };
/** Versione corrente delle cache (cambia a ogni opera finita e a ogni cambio di padrone visto dal turno). */
export const cacheVersion = () => version;
const memo = new WeakMap<object, { day: number; id: number; ver: number; trades: number; per: Map<Tag, { res?: Set<ResourceId>; points?: number; logistics?: ReturnType<typeof computeLogistics>; ind?: number; indTe?: object }>; ctrl?: Map<Tag, number[]>; own?: Map<Tag, number[]> }>();
function memoOf(w: World) {
  const s = w.state;
  const trades = s.trades?.length ?? 0;
  let m = memo.get(s);
  if (!m || m.day !== s.day || m.id !== s.nextId || m.ver !== version || m.trades !== trades) { m = { day: s.day, id: s.nextId, ver: version, trades, per: new Map() }; memo.set(s, m); }
  return m;
}
/** Province controllate da una nazione (indice rifatto una volta per chiave di cache, non a ogni nazione). */
export function controlled(w: World, tag: Tag): number[] {
  const m = memoOf(w);
  if (!m.ctrl) {
    m.ctrl = new Map();
    const c = w.state.controller;
    for (let i = 0; i < c.length; i++) { let a = m.ctrl.get(c[i]); if (!a) m.ctrl.set(c[i], (a = [])); a.push(i); }
  }
  return m.ctrl.get(tag) ?? [];
}
/** Province possedute da una nazione, con lo stesso indice. */
export function owned(w: World, tag: Tag): number[] {
  const m = memoOf(w);
  if (!m.own) {
    m.own = new Map();
    const o = w.state.owner;
    for (let i = 0; i < o.length; i++) { let a = m.own.get(o[i]); if (!a) m.own.set(o[i], (a = [])); a.push(i); }
  }
  return m.own.get(tag) ?? [];
}
function cache(w: World, tag: Tag) {
  const m = memoOf(w);
  let c = m.per.get(tag);
  if (!c) m.per.set(tag, (c = {}));
  return c;
}

/** Disponibilità di una materia prima (propria o importata). */
function hasInput(w: World, tag: Tag, r: ResourceId): boolean {
  const c = cache(w, tag);
  if (!c.res) {
    const s = w.state;
    c.res = new Set();
    for (const i of controlled(w, tag)) for (const x of w.map.resources[i]) c.res.add(x);
    for (const t of s.trades ?? []) if (t.buyer === tag) c.res.add(t.res);
  }
  return c.res.has(r);
}

/** Efficienza di un'industria: 1 con le materie prime, 0,5 se ne manca una, 0,25 se mancano tutte. */
export function inputEfficiency(w: World, tag: Tag, b: BuildingId): number {
  const req = INPUTS[b];
  if (!req) return 1;
  const missing = req.filter((alts) => !alts.some((r) => hasInput(w, tag, r))).length;
  return missing === 0 ? 1 : missing === 1 ? 0.5 : 0.25;
}

/** Punti industriali (livelli pesati, con l'efficienza delle materie prime). */
export function industryPoints(w: World, tag: Tag): number {
  const c = cache(w, tag);
  if (c.points !== undefined && w.state.industryBase) return c.points;
  const b = buildings(w);
  let pts = 0;
  // solo le province controllate (l'indice per nazione): la ricerca ora legge l'industria di oggi per ogni nazione,
  // e scorrere tutte le 4.500 province per ciascuna costava 10 ms a turno (corte 04, capo 15)
  for (const p of controlled(w, tag)) {
    if (!works(w, tag, p)) continue;
    for (const k of ['tessile', 'chimica', 'siderurgia', 'bellica'] as BuildingId[]) {
      const l = b[p][k];
      if (l) pts += l * (k === 'siderurgia' ? 1.5 : 1) * inputEfficiency(w, tag, k);
    }
  }
  c.points = pts;
  return pts;
}

/** Industria effettiva: quella del 1881 più (o meno) ciò che si è costruito o perso, ±30. */
export function industryOf(w: World, tag: Tag): number {
  const base = w.profiles[tag]?.industry ?? 30;
  buildings(w);
  // la ricerca la chiede a ogni tecnica e a ogni nazione: si ricalcola solo se cambiano le opere o le conoscenze
  const c = cache(w, tag);
  const te = techEffects(w, tag);
  if (c.ind !== undefined && c.indTe === te) return c.ind;
  const start = w.state.industryBase?.[tag] ?? 0;
  // l'industrializzazione è lenta: ogni livello di industria vale mezzo punto, ogni innovazione la metà del suo valore
  const bonus = Math.max(-30, Math.min(30, (industryPoints(w, tag) - start) * 0.5 + te.industry * 0.5));
  c.indTe = te;
  return (c.ind = Math.max(0, Math.min(100, Math.round(base + bonus))));
}

/**
 * Quota del prodotto di un'opera che torna allo Stato. Con la manutenzione e la parte che passa dall'industria
 * (`WORKS_INDUSTRY` in economy.ts) un'opera rende fra il 5 e il 15% l'anno del suo costo (corte 03, punto 8): prima il 130-186%.
 * È decrescente perché ogni livello rende come il primo ma costa di più.
 */
export const WORKS_YIELD = 0.05;
/** Peso nelle casse dei lotti in più scavati o raccolti con un'opera; i lotti della provincia pesano 1. */
export const EXTRA_LOT = 0.08;

/** Entrate settimanali delle opere civili (campi, industrie, porti). */
export function buildingIncome(w: World, tag: Tag): number {
  const b = buildings(w);
  const te = techEffects(w, tag);
  let inc = 0;
  for (const p of controlled(w, tag)) {
    if (!works(w, tag, p)) continue;
    // la popolazione di una colonia lavora per il bilancio della colonia (corte 04, capo 2): come nelle entrate
    const popM = (popAt(w, p) / 1e6) * colonialWeight(w, tag, p);
    const l = b[p];
    if (l.agricoltura) inc += l.agricoltura * (0.12 + popM * 0.15) * te.agri;
    if (l.tessile) inc += l.tessile * (0.1 + popM * 0.1) * inputEfficiency(w, tag, 'tessile') * te.industrialYield;
    if (l.chimica) inc += l.chimica * (0.12 + popM * 0.08) * inputEfficiency(w, tag, 'chimica') * te.industrialYield;
    if (l.siderurgia) inc += l.siderurgia * (0.15 + popM * 0.1) * inputEfficiency(w, tag, 'siderurgia') * te.industrialYield;
    if (l.porto) inc += l.porto * (0.5 + popM * 0.2);
  }
  return Math.round(inc * WORKS_YIELD * 100) / 100;
}

/** Lotti in più di risorse dalle opere: miniere (risorse minerarie) e campi (raccolto). */
export function extraLots(w: World, p: number): ResourceId[] {
  const l = buildings(w)[p];
  const out: ResourceId[] = [];
  const res = w.map.resources[p];
  if (l.miniera) for (const r of res) if (MINERAL.has(r)) for (let i = 0; i < l.miniera; i++) out.push(r);
  if (l.agricoltura) { const crop = res.find((r) => !RESOURCES[r].strategic && !MINERAL.has(r)) ?? 'grano'; out.push(crop); }
  // giacimenti resi sfruttabili dalla ricerca (minette, Kiruna, Grozny, Kirkuk…), con le miniere
  for (const r of siteLots(w, p)) { out.push(r); for (let i = 0; i < (l.miniera ?? 0); i++) out.push(r); }
  return out;
}

/** Peso medio nelle casse dei `total` lotti in più di una provincia: pieno per i giacimenti della ricerca, `EXTRA_LOT` per le opere. */
export function extraLotWeight(w: World, p: number, total: number): number {
  const l = buildings(w)[p];
  if (!l.miniera && !l.agricoltura) return 1; // solo giacimenti
  const sites = siteLots(w, p).length;
  return (sites + (total - sites) * EXTRA_LOT) / total;
}

/** Leva in più dalle bonifiche (contadini) e sconto sull'arruolamento dall'industria bellica. */
export function manpowerBonus(w: World, tag: Tag): number {
  const b = buildings(w);
  let x = 0;
  for (const p of controlled(w, tag)) if (works(w, tag, p) && b[p].agricoltura) x += b[p].agricoltura! * 0.01;
  return 1 + Math.min(0.15, x);
}
export function recruitDiscount(w: World, tag: Tag): number {
  const lv = totalLevel(w, tag, 'bellica') * inputEfficiency(w, tag, 'bellica');
  return 1 - Math.min(0.2, lv * 0.02);
}

export function totalLevel(w: World, tag: Tag, k: BuildingId): number {
  const b = buildings(w);
  let x = 0;
  for (const p of controlled(w, tag)) if (works(w, tag, p)) x += b[p][k] ?? 0;
  return x;
}

/**
 * Logistica dell'esercito: capacità (migliaia di uomini) da industria, industria bellica, risorse
 * strategiche (carbone, ferro, petrolio, metalli, anche importati), ferrovie, porti e popolazione,
 * confrontata con gli uomini in armi. Il rapporto dà il fattore logistico (0,75-1,15).
 */
export function logistics(w: World, tag: Tag) {
  const c = cache(w, tag);
  return (c.logistics ??= computeLogistics(w, tag));
}
function computeLogistics(w: World, tag: Tag) {
  const s = w.state;
  let lots = 0;
  const mine = controlled(w, tag);
  for (const i of mine) {
    for (const r of [...w.map.resources[i], ...extraLots(w, i)]) if (r === 'carbone' || r === 'ferro' || r === 'petrolio' || r === 'metalli') lots++;
  }
  for (const c of s.trades ?? []) if (c.buyer === tag && ['carbone', 'ferro', 'petrolio', 'metalli'].includes(c.res)) lots += c.qty;
  for (const c of s.trades ?? []) if (c.seller === tag && ['carbone', 'ferro', 'petrolio', 'metalli'].includes(c.res)) lots -= c.qty;
  let popM = 0;
  for (const i of mine) if (s.owner[i] === tag) popM += (popAt(w, i) / 1e6) * colonialWeight(w, tag, i);
  const bell = totalLevel(w, tag, 'bellica') * inputEfficiency(w, tag, 'bellica');
  const rail = totalLevel(w, tag, 'ferrovia'), port = totalLevel(w, tag, 'porto');
  const capacity = Math.round(techEffects(w, tag).logistics * (industryOf(w, tag) + 15 * bell + 4 * Math.max(0, lots) + 4 * popM + 0.5 * rail + 1 * port));
  const men = s.units.filter((u) => u.nation === tag).reduce((a, u) => a + u.strength, 0) / 1000;
  const ratio = men > 0 ? capacity / men : 2;
  const factor = Math.max(0.75, Math.min(1.15, 0.75 + 0.25 * ratio));
  return { capacity, men: Math.round(men), ratio: Math.round(ratio * 100) / 100, factor: Math.round(factor * 100) / 100 };
}

/** Capienza di una provincia (migliaia di uomini) oltre la quale i rifornimenti non bastano. */
export function provinceCapacity(w: World, p: number): number {
  const l = buildings(w)[p];
  const pv = w.map.provinces[p];
  return Math.round(30 + 25 * (l.ferrovia ?? 0) + (pv.coast ? 15 * (l.porto ?? 0) : 0) + 10 * (l.fortezza ?? 0) + Math.min(40, (popAt(w, p) / 1e6) * 20));
}

// --- cantieri ---

export function projects(w: World): Project[] { return (w.state.projects ??= []); }

/**
 * Prezzo di un livello per chi costruisce. Dove lo Stato incassa poco (sotto i 10 milioni a settimana) si costruisce in
 * economia: binario unico, terreni ceduti, braccia a buon mercato (in Svezia un chilometro di ferrovia costava circa un
 * quarto della media europea). Senza, principati e regni minori non arrivano mai al prezzo di un'opera.
 */
export function priceOf(w: World, tag: Tag, b: BuildingId, lvl: number): number {
  const inc = w.state.nations[tag]?.lastBudget?.income ?? 10;
  return Math.max(1, Math.round(BUILDINGS[b].cost(lvl) * Math.max(0.3, Math.min(1, inc / 10))));
}

/** Cantieri aperti in contemporanea: 2 + uno ogni 6 M di entrate settimanali, massimo 16. I lavori durano anni: se ne portano avanti molti. */
export function slots(w: World, tag: Tag): number {
  const inc = w.state.nations[tag]?.lastBudget?.income ?? 10;
  return Math.max(2, Math.min(16, 2 + Math.floor(inc / 6)));
}

/** Chi può costruire in una provincia: chi la possiede e controlla, o il suo signore (investimento in un vassallo). */
export function canBuildIn(w: World, tag: Tag, p: number): boolean {
  const s = w.state;
  if (s.controller[p] !== s.owner[p]) return false;
  if (s.owner[p] === tag) return true;
  return (s.subjects ?? []).some((x) => x.overlord === tag && x.subject === s.owner[p] && x.level !== 'tributario');
}

/** Si può costruire questo livello qui? Restituisce il motivo se no. */
export function buildRefusal(w: World, tag: Tag, p: number, b: BuildingId): string | null {
  const pv = w.map.provinces[p];
  const info = BUILDINGS[b];
  if (!pv || pv.impassable) return 'nel deserto non si costruisce';
  if (!canBuildIn(w, tag, p)) return 'si costruisce solo nelle proprie province non occupate (o in quelle di un vassallo)';
  const cur = level(w, p, b);
  const pending = projects(w).some((x) => x.province === p && x.type === b);
  if (pending) return 'c\'è già un cantiere';
  if (cur >= info.max) return 'livello massimo';
  if (cur + 1 > maxLevel(w, tag, b)) { const t = unlockTech(b, cur + 1); return `serve la ricerca "${t?.name ?? '?'}"`; }
  if (b === 'porto' && !pv.coast) return 'serve la costa';
  if (b === 'fortezza' && (w.state.demilitarized ?? []).some((d) => d.provinces.includes(p) && d.until > w.state.day)) return 'confine smilitarizzato dal trattato di pace';
  if (b === 'agricoltura' && (pv.terrain === 'mountain' || pv.terrain === 'desert')) return 'terreno inadatto';
  if (b === 'miniera' && ![...w.map.resources[p], ...siteLots(w, p)].some((r) => MINERAL.has(r))) return 'non ci sono risorse minerarie';
  if (projects(w).filter((x) => x.nation === tag).length >= slots(w, tag)) return `tutti i cantieri sono occupati (${slots(w, tag)})`;
  const cost = priceOf(w, tag, b, cur + 1);
  if (w.state.nations[tag].treasury < cost) return `servono ${cost} M`;
  return null;
}

export function startProject(w: World, tag: Tag, p: number, b: BuildingId, sink?: GameEvent[]): string | null {
  const err = buildRefusal(w, tag, p, b);
  if (err) return err;
  const s = w.state;
  const lvl = level(w, p, b) + 1;
  const info = BUILDINGS[b];
  const cost = priceOf(w, tag, b, lvl);
  post(w, tag, 'cantieri', -cost);
  const days = info.weeks(lvl) * 7;
  projects(w).push({ id: newId(s, 'c'), nation: tag, province: p, type: b, level: lvl, daysLeft: days, total: days, cost });
  const sub = (s.subjects ?? []).find((x) => x.overlord === tag && x.subject === s.owner[p]);
  if (sub) sub.invested = (sub.invested ?? 0) + cost;
  if (tag === s.player) emit(w, { type: 'construction', nations: [tag], province: p, text: `Aperto il cantiere: ${info.label} (livello ${lvl}) a ${placeName(w.map.provinces[p])}, ${cost} M, ${info.weeks(lvl)} settimane.` }, sink);
  return null;
}

/**
 * Annullare un cantiere restituisce metà della spesa. Solo chi l'ha aperto può chiuderlo (corte 04, capo 13: prima
 * si chiudeva anche il cantiere altrui) e, se era in un vassallo, l'investimento torna indietro: altrimenti aprire e
 * chiudere comprava la fedeltà del vassallo a metà prezzo.
 */
export function cancelProject(w: World, id: string, by: Tag): string | null {
  const list = projects(w);
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return 'cantiere inesistente';
  const pr = list[i];
  if (pr.nation !== by) return 'non è un nostro cantiere';
  list.splice(i, 1);
  const s = w.state;
  const sub = (s.subjects ?? []).find((x) => x.overlord === by && x.subject === s.owner[pr.province]);
  if (sub && sub.invested) sub.invested = Math.max(0, sub.invested - pr.cost);
  post(w, pr.nation, 'cantieri', pr.cost / 2);
  return null;
}

/** Fine settimana: avanzano i cantieri (fermi se la provincia è occupata), le nazioni non giocanti costruiscono. */
export function weeklyConstruction(w: World, sink: GameEvent[], days = 7) {
  const s = w.state;
  const b = buildings(w);
  for (const pr of [...projects(w)]) {
    // la provincia ha cambiato padrone (cessione, annessione, rivolta) o chi costruiva non esiste più: il
    // cantiere è perduto, non si completa a spese di uno e a vantaggio di un altro
    const owner = s.owner[pr.province];
    const mine = owner === pr.nation || (s.subjects ?? []).some((x) => x.overlord === pr.nation && x.subject === owner && x.level !== 'tributario');
    if (!s.nations[pr.nation]?.alive || !mine) {
      projects(w).splice(projects(w).indexOf(pr), 1);
      if (pr.nation === s.player) emit(w, { type: 'construction', nations: [pr.nation], province: pr.province, text: `Cantiere perduto a ${placeName(w.map.provinces[pr.province])}: la provincia non è più nostra.` }, sink);
      continue;
    }
    if (s.controller[pr.province] !== s.owner[pr.province]) continue;
    pr.daysLeft -= days;
    if (pr.daysLeft > 0) continue;
    projects(w).splice(projects(w).indexOf(pr), 1);
    b[pr.province][pr.type] = Math.max(b[pr.province][pr.type] ?? 0, pr.level);
    touchBuildings();
    if (pr.nation === s.player || s.owner[pr.province] === s.player || w.profiles[pr.nation]?.major)
      emit(w, { type: 'construction_done', nations: [pr.nation], province: pr.province, text: `Completata: ${BUILDINGS[pr.type].label} (livello ${pr.level}) a ${placeName(w.map.provinces[pr.province])}.` }, sink);
  }
  aiConstruction(w, sink);
}

/** Nazioni non giocanti: al più un cantiere nuovo a settimana, scelto fra fortezze di confine, logistica, industria e ferrovie. */
function aiConstruction(w: World, sink: GameEvent[]) {
  const s = w.state;
  for (const tag of Object.keys(s.nations)) {
    const n = s.nations[tag];
    if (tag === s.player || !n.alive || w.profiles[tag]?.micro || tag === 'NUL') continue;
    // chi ha le casse piene costruisce di più
    const rich = n.treasury > reserveOf(w, tag);
    // la scorta minima segue le entrate: cinquanta milioni sono una settimana a Londra e un anno ad Atene
    const floor = Math.min(40, 6 * (n.lastBudget?.income ?? 10));
    if (n.treasury < floor + 5 || projects(w).filter((x) => x.nation === tag).length >= (rich ? slots(w, tag) : Math.ceil(slots(w, tag) / 2))) continue;
    if (rand(s.seed, 'cantiere', tag, s.day) > (rich ? 0.8 : 0.35)) continue;
    // ordinate per popolazione pesata: le metropoli indiane non passano davanti a Londra e Manchester (corte 04, capo 2)
    const wpop = (p: { id: number; pop: number }) => p.pop * colonialWeight(w, tag, p.id);
    const own = w.map.provinces.filter((p) => s.owner[p.id] === tag && s.controller[p.id] === tag && !p.impassable).sort((a, c) => wpop(c) - wpop(a) || a.id - c.id);
    if (!own.length) continue;
    // I pesi seguono i costi: la ferrovia costa il triplo di prima e senza un peso adeguato nessuno la poserebbe più.
    // valore per milione speso (corte 04, capo 4): ogni opera in ognuna delle province più popolose, porti compresi, non
    // più sette province e mai un porto. Il valore è la popolazione pesata per ciò che l'opera rende in quel posto.
    const rivals = new Set(w.profiles[tag].rivals);
    const lowLog = logistics(w, tag).ratio < 1;
    const cand: { p: number; k: BuildingId; v: number }[] = [];
    for (const pv of own.slice(0, 40)) {
      const p = pv.id, pop = wpop(pv) / 1e6, l = buildings(w)[p];
      const add = (k: BuildingId, v: number) => { if ((l[k] ?? 0) < BUILDINGS[k].max) cand.push({ p, k, v: v / priceOf(w, tag, k, (l[k] ?? 0) + 1) }); };
      add('ferrovia', (0.5 + pop) * (l.ferrovia ? 5 : 8));
      if (pv.coast) add('porto', (0.4 + pop) * (l.porto ? 1.5 : 2.8));
      if (pv.terrain !== 'mountain' && pv.terrain !== 'desert') add('agricoltura', (0.3 + pop) * 0.7);
      for (const k of ['tessile', 'chimica', 'siderurgia'] as BuildingId[]) if (inputEfficiency(w, tag, k) === 1) add(k, (0.3 + pop) * (k === 'siderurgia' ? 1.4 : 1.15));
      if (lowLog) add('bellica', (0.5 + pop) * 2.2);
      if (w.map.resources[p].some((r) => MINERAL.has(r))) add('miniera', (0.5 + pop) * 1.4);
      if (w.map.adj[p].some((e) => rivals.has(s.owner[e.to]))) add('fortezza', (0.8 + pop) * 2.4);
    }
    const tries: [number, BuildingId][] = cand
      .map((c) => ({ c, v: c.v * (0.7 + 0.6 * rand(s.seed, 'val', tag, c.p * 16 + Object.keys(BUILDINGS).indexOf(c.k), s.day)) }))
      .sort((a, b) => b.v - a.v || a.c.p - b.c.p)
      .slice(0, 6)
      .map((x) => [x.c.p, x.c.k] as [number, BuildingId]);
    for (const [p, k] of tries) {
      const cost = priceOf(w, tag, k, level(w, p, k) + 1);
      if (n.treasury - cost < floor) continue;
      if (!startProject(w, tag, p, k, sink)) break;
    }
  }
}

/** Manutenzione settimanale delle opere (milioni): fortezze e porti costano di più. */
export const UPKEEP: Record<BuildingId, number> = { ferrovia: 0.005, porto: 0.01, fortezza: 0.02, agricoltura: 0.0025, tessile: 0.005, chimica: 0.005, siderurgia: 0.0075, bellica: 0.01, miniera: 0.005 };
export function maintenanceOf(w: World, tag: Tag): number {
  const b = buildings(w);
  let m = 0;
  for (const p of owned(w, tag)) { const x = b[p]; for (const k in x) m += UPKEEP[k as BuildingId] * x[k as BuildingId]!; }
  return Math.round(m * 100) / 100;
}
