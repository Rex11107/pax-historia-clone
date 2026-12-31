// Riserva istruita e mobilitazione (blocco D3, corte 01 capo 2). Prima la mobilitazione moltiplicava solo costo e leva: nessuno
// veniva richiamato. Ora i congedati formano una riserva, e la mobilitazione li richiama nelle unità, che passano dal piede di
// pace al piede di guerra in due o tre settimane; finita la guerra tornano a casa. Deterministico, senza numeri casuali.

import { NO_SERVICE, RESERVE_POLICY, SERVICE } from '../scenario/levy1881';
import { logistics } from './construction';
import type { GameEvent, GameState, Policies, Tag, Unit } from './types';
import { emit, The, verb, type World } from './world';

/** Piede di guerra rispetto al piede di pace: corpi d'armata al completo con la mobilitazione generale. */
export const FOOTING: Record<Policies['mobilization'], number> = { peace: 1, partial: 1.35, full: 2 };
/** Riservisti che raggiungono ogni giorno il reparto, in parte del piede di guerra: tre settimane per raddoppiare un corpo. */
export const CALL_RATE = 0.05;
/** Lontano da casa i riservisti arrivano col ritmo dei complementi. */
const FAR_RATE = 0.015;

export const serviceOf = (tag: Tag) => SERVICE[tag] ?? NO_SERVICE;
/** Uomini del piede di pace di un'unità, anche quando è sul piede di guerra. */
export const baseOf = (u: Unit) => u.base ?? u.maxStrength;
/** Uomini dell'unità contati al più per il piede di pace: per confrontare due eserciti senza che la mobilitazione stessa cambi il conto. */
export const standing = (u: Unit) => Math.min(u.strength, baseOf(u));

export const reserveOfArmy = (tag: Tag, army: number, train = 1) => { const v = serviceOf(tag); return (army / v.colours) * v.reserve * train; };

/** Riserva di partenza: classi già congedate in proporzione all'esercito di pace. */
export function seedReserves(s: GameState) {
  const men = new Map<Tag, number>();
  for (const u of s.units) men.set(u.nation, (men.get(u.nation) ?? 0) + baseOf(u));
  for (const n of Object.values(s.nations)) n.trained ??= Math.round(reserveOfArmy(n.tag, men.get(n.tag) ?? 0));
}
export const trainedOf = (w: World, tag: Tag) => w.state.nations[tag]?.trained ?? 0;

/** Riservisti sotto le armi adesso. */
export const calledUp = (w: World, tag: Tag) => w.state.units.reduce((a, u) => a + (u.nation === tag && u.base !== undefined ? Math.max(0, u.strength - u.base) : 0), 0);

/** Il piede di guerra che la riserva regge davvero: mai più uomini di quanti se ne possano richiamare. */
export function footingOf(w: World, tag: Tag): number {
  const n = w.state.nations[tag];
  const want = FOOTING[n.policies.mobilization];
  if (want <= 1) return 1;
  const base = w.state.units.reduce((a, u) => a + (u.nation === tag ? baseOf(u) : 0), 0);
  return base ? Math.min(want, 1 + (trainedOf(w, tag) + calledUp(w, tag)) / base) : 1;
}

/** Mette le unità sul piede che la politica ordina. Si chiama ogni giorno: un'unità appena arruolata si adegua subito. */
export function applyFooting(w: World, tag: Tag, f = footingOf(w, tag)) {
  for (const u of w.state.units) {
    if (u.nation !== tag) continue;
    if (f <= 1) continue; // la smobilitazione è settimanale (weeklyReserve)
    const max = Math.round(baseOf(u) * f);
    if (u.base === undefined) { if (max > u.maxStrength) { u.base = u.maxStrength; u.maxStrength = max; } }
    else if (max > u.maxStrength) u.maxStrength = max; // le perdite della riserva non accorciano un corpo già formato
  }
}

/** Fin dove si riempie oggi un'unità: durante la smobilitazione il piede di guerra c'è ancora, ma nessuno parte più per raggiungerlo. */
export const quota = (w: World, u: Unit) => (u.base === undefined ? u.maxStrength : Math.min(u.maxStrength, Math.round(u.base * FOOTING[w.state.nations[u.nation].policies.mobilization])));

/** Riservisti che oggi raggiungono l'unità (già tolti dalla riserva). Solo oltre il piede di pace: sotto, sono complementi di leva. */
export function reinforce(w: World, u: Unit): number {
  const n = w.state.nations[u.nation];
  if (u.base === undefined || !(n.trained! >= 1) || u.strength >= quota(w, u)) return 0;
  const home = w.state.owner[u.location] === u.nation && w.map.provinces[u.location].modern === w.map.provinces[n.capital].modern;
  const add = Math.min(quota(w, u) - u.strength, Math.round(u.maxStrength * (home ? CALL_RATE : FAR_RATE) * logistics(w, u.nation).factor), Math.floor(n.trained!));
  u.strength += add;
  n.trained! -= add;
  return add;
}

/** Fase settimanale: le classi passano in riserva e ne escono, i richiamati tornano a casa quando la mobilitazione scende. */
export function weeklyReserve(w: World, sink: GameEvent[]) {
  const s = w.state;
  const army = new Map<Tag, number>(), back = new Map<Tag, number>();
  for (const u of s.units) {
    army.set(u.nation, (army.get(u.nation) ?? 0) + standing(u));
    if (u.base === undefined) continue;
    const want = quota(w, u);
    if (want >= u.maxStrength || u.inBattle) continue;
    // metà dei congedandi alla settimana: anche la smobilitazione è un orario ferroviario
    const over = Math.max(0, u.strength - want);
    const go = over <= 500 ? over : Math.ceil(over / 2);
    u.strength -= go;
    back.set(u.nation, (back.get(u.nation) ?? 0) + go);
    if (u.strength <= want) { u.maxStrength = want; if (want <= u.base) { u.maxStrength = u.base; delete u.base; } }
  }
  for (const n of Object.values(s.nations)) {
    if (!n.alive) continue;
    const v = serviceOf(n.tag);
    if (!v.reserve) { n.trained = 0; continue; }
    const inflow = ((army.get(n.tag) ?? 0) / v.colours / 52) * RESERVE_POLICY[n.policies.reserve ?? 'normal'].train;
    // chi è richiamato non invecchia fuori dal conto: esce dalla riserva una classe su `reserve` di quelli rimasti a casa
    n.trained = Math.round(((n.trained ?? 0) * (1 - 1 / (v.reserve * 52)) + inflow + (back.get(n.tag) ?? 0)) * 100) / 100;
    if (back.has(n.tag) && n.tag === s.player && !s.units.some((u) => u.nation === n.tag && u.base !== undefined))
      emit(w, { type: 'mobilization', nations: [n.tag], text: `${The(w, n.tag)} ${verb(w, n.tag, 'ha', 'hanno')} finito di smobilitare: i riservisti sono a casa.` }, sink);
  }
}
