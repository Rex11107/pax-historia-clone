// Crisi fra Stati (blocco D2): ultimatum, risposta, mediazione, guerra. Fra il 1871 e il 1914 nessuna grande potenza europea ne
// combatté un'altra: quasi tutte le crisi finirono con chi cedeva o con una conferenza, ed è l'esito più probabile anche qui.
// Tre strade portano a una crisi: l'agenda dell'epoca (scenario/diplomacy1881.ts), l'ostilità fra due governi (partita plausibile e
// libera) e l'ultimatum del giocatore. Deterministico: solo `rand` col seme.

import { chancery, worldMode } from './chancery';
import { claimOf } from './claims';
import { applyProposal, declareWar } from './diplomacy';
import { transfer } from './ledger';
import { navalOf } from './navy';
import { subjectOf, warBlock } from './vassals';
import type { GameEvent, Tag } from './types';
import { al, allied, atWar, changeOpinion, clamp, di, emit, opinion, rand, the, The, treatyBetween, verb, warsOf, type World } from './world';
import { CRISES, type CrisisEnd } from '../scenario/diplomacy1881';
import { dayOf } from '../scenario/politics1881';
import { placeName } from '../scenario/nomiProvince';

export type Demand = { type: 'scuse' } | { type: 'indennita'; amount: number } | { type: 'provincia'; province: number };
export type CrisisChoice = 'cedere' | 'resistere' | 'mediazione' | 'guerra' | 'ritirarsi';

export interface Crisis {
  id: string;
  /** voce dell'agenda storica */
  seed?: string;
  /** chi lancia l'ultimatum e chi lo riceve */
  a: Tag;
  b: Tag;
  title: string;
  text: string;
  demand: Demand;
  day: number;
  /** giorno in cui la crisi si scioglie */
  deadline: number;
  /** `ultimatum`: tocca a chi l'ha ricevuto; `rifiuto`: ha detto di no, tocca a chi l'ha lanciato (solo se è il giocatore) */
  stage: 'ultimatum' | 'rifiuto';
  backA: Tag[];
  backB: Tag[];
  /** potenza che offre la conferenza */
  mediator?: Tag;
  /** scelta del giocatore, se è parte in causa */
  choice?: CrisisChoice;
}

/** Tre settimane per rispondere a un ultimatum, due per decidere dopo un rifiuto. */
export const ULTIMATUM_DAYS = 21, REFUSAL_DAYS = 14;
/** Una crisi per nazione ogni sei mesi, e fra gli stessi due Stati ogni tre anni. */
const OWN_GAP = 182, PAIR_GAP = 3 * 365;

const pair = (a: Tag, b: Tag) => `crisi:${a < b ? `${a}-${b}` : `${b}-${a}`}`;
const alive = (w: World, t: Tag) => !!w.state.nations[t]?.alive;
export const crisisOf = (w: World, tag: Tag): Crisis | undefined => chancery(w).crises.find((x) => x.a === tag || x.b === tag);

/** Peso militare che un governo mette sul tavolo: esercito per qualità, più la flotta. Fra Stati che non confinano l'esercito conta poco. */
export function crisisWeight(w: World, tag: Tag, against: Tag): number {
  const s = w.state;
  let men = 0;
  for (const u of s.units) if (u.nation === tag) men += u.strength;
  const near = w.map.provinces.some((p) => s.owner[p.id] === tag && w.map.adj[p.id].some((e) => !e.route && s.owner[e.to] === against));
  const q = 0.5 + (w.profiles[tag]?.militaryQuality ?? 40) / 100;
  return (men / 1000) * q * (near ? 1 : 0.3) + navalOf(w, tag) * (near ? 1.5 : 4) + 1;
}
/** Rapporto di forza fra chi sfida e chi è sfidato; chi appoggia vale la metà. */
export function crisisRatio(w: World, x: Pick<Crisis, 'a' | 'b' | 'backA' | 'backB'>): number {
  const side = (t: Tag, foe: Tag, back: Tag[]) => crisisWeight(w, t, foe) + back.filter((y) => alive(w, y)).reduce((v, y) => v + 0.5 * crisisWeight(w, y, foe), 0);
  return side(x.a, x.b, x.backA) / side(x.b, x.a, x.backB);
}

export function demandText(w: World, x: Pick<Crisis, 'demand' | 'b'>): string {
  const d = x.demand;
  return d.type === 'provincia' ? `la cessione di ${placeName(w.map.provinces[d.province])}` : d.type === 'indennita' ? `un'indennità di ${d.amount} milioni` : 'soddisfazione pubblica e scuse';
}

/** Chi sta con chi: gli alleati e le potenze che stimano molto l'uno e poco l'altro. Mai il giocatore da solo. */
function backers(w: World, t: Tag, foe: Tag): Tag[] {
  const s = w.state;
  return Object.keys(s.nations).filter((x) => x !== t && x !== foe && x !== s.player && alive(w, x) && w.profiles[x]?.major && !allied(s, x, foe)
    && (!!treatyBetween(s, x, t, 'alliance') || (opinion(s, x, t) >= 40 && opinion(s, x, foe) <= -10))).sort();
}

function open(w: World, a: Tag, b: Tag, title: string, text: string, demand: Demand, sink: GameEvent[], seed?: string): Crisis {
  const s = w.state, c = chancery(w);
  const x: Crisis = { id: `k${++c.n}`, ...(seed ? { seed } : {}), a, b, title, text, demand, day: s.day, deadline: s.day + ULTIMATUM_DAYS, stage: 'ultimatum', backA: backers(w, a, b), backB: backers(w, b, a) };
  c.crises.push(x);
  c.last[pair(a, b)] = s.day; c.last[`sfida:${a}`] = s.day;
  changeOpinion(s, b, a, -10);
  s.situations.push({ id: x.id, title, summary: `${text} ${The(w, a)} ${verb(w, a, 'chiede', 'chiedono')} ${al(w, b)} ${demandText(w, x)}.`, startDay: s.day, nations: [a, b] });
  emit(w, { type: 'crisis', nations: [a, b], text: `${title}. ${text} ${The(w, a)} ${verb(w, a, 'dà', 'danno')} ${al(w, b)} tre settimane.${b === s.player ? ' La risposta spetta a noi, in Diplomazia.' : ''}` }, sink);
  return x;
}

function close(w: World, x: Crisis) {
  const c = chancery(w);
  c.crises = c.crises.filter((y) => y !== x);
  w.state.situations = w.state.situations.filter((y) => y.id !== x.id);
}
const nudge = (w: World, t: Tag, v: number) => { const n = w.state.nations[t]; if (n?.alive) n.stability = clamp(n.stability + v, 0, 100); };

/** Chiude una crisi con l'esito dato e ne applica gli effetti. */
function settle(w: World, x: Crisis, end: CrisisEnd, sink: GameEvent[]) {
  const s = w.state, { a, b } = x;
  close(w, x);
  const say = (text: string) => emit(w, { type: 'crisis', nations: [a, b, ...(x.mediator ? [x.mediator] : [])], text: `${x.title}: ${text}` }, sink);
  if (end === 'cede') {
    const d = x.demand;
    if (d.type === 'provincia' && s.owner[d.province] === b && s.controller[d.province] === b) applyProposal(w, a, b, { type: 'cede_provinces', giver: b, provinces: [d.province] }, sink);
    if (d.type === 'indennita') { const paid = Math.min(d.amount, Math.max(0, s.nations[b].treasury)); if (paid > 0) transfer(w, b, a, 'indennita', paid); }
    nudge(w, b, -4); nudge(w, a, 2);
    changeOpinion(s, b, a, -15);
    for (const t of x.backB) changeOpinion(s, b, t, -8); // chi doveva sostenerlo non si è mosso
    say(`${the(w, b)} ${verb(w, b, 'cede', 'cedono')} ${al(w, a)}: ${demandText(w, x)}.`);
  } else if (end === 'ritira') {
    nudge(w, a, -4); nudge(w, b, 2);
    changeOpinion(s, b, a, -8);
    say(`${the(w, a)} ${verb(w, a, 'lascia', 'lasciano')} cadere l'ultimatum davanti alla fermezza ${di(w, b)}.`);
  } else if (end === 'conferenza') {
    nudge(w, a, -1); nudge(w, b, -1);
    changeOpinion(s, a, b, 5); changeOpinion(s, b, a, 5);
    if (x.mediator && alive(w, x.mediator)) { changeOpinion(s, a, x.mediator, 6); changeOpinion(s, b, x.mediator, 6); }
    say(x.mediator ? `la mediazione ${di(w, x.mediator)} riunisce le parti e la questione si chiude senza guerra.` : 'le parti si accordano davanti agli arbitri e la questione si chiude senza guerra.');
  } else {
    const seed = CRISES.find((y) => y.id === x.seed);
    const err = declareWar(w, a, b, x.title, sink, { local: !!seed });
    if (err) { say(`l'ultimatum scade senza effetto (${err}).`); return; }
    const war = s.wars.at(-1)!;
    for (const t of seed?.with ?? []) if (alive(w, t) && t !== s.player && !warsOf(s, t).length && !allied(s, t, b) && !warBlock(w, t, b) && !war.defenders.includes(t) && !war.attackers.includes(t) && subjectOf(w, t)?.overlord !== b) {
      war.attackers.push(t);
      emit(w, { type: 'war_joined', nations: [t, a, b], text: `${The(w, t)} ${verb(w, t, 'entra', 'entrano')} in guerra al fianco ${di(w, a)} contro ${the(w, b)}.` }, sink);
    }
  }
}

/** Una potenza terza che le due parti ascoltano; il giocatore solo se si è offerto. */
function findMediator(w: World, x: Crisis): Tag | undefined {
  const s = w.state;
  return Object.keys(s.nations).filter((t) => t !== x.a && t !== x.b && t !== s.player && alive(w, t) && w.profiles[t]?.major && !x.backA.includes(t) && !x.backB.includes(t) && !atWar(s, t, x.a) && !atWar(s, t, x.b))
    .map((t) => ({ t, v: Math.min(opinion(s, x.a, t), opinion(s, x.b, t)) })).filter((y) => y.v >= -25).sort((p, q) => q.v - p.v || (p.t < q.t ? -1 : 1))[0]?.t;
}

/** Fra due grandi potenze la guerra per un ultimatum è l'eccezione, e nella partita storica non accade. */
function warOdds(w: World, x: Crisis): number {
  if (warBlock(w, x.a, x.b)) return 0;
  const great = w.profiles[x.a]?.major && w.profiles[x.b]?.major;
  const mode = worldMode(w);
  return great ? (mode === 'storica' ? 0 : mode === 'plausibile' ? 0.08 : 0.3) : mode === 'storica' ? 0.4 : 0.6;
}

/** Con che probabilità chi ha ricevuto l'ultimatum cede. Cedere terra è molto più difficile che chiedere scusa. */
export function yieldOdds(w: World, x: Crisis): number {
  const r = crisisRatio(w, x);
  return clamp((r - 0.8) / 1.6, 0.03, 0.85) * (x.demand.type === 'provincia' ? 0.45 : x.demand.type === 'indennita' ? 0.8 : 1);
}

/** Esito deciso dal motore. L'esito storico vale se la crisi viene dall'agenda e il giocatore non vi ha messo mano. */
function decide(w: World, x: Crisis): CrisisEnd {
  const s = w.state, u = (k: string) => rand(s.seed, 'crisi', x.id, x.a, x.b, k);
  const seed = CRISES.find((y) => y.id === x.seed);
  const mine = x.a === s.player || x.b === s.player;
  // la partita plausibile si scosta dalla storia una volta su tre
  if (seed && !mine && (worldMode(w) === 'storica' || u('storia') < 0.67)) {
    if (seed.mediator && alive(w, seed.mediator) && seed.mediator !== s.player) x.mediator ??= seed.mediator;
    // il giocatore che si offre mediatore può evitare una guerra della storia
    if (!(seed.end === 'guerra' && x.mediator === s.player && u('mediatore') < 0.5)) return seed.end;
    return 'conferenza';
  }
  if (u('cede') < yieldOdds(w, x)) return 'cede';
  x.mediator ??= u('mediatore') < 0.6 ? findMediator(w, x) : undefined;
  if (x.mediator && u('conferenza') < 0.75) return 'conferenza';
  if (u('ritira') < clamp((1 / crisisRatio(w, x) - 0.6) / 1.2, 0.1, 0.8)) return 'ritira';
  return u('guerra') < warOdds(w, x) ? 'guerra' : 'conferenza';
}

/** Giorno dell'esito. Se una parte è il giocatore si segue la sua scelta (silenzio = resistere, o ritirarsi dopo un rifiuto). */
function resolve(w: World, x: Crisis, sink: GameEvent[]) {
  const s = w.state, me = s.player;
  if (x.b === me) {
    if (x.choice === 'cedere') return settle(w, x, 'cede', sink);
    if (x.choice === 'mediazione') { x.mediator ??= findMediator(w, x); if (x.mediator && rand(s.seed, 'crisi', x.id, 'accetta') < 0.75) return settle(w, x, 'conferenza', sink); }
    const r = 1 / crisisRatio(w, x);
    if (rand(s.seed, 'crisi', x.id, 'recede') < clamp((r - 0.4) / 1.2, 0.15, 0.9)) return settle(w, x, 'ritira', sink);
    return settle(w, x, rand(s.seed, 'crisi', x.id, 'armi') < warOdds(w, x) * (x.seed && CRISES.find((y) => y.id === x.seed)?.end === 'guerra' ? 2 : 1) ? 'guerra' : 'ritira', sink);
  }
  if (x.a === me) {
    if (x.stage === 'rifiuto') {
      if (x.choice === 'guerra') return settle(w, x, 'guerra', sink);
      if (x.choice === 'mediazione') { x.mediator ??= findMediator(w, x); if (x.mediator) return settle(w, x, 'conferenza', sink); }
      return settle(w, x, 'ritira', sink);
    }
    if (rand(s.seed, 'crisi', x.id, 'cede') < yieldOdds(w, x)) return settle(w, x, 'cede', sink);
    x.stage = 'rifiuto'; x.deadline = s.day + REFUSAL_DAYS; delete x.choice;
    emit(w, { type: 'crisis', nations: [me, x.b], text: `${x.title}: ${the(w, x.b)} ${verb(w, x.b, 'respinge', 'respingono')} l'ultimatum. Abbiamo due settimane per dichiarare guerra, chiedere una mediazione o ritirarci.` }, sink);
    return;
  }
  settle(w, x, decide(w, x), sink);
}

/** La crisi ha ancora senso? Una guerra, un'annessione o un legame nuovo fra le parti la chiudono da sé. */
const moot = (w: World, x: Crisis) => !alive(w, x.a) || !alive(w, x.b) || atWar(w.state, x.a, x.b) || allied(w.state, x.a, x.b)
  || (x.demand.type === 'provincia' && w.state.owner[x.demand.province] !== x.b);

// --- azioni del giocatore ---

/** Perché non possiamo mandare un ultimatum (null = si può). */
export function ultimatumRefusal(w: World, a: Tag, b: Tag): string | null {
  const s = w.state, c = chancery(w);
  if (a === b || !alive(w, b)) return 'nazione non valida';
  if (w.profiles[b]?.micro) return 'nessuno manda ultimatum a un microstato';
  if (atWar(s, a, b)) return 'siamo già in guerra';
  if (allied(s, a, b)) return 'è un nostro alleato';
  if (treatyBetween(s, a, b, 'non_aggression')) return 'c\'è un patto di non aggressione';
  if (subjectOf(w, b)?.overlord === a || subjectOf(w, a)?.overlord === b) return 'è legato a noi da un vincolo di soggezione';
  const blocked = warBlock(w, a, b);
  if (blocked) return blocked;
  if (crisisOf(w, a)) return 'abbiamo già una crisi aperta';
  if (crisisOf(w, b)) return 'è già impegnato in un\'altra crisi';
  const own = c.last[`sfida:${a}`], both = c.last[pair(a, b)];
  if (own !== undefined && s.day - own < OWN_GAP) return `un altro ultimatum è possibile fra ${Math.ceil((own + OWN_GAP - s.day) / 7)} settimane`;
  if (both !== undefined && s.day - both < PAIR_GAP) return `la questione è stata chiusa da poco: si riapre fra ${Math.ceil((both + PAIR_GAP - s.day) / 30)} mesi`;
  return null;
}

/** Indennità che si può chiedere: quattro settimane delle entrate di chi la paga. */
export const crisisIndemnity = (w: World, b: Tag) => Math.max(1, Math.round(4 * (w.state.nations[b]?.lastBudget?.income ?? 5)));
/** Province contese che si possono pretendere: rivendicate da noi, di confine o costiere, mai la capitale. */
export function claimable(w: World, a: Tag, b: Tag): number[] {
  const s = w.state;
  return w.map.provinces.filter((p) => s.owner[p.id] === b && s.controller[p.id] === b && !p.impassable && p.id !== s.nations[b].capital
    && w.map.adj[p.id].some((e) => s.owner[e.to] === a) && claimOf(w, a, p.id)).map((p) => p.id);
}

export function sendUltimatum(w: World, b: Tag, demand: Demand, sink: GameEvent[] = []): string | null {
  const s = w.state, a = s.player;
  const err = ultimatumRefusal(w, a, b);
  if (err) return err;
  if (demand.type === 'provincia' && !claimable(w, a, b).includes(demand.province)) return 'non abbiamo una rivendicazione su quella provincia di confine';
  if (demand.type === 'indennita') demand = { type: 'indennita', amount: Math.min(demand.amount, crisisIndemnity(w, b)) };
  open(w, a, b, `Il nostro ultimatum ${al(w, b)}`, 'Il nostro governo ha consegnato una nota con un termine.', demand, sink);
  for (const t of Object.keys(s.nations)) if (t !== a && t !== b && w.profiles[t]?.major && alive(w, t)) changeOpinion(s, t, a, -3);
  return null;
}

/** Scelta di una parte in causa. */
export function chooseCrisis(w: World, id: string, choice: CrisisChoice): string | null {
  const x = chancery(w).crises.find((y) => y.id === id), me = w.state.player;
  if (!x) return 'la crisi è già chiusa';
  const allowed: CrisisChoice[] = x.b === me ? ['cedere', 'resistere', 'mediazione'] : x.a === me && x.stage === 'rifiuto' ? ['guerra', 'ritirarsi', 'mediazione'] : [];
  if (!allowed.includes(choice)) return 'scelta non possibile adesso';
  x.choice = choice;
  return null;
}

/** Un terzo si offre mediatore o si schiera. Una volta sola per crisi. */
export function interveneRefusal(w: World, x: Crisis): string | null {
  const me = w.state.player;
  if (x.a === me || x.b === me) return 'siamo parte in causa';
  if (!w.profiles[me]?.major) return 'solo una grande potenza viene ascoltata';
  if (x.mediator === me || x.backA.includes(me) || x.backB.includes(me)) return 'abbiamo già preso posizione';
  return null;
}
export function intervene(w: World, id: string, how: 'mediare' | 'a' | 'b', sink: GameEvent[] = []): string | null {
  const s = w.state, me = s.player, x = chancery(w).crises.find((y) => y.id === id);
  if (!x) return 'la crisi è già chiusa';
  const err = interveneRefusal(w, x);
  if (err) return err;
  if (how === 'mediare') {
    if (Math.min(opinion(s, x.a, me), opinion(s, x.b, me)) < -25) return 'una delle parti non si fida di noi';
    x.mediator = me;
    emit(w, { type: 'crisis', nations: [me, x.a, x.b], text: `${The(w, me)} si offre mediatore: ${x.title}.` }, sink);
    return null;
  }
  const [friend, foe] = how === 'a' ? [x.a, x.b] : [x.b, x.a];
  if (allied(s, me, foe)) return `${the(w, foe)} è nostro alleato`;
  (how === 'a' ? x.backA : x.backB).push(me);
  changeOpinion(s, friend, me, 12); changeOpinion(s, foe, me, -15);
  emit(w, { type: 'crisis', nations: [me, x.a, x.b], text: `${The(w, me)} si schiera al fianco ${di(w, friend)}: ${x.title}.` }, sink);
  return null;
}

// --- nascita delle crisi ---

function fromAgenda(w: World, sink: GameEvent[]) {
  const s = w.state, c = chancery(w), mode = worldMode(w);
  if (mode === 'libera') return;
  for (const e of CRISES) {
    if (c.done[e.id] !== undefined) continue;
    const day = dayOf(...e.date) - ULTIMATUM_DAYS + (mode === 'plausibile' ? Math.round((rand(s.seed, 'data', e.id) - 0.5) * 300) : 0);
    if (s.day < day) continue;
    if (s.day > day + 120) { c.done[e.id] = s.day; continue; }
    if (!alive(w, e.a) || !alive(w, e.b) || atWar(s, e.a, e.b) || allied(s, e.a, e.b) || crisisOf(w, e.a) || crisisOf(w, e.b)) continue;
    // lo sfidante deve essere libero di sfidare; il giocatore i suoi ultimatum li manda da sé
    if (e.a === s.player || warBlock(w, e.a, e.b) || (e.end === 'guerra' && warsOf(s, e.a).length)) continue;
    if (e.holds) { const p = w.map.provinces.find((q) => q.name === e.holds); if (!p || s.owner[p.id] !== e.b) { c.done[e.id] = s.day; continue; } }
    c.done[e.id] = s.day;
    open(w, e.a, e.b, e.title, e.text, { type: 'scuse' }, sink, e.id);
  }
}

/** Crisi nate dall'ostilità: solo fuori dalla partita storica, in media una ogni quindici mesi (plausibile) o otto (libera). */
function fromHostility(w: World, sink: GameEvent[]) {
  const s = w.state, mode = worldMode(w), c = chancery(w);
  if (mode === 'storica' || c.crises.length >= 2 || rand(s.seed, 'ostilità', s.day) > (mode === 'plausibile' ? 1 / 65 : 1 / 35)) return;
  const list: { a: Tag; b: Tag; v: number }[] = [];
  for (const a of Object.keys(s.nations)) {
    if (a === s.player || !alive(w, a) || w.profiles[a]?.micro || warsOf(s, a).length || crisisOf(w, a)) continue;
    for (const b of new Set([...(w.profiles[a]?.rivals ?? []), ...Object.keys(s.nations[a].opinion)])) {
      const op = opinion(s, a, b);
      if (!alive(w, b) || op > -30 || warsOf(s, b).length || ultimatumRefusal(w, a, b)) continue;
      const near = w.map.provinces.some((p) => s.owner[p.id] === a && w.map.adj[p.id].some((e) => s.owner[e.to] === b));
      if (!near && !(w.profiles[a]?.major && w.profiles[b]?.major)) continue;
      const r = crisisRatio(w, { a, b, backA: backers(w, a, b), backB: backers(w, b, a) });
      // chi sfida deve valere qualcosa anche da solo: il Montenegro non minaccia la Porta contando sullo zar
      if (r < 0.7 || crisisWeight(w, a, b) < 0.4 * crisisWeight(w, b, a)) continue;
      list.push({ a, b, v: -op * Math.min(2, r) * (w.profiles[a]?.rivals.includes(b) ? 1.5 : 1) * (w.profiles[a]?.major ? 1.6 : 1) * (w.profiles[b]?.major ? 1.6 : 1) / (1 + (c.last[`n:${pair(a, b)}`] ?? 0)) * (0.5 + rand(s.seed, 'coppia', a, b, s.day)) });
    }
  }
  const pick = list.sort((x, y) => y.v - x.v || (x.a + x.b < y.a + y.b ? -1 : 1))[0];
  if (!pick) return;
  const land = mode === 'libera' && !w.profiles[pick.b]?.major ? claimable(w, pick.a, pick.b)[0] : undefined;
  const again = `n:${pair(pick.a, pick.b)}`;
  c.last[again] = (c.last[again] ?? 0) + 1; // le stesse due capitali non litigano sempre
  open(w, pick.a, pick.b, `Crisi fra ${the(w, pick.a)} e ${the(w, pick.b)}`, `Un incidente fra i due governi, che si guardano da tempo con ostilità: la nota ${di(w, pick.a)} ha un termine.`, land !== undefined ? { type: 'provincia', province: land } : { type: 'scuse' }, sink);
}

/** Fase settimanale: scioglie le crisi scadute, poi ne apre. */
export function weeklyCrises(w: World, sink: GameEvent[]) {
  for (const x of [...chancery(w).crises]) {
    if (moot(w, x)) close(w, x);
    else if (w.state.day >= x.deadline) resolve(w, x, sink);
  }
  fromAgenda(w, sink);
  fromHostility(w, sink);
}
