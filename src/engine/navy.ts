// Le marine (blocco D1, scheda docs/piano/blocchi/D1-mare.md): divisioni di navi riunite in squadre, le squadre mandate in
// un mare con un compito, i cantieri che spendono la parte del bilancio navale destinata alle costruzioni.
//
// Tre regole che valgono per tutti, giocatore e IA:
//  - la serie dello scafo non cambia mai; aggiornamenti e cambi di mestiere si montano solo in porto (`refitShip`);
//  - ogni nazione ha un tetto di divisioni (`navyCap`) e ogni mare un tetto per nazione (`SeaDef.cap`, senza contare chi è in porto);
//  - il mantenimento segue classe, serie e aggiornamenti: il bilancio del 1881 vale per la flotta del 1881 (`fleetCost`).
// `navalOf` (world.ts) resta la misura da 0 a 100 usata da sbarchi, rifornimenti e colonie: la forza navale del profilo per la
// radice di quanto la flotta è cresciuta. Al 1° gennaio 1881 non cambia nulla.
import { FLEETS_1881, MISSIONS, PROGRAMS, REFITS, SHIP_CLASSES, STATIONS, type Program, type Hull, type Mission, type Refit, type ShipClass } from '../scenario/navy1881';
import { buildings, controlled, industryOf } from './construction';
import { navyBudget } from './economy';
import { knows } from './research';
import { seaDef, seaName, seaNeighbors, SEAS, seasOf, seaToSea } from './seas';
import type { GameEvent, GameState, Tag } from './types';
import { allied, clamp, dateOf, emit, warsOf, type World } from './world';

export { MISSIONS, REFITS, SHIP_CLASSES };
export type { Mission, Refit, ShipClass };

export interface Ship {
  id: string;
  cls: ShipClass;
  /** serie dello scafo, da 1: non cambia mai */
  tier: number;
  mods: string[];
  /** 0..1: navi pronte sul totale */
  ready: number;
}
export interface Squadron {
  id: string;
  name: string;
  sea: string;
  mission: Mission;
  ships: Ship[];
  /** in viaggio: il mare d'arrivo e i giorni che mancano */
  move?: { to: string; days: number };
  /** stazione di pace: dove l'IA la rimanda a guerra finita */
  station?: { sea: string; mission: Mission };
}
export interface YardJob {
  id: string;
  /** costruzione */
  build?: { cls: ShipClass; tier: number; /** divisione vecchia da radiare quando la nuova entra in servizio */ replaces?: string };
  /** lavoro su una divisione in porto */
  refit?: { ship: string; mod: string };
  price: number;
  paid: number;
  weeks: number;
}
export interface NavyState {
  squadrons: Squadron[];
  yard: YardJob[];
  /** milioni accantonati per le costruzioni e non ancora spesi */
  fund: number;
  seq: number;
  /** il giocatore ha affidato i cantieri all'Ammiragliato (l'IA lo fa sempre) */
  auto?: boolean;
}

export const MAX_SQUADRONS = 14;
export const MAX_YARD = 10;
/** Quota del bilancio navale che va alle costruzioni; il resto mantiene le navi che ci sono. */
export const BUILD_SHARE = 0.3;
const MAX_NATION = 48;

const hullOf = (s: { cls: ShipClass; tier: number }): Hull => SHIP_CLASSES[s.cls].hulls[s.tier - 1];
export { hullOf };
const REFIT = new Map(REFITS.map((x) => [x.id, x]));
export const refitDef = (id: string) => REFIT.get(id);
const roleOf = (s: Ship) => s.mods.map((m) => REFIT.get(m)).find((m) => m?.role);

export function shipName(s: Ship): string {
  const n = roleOf(s)?.role!.name[s.cls] ?? hullOf(s).name;
  return `${SHIP_CLASSES[s.cls].ships} ${n}`;
}
export const isCoastal = (s: Ship) => !!SHIP_CLASSES[s.cls].coastal && !(s.cls === 'torpediniera' && s.tier === 3) || !!roleOf(s)?.role?.coastal;
export const shipPower = (s: Ship) => s.mods.reduce((p, m) => p * (REFIT.get(m)?.power ?? 1), hullOf(s).power) * s.ready;
export const shipUpkeep = (s: Ship) => s.mods.reduce((p, m) => p * (REFIT.get(m)?.upkeep ?? 1), hullOf(s).upkeep);
export const shipKnots = (s: Ship) => s.mods.reduce((p, m) => p + (REFIT.get(m)?.knots ?? 0), hullOf(s).knots);

// --- stato ---

const CLASS_ORDER: [ShipClass, number][] = [['corazzata', 1], ['corazzata', 2], ['costiera', 1], ['incrociatore', 1], ['cannoniera', 1], ['torpediniera', 1]];

function startNavy(tag: Tag): NavyState {
  const v: NavyState = { squadrons: [], yard: [], fund: 0, seq: 0 };
  for (const f of FLEETS_1881[tag] ?? []) {
    const ships: Ship[] = [];
    f.ships.forEach((n, i) => { for (let k = 0; k < n; k++) ships.push({ id: `n${++v.seq}`, cls: CLASS_ORDER[i][0], tier: CLASS_ORDER[i][1], mods: [], ready: 1 }); });
    v.squadrons.push({ id: `s${++v.seq}`, name: f.name, sea: f.sea, mission: f.mission, ships });
  }
  return v;
}

/** Le marine del 1° gennaio 1881 (partita nuova e salvataggi di prima della versione 7). */
export function seedNavies(s: GameState) {
  s.navies = {};
  for (const tag of Object.keys(s.nations)) if (FLEETS_1881[tag] && s.nations[tag].alive) s.navies[tag] = startNavy(tag);
}

const EMPTY: NavyState = { squadrons: [], yard: [], fund: 0, seq: 0 };
/** La marina di una nazione, in sola lettura (chi non ne ha una riceve una marina vuota). */
export const navyOf = (w: World, tag: Tag): NavyState => w.state.navies?.[tag] ?? EMPTY;
const own = (w: World, tag: Tag): NavyState => ((w.state.navies ??= {})[tag] ??= { squadrons: [], yard: [], fund: 0, seq: 0 });
export const shipsOf = (w: World, tag: Tag): Ship[] => navyOf(w, tag).squadrons.flatMap((q) => q.ships);
const findShip = (v: NavyState, id: string) => { for (const q of v.squadrons) { const ship = q.ships.find((x) => x.id === id); if (ship) return { q, ship }; } return null; };

const sum = (l: Ship[], f: (s: Ship) => number) => { let t = 0; for (const x of l) t += f(x); return t; };
const base1881 = new Map<Tag, { power: number; upkeep: number; count: number }>();
/** Forza, mantenimento e numero della flotta del 1881. */
export function fleet1881(tag: Tag) {
  let b = base1881.get(tag);
  if (!b) { const l = startNavy(tag).squadrons.flatMap((q) => q.ships); base1881.set(tag, (b = { power: sum(l, shipPower), upkeep: sum(l, shipUpkeep), count: l.length })); }
  return b;
}

/** Forza navale di oggi, 0..100: quella del profilo per la radice di quanto è cresciuta (o calata) la flotta del 1881.
 *  Una marina nata dopo si misura sulla Royal Navy del 1881, che vale 100. */
export function navalOf(w: World, tag: Tag): number {
  const was = w.profiles[tag]?.naval ?? 0, b = fleet1881(tag).power, now = fleetPower(w, tag);
  return clamp(b > 0 ? was * Math.sqrt(now / b) : was + (now > 0 ? 100 * Math.sqrt(now / fleet1881('GBR').power) : 0), 0, 100);
}
export const fleetPower = (w: World, tag: Tag) => sum(shipsOf(w, tag), shipPower);
export const fleetUpkeep = (w: World, tag: Tag) => sum(shipsOf(w, tag), shipUpkeep);

// --- programmi navali ---

/** Il programma navale in vigore oggi (null per chi non ne ha uno). */
export function program(w: World, tag: Tag): Program | null {
  const year = dateOf(w.state.day).getUTCFullYear();
  let out: Program | null = null;
  for (const x of PROGRAMS[tag] ?? []) if (x.da <= year) out = x;
  return out;
}
/** Uno scafo che si ordina all'estero: non lo sappiamo progettare, ma i cantieri inglesi sì (e non siamo in guerra con loro). */
export function fromAbroad(w: World, tag: Tag, cls: ShipClass, tier: number): boolean {
  const t = SHIP_CLASSES[cls]?.hulls[tier - 1]?.tech;
  return !!t && !knows(w, tag, t) && !!program(w, tag)?.estero && !!w.state.nations.GBR?.alive && knows(w, 'GBR', t)
    && !warsOf(w.state, tag).some((x) => (x.attackers.includes('GBR') && x.defenders.includes(tag)) || (x.defenders.includes('GBR') && x.attackers.includes(tag)));
}
const canDesign = (w: World, tag: Tag, cls: ShipClass, tier: number) => { const t = SHIP_CLASSES[cls].hulls[tier - 1].tech; return !t || knows(w, tag, t) || fromAbroad(w, tag, cls, tier); };

// --- limiti ---

/** Quante divisioni regge una nazione: arsenali (porti che controlla) e industria. Mai meno della flotta del 1881 più due. */
export function navyCap(w: World, tag: Tag): number {
  let ports = 0;
  const b = buildings(w);
  for (const p of controlled(w, tag)) if (w.state.owner[p] === tag && w.map.provinces[p].coast) ports += b[p]?.porto ?? 0;
  const was = fleet1881(tag).count;
  if (!ports) return was;
  return clamp(Math.max(program(w, tag)?.posti ?? 0, Math.round(4 + 0.16 * industryOf(w, tag) + 0.6 * ports)), was ? was + 2 : 0, MAX_NATION);
}
/** Divisioni che ci sono o si stanno costruendo. */
export const divisionsOf = (w: World, tag: Tag) => { const v = navyOf(w, tag); return v.squadrons.reduce((n, q) => n + q.ships.length, 0) + v.yard.filter((j) => j.build && !(j.build.replaces && findShip(v, j.build.replaces))).length; };

/** Divisioni in missione in un mare, comprese le squadre in viaggio verso di esso. */
export function atSea(w: World, tag: Tag, sea: string, except?: string): number {
  return navyOf(w, tag).squadrons.reduce((n, q) => n + (q.id !== except && q.mission !== 'porto' && (q.move?.to ?? q.sea) === sea ? q.ships.length : 0), 0);
}

// --- basi ---

const stationMemo = new WeakMap<object, Set<number>>();
/** Province con una base navale o un deposito di carbone (STATIONS), sulla mappa di questa partita. */
function stations(w: World): Set<number> {
  let m = stationMemo.get(w.map);
  if (!m) stationMemo.set(w.map, (m = new Set(STATIONS.map(([, lon, lat]) => w.map.locate(lon, lat) ?? w.map.nearest(lon, lat)))));
  return m;
}

/** Mari in cui c'è un porto o una base della nazione, di un alleato o di uno Stato legato (i porti canadesi per la Royal
 *  Navy): lì una squadra si ripara e si ammoderna. */
export function bases(w: World, tag: Tag): Set<string> {
  const out = new Set<string>();
  const depots = stations(w);
  const b = buildings(w), s = w.state;
  const friends = new Map<Tag, boolean>();
  for (let p = 0; p < b.length; p++) {
    if (((b[p]?.porto ?? 0) < 1 && !depots.has(p)) || !w.map.provinces[p].coast) continue;
    const c = s.controller[p];
    let ok = friends.get(c);
    if (ok === undefined) friends.set(c, (ok = !!s.nations[c] && (allied(s, tag, c) || (s.subjects ?? []).some((x) => (x.overlord === tag && x.subject === c) || (x.overlord === c && x.subject === tag)))));
    if (ok) for (const x of seasOf(w, p)) out.add(x);
  }
  return out;
}
/** Una squadra ha carbone se c'è una base nel suo mare o in uno vicino; in pace lo compra anche nei porti degli altri. */
export const inRange = (w: World, tag: Tag, sea: string, base: Set<string>) => !warsOf(w.state, tag).length || base.has(sea) || seaNeighbors(w, sea).some((x) => base.has(x));

// --- squadre ---

export const squadronPower = (q: Squadron) => sum(q.ships, shipPower);
export const squadronKnots = (q: Squadron) => (q.ships.length ? Math.min(...q.ships.map(shipKnots)) : 10);
/** Giorni di mare: la nave più lenta della squadra, a quattro quinti della velocità di servizio. */
export function voyage(w: World, tag: Tag, q: Squadron, to: string): number {
  return Math.ceil(seaToSea(w, tag, q.sea, to) / (squadronKnots(q) * 1.852 * 24 * 0.8));
}
const jobOf = (v: NavyState, ship: string) => v.yard.find((j) => j.refit?.ship === ship);

/** Perché una squadra non può andare in un mare con un compito (null = può). */
export function orderRefusal(w: World, tag: Tag, id: string, sea: string, mission: Mission, base = bases(w, tag)): string | null {
  const v = navyOf(w, tag), q = v.squadrons.find((x) => x.id === id), def = seaDef(sea);
  if (!q || !def) return 'squadra o mare sconosciuto';
  if (!MISSIONS[mission]) return 'compito sconosciuto';
  if (!q.ships.length) return 'la squadra non ha navi';
  const busy = q.ships.filter((x) => jobOf(v, x.id)).length;
  if (busy && (sea !== q.sea || mission !== 'porto')) return `${busy === 1 ? 'una divisione è' : `${busy} divisioni sono`} in arsenale: aspetta la fine dei lavori o lasciale in un'altra squadra`;
  if (mission === 'porto' && !base.has(sea)) return `non abbiamo porti nel ${def.name}`;
  if (!base.has(sea) && q.ships.some(isCoastal)) return `guardacoste e torpediniere non lasciano i mari dove abbiamo un porto`;
  if (mission !== 'porto') {
    const n = atSea(w, tag, sea, id) + q.ships.length;
    if (n > def.cap) return `troppe navi: ${def.name} regge ${def.cap} nostre divisioni in missione, ne avremmo ${n}`;
  }
  if (sea !== q.sea && !isFinite(voyage(w, tag, q, sea))) return 'nessuna rotta';
  return null;
}

export function orderSquadron(w: World, tag: Tag, id: string, sea: string, mission: Mission): string | null {
  const err = orderRefusal(w, tag, id, sea, mission);
  if (err) return err;
  const q = own(w, tag).squadrons.find((x) => x.id === id)!;
  if (sea === q.sea) delete q.move;
  else if (q.move?.to !== sea) q.move = { to: sea, days: voyage(w, tag, q, sea) };
  q.mission = mission;
  return null;
}

/** Sposta divisioni in un'altra squadra dello stesso mare, o in una nuova (`to` = null). Restituisce l'errore, o null. */
export function moveShips(w: World, tag: Tag, ids: string[], to: string | null, name?: string): string | null {
  const v = own(w, tag);
  const found = ids.map((x) => findShip(v, x));
  if (!found.length || found.some((x) => !x)) return 'divisione sconosciuta';
  const from = found[0]!.q;
  if (found.some((x) => x!.q !== from)) return 'le divisioni devono venire dalla stessa squadra';
  if (from.move) return 'la squadra è in viaggio';
  let dest = to ? v.squadrons.find((x) => x.id === to) : undefined;
  if (to && !dest) return 'squadra sconosciuta';
  if (dest === from) return null;
  if (dest && (dest.sea !== from.sea || dest.move)) return 'le due squadre devono trovarsi nello stesso mare';
  if (dest && dest.mission !== 'porto' && ids.some((x) => jobOf(v, x))) return 'una divisione in arsenale resta in porto';
  if (dest && dest.mission !== 'porto' && from.mission === 'porto') {
    const cap = seaDef(from.sea)!.cap, n = atSea(w, tag, from.sea) + ids.length;
    if (n > cap) return `troppe navi: ${seaName(from.sea)} regge ${cap} nostre divisioni in missione`;
  }
  if (!dest) {
    if (ids.length === from.ships.length) return 'la squadra resterebbe vuota';
    if (v.squadrons.length >= MAX_SQUADRONS) return `al più ${MAX_SQUADRONS} squadre`;
    const id = `s${++v.seq}`;
    let k = 1; while (v.squadrons.some((x) => x.name === `${k}ª Divisione navale`)) k++;
    dest = { id, name: name?.trim().slice(0, 40) || `${k}ª Divisione navale`, sea: from.sea, mission: from.mission, ships: [] };
    v.squadrons.push(dest);
  }
  dest.ships.push(...from.ships.filter((x) => ids.includes(x.id)));
  from.ships = from.ships.filter((x) => !ids.includes(x.id));
  if (!from.ships.length) v.squadrons.splice(v.squadrons.indexOf(from), 1);
  return null;
}

export function renameSquadron(w: World, tag: Tag, id: string, name: string) {
  const q = own(w, tag).squadrons.find((x) => x.id === id), n = name.trim().slice(0, 40);
  if (q && n) q.name = n;
}

export function scrapShip(w: World, tag: Tag, id: string): string | null {
  const v = own(w, tag), f = findShip(v, id);
  if (!f) return 'divisione sconosciuta';
  v.yard = v.yard.filter((j) => j.refit?.ship !== id);
  f.q.ships.splice(f.q.ships.indexOf(f.ship), 1);
  if (!f.q.ships.length) v.squadrons.splice(v.squadrons.indexOf(f.q), 1);
  return null;
}

// --- cantieri ---

export function buildRefusalShip(w: World, tag: Tag, cls: ShipClass, tier: number, replaces?: string): string | null {
  const h = SHIP_CLASSES[cls]?.hulls[tier - 1];
  if (!h) return 'nave sconosciuta';
  if (!canDesign(w, tag, cls, tier)) return 'manca la ricerca';
  if (!homeSea(w, tag)) return 'serve un porto nostro sul mare';
  if (navyOf(w, tag).yard.length >= MAX_YARD) return `i cantieri hanno già ${MAX_YARD} lavori`;
  const cap = navyCap(w, tag);
  if (!replaces && divisionsOf(w, tag) >= cap) return `i nostri arsenali reggono ${cap} divisioni: radiane una o costruisci porti`;
  return null;
}

export function buildShip(w: World, tag: Tag, cls: ShipClass, tier: number, replaces?: string): string | null {
  const err = buildRefusalShip(w, tag, cls, tier, replaces);
  if (err) return err;
  const v = own(w, tag), h = SHIP_CLASSES[cls].hulls[tier - 1];
  const price = fromAbroad(w, tag, cls, tier) ? Math.round(h.price * 11) / 10 : h.price;
  v.yard.push({ id: `j${++v.seq}`, build: { cls, tier, ...(replaces ? { replaces } : {}) }, price, paid: 0, weeks: h.weeks });
  return null;
}

export const refitPrice = (s: Ship, m: Refit) => Math.round(hullOf(s).price * m.share * 10) / 10;
/** Perché un lavoro non si può fare su una divisione (null = si può). `ignoreport` = guarda solo nave e ricerche. */
export function refitRefusal(w: World, tag: Tag, id: string, mod: string, ignorePort = false): string | null {
  const v = navyOf(w, tag), f = findShip(v, id), m = REFIT.get(mod);
  if (!f || !m) return 'divisione o lavoro sconosciuto';
  if (!m.on[f.ship.cls]?.includes(f.ship.tier)) return 'questo scafo non lo può ricevere';
  if (f.ship.mods.includes(mod)) return 'già montato';
  if (m.role && roleOf(f.ship)) return 'ha già cambiato mestiere una volta';
  if (m.needs && !f.ship.mods.includes(m.needs)) return `serve prima: ${REFIT.get(m.needs)!.name}`;
  if (!knows(w, tag, m.tech)) return 'manca la ricerca';
  if (jobOf(v, id)) return 'già in arsenale';
  if (ignorePort) return null;
  if (f.q.mission !== 'porto' || f.q.move) return 'la squadra deve essere in porto';
  if (!bases(w, tag).has(f.q.sea)) return 'qui non abbiamo più un porto';
  if (v.yard.length >= MAX_YARD) return `i cantieri hanno già ${MAX_YARD} lavori`;
  return null;
}
export function refitShip(w: World, tag: Tag, id: string, mod: string): string | null {
  const err = refitRefusal(w, tag, id, mod);
  if (err) return err;
  const v = own(w, tag), m = REFIT.get(mod)!, f = findShip(v, id)!;
  // gli ammodernamenti passano davanti alle navi nuove: durano poco e la nave è ferma
  const at = v.yard.findIndex((j) => j.build);
  v.yard.splice(at < 0 ? v.yard.length : at, 0, { id: `j${++v.seq}`, refit: { ship: id, mod }, price: refitPrice(f.ship, m), paid: 0, weeks: m.weeks });
  return null;
}
/** Annulla un lavoro: metà di quanto speso torna nel fondo delle costruzioni. */
export function cancelJob(w: World, tag: Tag, id: string) {
  const v = own(w, tag), i = v.yard.findIndex((j) => j.id === id);
  if (i < 0) return;
  v.fund += v.yard[i].paid / 2;
  v.yard.splice(i, 1);
}
/** Porta un lavoro in cima alla coda. */
export function firstJob(w: World, tag: Tag, id: string) {
  const v = own(w, tag), i = v.yard.findIndex((j) => j.id === id);
  if (i > 0) v.yard.unshift(...v.yard.splice(i, 1));
}
export const jobLabel = (w: World, tag: Tag, j: YardJob): string => {
  if (j.build) return `${SHIP_CLASSES[j.build.cls].ships} ${hullOf(j.build).name}`;
  const f = findShip(navyOf(w, tag), j.refit!.ship);
  return `${REFIT.get(j.refit!.mod)!.name} — ${f ? shipName(f.ship) : 'nave perduta'}`;
};

/** Il mare dell'arsenale: quello del porto nostro più grande (a parità, il più vicino alla capitale). */
export function homeSea(w: World, tag: Tag): string | null {
  const s = w.state, b = buildings(w), cap = s.nations[tag] ? w.map.provinces[s.nations[tag].capital]?.c : null;
  let best: number | null = null, score = -Infinity;
  for (const p of controlled(w, tag)) {
    const l = b[p]?.porto ?? 0;
    if (l < 1 || s.owner[p] !== tag || !seasOf(w, p).length) continue;
    const c = w.map.provinces[p].c;
    const sc = l * 200 - (cap ? Math.hypot(c[0] - cap[0], c[1] - cap[1]) : 0);
    if (sc > score) { score = sc; best = p; }
  }
  return best === null ? null : seasOf(w, best)[0];
}

// --- dominio del mare ---

/** Forza che ogni nazione mette in un mare, secondo i compiti delle sue squadre. */
export function seaPowers(w: World, sea: string): { tag: Tag; power: number }[] {
  const near = new Set(seaNeighbors(w, sea));
  const out: { tag: Tag; power: number }[] = [];
  for (const [tag, v] of Object.entries(w.state.navies ?? {})) {
    let p = 0;
    for (const q of v.squadrons) {
      if (q.move) continue;
      const m = MISSIONS[q.mission];
      const f = q.sea === sea ? m.here : near.has(q.sea) ? m.near : 0;
      if (f) p += f * squadronPower(q);
    }
    if (p > 0) out.push({ tag, power: Math.round(p * 10) / 10 });
  }
  return out.sort((a, b) => b.power - a.power || (a.tag < b.tag ? -1 : 1));
}

// --- settimana ---

/** I cantieri spendono il fondo: ogni lavoro avanza al più alla velocità delle sue settimane, i primi in coda per primi. */
function workYards(w: World, tag: Tag, v: NavyState, sink: GameEvent[]) {
  const player = tag === w.state.player;
  for (const j of [...v.yard]) {
    if (j.refit && !findShip(v, j.refit.ship)) { v.yard.splice(v.yard.indexOf(j), 1); continue; }
    const pay = Math.min(v.fund, j.price / j.weeks, j.price - j.paid);
    v.fund -= pay; j.paid += pay;
    if (j.paid < j.price - 1e-6) continue;
    if (j.build) {
      const home = homeSea(w, tag);
      if (!home) { j.paid = j.price; continue; } // porti perduti: la nave aspetta sullo scalo
      const ship: Ship = { id: `n${++v.seq}`, cls: j.build.cls, tier: j.build.tier, mods: [], ready: 1 };
      let q = v.squadrons.find((x) => x.sea === home && x.mission === 'porto' && !x.move);
      if (!q) v.squadrons.push((q = { id: `s${++v.seq}`, name: 'Squadra di riserva', sea: home, mission: 'porto', ships: [] }));
      q.ships.push(ship);
      if (j.build.replaces) scrapShip(w, tag, j.build.replaces);
      emit(w, { type: 'navy', nations: [tag], text: `Entrano in servizio ${shipName(ship)}${player ? `: sono in porto con ${q.name}` : ''}.` }, player || ship.cls === 'corazzata' ? sink : undefined);
    } else {
      const { ship } = findShip(v, j.refit!.ship)!;
      ship.mods.push(j.refit!.mod);
      if (player) emit(w, { type: 'navy', nations: [tag], text: `Lavori finiti: ${REFIT.get(j.refit!.mod)!.name}, ${shipName(ship)}.` }, sink);
    }
    v.yard.splice(v.yard.indexOf(j), 1);
  }
}

/** Fase settimanale: viaggi, prontezza, cantieri, scelte dell'Ammiragliato. */
export function weeklyNavy(w: World, sink: GameEvent[]) {
  const s = w.state;
  for (const tag of Object.keys(s.navies ?? {})) {
    const n = s.nations[tag];
    if (!n?.alive) { delete s.navies![tag]; continue; }
    const v = s.navies![tag];
    if (!v.squadrons.length && !v.yard.length && v.fund <= 0) { if (tag !== s.player) delete s.navies![tag]; continue; }
    const base = v.squadrons.length ? bases(w, tag) : new Set<string>();
    // una marina in economia tiene parte degli equipaggi a terra
    const full = n.policies.navy === 'reduced' ? 0.85 : 1;
    for (const q of v.squadrons) {
      if (q.move) { q.move.days -= 7; if (q.move.days <= 0) { q.sea = q.move.to; delete q.move; if (tag === s.player) emit(w, { type: 'navy', nations: [tag], text: `${q.name} è arrivata: ${seaName(q.sea)}.` }, sink); } }
      if (q.mission === 'porto' && !q.move && !base.has(q.sea)) q.mission = 'riserva'; // porto perduto: si esce in mare
      const step = q.mission === 'porto' && !q.move ? 0.04 : q.move || inRange(w, tag, q.sea, base) ? 0.01 : -0.015;
      for (const x of q.ships) x.ready = Math.round((step < 0 ? Math.max(0.3, x.ready + step) : x.ready > full ? Math.max(full, x.ready - 0.01) : Math.min(full, x.ready + step)) * 1000) / 1000;
    }
    workYards(w, tag, v, sink);
    if ((tag !== s.player || v.auto) && (s.day / 7 + tag.charCodeAt(0) + tag.charCodeAt(1)) % 4 < 1) admiralty(w, tag, navyBudget(w, tag).yearly);
  }
}

// --- l'Ammiragliato: cantieri dell'IA (e del giocatore che li affida) ---

/** Composizione che un'IA cerca, in quote della flotta: chi ha poca marina punta su guardacoste, siluranti e incrociatori. */
const WANT: Record<'grande' | 'piccola', Record<ShipClass, number>> = {
  grande: { corazzata: 0.38, incrociatore: 0.34, torpediniera: 0.16, costiera: 0.05, cannoniera: 0.07 },
  piccola: { corazzata: 0.2, incrociatore: 0.35, torpediniera: 0.2, costiera: 0.15, cannoniera: 0.1 },
};

/** Una scelta per volta: gli ammodernamenti delle squadre in porto o vicine a un arsenale, poi navi nuove al posto delle vecchie. */
export function admiralty(w: World, tag: Tag, yearly: number) {
  const v = own(w, tag);
  const war = warsOf(w.state, tag).length > 0;
  // il programma storico lega solo l'IA: il giocatore che affida i cantieri sceglie lui quanto crescere
  const plan = tag === w.state.player ? null : program(w, tag);
  const limit: Partial<Record<ShipClass, number>> = plan ? { corazzata: plan.bb, incrociatore: plan.inc } : {};
  // oltre il programma, in pace si radia la divisione più vecchia (una per volta)
  if (plan && !war) for (const cls of Object.keys(limit) as ShipClass[]) {
    const l = shipsOf(w, tag).filter((x) => x.cls === cls);
    if (l.length <= limit[cls]!) continue;
    const old = l.filter((x) => !jobOf(v, x.id)).sort((a, b) => a.tier - b.tier || (a.id < b.id ? -1 : 1))[0];
    if (old) scrapShip(w, tag, old.id);
  }
  if (v.yard.length >= MAX_YARD - 1 || yearly <= 0) return;
  const big = fleet1881(tag).count >= 9;
  // ammodernamento: in pace l'IA fa rientrare una sola divisione per volta
  if (!war && !v.yard.some((j) => j.refit)) {
    const base = bases(w, tag);
    for (const q of v.squadrons) {
      if (q.move || !base.has(q.sea) || (tag === w.state.player && q.mission !== 'porto')) continue;
      for (const x of q.ships) for (const m of REFITS) {
        if (v.yard.some((j) => j.build?.replaces === x.id)) continue;
        // gli scafi vecchi non valgono la spesa, salvo il cambio di mestiere
        if (!m.role && x.tier < SHIP_CLASSES[x.cls].hulls.length - 1) continue;
        if (m.role && (x.cls !== 'cannoniera' || big)) continue;
        if (refitRefusal(w, tag, x.id, m.id, true)) continue;
        v.yard.unshift({ id: `j${++v.seq}`, refit: { ship: x.id, mod: m.id }, price: refitPrice(x, m), paid: 0, weeks: m.weeks });
        return;
      }
    }
  }
  // tanti scali quanti il bilancio ne tiene al lavoro; un fondo pieno ne apre altri
  const busy = v.yard.reduce((t, j) => t + (j.price / j.weeks) * 52, 0);
  if (!homeSea(w, tag) || busy >= yearly + v.fund * 0.5) return;
  const all = shipsOf(w, tag);
  const count = (c: ShipClass) => all.filter((x) => x.cls === c).length + v.yard.filter((j) => j.build?.cls === c).length;
  const cap = navyCap(w, tag), want = WANT[big ? 'grande' : 'piccola'];
  // corazzate dalla serie `t` in su, in servizio o sugli scali
  const from = (t: number) => all.filter((x) => x.cls === 'corazzata' && x.tier >= t).length + v.yard.filter((j) => j.build?.cls === 'corazzata' && j.build.tier >= t).length;
  const allowed = (c: ShipClass, tier: number) => !plan || c !== 'corazzata' || ((tier < 3 || from(3) < plan.mod + plan.dn) && (tier < 4 || from(4) < plan.dn));
  const best = (c: ShipClass) => { for (let i = SHIP_CLASSES[c].hulls.length; i > 0; i--) if (canDesign(w, tag, c, i) && allowed(c, i)) return i; return 0; };
  const picks: { cls: ShipClass; tier: number; v: number; scrap?: Ship }[] = [];
  const free = cap - divisionsOf(w, tag);
  for (const cls of Object.keys(want) as ShipClass[]) {
    const tier = best(cls);
    if (!tier) continue;
    const h = SHIP_CLASSES[cls].hulls[tier - 1];
    if (h.price > yearly * 5) continue; // non si imposta ciò che non si finirà mai
    // si radia la più vecchia di una serie passata; di pari serie si aggiunge soltanto, se c'è posto
    const old = all.filter((x) => x.cls === cls && x.tier < tier && !jobOf(v, x.id) && !v.yard.some((j) => j.build?.replaces === x.id)).sort((a, b) => a.tier - b.tier || (a.id < b.id ? -1 : 1))[0];
    const lack = want[cls] * cap - count(cls);
    if (lack > 0.5 && free > 0 && count(cls) < (limit[cls] ?? Infinity)) picks.push({ cls, tier, v: lack / Math.max(1, want[cls] * cap) + 1 });
    else if (old) picks.push({ cls, tier, v: (tier - old.tier) * want[cls], scrap: old });
  }
  if (!picks.length) return;
  picks.sort((a, b) => b.v - a.v || (a.cls < b.cls ? -1 : 1));
  const p = picks[0];
  buildShip(w, tag, p.cls, p.tier, p.scrap?.id);
}

/** Il giocatore affida i cantieri all'Ammiragliato, o se li riprende. */
export function setAuto(w: World, tag: Tag, on: boolean) { const v = own(w, tag); if (on) v.auto = true; else delete v.auto; }

/** Registra gli accantonamenti della settimana (li decide `fleetCost`, che li ha già messi nel bilancio). */
export function setAside(w: World, tag: Tag, amount: number) { if (amount > 0) own(w, tag).fund += amount; }

export function navySummary(w: World, tag: Tag): string {
  const v = navyOf(w, tag);
  if (!v.squadrons.length) return 'nessuna squadra navale';
  return v.squadrons.map((q) => `${q.name} (${q.ships.length} divisioni, forza ${Math.round(squadronPower(q))}): ${q.move ? `in viaggio verso ${seaName(q.move.to)}` : seaName(q.sea)}, ${MISSIONS[q.mission].label.toLowerCase()}`).join('; ');
}
export { SEAS };
