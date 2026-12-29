// Blocco, corsa e scorte (blocco D1, passo 3): la guerra per mare tocca commercio, entrate e umore del paese.
//
//  - Blocco: quota dei porti (pesati per livello) che danno solo su mari chiusi dal nemico (`seaBlocks`). Toglie dogane e
//    traffico costiero, stanca e sospende i contratti che viaggiano per mare.
//  - Corsa: le squadre «in corsa» colpiscono i mercantili nei mari dei porti nemici; scorte e padronanza del mare le frenano.
//    Una parte del bottino va a chi corre.
// I conti si fanno a fine settimana (`state.seaTrade`) e pesano sul bilancio successivo, in una voce a parte.
import { buildings } from './construction';
import { navyOf, squadronPower } from './navy';
import { seaIn, seaNeighbors, seasOf } from './seas';
import type { GameEvent, Tag } from './types';
import { atWar, emit, enemiesOf, nationName, sameSide, type World } from './world';

export interface SeaTrade {
  /** quota dei porti chiusi, 0..1 */
  blockade: number;
  /** danno della corsa nemica, 0..1 */
  raid: number;
  /** milioni a settimana presi dai nostri corsari */
  prizes: number;
}

/** Entrate perdute a blocco totale: un quinto (dogane e cabotaggio; il commercio per terra continua). */
export const BLOCKADE_COST = 0.2;
/** Entrate perdute quando la corsa nemica è al massimo. */
export const RAID_COST = 0.08;
/** Bottino: quota del danno che torna a chi corre. */
const PRIZE = 0.35;
/** Oltre questa quota di porti chiusi i contratti per mare si fermano. */
export const SUSPEND_AT = 0.6;
/** Stanchezza a settimana e stabilità tolte da un blocco totale. */
export const BLOCKADE_WEARINESS = 0.3, BLOCKADE_STABILITY = 8;
/** Forza di corsari che da sola porta la corsa a metà del massimo. */
const RAIDERS_HALF = 12;

export const seaTradeOf = (w: World, tag: Tag): SeaTrade | undefined => w.state.seaTrade?.[tag];

/** Peso dei porti di una nazione per mare (un porto su due mari pesa per intero in tutti e due) e in totale. */
function harbours(w: World, tag: Tag): { ports: { seas: string[]; weight: number }[]; total: number } {
  const b = buildings(w), s = w.state;
  const ports: { seas: string[]; weight: number }[] = [];
  let total = 0;
  for (let p = 0; p < b.length; p++) {
    const l = b[p]?.porto ?? 0;
    if (l < 1 || s.owner[p] !== tag || s.controller[p] !== tag) continue;
    const seas = seasOf(w, p);
    if (seas.length) { ports.push({ seas, weight: l }); total += l; }
  }
  return { ports, total };
}

/** Quota dei traffici di una nazione che passa in ogni mare: quelli dei suoi porti per intero, i vicini per metà. */
export function exposure(w: World, tag: Tag): Map<string, number> {
  const { ports, total } = harbours(w, tag), out = new Map<string, number>();
  for (const p of ports) {
    const seen = new Map<string, number>();
    for (const x of p.seas) seen.set(x, 1);
    for (const x of p.seas) for (const y of seaNeighbors(w, x)) if (!seen.has(y)) seen.set(y, 0.5);
    for (const [x, k] of seen) out.set(x, (out.get(x) ?? 0) + (k * p.weight) / total);
  }
  return out;
}

/** Forza che protegge i mercantili di una nazione in un mare: le scorte valgono doppio. */
function guard(w: World, tag: Tag, sea: string): number {
  let g = 0;
  for (const [t, v] of Object.entries(w.state.navies ?? {})) if (sameSide(w.state, tag, t)) for (const q of v.squadrons) if (q.sea === sea && !q.move) g += squadronPower(q) * (q.mission === 'scorta' ? 2 : q.mission === 'dominio' ? 0.5 : q.mission === 'riserva' ? 0.25 : 0);
  return g;
}

/** Rifà i conti di blocco e corsa per ogni belligerante che ha un nemico con una flotta. */
export function updateSeaTrade(w: World, sink?: GameEvent[]) {
  const s = w.state, before = s.seaTrade ?? {};
  const navies = new Set(Object.keys(s.navies ?? {}));
  const next: Record<Tag, SeaTrade> = {};
  const row = (t: Tag) => (next[t] ??= { blockade: 0, raid: 0, prizes: 0 });
  const fighting = [...new Set(s.wars.flatMap((x) => [...x.attackers, ...x.defenders]))].filter((t) => s.nations[t]?.alive && [...enemiesOf(s, t)].some((e) => navies.has(e))).sort();
  for (const t of fighting) {
    const shut = s.seaBlocks?.[t] ?? [];
    if (shut.length) {
      const { ports, total } = harbours(w, t);
      const closed = ports.reduce((a, p) => a + (p.seas.every((x) => shut.includes(x)) ? p.weight : 0), 0);
      if (closed) row(t).blockade = Math.round((closed / total) * 1000) / 1000;
    }
    // la corsa: ogni mare conta per i traffici che vi passano
    const raiders = [...enemiesOf(s, t)].sort().flatMap((e) => navyOf(w, e).squadrons.filter((q) => q.mission === 'corsa' && !q.move && q.ships.length).map((q) => ({ e, sea: q.sea, p: squadronPower(q) })));
    if (!raiders.length) continue;
    const lanes = exposure(w, t);
    let hit = 0;
    const share = new Map<Tag, number>();
    for (const sea of new Set(raiders.map((r) => r.sea))) {
      const here = raiders.filter((r) => r.sea === sea), force = here.reduce((a, r) => a + r.p, 0), lane = lanes.get(sea) ?? 0;
      if (!lane || !force) continue;
      const free = force / (force + guard(w, t, sea)); // senza scorte tutto, con forze pari la metà
      const d = lane * (force / (force + RAIDERS_HALF)) * free;
      hit += d;
      for (const r of here) share.set(r.e, (share.get(r.e) ?? 0) + (d * r.p) / force);
    }
    if (hit <= 0) continue;
    const raid = Math.min(1, hit);
    row(t).raid = Math.round(raid * 1000) / 1000;
    const loss = (s.nations[t].lastBudget?.income ?? 0) * RAID_COST * raid;
    for (const [e, d] of share) row(e).prizes = Math.round((row(e).prizes + loss * PRIZE * (d / hit)) * 100) / 100;
  }
  for (const t of Object.keys(next)) if (!next[t].blockade && !next[t].raid && !next[t].prizes) delete next[t];
  if (Object.keys(next).length) s.seaTrade = next; else delete s.seaTrade;
  report(w, before[s.player], next[s.player], sink);
  suspend(w, sink);
}

/** Gli avvisi al giocatore: solo quando la situazione cambia davvero. */
function report(w: World, a: SeaTrade | undefined, b: SeaTrade | undefined, sink?: GameEvent[]) {
  const me = w.state.player, step = (x: number) => (x <= 0 ? 0 : x < 0.3 ? 1 : x < SUSPEND_AT ? 2 : 3);
  const now = step(b?.blockade ?? 0), was = step(a?.blockade ?? 0);
  if (now > was) emit(w, { type: 'blockade', nations: [me], text: `Blocco navale: il nemico chiude il ${Math.round(b!.blockade * 100)}% dei nostri porti${now === 3 ? ' e ferma i contratti per mare' : ''}. Le entrate calano.` }, sink);
  else if (!now && was) emit(w, { type: 'blockade', nations: [me], text: 'Il blocco dei nostri porti è finito.' }, sink);
  if ((b?.raid ?? 0) >= 0.1 && (a?.raid ?? 0) < 0.1) {
    const at = [...enemiesOf(w.state, me)].flatMap((e) => navyOf(w, e).squadrons.filter((q) => q.mission === 'corsa' && !q.move).map((q) => q.sea));
    emit(w, { type: 'raiders', nations: [me], text: `Corsari nemici contro i nostri mercantili ${[...new Set(at)].slice(0, 3).map(seaIn).join(', ')}: servono scorte.` }, sink);
  }
}

/** Due nazioni che confinano per terra commerciano anche sotto blocco. */
function landLink(w: World, a: Tag, b: Tag): boolean {
  const o = w.state.owner;
  for (let p = 0; p < o.length; p++) if (o[p] === a && w.map.adj[p].some((e) => !e.strait && o[e.to] === b)) return true;
  return false;
}
/** Il blocco impedisce ogni scambio fra due nazioni? */
export function tradeCut(w: World, a: Tag, b: Tag): boolean {
  const t = w.state.seaTrade;
  if (!t || Math.max(t[a]?.blockade ?? 0, t[b]?.blockade ?? 0) < SUSPEND_AT) return false;
  return !landLink(w, a, b);
}

/** Ferma i contratti che il blocco taglia e fa ripartire gli altri. */
function suspend(w: World, sink?: GameEvent[]) {
  const s = w.state;
  for (const c of s.trades ?? []) {
    const cut = !atWar(s, c.seller, c.buyer) && tradeCut(w, c.seller, c.buyer);
    if (cut === !!c.suspended) continue;
    if (cut) c.suspended = true; else delete c.suspended;
    const mine = c.seller === s.player || c.buyer === s.player;
    if (mine) emit(w, { type: 'trade', nations: [c.seller, c.buyer], text: `Il commercio con ${nationName(w, c.seller === s.player ? c.buyer : c.seller)} ${cut ? 'è fermo: il blocco navale chiude la rotta' : 'riprende: la rotta è di nuovo aperta'}.` }, sink);
  }
}

/** Voce di bilancio settimanale (non compresa nelle entrate): bottino meno danni di blocco e corsa. */
export function seaTradeIncome(w: World, tag: Tag, income: number): number {
  const t = seaTradeOf(w, tag);
  return t ? t.prizes - income * (BLOCKADE_COST * t.blockade + RAID_COST * t.raid) : 0;
}
