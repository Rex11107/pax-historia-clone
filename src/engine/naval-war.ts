// La guerra per mare (blocco D1, passo 2): chi domina un mare, che cosa chiude al nemico, le battaglie fra squadre e le
// mosse degli ammiragli dell'IA.
//
//  - In guerra un mare è nostro, conteso o nemico secondo le forze in missione dei due lati (`seaStatus`). Un mare nemico è
//    chiuso (`state.seaBlocks`, rifatto ogni settimana): niente imbarchi, sbarchi, rifornimenti né stretti, e le rotte lo evitano.
//  - Chi è già in viaggio in un mare conteso o nemico perde uomini.
//  - Due squadre nemiche nello stesso mare possono incontrarsi. Il danno toglie navi pronte (`Ship.ready`); una divisione
//    ridotta sotto un quarto è perduta. Chi ha la peggio si ritira nella base più vicina.
// Contro chi non ha una flotta non cambia nulla: le campagne coloniali restano come prima.
import { exposure, updateSeaTrade } from './sea-trade';
import type { Mission } from '../scenario/navy1881';
import { bases, fleetPower, inRange, isCoastal, MISSIONS, moveShips, navyOf, orderRefusal, orderSquadron, seaPowers, shipName, shipPower, squadronPower, voyage, type Ship, type Squadron } from './navy';
import { seaIndex, seaIn, seaName, seaNeighbors, SEAS, seasOf } from './seas';
import type { GameEvent, Tag, Unit } from './types';
import { atWar, clamp, emit, enemiesOf, rand, sameSide, warsOf, type World } from './world';

/** Un lato domina un mare quando ha una volta e mezza la forza dell'altro. */
export const DOMINANCE = 1.5;
/** Sotto questa forza non si chiude un mare: qualche cannoniera non fa un blocco. */
const MIN_POWER = 4;

export type SeaStatus = 'libero' | 'nostro' | 'conteso' | 'nemico';

function balance(w: World, tag: Tag, powers: { tag: Tag; power: number }[]): { ours: number; foes: number } {
  let ours = 0, foes = 0;
  for (const x of powers) if (atWar(w.state, tag, x.tag)) foes += x.power; else if (sameSide(w.state, tag, x.tag)) ours += x.power;
  return { ours, foes };
}
const judge = ({ ours, foes }: { ours: number; foes: number }): SeaStatus =>
  foes < MIN_POWER ? 'libero' : ours >= foes * DOMINANCE ? 'nostro' : foes >= ours * DOMINANCE ? 'nemico' : 'conteso';

/** Com'è un mare per una nazione: «libero» in pace, o se il nemico non vi ha forze. */
export function seaStatus(w: World, tag: Tag, sea: string): SeaStatus {
  return warsOf(w.state, tag).length ? judge(balance(w, tag, seaPowers(w, sea))) : 'libero';
}

/** Rifà l'elenco dei mari chiusi a ogni belligerante. */
export function updateBlocks(w: World, sink?: GameEvent[]) {
  const s = w.state, before = s.seaBlocks?.[s.player] ?? [];
  const next: Record<Tag, string[]> = {};
  const navies = new Set(Object.keys(s.navies ?? {}));
  const fighting = [...new Set(s.wars.flatMap((x) => [...x.attackers, ...x.defenders]))].filter((t) => [...enemiesOf(s, t)].some((e) => navies.has(e))).sort();
  if (fighting.length) {
    const powers = SEAS.map((x) => ({ id: x.id, p: seaPowers(w, x.id) })).filter((x) => x.p.length);
    for (const t of fighting) { const l = powers.filter((x) => judge(balance(w, t, x.p)) === 'nemico').map((x) => x.id); if (l.length) next[t] = l; }
  }
  if (Object.keys(next).length) s.seaBlocks = next; else delete s.seaBlocks;
  const now = next[s.player] ?? [];
  const lost = now.filter((x) => !before.includes(x)), free = before.filter((x) => !now.includes(x));
  if (lost.length) emit(w, { type: 'sea_control', nations: [s.player], text: `Il nemico domina ${lost.map(seaName).join(', ')}: le nostre truppe e i rifornimenti non passano più di lì.` }, sink);
  if (free.length) emit(w, { type: 'sea_control', nations: [s.player], text: `Di nuovo aperti alle nostre navi: ${free.map(seaName).join(', ')}.` }, sink);
}

/** Uno stretto (Dover, Messina, Sund) è chiuso a chi ha perduto tutti i mari che lo bagnano. */
export function straitClosed(w: World, tag: Tag, a: number, b: number): boolean {
  const l = w.state.seaBlocks?.[tag];
  if (!l) return false;
  const sb = seasOf(w, b), both = seasOf(w, a).filter((x) => sb.includes(x));
  const seas = both.length ? both : [...seasOf(w, a), ...sb];
  return seas.length > 0 && seas.every((x) => l.includes(x));
}

/** Mari attraversati da una rotta (zone), nell'ordine e senza ripetizioni consecutive. */
export function seasAlong(w: World, zones: number[]): string[] {
  const ix = seaIndex(w), out: string[] = [];
  if (ix) for (const z of zones) { const id = SEAS[ix.ofZone[z]]?.id; if (id && out[out.length - 1] !== id) out.push(id); }
  return out;
}

/** Trasporti intercettati: chi naviga in un mare conteso perde il 4% a settimana, in un mare nemico il 20%. */
export const CONTESTED_LOSS = 0.04, ENEMY_LOSS = 0.2;
function intercept(w: World, sink: GameEvent[]) {
  const s = w.state;
  for (const u of s.units) {
    const m = u.move, seas = m?.sea?.seas;
    if (!m || !seas?.length || m.sea!.from !== u.location || m.path[0] !== m.sea!.to || !(m.progress > 0) || !warsOf(s, u.nation).length) continue;
    const here = seas[Math.min(seas.length - 1, Math.floor((m.progress / Math.max(0.1, m.legDays)) * seas.length))];
    const st = seaStatus(w, u.nation, here);
    if (st !== 'conteso' && st !== 'nemico') continue;
    const loss = Math.round(u.strength * (st === 'nemico' ? ENEMY_LOSS : CONTESTED_LOSS) * (0.5 + rand(s.seed, 'trasporti', u.id, s.turn)));
    if (loss <= 0) continue;
    u.strength -= loss;
    u.morale = clamp(u.morale - 0.05, 0, 1);
    s.nations[u.nation].turnLosses += loss;
    const war = warsOf(s, u.nation).find((x) => [...x.attackers, ...x.defenders].some((t) => atWar(s, u.nation, t) && navyOf(w, t).squadrons.length));
    if (war) war.casualties[u.nation] = (war.casualties[u.nation] ?? 0) + loss;
    emit(w, { type: 'interception', nations: [u.nation], text: `Navi nemiche attaccano i trasporti di ${u.name} ${seaIn(here)}: ${loss.toLocaleString('it-IT')} uomini perduti.` }, u.nation === s.player ? sink : undefined);
  }
}

// --- battaglie ---

const CONTACT: Record<Mission, number> = { dominio: 0.35, riserva: 0.25, scorta: 0.2, corsa: 0.08, porto: 0 };
/** Parte della forza che uno scontro alla pari mette fuori combattimento (Lissa, lo Yalu: un pomeriggio, non un annientamento). */
const DAMAGE = 0.3;
const WRECK = 0.25;

interface Force { tag: Tag; q: Squadron }
/** Forza di uno schieramento: le siluranti valgono la metà in più contro le corazzate, nei mari dove hanno una base. */
function power(l: Force[], foes: Force[], home: (t: Tag) => boolean): number {
  const heavy = foes.some((f) => f.q.ships.some((x) => x.cls === 'corazzata'));
  let t = 0;
  for (const f of l) for (const x of f.q.ships) t += shipPower(x) * (heavy && home(f.tag) && (x.cls === 'torpediniera' || x.mods.includes('torpediniere')) ? 1.5 : 1);
  return t;
}

/** Toglie navi pronte a un lato; restituisce le divisioni perdute. */
function hurt(w: World, side: Force[], share: number, sea: string): { tag: Tag; ship: Ship }[] {
  const lost: { tag: Tag; ship: Ship }[] = [];
  for (const f of side) {
    for (const x of f.q.ships) x.ready = Math.round(Math.max(0, x.ready - share * (0.4 + 1.2 * rand(w.state.seed, 'colpi', x.id, f.tag, sea, w.state.turn))) * 1000) / 1000;
    for (const x of f.q.ships) if (x.ready < WRECK) lost.push({ tag: f.tag, ship: x });
    f.q.ships = f.q.ships.filter((x) => x.ready >= WRECK);
  }
  return lost;
}

/** Rientro nella base più vicina non chiusa dal nemico (se c'è). */
export function withdraw(w: World, tag: Tag, q: Squadron) {
  const base = bases(w, tag);
  if (base.has(q.sea)) { q.mission = 'porto'; delete q.move; return; }
  const best = [...base].map((id) => ({ id, d: voyage(w, tag, q, id) })).filter((x) => isFinite(x.d)).sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1))[0];
  if (best) { q.mission = 'porto'; q.move = { to: best.id, days: best.d }; } else q.mission = 'corsa';
}

function navalBattles(w: World, sink: GameEvent[]) {
  const s = w.state;
  const fought = new Set<Squadron>();
  const tags = Object.keys(s.navies ?? {}).filter((t) => warsOf(s, t).length).sort();
  if (tags.length < 2) return;
  const out: Force[] = tags.flatMap((tag) => navyOf(w, tag).squadrons.filter((q) => q.mission !== 'porto' && !q.move && q.ships.length).map((q) => ({ tag, q })));
  const baseOf = new Map<Tag, Set<string>>();
  const home = (sea: string) => (t: Tag) => { let b = baseOf.get(t); if (!b) baseOf.set(t, (b = bases(w, t))); return b.has(sea); };
  for (const sea of SEAS) {
    const here = out.filter((f) => f.q.sea === sea.id && !fought.has(f.q));
    const lead = here.find((f) => here.some((g) => atWar(s, f.tag, g.tag)));
    if (!lead) continue;
    // le squadre riunite accorrono dai mari vicini
    const near = seaNeighbors(w, sea.id);
    const field = [...here, ...out.filter((f) => f.q.mission === 'riserva' && near.includes(f.q.sea) && !fought.has(f.q))];
    const B = field.filter((f) => atWar(s, lead.tag, f.tag));
    // chi combatte dalla parte di `lead` e non è in guerra con nessuno dei suoi
    const A = field.filter((f) => !B.includes(f) && sameSide(s, lead.tag, f.tag) && B.some((g) => atWar(s, f.tag, g.tag)));
    const pa = power(A, B, home(sea.id)), pb = power(B, A, home(sea.id));
    if (pa <= 0 || pb <= 0) continue;
    const seek = (l: Force[]) => Math.max(...l.filter((f) => f.q.sea === sea.id).map((f) => CONTACT[f.q.mission]));
    // il più debole evita lo scontro; un corsaro sfugge quasi sempre
    const odds = Math.min(seek(A), seek(B)) + 0.5 * Math.abs(seek(A) - seek(B)) * (Math.min(seek(A), seek(B)) > 0.1 ? 1 : 0);
    const uneven = Math.min(pa, pb) / Math.max(pa, pb);
    if (rand(s.seed, 'scontro', sea.id, s.turn) >= odds * (0.4 + 0.6 * uneven)) continue;
    for (const f of [...A, ...B]) fought.add(f.q);
    const luck = 0.8 + 0.4 * rand(s.seed, 'vento', sea.id, s.turn);
    // legge di Lanchester addolcita: chi ha il doppio della forza infligge il doppio e riceve la metà
    const hitA = clamp(DAMAGE * (pb / pa) * luck, 0.03, 0.65), hitB = clamp((DAMAGE * (pa / pb)) / luck, 0.03, 0.65);
    const lostA = hurt(w, A, hitA, sea.id), lostB = hurt(w, B, hitB, sea.id);
    const wonA = hitA < hitB, losers = wonA ? B : A, winners = wonA ? A : B;
    for (const f of losers) if (f.q.ships.length) withdraw(w, f.tag, f.q);
    for (const [side, hit] of [[A, hitA], [B, hitB]] as [Force[], number][]) for (const t of new Set(side.map((f) => f.tag))) s.nations[t].warExhaustion = clamp(s.nations[t].warExhaustion + hit * 6, 0, 100);
    const sunk = [...lostA, ...lostB];
    const names = (l: Force[]) => l.map((f) => f.q.name).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3).join(', ');
    const toll = (l: { tag: Tag; ship: Ship }[]) => {
      if (!l.length) return 'nessuna nave';
      const by = new Map<string, number>();
      for (const x of l) { const [n, ...rest] = shipName(x.ship).split(' '); by.set(rest.join(' '), (by.get(rest.join(' ')) ?? 0) + Number(n)); }
      return [...by].map(([k, n]) => `${n} ${k}`).join(', ');
    };
    const nations = [...new Set([...winners, ...losers].map((f) => f.tag))];
    emit(w, { type: 'naval_battle', nations, text: `Battaglia navale ${seaIn(sea.id)}: ${names(winners)} ha la meglio su ${names(losers)}${losers.some((f) => f.q.ships.length) ? ', che si ritira' : ''}; il vincitore perde ${toll(wonA ? lostA : lostB)}, il vinto ${toll(wonA ? lostB : lostA)}.` }, nations.includes(s.player) || sunk.length ? sink : undefined);
  }
  // squadre senza più navi, e lavori su navi perdute (i cantieri li tolgono da soli)
  for (const t of tags) { const v = s.navies![t]; v.squadrons = v.squadrons.filter((q) => q.ships.length); }
}

// --- gli ammiragli dell'IA ---

const usable = (q: Squadron) => q.ships.reduce((a, x) => a + x.ready, 0) / Math.max(1, q.ships.length);

/**
 * In guerra una nazione non giocante tiene i mari dove passano le sue truppe e la costa nemica, se può farlo con una forza
 * superiore; altrimenti copre casa sua, e se il nemico è troppo forte resta in porto. A pace fatta ognuno torna alla sua stazione.
 */
function admirals(w: World) {
  const s = w.state;
  for (const tag of Object.keys(s.navies ?? {}).sort()) {
    if (tag === s.player) continue;
    const v = s.navies![tag], refit = new Set(v.yard.map((j) => j.refit?.ship).filter(Boolean));
    const foes = [...enemiesOf(s, tag)].filter((t) => navyOf(w, t).squadrons.length);
    const go = (q: Squadron, sea: string, m: Mission, base: Set<string>) => {
      if (q.sea === sea && q.mission === m && !q.move) return;
      if (orderRefusal(w, tag, q.id, sea, m, base)) return;
      q.station ??= { sea: q.sea, mission: q.mission };
      orderSquadron(w, tag, q.id, sea, m);
    };
    if (!foes.length) {
      if (v.squadrons.some((q) => q.station)) { const base = bases(w, tag); for (const q of v.squadrons) if (q.station && !q.move) { const t = q.station; if (q.sea === t.sea && q.mission === t.mission) { delete q.station; continue; } if (!orderRefusal(w, tag, q.id, t.sea, t.mission, base)) orderSquadron(w, tag, q.id, t.sea, t.mission); else if (q.sea === t.sea) delete q.station; } }
      continue;
    }
    const base = bases(w, tag);
    const total = fleetPower(w, tag), enemy = foes.reduce((a, t) => a + fleetPower(w, t), 0);
    // la flotta più debole non va a cercare il nemico a casa sua
    const bold = total >= enemy * 0.9;
    // chi non può battersi stacca gli incrociatori dalla squadra e ne fa una divisione di corsari (la «guerre de course»)
    const raider = (q: Squadron) => q.ships.every((x) => x.cls === 'incrociatore' || x.cls === 'cannoniera');
    if (!bold && !v.squadrons.some(raider)) {
      const from = v.squadrons.find((q) => !q.move && q.ships.filter((x) => x.cls === 'incrociatore' && !refit.has(x.id)).length >= 1 && q.ships.length >= 3);
      if (from) moveShips(w, tag, from.ships.filter((x) => x.cls === 'incrociatore' && !refit.has(x.id)).map((x) => x.id), null, 'Divisione incrociatori');
    }
    const free = v.squadrons.filter((q) => !q.move && !q.ships.some((x) => refit.has(x.id)));
    // malconce o senza carbone: in porto
    for (const q of free) if (usable(q) < 0.55 || (!base.has(q.sea) && !inRange(w, tag, q.sea, base) && usable(q) < 0.8)) { q.station ??= { sea: q.sea, mission: q.mission }; withdraw(w, tag, q); }
    const ready = free.filter((q) => usable(q) >= 0.7).sort((a, b) => squadronPower(b) - squadronPower(a) || (a.id < b.id ? -1 : 1));
    // mari che contano: quelli dove passano truppe nostre, le coste nemiche, i mari di casa
    const value = new Map<string, number>();
    const add = (id: string, x: number) => value.set(id, (value.get(id) ?? 0) + x);
    for (const u of s.units) if (u.nation === tag && u.move?.sea?.seas) for (const x of new Set(u.move.sea.seas)) add(x, 2);
    for (const t of foes) { const cap = s.nations[t].capital; for (const x of seasOf(w, cap)) add(x, 3); for (const q of navyOf(w, t).squadrons) add(q.sea, 1); }
    for (const x of seasOf(w, s.nations[tag].capital)) add(x, 2);
    for (const x of base) if (!value.has(x)) add(x, 0.5);
    const left = new Set(ready);
    const lanes = new Map<string, number>();
    if (!bold) for (const t of foes) for (const [x, k] of exposure(w, t)) lanes.set(x, (lanes.get(x) ?? 0) + k);
    // mari dove i corsari nemici colpiscono i nostri traffici: lì chi domina già passa alla scorta
    const hunted = new Set(foes.flatMap((t) => navyOf(w, t).squadrons.filter((x) => x.mission === 'corsa').map((x) => x.sea)));
    for (const q of ready) {
      left.delete(q);
      const mine = squadronPower(q), coastal = q.ships.some(isCoastal);
      // la flotta più debole manda gli incrociatori contro i mercantili, dove passano più traffici e meno squadre nemiche
      if (!bold && raider(q) && mine >= 3) {
        let prey: { sea: string; sc: number } | null = null;
        for (const [sea, lane] of lanes) {
          const days = sea === q.sea ? 0 : voyage(w, tag, q, sea);
          if (!isFinite(days) || days > 45) continue;
          const sc = (lane / (1 + balance(w, tag, seaPowers(w, sea)).foes / 20) / (1 + days / 30)) * (days || q.mission !== 'corsa' ? 1 : 1.6);
          if (!prey || sc > prey.sc) prey = { sea, sc };
        }
        if (prey) { go(q, prey.sea, 'corsa', base); if (q.mission === 'corsa') continue; }
      }
      let best: { sea: string; m: Mission; sc: number } | null = null;
      for (const [sea, val] of value) {
        if (coastal && !base.has(sea)) continue;
        if (!bold && !base.has(sea)) continue;
        const days = sea === q.sea ? 0 : voyage(w, tag, q, sea);
        if (!isFinite(days) || days > 30) continue;
        const b = balance(w, tag, seaPowers(w, sea));
        // la forza che questa squadra già conta lì va tolta, poi la si aggiunge intera
        const near = new Set(seaNeighbors(w, sea));
        const counted = q.sea === sea ? MISSIONS[q.mission].here : near.has(q.sea) ? MISSIONS[q.mission].near : 0;
        const coming = v.squadrons.reduce((a, x) => a + (x !== q && x.move?.to === sea && x.mission !== 'porto' ? squadronPower(x) : 0), 0);
        const others = Math.max(0, b.ours - counted * mine) + coming;
        // le squadre ancora libere e vicine partono insieme: da sola nessuna basterebbe
        let sum = others + mine;
        for (const x of left) if ((!x.ships.some(isCoastal) || base.has(sea)) && voyage(w, tag, x, sea) <= 14) sum += squadronPower(x) * (1 - (x.sea === sea ? MISSIONS[x.mission].here : near.has(x.sea) ? MISSIONS[x.mission].near : 0));
        if (sum < b.foes * 1.2) continue;
        // non serve chi arriva dove i nostri dominano già
        const need = others >= b.foes * DOMINANCE && others > 0 ? 0.25 : 1;
        const sc = ((val * need) / (1 + days / 12)) * (days ? 1 : 1.6); // chi c'è già ci resta: niente andirivieni
        if (!best || sc > best.sc) best = { sea, m: hunted.has(sea) && others >= b.foes * DOMINANCE ? 'scorta' : 'dominio', sc };
      }
      if (best) { go(q, best.sea, best.m, base); if (q.mission === best.m || q.move) continue; }
      // nessun mare tenibile: si resta al riparo
      const b = balance(w, tag, seaPowers(w, q.sea));
      if (b.foes > b.ours * DOMINANCE && q.mission !== 'porto') { q.station ??= { sea: q.sea, mission: q.mission }; withdraw(w, tag, q); }
    }
  }
}

/** Fase settimanale «guerra navale», dopo la marina: scontri, trasporti intercettati, mosse dell'IA, mari chiusi. */
export function weeklyNavalWar(w: World, sink: GameEvent[]) {
  const s = w.state;
  if (!s.wars.length && !s.seaBlocks && !s.seaTrade && !Object.values(s.navies ?? {}).some((v) => v.squadrons.some((q) => q.station))) return;
  navalBattles(w, sink);
  intercept(w, sink);
  admirals(w);
  updateBlocks(w, sink);
  updateSeaTrade(w, sink);
}

/** Mari della rotta di un'unità dove il nemico può colpire, per avvertire prima dell'imbarco. */
export const riskySeas = (w: World, u: Unit, seas: string[] | undefined) => [...new Set(seas ?? [])].filter((x) => { const st = seaStatus(w, u.nation, x); return st === 'conteso' || st === 'nemico'; });
