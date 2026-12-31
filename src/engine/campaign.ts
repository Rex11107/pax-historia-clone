// La guerra coloniale come campagna (corte 00, principio 5 e passo 4 del piano): un obiettivo limitato, un corpo di
// spedizione con la sua base, un tetto di durata e di perdite. Prima una potenza portava in Africa l'esercito intero
// (37.000 morti francesi a Damagaram) o non arrivava affatto (il Regno Unito contro il Bornu, un anno e mezzo senza
// uno scontro), e la pace si contava sul paese intero invece che sull'obiettivo.
import { baseOf } from './levy';
import { LOCAL_STANCE, type InterestSeed } from '../scenario/colonial1881';
import { BY_ID, interestProvinces, interestsOf } from './colonial';
import { geoKm } from './map';
import { planPath } from './orders';
import { demandCost, warScore, type Demand } from './peace';
import { ATTACK_SUPPLY, supplyMap } from './supply';
import type { Tag, Unit, War } from './types';
import { clamp, dateOf, NOBODY, type World } from './world';

export interface Campaign {
  /** interesse coloniale per cui si combatte: conta solo quello */
  interest: string;
  by: Tag;
  /** unità del corpo di spedizione: le altre restano dove sono */
  units: string[];
  /** uomini richiesti alla partenza: misura le perdite sopportabili */
  men: number;
  /** giorno in cui il governo richiama la spedizione */
  until: number;
}

/** Durata massima: un anno e mezzo; tre anni per un'ancora (Kitchener, dal marzo 1896 al settembre 1898). */
export const CAMPAIGN_DAYS = 540, ANCHOR_CAMPAIGN_DAYS = 1095;
/** Un corpo di spedizione vale il doppio dei difensori, fra 15.000 e 60.000 uomini. */
const FORCE_RATIO = 2, FORCE_MIN = 15000, FORCE_MAX = 60000, FORCE_CAP = 90000;
/** Il governo richiama la spedizione quando i caduti superano gli uomini richiesti alla partenza. */
const LOSS_LIMIT = 1;

const men = (w: World, tags: Tag[]) => w.state.units.reduce((a, u) => a + (tags.includes(u.nation) ? u.strength : 0), 0);
const ownedBy = (w: World, t: Tag) => { const out: number[] = []; for (let p = 0; p < w.map.size; p++) if (w.state.owner[p] === t) out.push(p); return out; };
/** Cresce della metà ogni anno di campagna: una spedizione ferma riceve rinforzi. */
const need = (w: World, war: War) => Math.min(FORCE_CAP, clamp(men(w, war.defenders) * FORCE_RATIO, FORCE_MIN, FORCE_MAX) * (1 + (0.5 * (w.state.day - war.startDay)) / 365));

/** Apre la campagna su una guerra appena dichiarata. */
export function openCampaign(w: World, by: Tag, seed: InterestSeed, target: Tag) {
  const war = w.state.wars.find((x) => x.attackers[0] === by && x.defenders[0] === target);
  if (!war) return;
  // un fronte solo: segue il signore soltanto chi confina col teatro (l'Egitto nel Sudan, non i principi indiani)
  const near = w.map.hops(ownedBy(w, target), () => true, 3);
  war.attackers = war.attackers.filter((t) => t === by || ownedBy(w, t).some((p) => near[p] >= 0));
  war.campaign = { interest: seed.id, by, units: [], men: Math.round(need(w, war)), until: w.state.day + (seed.anchor ? ANCHOR_CAMPAIGN_DAYS : CAMPAIGN_DAYS) };
}

/** Basi di partenza: terre nostre, di un soggetto che combatte con noi o di nessuno accanto al nemico; se mancano, le coste nemiche. */
function bases(w: World, war: War): { p: number; landing: boolean }[] {
  const s = w.state, cap = s.nations[war.defenders[0]].capital;
  const foe = (p: number) => war.defenders.includes(s.controller[p]);
  const km = (p: number) => geoKm(w.map.provinces[p].lonlat, w.map.provinces[cap].lonlat);
  const pick = (f: (p: number) => boolean) => w.map.provinces.filter((x) => !x.impassable && f(x.id)).map((x) => x.id).sort((a, b) => km(a) - km(b) || a - b).slice(0, 6);
  const beside = (p: number) => w.map.adj[p].some((e) => !e.strait && foe(e.to));
  const ours = pick((p) => war.attackers.includes(s.controller[p]) && beside(p));
  if (ours.length) return ours.map((p) => ({ p, landing: false }));
  const coast = pick((p) => foe(p) && w.map.provinces[p].coast);
  if (coast.length) return coast.map((p) => ({ p, landing: true }));
  // chi si accampa in una terra di nessuno la annette: solo se rientra in un nostro interesse, altrimenti dritti sul nemico
  const mine = new Set(interestsOf(war.campaign!.by).flatMap((x) => interestProvinces(w, x)));
  const free = pick((p) => s.controller[p] === NOBODY && mine.has(p) && beside(p));
  return free.length ? free.map((p) => ({ p, landing: false })) : pick(foe).map((p) => ({ p, landing: true }));
}

/** Pronta a partire: almeno sei decimi dei ranghi, tre per chi è già sul posto. */
export const fit = (u: Unit, near = false) => u.strength >= baseOf(u) * (near ? 0.3 : 0.6) && !u.inBattle && !u.recovering && !u.move && u.orders.every((o) => o.type === 'entrench' || o.type === 'hold');

/** Forma e rinforza i corpi di spedizione e li porta alla base; da lì li guida il piano di guerra (ai.ts). */
export function campaignOrders(w: World) {
  const s = w.state;
  for (const war of s.wars) {
    const c = war.campaign;
    if (!c || c.by === s.player || !s.nations[war.defenders[0]]?.alive) continue;
    const by = new Map(s.units.map((u) => [u.id, u]));
    c.units = c.units.filter((id) => by.get(id)?.nation === c.by);
    const foes: number[] = [];
    for (let p = 0; p < w.map.size; p++) if (war.defenders.includes(s.controller[p])) foes.push(p);
    const front = w.map.hops(foes, () => true, 3);
    let base: { p: number; landing: boolean }[] | null = null;
    /** via più breve verso una delle basi */
    const way = (u: Unit) => {
      let best: { p: number; landing: boolean; days: number } | null = null;
      // la base deve essere rifornita: se nessuna lo è ancora, si aspetta che la linea si allunghi
      if (!base) { const sup = supplyMap(w, c.by); base = bases(w, war).filter((b) => b.landing || sup[b.p] >= ATTACK_SUPPLY); }
      for (const b of base) {
        if (b.p === u.location) return { ...b, days: 0 };
        const plan = planPath(w, u, b.p, b.landing);
        if (plan && plan.days <= 90 && (!best || plan.days < best.days)) best = { ...b, days: plan.days };
      }
      return best;
    };
    const send = (u: Unit, to: { p: number; landing: boolean }) => { if (u.location !== to.p) u.orders = [{ type: to.landing ? 'attack' : 'move', target: to.p, status: 'pending', label: 'campagna' }]; };
    // chi è della spedizione e non è ancora sul posto va alla base
    for (const id of c.units) { const u = by.get(id)!; if (fit(u) && !u.orders.length && front[u.location] < 0) { const b = way(u); if (b) send(u, b); } }
    let force = c.units.reduce((a, id) => a + by.get(id)!.strength, 0);
    if (force >= 0.7 * need(w, war)) continue;
    const cap = s.nations[c.by].capital;
    const guards = s.units.filter((u) => u.nation === c.by && u.location === cap).length;
    const taken = new Set(s.wars.flatMap((x) => x.campaign?.units ?? []));
    const here = w.map.provinces[s.nations[war.defenders[0]].capital].lonlat;
    const pool = s.units.filter((u) => u.nation === c.by && !taken.has(u.id) && fit(u, front[u.location] >= 0) && (u.location !== cap || guards > 1))
      .sort((a, b) => geoKm(w.map.provinces[a.location].lonlat, here) - geoKm(w.map.provinces[b.location].lonlat, here) || (a.id < b.id ? -1 : 1)).slice(0, 8)
      .map((u) => ({ u, b: way(u) })).filter((x) => x.b).sort((x, y) => x.b!.days - y.b!.days || (x.u.id < y.u.id ? -1 : 1));
    for (const x of pool) {
      if (force >= need(w, war)) break;
      c.units.push(x.u.id); force += x.u.strength;
      if (front[x.u.location] < 0) send(x.u, x.b!); else x.u.orders = [];
    }
  }
}

/** Unità che una nazione impegna se combatte solo campagne coloniali sue; null = tutte (una guerra vera, o si difende). */
export function campaignUnits(w: World, tag: Tag): Set<string> | null {
  const s = w.state, out = new Set<string>();
  for (const x of s.wars) {
    if (!x.attackers.includes(tag) && !x.defenders.includes(tag)) continue;
    if (x.campaign?.by !== tag) return null;
    for (const id of x.campaign.units) out.add(id);
    // il nemico entra in casa nostra: i presidi vicini si difendono
    const hit: number[] = [];
    for (let p = 0; p < w.map.size; p++) if (s.owner[p] === tag && x.defenders.includes(s.controller[p])) hit.push(p);
    for (const u of s.units) if (x.defenders.includes(u.nation) && s.owner[u.location] === tag) hit.push(u.location);
    if (hit.length) { const h = w.map.hops(hit, () => true, 3); for (const u of s.units) if (u.nation === tag && h[u.location] >= 0) out.add(u.id); }
  }
  return out;
}

export type CampaignEnd = { result: 'vittoria' | 'trattato' | 'ritiro'; demands: Demand[] };

/**
 * La campagna è finita? Vittoria: capitale presa, o nemico sfinito, con un settimo dell'obiettivo (caduta Omdurman lo Stato mahdista finì,
 * anche se il Kordofan e il Darfur non erano occupati), o sei decimi dell'obiettivo occupati:
 * concede tutto l'obiettivo, col protettorato se l'interesse lo prevede. Se scade il tempo, le perdite passano il
 * limite o è sfinito chi attacca, si firma per ciò che si è occupato; chi non ha preso nulla si ritira.
 */
export function campaignEnd(w: World, war: War): CampaignEnd | null {
  const s = w.state, c = war.campaign!, seed = BY_ID.get(c.interest), foe = war.defenders[0];
  if (!seed) return { result: 'ritiro', demands: [] };
  const goal = interestProvinces(w, seed).filter((p) => s.owner[p] === foe);
  const ours = (p: number) => war.attackers.includes(s.controller[p]);
  const held = goal.filter(ours), cap = s.nations[foe].capital;
  const won = goal.length > 0 && (((ours(cap) || s.nations[foe].warExhaustion >= 70) && held.length >= goal.length / 7) || held.length >= 0.6 * goal.length);
  const over = s.day >= c.until || (war.casualties[c.by] ?? 0) > LOSS_LIMIT * c.men || (s.day - war.startDay > 60 && s.nations[c.by].warExhaustion >= 80);
  if (!won && !over) return null;
  const cede = (ps: number[]): Demand[] => { const provinces = ps.filter((p) => p !== cap); return provinces.length ? [{ type: 'cede', from: foe, to: c.by, provinces }] : []; };
  // un regno che non accetta ancora un protettore firma un trattato limitato: si torna a combatterlo più tardi (Samori)
  const st = LOCAL_STANCE[foe], early = !!st?.notBefore && dateOf(s.day).getUTCFullYear() < st.notBefore;
  if (won && !early) {
    // la capitale può stare in un altro nostro interesse: Samori, battuto partendo dalla Guinea, firma lo stesso il protettorato
    if (interestsOf(c.by).some((x) => x.paths.includes('protettorato') && interestProvinces(w, x).includes(cap))) {
      const d: Demand = { type: 'vassal', from: foe, to: c.by, level: 'protettorato' };
      if (!demandCost(w, d).refusal) return { result: 'vittoria', demands: [d] };
    }
    // tutto il paese sta nell'obiettivo: finisce qui (lo Stato mahdista dopo Omdurman)
    const inside = new Set(goal);
    if (ownedBy(w, foe).every((p) => inside.has(p) || w.map.provinces[p].impassable)) return { result: 'vittoria', demands: [{ type: 'annex', from: foe, to: c.by }] };
    const all = cede(goal);
    if (all.length) return { result: 'vittoria', demands: all };
  }
  const some = cede(held);
  if (some.length) return { result: 'trattato', demands: some };
  // presa soltanto la capitale: un'indennità, non una pace a vuoto
  if (ours(cap)) return { result: 'trattato', demands: [{ type: 'indemnity', from: foe, to: c.by, amount: Math.max(1, Math.round(10 * (s.nations[foe].lastBudget?.income ?? 1))) }] };
  return { result: 'ritiro', demands: [] };
}

/** Il colonizzato ha vinto: ha battuto la spedizione e tiene terre altrui. */
export const campaignLost = (w: World, war: War) => { const sc = warScore(w, war); return w.state.day - war.startDay > 60 && sc.winner === 'def' && sc.points >= 50; };
