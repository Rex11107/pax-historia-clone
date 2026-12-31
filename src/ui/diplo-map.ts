// Colori della carta diplomatica: relazioni di un paese, guerre in corso, blocchi di alleanze. Solo lettura dello stato.

import { chancery } from '../engine/chancery';
import type { Tag } from '../engine/types';
import { subjects } from '../engine/vassals';
import { atWar, opinion, sameSide, type World } from '../engine/world';

export type DiploMode = 'relazioni' | 'guerre' | 'alleanze';
export interface DiploPaint { key: string; color(tag: Tag): string; legend: { color: string; label: string; tag?: Tag }[] }

const SELF = '#2b5c8a', ALLY = '#5fa0cf', SUBJECT = '#a3cbe3', WAR = '#b3202f', CRISIS = '#e0862b', PACT = '#2f9484';
const QUIET = '#d9d8d0';
/** Giudizio, dal peggiore al migliore: soglia minima, parola, colore. Le fasce sono quelle dell'agenda (engine/agenda.ts), con una in più. */
export const MOODS: [number, string, string][] = [[-1000, 'ostile', '#d08a80'], [-44.99, 'freddo', '#e2c1b3'], [-10, 'tranquillo', QUIET], [15, 'cordiale', '#c9d9b0'], [40, 'amichevole', '#94bd7d']];
export const mood = (v: number) => MOODS.filter(([min]) => v >= min).pop()!;
const BLOCS = ['#3f6fa8', '#b5563f', '#5b8f4e', '#a9812f', '#7a5a9a', '#3d918f', '#a84d78', '#6d7480'];
const ATT = ['#b3202f', '#d9713d', '#a34d7a', '#8c5a2b'], DEF = ['#2b5c8a', '#3d918f', '#5b7fbf', '#5b8f4e'];

/** Che cosa lega due paesi, la cosa più grave per prima. */
export function relation(w: World, a: Tag, b: Tag): { color: string; label: string } {
  const s = w.state;
  if (a === b) return { color: SELF, label: w.profiles[a].short[1] };
  if (atWar(s, a, b)) return { color: WAR, label: 'in guerra' };
  if (chancery(w).crises.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) return { color: CRISIS, label: 'in crisi' };
  const sub = subjects(w);
  if (sub.some((x) => (x.overlord === a && x.subject === b) || (x.overlord === b && x.subject === a))) return { color: SUBJECT, label: 'soggetto o signore' };
  const t = s.treaties.filter((x) => !x.violated && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
  if (t.some((x) => x.type === 'alliance') || sameSide(s, a, b)) return { color: ALLY, label: 'alleato' };
  if (t.some((x) => x.type !== 'trade')) return { color: PACT, label: 'patto o garanzia' };
  // chi obbedisce al nemico o all'alleato di qualcuno ne segue la sorte solo se è già in guerra: qui conta il giudizio
  const [, label, color] = mood(opinion(s, b, a));
  return { color, label };
}

function relations(w: World, focus: Tag): DiploPaint {
  const memo = new Map<Tag, { color: string; label: string }>();
  const of = (t: Tag) => { let r = memo.get(t); if (!r) memo.set(t, (r = relation(w, focus, t))); return r; };
  const seen = new Set<string>();
  for (const t of Object.keys(w.state.nations)) if (w.state.nations[t].alive && t !== 'NUL') seen.add(of(t).color);
  const all: [string, string][] = [[SELF, w.profiles[focus].short[1]], [WAR, 'in guerra'], [CRISIS, 'in crisi'], [ALLY, 'alleati'], [SUBJECT, 'soggetti o signore'], [PACT, 'patti e garanzie'], ...[...MOODS].reverse().map(([, l, c]): [string, string] => [c, l])];
  return { key: '', color: (t) => of(t).color, legend: all.filter(([c]) => seen.has(c)).map(([color, label]) => ({ color, label })) };
}

function wars(w: World): DiploPaint {
  const m = new Map<Tag, string>(), legend: DiploPaint['legend'] = [];
  w.state.wars.forEach((x, i) => {
    const a = ATT[i % ATT.length], d = DEF[i % DEF.length];
    for (const t of x.attackers) if (!m.has(t)) m.set(t, a);
    for (const t of x.defenders) if (!m.has(t)) m.set(t, d);
    const who = (l: Tag[]) => w.profiles[l[0]].short[1] + (l.length > 2 ? ` e altri ${l.length - 1}` : l.length === 2 ? ` e ${w.profiles[l[1]].short[1]}` : '');
    if (legend.length < 8) legend.push({ color: a, label: who(x.attackers), tag: x.attackers[0] }, { color: d, label: `contro ${who(x.defenders)}`, tag: x.defenders[0] });
  });
  if (!legend.length) legend.push({ color: QUIET, label: 'nessuna guerra in corso' });
  return { key: '', color: (t) => m.get(t) ?? QUIET, legend };
}

/** Blocchi: chi è legato da alleanze o da soggezione, a catena. Prende il nome dalla potenza più popolosa. */
export function blocs(w: World): Tag[][] {
  const s = w.state, up = new Map<Tag, Tag>();
  const root = (t: Tag): Tag => { const p = up.get(t); return p === undefined || p === t ? t : root(p); };
  const join = (a: Tag, b: Tag) => { if (!s.nations[a]?.alive || !s.nations[b]?.alive) return; if (!up.has(a)) up.set(a, a); if (!up.has(b)) up.set(b, b); const x = root(a), y = root(b); if (x !== y) up.set(y, x); };
  for (const t of s.treaties) if (t.type === 'alliance' && !t.violated) join(t.a, t.b);
  for (const x of subjects(w)) join(x.overlord, x.subject);
  const groups = new Map<Tag, Tag[]>();
  for (const t of up.keys()) { const r = root(t); const g = groups.get(r); if (g) g.push(t); else groups.set(r, [t]); }
  const pop = new Map<Tag, number>();
  w.map.provinces.forEach((p, i) => pop.set(s.owner[i], (pop.get(s.owner[i]) ?? 0) + p.pop));
  const weight = (t: Tag) => (w.profiles[t]?.major ? 1e12 : 0) + (pop.get(t) ?? 0);
  return [...groups.values()].map((g) => g.sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1))).sort((a, b) => weight(b[0]) - weight(a[0]) || (a[0] < b[0] ? -1 : 1));
}

function alliances(w: World): DiploPaint {
  const m = new Map<Tag, string>(), legend: DiploPaint['legend'] = [];
  blocs(w).forEach((g, i) => {
    const color = i < BLOCS.length - 1 ? BLOCS[i] : BLOCS[BLOCS.length - 1];
    for (const t of g) m.set(t, color);
    const allies = g.slice(1).filter((t) => w.profiles[t]?.major);
    if (i < BLOCS.length - 1) legend.push({ color, label: [g[0], ...allies].map((t) => w.profiles[t].short[1]).join(', ') + (g.length - 1 > allies.length ? ` (+${g.length - 1 - allies.length})` : ''), tag: g[0] });
    else if (i === BLOCS.length - 1) legend.push({ color, label: 'altri blocchi' });
  });
  legend.push({ color: QUIET, label: 'nessun legame' });
  return { key: '', color: (t) => m.get(t) ?? QUIET, legend };
}

export function diploPaint(w: World, mode: DiploMode, focus: Tag): DiploPaint {
  const p = mode === 'guerre' ? wars(w) : mode === 'alleanze' ? alliances(w) : relations(w, focus);
  // la chiave dice alla mappa se ridipingere: i colori di tutti, in ordine
  p.key = mode + Object.keys(w.state.nations).map((t) => p.color(t)).join('');
  return p;
}
