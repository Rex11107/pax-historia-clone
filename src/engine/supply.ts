import { applyFooting, quota, reinforce } from './levy';
import { techEffects } from './research';
import { hasSea, seaKm } from './sea';
import type { GameEvent, Tag, Terrain, Unit } from './types';
import { cacheVersion, controlled, industryOf, level, logistics, provinceCapacity } from './construction';
import { allied, canEnter, clamp, emit, enemiesOf, presence, type World } from './world';
import { navalOf } from './navy';
import { straitClosed } from './naval-war';
import { placeName } from '../scenario/nomiProvince';

/**
 * Rifornimento per chilometri e terreno (corte 01, capo 4): prima contava i salti fra province, e Vladivostok, Murzuk e
 * Khartum erano rifornite come la capitale. `SUPPLY_RANGE`: chilometri di carro in pianura ai quali non arriva più nulla.
 */
export const SUPPLY_RANGE = 1500;
/** Sotto questa quota non si va all'attacco: poco più in là (0,35) un'unità è già logora, a 0,25 muore di fame. */
export const ATTACK_SUPPLY = 0.4;
const TERRAIN_WEIGHT: Record<Terrain, number> = { plain: 1, hills: 1.3, forest: 1.4, marsh: 1.8, desert: 2, mountain: 2 };
/** Terra nemica o altrui: le colonne si portano dietro tutto. Terra occupata: retrovia, ma non come casa. */
const FOREIGN_WEIGHT = 2, OCCUPIED_WEIGHT = 1.5;
/** Ogni livello di ferrovia riduce il peso dei chilometri: 1/5, 1/9, 1/13. */
const RAIL_GAIN = 4;
const SEA_WEIGHT = 0.02;
/** Quota della portata che costa sbarcare i rifornimenti dove non c'è un porto. */
const BEACH = 0.25;
/** In patria, collegati ai depositi, non si scende sotto questa quota. */
const HOME_FLOOR = 0.65;

/** Livello di rifornimento (0-1) per ogni provincia, dal punto di vista di una nazione. */
export function supplyMap(w: World, tag: Tag, pres = presence(w)): Float32Array {
  const s = w.state;
  const n = w.map.size;
  const enemies = enemiesOf(s, tag);
  const alliedCache = new Map<Tag, boolean>();
  const isAllied = (t: Tag) => { let v = alliedCache.get(t); if (v === undefined) { v = allied(s, tag, t); alliedCache.set(t, v); } return v; };
  const contested = (p: number) => { for (const t of pres[p]) if (enemies.has(t)) return true; return false; };
  // le terre dei soggetti che combattono al nostro fianco sono retrovia (corte 00, passo 4): Kitchener risaliva il Nilo
  // dall'Egitto, e prima da Alessandria e da Suakin al corpo britannico non arrivava nulla
  const helpers = new Set<Tag>();
  for (const x of s.subjects ?? []) if (x.overlord === tag && x.level !== 'tributario' && s.wars.some((y) => (y.attackers.includes(tag) && y.attackers.includes(x.subject)) || (y.defenders.includes(tag) && y.defenders.includes(x.subject)))) helpers.add(x.subject);
  const near = new Int8Array(n); // 0 non calcolato, 1 sì, 2 no
  const friendly = (p: number) => (near[p] || (near[p] = w.map.passable(p) && (isAllied(s.controller[p]) || helpers.has(s.controller[p])) && !contested(p) ? 1 : 2)) === 1;
  const openTo = new Map<Tag, boolean>(); // si può entrare? dipende solo da chi controlla
  const enter = (p: number) => { const c = s.controller[p]; let v = openTo.get(c); if (v === undefined) openTo.set(c, (v = canEnter(s, tag, p))); return v; };
  const seeds: number[] = [];
  const cap = s.nations[tag].capital;
  if (s.controller[cap] === tag) seeds.push(cap);
  // rifornimento via mare: una grande marina rifornisce ogni costa propria (anche le colonie oltremare),
  // una marina media i porti, senza marina servono porti grandi (livello 2+)
  const naval = navalOf(w, tag);
  const need = naval >= 30 ? 0 : naval >= 15 ? 1 : 2;
  // anche i porti occupati, con una marina almeno media: il Cile del 1880-83 riforniva per mare da Pisagua, Iquique e
  // Arica l'esercito che occupava Tarapacá e Lima; prima i porti presi al nemico non rifornivano nessuno
  // senza soggetti al fianco basta guardare le province nostre
  const all = helpers.size ? Array.from({ length: n }, (_, p) => p) : controlled(w, tag);
  for (const p of all) if (w.map.provinces[p].coast && ((s.controller[p] === tag && (s.owner[p] === tag || naval >= 15)) || (naval >= 30 && helpers.has(s.controller[p]))) && level(w, p, 'porto') >= need) seeds.push(p);
  if (!seeds.length) for (let p = 0; p < n; p++) if (s.controller[p] === tag && s.owner[p] === tag) { seeds.push(p); break; }
  // distanza dai depositi in chilometri di carro in pianura: pesano terreno, piste, ferrovie e terra non nostra
  const L = logistics(w, tag).factor;
  // un corpo di spedizione consuma meno di un'armata e costruisce la sua linea avanzando: Kitchener impiegò due anni a
  // posare la ferrovia da Uadi Halfa ad Atbara (1896-98)
  const camp = s.wars.find((x) => x.campaign?.by === tag);
  const range = SUPPLY_RANGE * L * (camp ? Math.min(3, 1.5 + (s.day - camp.startDay) / 365) : 1);
  // arsenali e grandi fortezze di casa sono depositi quasi quanto la capitale: Mosca, Tula e Varsavia non vivono di carri da Pietroburgo
  const home0 = w.map.hops(seeds, friendly, 200);
  const depots = controlled(w, tag).filter((p) => s.owner[p] === tag && home0[p] >= 0 && (level(w, p, 'bellica') >= 1 || level(w, p, 'fortezza') >= 2 || level(w, p, 'ferrovia') >= 3)).map((p): [number, number] => [p, 0.1 * range]);
  const ok = new Int8Array(n); // 0 non calcolato, 1 nostra, 2 occupata, 3 altrui ma aperta, 4 chiusa
  const kind = (p: number) => ok[p] || (ok[p] = !w.map.passable(p) ? 4 : friendly(p) ? (isAllied(s.owner[p]) || helpers.has(s.owner[p]) ? 1 : 2) : enter(p) ? 3 : 4);
  // le coste lontane si riforniscono con navi che fanno il giro: ogni chilometro di mare pesa poco, ma pesa
  const home = seeds.includes(cap) && w.map.provinces[cap].coast ? cap : seeds.find((p) => w.map.provinces[p].coast);
  const from: [number, number][] = [];
  const bySea = (p: number, extra: number) => { const km = home === undefined || p === home ? 0 : seaKm(w, tag, home, p); if (isFinite(km)) from.push([p, km * SEA_WEIGHT + extra]); };
  // una costa vale solo se una rotta la unisce a casa: Irkutsk, sul Bajkal, era rifornita come un porto
  for (const p of seeds) if (p === cap || !w.map.provinces[p].coast || !hasSea(w)) from.push([p, 0]); else bySea(p, 0);
  // senza un porto si sbarca sulla spiaggia, con le chiatte: il Cile a Pisagua, Ilo e Lurín (1879-81)
  if (naval >= 15 && hasSea(w)) for (const p of controlled(w, tag)) if (w.map.provinces[p].coast && level(w, p, 'porto') < need && !contested(p)) bySea(p, BEACH * range);
  const d = w.map.spread([...from, ...depots], (a, e) => {
    if (e.strait && straitClosed(w, tag, a, e.to)) return Infinity;
    const k = kind(e.to);
    if (k === 4) return Infinity;
    const c = e.km * TERRAIN_WEIGHT[w.map.provinces[e.to].terrain] * (e.route ? 1.5 : 1);
    if (k === 3) return c * FOREIGN_WEIGHT;
    if (k === 2 || kind(a) !== 1) return c * OCCUPIED_WEIGHT; // ponti e binari distrutti, scorte requisite, colonne da scortare
    return c / (1 + RAIL_GAIN * Math.min(level(w, a, 'ferrovia'), level(w, e.to, 'ferrovia')));
  }, range);
  // chi è collegato ai depositi senza uscire da casa vive anche del paese: scorte locali, mai la fame
  const linked = w.map.hops(seeds, (p) => kind(p) === 1, 200);
  const lv = new Float32Array(n);
  const top = Math.min(1, L + 0.1);
  for (let p = 0; p < n; p++) {
    const x = d[p] <= range ? 1 - d[p] / range : 0;
    // il minimo di casa non dipende dalla logistica: sotto 0,6 non arrivano rinforzi, e in patria devono arrivare
    const v = linked[p] >= 0 ? Math.max(HOME_FLOOR, x * top) : x * top;
    if (v > 0) lv[p] = v;
  }
  // chi combatte accanto al suo signore mangia dai suoi magazzini: gli egiziani di Kitchener morivano di fame a Suakin,
  // mentre nello stesso porto sbarcavano i viveri britannici
  const lord = (s.subjects ?? []).find((x) => x.subject === tag && x.level !== 'tributario')?.overlord;
  if (lord && s.nations[lord]?.alive && !(s.subjects ?? []).some((x) => x.subject === lord) && s.wars.some((y) => (y.attackers.includes(tag) && y.attackers.includes(lord)) || (y.defenders.includes(tag) && y.defenders.includes(lord)))) {
    const his = supplyMap(w, lord, pres);
    for (let p = 0; p < n; p++) if (his[p] > lv[p]) lv[p] = his[p];
  }
  return lv;
}

// in pace la mappa dei rifornimenti cambia solo con i confini e le opere: si ricalcola una volta a turno
const peaceCache = new WeakMap<object, { key: string; maps: Map<Tag, Float32Array> }>();

/** Perdite giornaliere per malattia di un'unità in campagna ai tropici (0 se non ci sono). */
export const TROPICAL_SICKNESS = 0.0015;
export function tropicalSickness(w: World, u: Unit): number {
  const s = w.state, pv = w.map.provinces[u.location];
  if (Math.abs(pv.lonlat[1]) > 20 || pv.terrain === 'mountain' || pv.terrain === 'desert' || s.owner[u.location] === u.nation) return 0;
  const home = w.map.provinces[s.nations[u.nation]?.capital ?? u.location];
  if (Math.abs(home.lonlat[1]) <= 23.5) return 0; // chi è nato ai tropici non si ammala più degli altri
  return TROPICAL_SICKNESS * techEffects(w, u.nation).attrition;
}

const warCache = new WeakMap<object, Map<Tag, { key: string; map: Float32Array }>>();

export function updateSupply(w: World, sink: GameEvent[]) {
  const s = w.state;
  const cache = new Map<Tag, Float32Array>();
  const key = `${s.turn}:${s.wars.length}:${cacheVersion()}`;
  let pc = peaceCache.get(s);
  if (!pc || pc.key !== key) { pc = { key, maps: new Map() }; peaceCache.set(s, pc); }
  const atPeace = (t: Tag) => !s.wars.some((x) => x.attackers.includes(t) || x.defenders.includes(t));
  for (const t of new Set(s.units.map((u) => u.nation))) if (s.nations[t].policies.mobilization !== 'peace') applyFooting(w, t);
  // troppi uomini in una provincia: la capienza (ferrovie, porti, fortezze, città) non basta
  const crowd = new Map<Tag, Map<number, number>>(), sites = new Map<Tag, number[]>();
  for (const u of s.units) {
    let c = crowd.get(u.nation), l = sites.get(u.nation);
    if (!c || !l) { crowd.set(u.nation, (c = new Map())); sites.set(u.nation, (l = [])); }
    c.set(u.location, (c.get(u.location) ?? 0) + u.strength); l.push(u.location);
  }
  const where = new Map<Tag, string>(); // le posizioni di ogni esercito, scritte una volta al giorno
  const siteKey = (t: Tag) => { let k = where.get(t); if (k === undefined) where.set(t, (k = (sites.get(t) ?? []).sort((a, b) => a - b).join(','))); return k; };
  for (const u of s.units) {
    let m = cache.get(u.nation);
    if (!m) {
      if (atPeace(u.nation)) { m = pc.maps.get(u.nation); if (!m) { m = supplyMap(w, u.nation); pc.maps.set(u.nation, m); } }
      else {
        // in guerra la mappa cambia solo se cambia un controllore o un'opera (cacheVersion), la logistica o se un nemico entra o
        // esce da una provincia: prima si ricalcolava ogni giorno per ogni belligerante, anche per i trenta Stati
        // indiani al seguito del Regno Unito in una guerra in Africa (corte 02, capo 9). Stesso risultato
        const foes = enemiesOf(s, u.nation);
        const line = s.wars.some((x) => x.campaign?.by === u.nation) ? Math.floor(s.day / 7) : 0; // la linea di una campagna cresce col tempo
        const wkey = `${key}:${line}:${logistics(w, u.nation).factor}:${industryOf(w, u.nation)}:${[...foes].map(siteKey).join('|')}`;
        const hit = warCache.get(s)?.get(u.nation);
        if (hit && hit.key === wkey) m = hit.map;
        else {
          m = supplyMap(w, u.nation);
          let wc = warCache.get(s); if (!wc) { wc = new Map(); warCache.set(s, wc); }
          wc.set(u.nation, { key: wkey, map: m });
        }
      }
      cache.set(u.nation, m);
    }
    const men = (crowd.get(u.nation)?.get(u.location) ?? 0) / 1000;
    const capK = provinceCapacity(w, u.location);
    const target = m[u.location] * (men > capK ? Math.max(0.5, capK / men) : 1);
    const before = u.supply;
    if (target > u.supply) u.supply = Math.min(target, u.supply + 0.25);
    else u.supply = Math.max(target, u.supply - (u.inBattle ? 0.06 : 0.04));
    if (before >= 0.25 && u.supply < 0.25) emit(w, { type: 'out_of_supply', nations: [u.nation], province: u.location, text: `${u.name} è senza rifornimenti a ${placeName(w.map.provinces[u.location])}.` }, sink);
    // attrito
    if (u.supply < 0.25) {
      const loss = Math.round(u.strength * 0.012 * (1 - u.supply / 0.25 + 0.3) * techEffects(w, u.nation).attrition);
      u.strength -= loss;
      u.morale = clamp(u.morale - 0.01, 0, 1);
      s.nations[u.nation].turnLosses += loss;
      const war = s.wars.find((x) => x.attackers.includes(u.nation) || x.defenders.includes(u.nation));
      if (war) war.casualties[u.nation] = (war.casualties[u.nation] ?? 0) + loss;
    }
    // malattia nelle campagne tropicali (corte 01, capo 4): le truppe di una nazione temperata fuori dalle proprie
    // terre, tra i tropici e sotto i 1.500 metri, perdono lo 0,15% al giorno di febbri (Madagascar 1895: seimila morti
    // di malattia su quindicimila, venti caduti in combattimento). Chinino e medicina tropicale la riducono
    const sick = tropicalSickness(w, u);
    if (sick > 0) {
      const loss = Math.round(u.strength * sick);
      u.strength -= loss;
      s.nations[u.nation].turnLosses += loss;
      const war = s.wars.find((x) => x.attackers.includes(u.nation) || x.defenders.includes(u.nation));
      if (war) war.casualties[u.nation] = (war.casualties[u.nation] ?? 0) + loss;
    }
    if (!u.inBattle && u.supply >= 0.5) {
      const cap = 0.65 + 0.25 * (w.profiles[u.nation].militaryQuality / 100);
      if (u.morale < cap) u.morale = Math.min(cap, u.morale + 0.02);
    }
    // rinforzi dalla riserva nazionale
    if (!u.inBattle && u.supply >= 0.6 && u.strength < quota(w, u)) {
      const nat = s.nations[u.nation];
      if (reinforce(w, u)) continue; // i riservisti richiamati (levy.ts); finiti quelli, i complementi di leva
      const add = Math.min(quota(w, u) - u.strength, Math.round(u.maxStrength * 0.015 * logistics(w, u.nation).factor), nat.manpower);
      u.strength += add;
      nat.manpower -= add;
    }
  }
}
