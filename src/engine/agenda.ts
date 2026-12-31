// «Agenda e fronti» (blocco D4): che cosa aspetta una decisione, che cosa scade, dove si combatte e che cosa preparano le altre
// potenze. Solo lettura: legge lo stato e lo riassume per l'interfaccia, non lo cambia mai.

import { casusText, chancery } from './chancery';
import { available, colonial, urgency } from './colonial';
import { cabinetOf, OFFICES } from './ministers';
import { navyOf } from './navy';
import { warScore } from './peace';
import { politicsOf } from './politics';
import { projectsOf, researchSlots } from './research';
import type { Tag, War } from './types';
import { crisisOf } from './crises';
import { allied, di, enemiesOf, formatDate, opinion, the, The, verb, warsOf, type World } from './world';

/** Dove porta una voce: scheda e sottoscheda dell'interfaccia. */
export type Place = 'diplomazia' | 'politica' | 'colonie' | 'ricerca' | 'marina' | 'esercito' | 'bilancio';
export interface AgendaItem { level: 'urgente' | 'da fare' | 'promemoria'; text: string; place: Place; /** giorno entro cui decidere */ by?: number }

const DAY = 7;
const ORDER = { urgente: 0, 'da fare': 1, promemoria: 2 } as const;

/** Le cose che aspettano il giocatore, dalla più urgente. */
export function agendaOf(w: World, me: Tag): AgendaItem[] {
  const s = w.state, n = s.nations[me], out: AgendaItem[] = [];
  const add = (level: AgendaItem['level'], place: Place, text: string, by?: number) => out.push({ level, place, text, ...(by !== undefined ? { by } : {}) });
  const c = chancery(w);
  for (const x of c.crises) {
    const other = x.a === me ? x.b : x.a;
    if (x.b === me && !x.choice) add('urgente', 'diplomazia', `${The(w, x.a)} ${verb(w, x.a, 'aspetta', 'aspettano')} la risposta al suo ultimatum`, x.deadline);
    else if (x.a === me && x.stage === 'rifiuto' && !x.choice) add('urgente', 'diplomazia', `Il nostro ultimatum è stato respinto: guerra, mediazione o ritirata con ${the(w, other)}`, x.deadline);
    else if (x.a !== me && x.b !== me && w.profiles[me]?.major) add('promemoria', 'diplomazia', `Crisi in corso: ${x.title}`, x.deadline);
  }
  if (me === s.player) for (const o of c.offers) add('da fare', 'diplomazia', `Proposta ${di(w, o.from)}: ${o.renewal ? 'rinnovo dell\'alleanza' : o.type === 'alliance' ? 'alleanza' : 'patto di non aggressione'}`, o.until);
  for (const x of warsOf(s, me)) if (x.offer) add('urgente', 'diplomazia', `${x.name}: il nemico offre la pace alle sue condizioni`, x.offer.since + 28);
  for (const p of s.pendingPeace ?? []) { const x = s.wars.find((y) => y.id === p.war); if (x) add('da fare', 'diplomazia', `${x.name}: le parti aspettano che dettiamo la pace`, p.since + 14); }
  const pol = politicsOf(w, me);
  if (pol?.crisis) add('urgente', 'politica', 'Crisi di governo: scegliere come uscirne', pol.crisis.day + DAY);
  if (pol?.nextElection != null && pol.nextElection - s.day <= 90) add('promemoria', 'politica', 'Elezioni in vista', pol.nextElection);
  const cab = cabinetOf(w, me);
  if (cab) { const empty = OFFICES.filter((o) => !cab.posts[o]); if (empty.length) add('da fare', 'politica', `Dicasteri vacanti: ${empty.join(', ')}`); }
  const col = colonial(w);
  if (col.pending[me]) add('da fare', 'colonie', 'Decisione coloniale: maggiori richieste o consolidamento');
  const ready = available(w, me);
  if (ready.length) add('promemoria', 'colonie', ready.length === 1 ? `Interesse coloniale aperto: ${ready[0].name}` : `${ready.length} interessi coloniali aperti, fra cui ${ready[0].name}`);
  const idle = researchSlots(w, me) - projectsOf(w, me).length;
  if (idle > 0) add('da fare', 'ricerca', idle === 1 ? 'Un laboratorio è senza progetto' : `${idle} laboratori sono senza progetto`);
  const v = navyOf(w, me);
  if (!v.auto && !v.yard.length && v.fund > 5) add('promemoria', 'marina', `Arsenali fermi con ${Math.round(v.fund)} milioni nel fondo`);
  if (enemiesOf(s, me).size) {
    const still = s.units.filter((u) => u.nation === me && !u.orders.length && !u.inBattle && !u.recovering).length;
    if (still) add('promemoria', 'esercito', still === 1 ? 'Un\'unità è senza ordini' : `${still} unità sono senza ordini`);
    const starving = s.units.filter((u) => u.nation === me && u.supply < 0.35).length;
    if (starving) add('urgente', 'esercito', starving === 1 ? 'Un\'unità è senza viveri' : `${starving} unità sono senza viveri`);
  } else if (n.policies.mobilization !== 'peace') add('promemoria', 'esercito', 'Siamo mobilitati in tempo di pace: costa denaro e stabilità');
  const b = n.lastBudget;
  if (b && b.net < 0) { const weeks = Math.floor(n.treasury / -b.net); if (weeks < 26) add(weeks < 8 ? 'urgente' : 'da fare', 'bilancio', weeks < 1 ? 'Le casse sono vuote e il bilancio è in perdita' : `Il bilancio è in perdita: cassa per ${weeks} settimane`); }
  for (const t of s.treaties) {
    if (t.violated || t.endDay === null || (t.a !== me && t.b !== me) || t.type === 'trade' || t.endDay - s.day > 365) continue;
    const label = { alliance: 'l\'alleanza', non_aggression: 'il patto di non aggressione', military_access: 'l\'accesso militare', guarantee: 'la garanzia' }[t.type];
    add('promemoria', 'diplomazia', `Scade ${label} con ${the(w, t.a === me ? t.b : t.a)}${casusText(w, t)}`, t.endDay);
  }
  return out.sort((a, x) => ORDER[a.level] - ORDER[x.level] || (a.by ?? Infinity) - (x.by ?? Infinity));
}

export interface Front { /** provincia da mostrare */ at: number; provinces: number[]; ours: number; theirs: number; supply: number; units: number; battle: boolean }
export interface WarView { war: War; enemies: Tag[]; friends: Tag[]; /** punti di vantaggio, negativi se perdiamo */ score: number; fronts: Front[] }

/** I fronti di ogni guerra: gruppi di province a contatto, con gli uomini delle due parti e i viveri dei nostri. */
export function frontsOf(w: World, me: Tag): WarView[] {
  const s = w.state, map = w.map;
  return warsOf(s, me).map((war) => {
    const att = war.attackers.includes(me);
    const friends = new Set(att ? war.attackers : war.defenders), foes = new Set(att ? war.defenders : war.attackers);
    const mine = (p: number) => friends.has(s.controller[p]), his = (p: number) => foes.has(s.controller[p]);
    const men = new Map<number, { o: number; t: number; sup: number; n: number }>();
    for (const u of s.units) {
      const o = friends.has(u.nation), t = foes.has(u.nation);
      if (!o && !t) continue;
      const x = men.get(u.location) ?? { o: 0, t: 0, sup: 0, n: 0 };
      if (o) { x.o += u.strength; x.sup += u.supply * u.strength; x.n++; } else x.t += u.strength;
      men.set(u.location, x);
    }
    const contact = new Set<number>();
    for (let p = 0; p < map.size; p++) if (his(p)) for (const e of map.adj[p]) if (!e.strait && mine(e.to)) { contact.add(p); contact.add(e.to); }
    // anche dove uno dei due è entrato in casa dell'altro
    for (const [p, x] of men) if ((x.t > 0 && mine(p)) || (x.o > 0 && his(p))) contact.add(p);
    const seen = new Set<number>(), fronts: Front[] = [];
    for (const start of [...contact].sort((a, b) => a - b)) {
      if (seen.has(start)) continue;
      const group: number[] = [], queue = [start];
      seen.add(start);
      while (queue.length) { const p = queue.pop()!; group.push(p); for (const e of map.adj[p]) if (contact.has(e.to) && !seen.has(e.to) && !e.strait) { seen.add(e.to); queue.push(e.to); } }
      let ours = 0, theirs = 0, sup = 0, units = 0, at = group[0], top = -1;
      for (const p of group) { const x = men.get(p); if (!x) continue; ours += x.o; theirs += x.t; sup += x.sup; units += x.n; if (x.o + x.t > top) { top = x.o + x.t; at = p; } }
      fronts.push({ at, provinces: group.sort((a, b) => a - b), ours, theirs, supply: ours ? sup / ours : 0, units, battle: group.some((p) => !!s.battles[p]) });
    }
    const sc = warScore(w, war);
    return { war, enemies: [...foes], friends: [...friends].filter((t) => t !== me), score: !sc.winner ? 0 : (sc.winner === 'att') === att ? sc.points : -sc.points, fronts: fronts.sort((a, b) => b.ours + b.theirs - a.ours - a.theirs || a.at - b.at) };
  });
}

/** Come si legge un fronte: forze e viveri in parole. */
export function frontText(f: Front): string {
  if (!f.ours && !f.theirs) return 'scoperto da tutte e due le parti';
  if (!f.ours) return 'scoperto: nessuno dei nostri';
  if (!f.theirs) return 'libero davanti a noi';
  const r = f.ours / f.theirs;
  return r > 2 ? 'netta superiorità nostra' : r > 1.25 ? 'siamo più forti' : r > 0.8 ? 'forze pari' : r > 0.5 ? 'sono più forti loro' : 'netta superiorità loro';
}

/** Lo stato dei rapporti con noi. */
export type Mood = 'amichevoli' | 'tranquilli' | 'freddi' | 'ostili' | 'in guerra';
export interface RivalView { tag: Tag; mood: Mood; opinion: number; notes: string[] }

/** Le altre grandi potenze come le vede il ministero degli Esteri: umore in fasce e segni di quello che preparano, non i conti. */
export function rivalsOf(w: World, me: Tag): RivalView[] {
  const s = w.state;
  return Object.keys(s.nations).filter((t) => t !== me && s.nations[t].alive && w.profiles[t]?.major).map((tag) => {
    const op = opinion(s, tag, me), n = s.nations[tag], notes: string[] = [];
    const war = enemiesOf(s, tag);
    const mood: Mood = war.has(me) ? 'in guerra' : allied(s, tag, me) || op >= 40 ? 'amichevoli' : op >= -10 ? 'tranquilli' : op > -45 ? 'freddi' : 'ostili';
    if (war.size && !war.has(me)) notes.push(`in guerra con ${[...war].slice(0, 3).map((t) => the(w, t)).join(', ')}${war.size > 3 ? ' e altri' : ''}`);
    if (n.policies.mobilization !== 'peace') notes.push(n.policies.mobilization === 'full' ? 'esercito mobilitato' : 'ha richiamato una parte dei riservisti');
    const k = crisisOf(w, tag);
    if (k) notes.push(`impegnato in una crisi: ${k.title}`);
    // l'interesse coloniale più maturo, in due fasce: non diciamo né la data né la probabilità
    const goal = available(w, tag).map((x) => ({ x, u: urgency(w, x) })).sort((a, b) => b.u - a.u || (a.x.id < b.x.id ? -1 : 1))[0];
    if (goal && goal.u >= 4) notes.push(`preme per ${goal.x.name}`);
    else if (goal && goal.u >= 2) notes.push(`guarda a ${goal.x.name}`);
    if (n.policies.navy === 'program') notes.push('arma la flotta');
    if (n.policies.reserve === 'large') notes.push('istruisce la riserva con grandi manovre');
    const allies = s.treaties.filter((t) => !t.violated && t.type === 'alliance' && (t.a === tag || t.b === tag)).map((t) => (t.a === tag ? t.b : t.a));
    if (allies.length) notes.push(`alleato ${allies.map((t) => di(w, t)).join(', ')}`);
    if (n.stability < 35) notes.push('disordini all\'interno');
    return { tag, mood, opinion: op, notes };
  }).sort((a, b) => a.opinion - b.opinion || (a.tag < b.tag ? -1 : 1));
}

export const byText = (w: World, by: number) => { const d = by - w.state.day; return d <= 0 ? 'adesso' : d <= 7 ? 'entro la settimana' : d <= 70 ? `entro ${Math.ceil(d / 7)} settimane` : `il ${formatDate(by)}`; };
