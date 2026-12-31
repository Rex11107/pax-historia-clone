// La cancelleria (blocco D2): la diplomazia che si muove senza modello linguistico. Trattati dell'epoca alla loro data,
// alleanze che nascono dagli interessi comuni, rinnovi, risposte deterministiche alle proposte del giocatore, stima
// che torna piano verso la sua base. Le crisi fra Stati stanno in crises.ts. Deterministico: solo `rand` col seme.

import { addTreaty, allianceConflict, ALLIANCE_YEARS, applyProposal, checkProposal, describeProposal, TREATY_LABEL, type Proposal } from './diplomacy';
import { subjectOf } from './vassals';
import type { GameEvent, Tag, Treaty } from './types';
import { atWar, changeOpinion, clamp, emit, enemiesOf, opinion, rand, the, The, treatyBetween, verb, warsOf, type World } from './world';
import { INITIAL_OPINIONS } from '../scenario/europe1881';
import { EPOCH_EVENTS, PACTS, type PactSeed } from '../scenario/diplomacy1881';
import { dayOf } from '../scenario/politics1881';
import type { Crisis } from './crises';

/** Come va il mondo fuori dalle decisioni del giocatore:
 *  - storica: i trattati e le crisi dell'epoca alla loro data e col loro esito, se le condizioni reggono;
 *  - plausibile: gli stessi, ma date e esiti dipendono dai giudizi e dalle forze, e ne nascono di nuovi;
 *  - libera: nessuna agenda, tutto nasce dagli interessi. */
export type WorldMode = 'storica' | 'plausibile' | 'libera';
export const worldMode = (w: World): WorldMode => w.state.options?.worldMode ?? 'storica';

/** Una proposta arrivata al giocatore: scade se non risponde. */
export interface Offer { id: string; from: Tag; type: 'alliance' | 'non_aggression'; years: number; against?: Tag[]; name?: string; day: number; until: number; renewal?: true }

export interface ChanceryState {
  /** voci dell'agenda già trattate (firmate, rifiutate o scadute): giorno */
  done: Record<string, number>;
  offers: Offer[];
  crises: Crisis[];
  /** ultima crisi per coppia di Stati («A-B» in ordine alfabetico) e ultima lanciata da ciascuno */
  last: Record<string, number>;
  n: number;
}

export function chancery(w: World): ChanceryState {
  return (w.state.chancery ??= { done: {}, offers: [], crises: [], last: {}, n: 0 });
}

/** Settimane per rispondere a una proposta. */
export const OFFER_WEEKS = 6;
/** Per quanti giorni dalla sua data un trattato resta possibile, se le condizioni non ci sono subito. */
const PACT_WINDOW = 730;
/** Sotto questo giudizio non si firma nemmeno un trattato storico. */
const PACT_FLOOR: Record<WorldMode, number> = { storica: -70, plausibile: -40, libera: 101 };

const alive = (w: World, t: Tag) => !!w.state.nations[t]?.alive;
const free = (w: World, t: Tag) => alive(w, t) && subjectOf(w, t)?.level !== 'protettorato' && subjectOf(w, t)?.level !== 'vassallo';

/** Il motivo per cui un trattato dell'agenda oggi non si può firmare (null = si può). */
export function pactRefusal(w: World, x: PactSeed): string | null {
  const s = w.state;
  if (!free(w, x.a) || !free(w, x.b)) return 'una delle parti non decide più da sola';
  if (atWar(s, x.a, x.b)) return 'le parti sono in guerra';
  if (treatyBetween(s, x.a, x.b, x.type)) return 'il trattato c\'è già';
  if (x.unlessTunis) {
    const tun = w.state.nations.TUN;
    if (subjectOf(w, 'TUN')?.overlord === 'ITA' || (tun && s.owner[tun.capital] === 'ITA')) return 'Roma ha avuto Tunisi: non cerca protezione a Berlino';
  }
  if (x.type === 'alliance') {
    // il blocco che firma insieme (la Triplice) non si guarda da dentro: Vienna è rivale di Roma e alleata di Berlino
    const conflict = allianceConflict(w, x.a, x.b, PACTS.filter((y) => y.name === x.name).flatMap((y) => [y.a, y.b]));
    if (conflict) return conflict;
  }
  const min = Math.min(opinion(s, x.a, x.b), opinion(s, x.b, x.a));
  if (min < PACT_FLOOR[worldMode(w)]) return `troppa diffidenza (${min})`;
  return null;
}

/** Firma: la vicinanza che ha portato al trattato si vede nei giudizi, che salgono almeno alla cordialità. */
function sign(w: World, a: Tag, b: Tag, type: 'alliance' | 'non_aggression', years: number, against: Tag[] | undefined, sink?: GameEvent[]) {
  const s = w.state, base = type === 'alliance' ? 20 : 0;
  addTreaty(w, type, a, b, years, sink);
  const t = treatyBetween(s, a, b, type)!;
  if (against) t.against = [...against]; else delete t.against;
  for (const [x, y] of [[a, b], [b, a]]) changeOpinion(s, x, y, Math.max(0, base - opinion(s, x, y)));
}

const offerTo = (w: World, o: Omit<Offer, 'id' | 'day' | 'until'>, sink: GameEvent[]) => {
  const c = chancery(w), s = w.state;
  if (c.offers.some((x) => x.from === o.from && x.type === o.type)) return;
  c.offers.push({ id: `o${++c.n}`, day: s.day, until: s.day + OFFER_WEEKS * 7, ...o });
  emit(w, { type: 'offer', nations: [s.player, o.from], text: `${The(w, o.from)} ci ${verb(w, o.from, 'propone', 'propongono')} ${o.renewal ? 'di rinnovare l\'alleanza' : o.type === 'alliance' ? 'un\'alleanza' : 'un patto di non aggressione'}${o.name ? ` (${o.name})` : ''}: si risponde in Diplomazia entro ${OFFER_WEEKS} settimane.` }, sink);
};

/** Risposta del giocatore a una proposta arrivata. */
export function answerOffer(w: World, id: string, yes: boolean, sink: GameEvent[] = []): string | null {
  const c = chancery(w), s = w.state, me = s.player;
  const o = c.offers.find((x) => x.id === id);
  if (!o) return 'la proposta non è più sul tavolo';
  if (yes) {
    if (atWar(s, me, o.from)) return 'siamo in guerra: prima serve la pace';
    if (o.type === 'alliance' && !o.renewal) {
      const conflict = allianceConflict(w, me, o.from, o.name ? PACTS.filter((y) => y.name === o.name).flatMap((y) => [y.a, y.b]) : []);
      if (conflict) return conflict;
    }
    sign(w, me, o.from, o.type, o.years, o.against, sink);
  } else changeOpinion(s, o.from, me, o.renewal ? -15 : -6);
  c.offers = c.offers.filter((x) => x !== o);
  return null;
}

function agenda(w: World, sink: GameEvent[]) {
  const s = w.state, c = chancery(w), mode = worldMode(w);
  if (mode === 'libera') return;
  for (const x of PACTS) {
    if (c.done[x.id] !== undefined) continue;
    // nella partita plausibile la data scivola di qualche mese, avanti o indietro
    const day = dayOf(...x.date) + (mode === 'plausibile' ? Math.round((rand(s.seed, 'patto', x.name) - 0.4) * 400) : 0);
    if (s.day < day) continue;
    if (s.day > day + PACT_WINDOW) { c.done[x.id] = s.day; continue; }
    if (!alive(w, x.a) || !alive(w, x.b)) continue;
    if (pactRefusal(w, x)) continue;
    c.done[x.id] = s.day;
    if (x.a === s.player || x.b === s.player) offerTo(w, { from: x.a === s.player ? x.b : x.a, type: x.type, years: x.years, name: x.name, ...(x.against ? { against: x.against } : {}) }, sink);
    else sign(w, x.a, x.b, x.type, x.years, x.against, sink);
  }
}

const alliesOf = (w: World, t: Tag) => w.state.treaties.filter((x) => !x.violated && x.type === 'alliance' && (x.a === t || x.b === t));

/** Rivali comuni, o nemici di oggi in comune. */
export function commonFoes(w: World, a: Tag, b: Tag): Tag[] {
  const ea = enemiesOf(w.state, a), eb = enemiesOf(w.state, b);
  const of = (t: Tag, e: Set<Tag>) => new Set([...(w.profiles[t]?.rivals ?? []), ...e]);
  const fb = of(b, eb);
  return [...of(a, ea)].filter((t) => fb.has(t) && t !== a && t !== b && alive(w, t));
}

/** Alleanze nuove dagli interessi: una potenza sola cerca chi la stima e teme lo stesso rivale. Una prova al trimestre. */
function interests(w: World, sink: GameEvent[]) {
  const s = w.state;
  if (worldMode(w) === 'storica') return;
  const week = Math.floor(s.day / 7);
  for (const tag of Object.keys(s.nations)) {
    if (tag === s.player || !w.profiles[tag]?.major || !free(w, tag) || week % 13 !== Math.floor(rand(s.seed, 'cancelleria', tag) * 13)) continue;
    if (alliesOf(w, tag).length >= 2) continue;
    const best = Object.keys(s.nations)
      .filter((t) => t !== tag && free(w, t) && !w.profiles[t]?.micro && !treatyBetween(s, tag, t, 'alliance') && !atWar(s, tag, t) && opinion(s, tag, t) >= 20 && opinion(s, t, tag) >= 20 && !allianceConflict(w, tag, t))
      .map((t) => ({ t, foes: commonFoes(w, tag, t) })).filter((x) => x.foes.length)
      .map((x) => ({ ...x, v: opinion(s, tag, x.t) + opinion(s, x.t, tag) + (w.profiles[x.t].major ? 30 : 0) }))
      .sort((a, b) => b.v - a.v || (a.t < b.t ? -1 : 1))[0];
    if (!best || rand(s.seed, 'alleanza', tag, s.day) > 0.35) continue;
    if (best.t === s.player) offerTo(w, { from: tag, type: 'alliance', years: ALLIANCE_YEARS, against: best.foes }, sink);
    else sign(w, tag, best.t, 'alliance', ALLIANCE_YEARS, best.foes, sink);
  }
}

/** Tre mesi prima della scadenza l'alleato che ci stima ancora propone il rinnovo. */
function renewals(w: World, sink: GameEvent[]) {
  const s = w.state, me = s.player;
  for (const t of alliesOf(w, me)) {
    if (t.endDay === null || t.endDay - s.day > 91 || t.endDay - s.day <= 84) continue;
    const other = t.a === me ? t.b : t.a;
    if (opinion(s, other, me) >= 0) offerTo(w, { from: other, type: 'alliance', years: ALLIANCE_YEARS, renewal: true, ...(t.against ? { against: t.against } : {}) }, sink);
    else emit(w, { type: 'treaty', nations: [me, other], text: `L'alleanza con ${the(w, other)} scade fra tre mesi, e quel governo non pensa di rinnovarla.` }, sink);
  }
}

const baseMap = new Map(INITIAL_OPINIONS.map(([a, b, v]) => [`${a}>${b}`, v]));
/** Dove tende il giudizio di `a` su `b`: quello del 1881, più i legami di oggi. */
export function opinionBase(w: World, a: Tag, b: Tag): number {
  const s = w.state;
  const x = subjectOf(w, a), y = subjectOf(w, b);
  let v = baseMap.get(`${a}>${b}`) ?? 0;
  if (treatyBetween(s, a, b, 'alliance')) v = Math.max(v, 0) + 35;
  else if (treatyBetween(s, a, b, 'non_aggression') || treatyBetween(s, a, b, 'guarantee')) v += 15;
  if (treatyBetween(s, a, b, 'trade')) v += 5;
  if (x?.overlord === b || y?.overlord === a) v = Math.max(v, 0);
  return clamp(v, -90, 90);
}

/** Una volta al trimestre i giudizi fanno un passo verso la base (corte 06, capo 10): i torti e i favori si dimenticano piano.
 *  Non fra chi è in guerra, e non per differenze piccole. */
function forget(w: World) {
  const s = w.state;
  if (Math.floor(s.day / 7) % 13) return;
  for (const a of Object.keys(s.nations)) {
    if (!alive(w, a)) continue;
    const op = s.nations[a].opinion;
    for (const b of Object.keys(op)) {
      if (!alive(w, b) || atWar(s, a, b)) continue;
      const d = opinionBase(w, a, b) - op[b];
      if (Math.abs(d) >= 5) changeOpinion(s, a, b, Math.sign(d));
    }
  }
}

function epoch(w: World, sink: GameEvent[]) {
  const s = w.state;
  if (worldMode(w) === 'libera') return;
  for (const e of EPOCH_EVENTS) {
    const d = dayOf(...e.date);
    if (d > s.day || d <= s.day - 7 || !alive(w, e.nation)) continue;
    const hit = (t: Tag, v: number) => { const n = s.nations[t]; if (n?.alive) n.stability = clamp(n.stability + v, 0, 100); };
    if (e.stability) hit(e.nation, e.stability);
    for (const [t, v] of e.other ?? []) hit(t, v);
    for (const [a, b, v] of e.opinion ?? []) if (alive(w, a) && alive(w, b)) changeOpinion(s, a, b, v);
    emit(w, { type: 'epoch', nations: [e.nation], text: e.text }, sink);
  }
}

// --- risposte alle note del giocatore, senza modello ---

export interface Answer { ok: boolean; reason: string; score: number; need: number }
const NEED: Partial<Record<Proposal['type'], number>> = { alliance: 40, non_aggression: 0, trade: -15, military_access: 45, guarantee: -20, join_war: 55 };

/**
 * Che cosa risponde il governo `to` a una proposta di `from`. Prima il veto meccanico, poi un punteggio leggibile: stima, rivali
 * comuni, rivalità, amicizia tradizionale, forza. L'umore del trimestre sposta di pochi punti; riproporre subito non cambia la risposta.
 */
export function engineAnswer(w: World, from: Tag, to: Tag, p: Proposal): Answer {
  const s = w.state, pr = w.profiles[to];
  const no = (reason: string, score = 0, need = 0): Answer => ({ ok: false, reason, score, need });
  const veto = checkProposal(w, from, to, p);
  if (veto) return no(veto);
  if (p.type === 'peace') return { ok: true, reason: 'le condizioni sono accettabili', score: 0, need: 0 };
  const giver = p.giver ?? from;
  if (p.type === 'subsidy') return giver === from ? { ok: true, reason: 'il denaro è bene accetto', score: 0, need: 0 } : no(`${The(w, to)} non paga sussidi`);
  if (p.type === 'cede_provinces') return (p.giver ?? to) === from ? { ok: true, reason: 'la cessione è accettata', score: 0, need: 0 } : no(`${The(w, to)} non cede territorio in tempo di pace`);
  const need = NEED[p.type] ?? 50;
  const parts: [string, number][] = [['stima', opinion(s, to, from)]];
  const foes = commonFoes(w, to, from).filter((t) => t !== from);
  if (foes.length && p.type !== 'trade') parts.push([`rivali comuni (${foes.map((t) => the(w, t)).slice(0, 2).join(', ')})`, 20]);
  if (pr.rivals.includes(from)) parts.push(['rivalità', -25]);
  if (pr.friends.includes(from)) parts.push(['amicizia tradizionale', 10]);
  if (p.type === 'join_war') {
    if (p.against && pr.rivals.includes(p.against)) parts.push(['guerra contro un suo rivale', 20]);
    if (warsOf(s, to).length) parts.push(['è già in guerra', -40]);
    if (treatyBetween(s, from, to, 'alliance')) parts.push(['alleanza', 15]);
  }
  if (p.type === 'guarantee' && pr.major) parts.push(['una grande potenza non si fa proteggere', -60]);
  parts.push(['umore', Math.round(rand(s.seed, 'nota', from, to, p.type, Math.floor(s.day / 91)) * 10 - 5)]);
  const score = parts.reduce((a, [, v]) => a + v, 0);
  return { ok: score >= need, score, need, reason: `${parts.map(([k, v]) => `${k} ${v >= 0 ? '+' : ''}${v}`).join(', ')}: ${score} su ${need}` };
}

/** Nota ufficiale del giocatore: risposta immediata del motore, senza rete né chiave. Un rifiuto non si ritenta per otto settimane. */
export function sendNote(w: World, to: Tag, p: Proposal, sink: GameEvent[] = []): Answer {
  const s = w.state, me = s.player, c = chancery(w);
  const key = `nota:${to}:${p.type}`;
  const wait = c.last[key] === undefined ? 0 : c.last[key] + 56 - s.day;
  if (wait > 0) return { ok: false, reason: `ha già risposto di no: si può riproporre fra ${Math.ceil(wait / 7)} settimane`, score: 0, need: 0 };
  const a = engineAnswer(w, me, to, p);
  const text = describeProposal(w, me, to, p);
  if (a.ok) { applyProposal(w, me, to, p, sink); delete c.last[key]; }
  else if (a.need || a.score) c.last[key] = s.day; // un veto meccanico (casse vuote, guerra) si può ritentare subito
  const chat = (s.chats[to] ??= []);
  chat.push({ role: 'player', text: `[Nota ufficiale: ${text}]`, day: s.day }, { role: 'nation', text: a.ok ? `Il governo accetta: ${text}.` : `Il governo declina la proposta (${a.reason}).`, day: s.day, intent: a.ok ? 'accept' : 'reject' });
  if (chat.length > 80) chat.splice(0, chat.length - 80);
  return a;
}

/** Il testo del caso d'alleanza, per l'interfaccia. */
export const casusText = (w: World, t: Pick<Treaty, 'type' | 'against'>): string => t.type !== 'alliance' || !t.against ? '' : t.against.length ? ` (solo contro ${t.against.map((x) => the(w, x)).join(', ')})` : ' (solo contro due nemici insieme)';

/** Trattati politici di una nazione, per l'agenda e per il modello. */
export function treatiesText(w: World, tag: Tag): string {
  return w.state.treaties.filter((t) => !t.violated && (t.a === tag || t.b === tag) && t.type !== 'trade').map((t) => `${TREATY_LABEL[t.type]} con ${the(w, t.a === tag ? t.b : t.a)}${casusText(w, t)}`).join('; ');
}

/** Fase settimanale: fatti dell'epoca, proposte scadute, agenda, alleanze d'interesse, rinnovi, stima. */
export function weeklyChancery(w: World, sink: GameEvent[]) {
  const s = w.state, c = chancery(w);
  c.offers = c.offers.filter((o) => {
    if (!alive(w, o.from) || atWar(s, s.player, o.from)) return false;
    if (s.day < o.until) return true;
    changeOpinion(s, o.from, s.player, -5);
    emit(w, { type: 'offer', nations: [s.player, o.from], text: `Senza risposta, ${the(w, o.from)} ${verb(w, o.from, 'ritira', 'ritirano')} la proposta: il nostro silenzio non è piaciuto.` }, sink);
    return false;
  });
  epoch(w, sink);
  agenda(w, sink);
  interests(w, sink);
  renewals(w, sink);
  forget(w);
}
