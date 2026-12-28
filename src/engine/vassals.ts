// Stati soggetti: tributari, vassalli e protettorati, con il desiderio di indipendenza.
//
// Tributario: paga un tributo, per il resto è libero (Egitto, Bulgaria, Tunisi verso la Porta).
// Vassallo: paga di più, segue il signore in guerra, non dichiara guerre da solo.
// Protettorato: il signore tiene la politica estera (niente trattati propri), le truppe del signore
// passano liberamente; dopo due anni con desiderio di indipendenza basso si può annettere.
//
// Il desiderio di indipendenza (0-100) va ogni settimana verso un obiettivo: base del livello,
// forza relativa del soggetto, debolezza del signore (guerre, stanchezza, instabilità), sostegno
// straniero, meno la stima verso il signore, i commerci con lui, gli investimenti e le sue truppe.

import { LOCAL_STANCE } from '../scenario/colonial1881';
import { checkAlive, declareWar, makePeace, settleOccupations } from './diplomacy';
import type { GameEvent, Tag } from './types';
import { atWar, changeOpinion, clamp, dateOf, emit, nationName, opinion, rand, warsOf, type World } from './world';

export type SubjectLevel = 'tributario' | 'vassallo' | 'protettorato';
export const LEVELS: SubjectLevel[] = ['tributario', 'vassallo', 'protettorato'];
export const LEVEL_INFO: Record<SubjectLevel, { label: string; tribute: number; base: number; desc: string }> = {
  tributario: { label: 'tributario', tribute: 0.05, base: 50, desc: 'paga il 5% delle entrate; per il resto è libero' },
  vassallo: { label: 'vassallo', tribute: 0.1, base: 40, desc: 'paga il 10%, segue il signore in guerra, non dichiara guerre da solo' },
  protettorato: { label: 'protettorato', tribute: 0.08, base: 30, desc: 'paga l\'8%; il signore tiene la politica estera e vi muove le truppe; annettibile dopo due anni' },
};

export interface Subject {
  subject: Tag;
  overlord: Tag;
  level: SubjectLevel;
  /** desiderio di indipendenza 0-100 */
  liberty: number;
  since: number;
  /** milioni investiti dal signore in opere nel soggetto */
  invested?: number;
}

const INITIAL: Subject[] = [
  { subject: 'EGY', overlord: 'TUR', level: 'tributario', liberty: 70, since: -3650 },
  { subject: 'TUN', overlord: 'TUR', level: 'tributario', liberty: 60, since: -3650 },
  { subject: 'BUL', overlord: 'TUR', level: 'tributario', liberty: 78, since: -900 },
  // Africa e Arabia
  { subject: 'TRU', overlord: 'GBR', level: 'protettorato', liberty: 60, since: -10000 }, // tregua perpetua del 1853
  { subject: 'BHR', overlord: 'GBR', level: 'protettorato', liberty: 65, since: -400 }, // trattato del 1880
  { subject: 'ZUL', overlord: 'GBR', level: 'tributario', liberty: 50, since: -500 }, // assetto di Wolseley dopo il 1879
  { subject: 'DMG', overlord: 'BOR', level: 'tributario', liberty: 70, since: -10000 },
  { subject: 'KGO', overlord: 'POR', level: 'tributario', liberty: 80, since: -8000 },
  // Asia centrale: Bukhara e Khiva protettorati russi dal 1873
  // stati principeschi indiani: alleanze sussidiarie e trattati con la Compagnia, poi con la Corona
  { subject: 'HYD', overlord: 'GBR', level: 'protettorato', liberty: 45, since: -20000 },
  { subject: 'MYS', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -30000 },
  { subject: 'KSH', overlord: 'GBR', level: 'protettorato', liberty: 45, since: -12000 },
  { subject: 'BRD', overlord: 'GBR', level: 'protettorato', liberty: 35, since: -20000 },
  { subject: 'GWA', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -20000 },
  { subject: 'HOL', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -20000 },
  { subject: 'BHO', overlord: 'GBR', level: 'protettorato', liberty: 35, since: -20000 },
  { subject: 'REW', overlord: 'GBR', level: 'protettorato', liberty: 35, since: -20000 },
  { subject: 'JAI', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -20000 },
  { subject: 'JOD', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -20000 },
  { subject: 'UDA', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -20000 },
  { subject: 'BIK', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -20000 },
  { subject: 'TVC', overlord: 'GBR', level: 'protettorato', liberty: 35, since: -25000 },
  { subject: 'COC', overlord: 'GBR', level: 'protettorato', liberty: 35, since: -25000 },
  { subject: 'PAT', overlord: 'GBR', level: 'protettorato', liberty: 35, since: -12000 },
  { subject: 'BAH', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -14000 },
  { subject: 'KAL', overlord: 'GBR', level: 'protettorato', liberty: 55, since: -1600 },
  { subject: 'KHP', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -14000 },
  { subject: 'KUT', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -20000 },
  { subject: 'MNP', overlord: 'GBR', level: 'protettorato', liberty: 50, since: -15000 },
  { subject: 'TRP', overlord: 'GBR', level: 'protettorato', liberty: 45, since: -20000 },
  { subject: 'SIK', overlord: 'GBR', level: 'protettorato', liberty: 55, since: -7000 },
  { subject: 'KUW', overlord: 'TUR', level: 'tributario', liberty: 80, since: -3400 }, // qaimmaqam ottomano dal 1871
  { subject: 'QAT', overlord: 'TUR', level: 'tributario', liberty: 70, since: -3200 }, // presidio a Doha dal 1872
  { subject: 'CAM', overlord: 'FRA', level: 'protettorato', liberty: 45, since: -9100 }, // trattato del 1863
  { subject: 'PRK', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -2500 }, // Pangkor 1874
  { subject: 'SEL', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -2500 },
  { subject: 'CAN', overlord: 'GBR', level: 'protettorato', liberty: 90, since: -5000 }, // dominio autonomo dal 1867
  { subject: 'MDV', overlord: 'GBR', level: 'tributario', liberty: 85, since: -10000 }, // doni annuali a Ceylon
  { subject: 'TIB', overlord: 'CHI', level: 'protettorato', liberty: 80, since: -60000 }, // amban di Lhasa
  { subject: 'COR', overlord: 'CHI', level: 'tributario', liberty: 85, since: -90000 },
  { subject: 'SAK', overlord: 'NED', level: 'protettorato', liberty: 45, since: -8000 }, // trattato di Siak 1858
  { subject: 'YOG', overlord: 'NED', level: 'protettorato', liberty: 35, since: -25000 },
  { subject: 'SUR', overlord: 'NED', level: 'protettorato', liberty: 35, since: -25000 },
  { subject: 'KTI', overlord: 'NED', level: 'protettorato', liberty: 50, since: -6500 },
  { subject: 'BON', overlord: 'NED', level: 'tributario', liberty: 75, since: -7500 }, // trattato del 1860
  { subject: 'TER', overlord: 'NED', level: 'protettorato', liberty: 45, since: -30000 },
  { subject: 'TID', overlord: 'NED', level: 'protettorato', liberty: 45, since: -30000 },
  { subject: 'SUL', overlord: 'SPA', level: 'protettorato', liberty: 70, since: -900 }, // trattato del 1878
  { subject: 'BNB', overlord: 'GBR', level: 'protettorato', liberty: 70, since: -1200 }, // concessione di Dent
  { subject: 'SUJ', overlord: 'GBR', level: 'protettorato', liberty: 40, since: -2500 }, // residente 1874
  { subject: 'PHU', overlord: 'SIA', level: 'tributario', liberty: 75, since: -20000 }, // tributo doppio Siam/Annam
  { subject: 'KED', overlord: 'SIA', level: 'tributario', liberty: 70, since: -20000 }, // bunga mas
  { subject: 'KEL', overlord: 'SIA', level: 'tributario', liberty: 75, since: -20000 },
  { subject: 'TRG', overlord: 'SIA', level: 'tributario', liberty: 80, since: -20000 },
  { subject: 'BUK', overlord: 'RUS', level: 'protettorato', liberty: 45, since: -2700 },
  { subject: 'KHI', overlord: 'RUS', level: 'protettorato', liberty: 50, since: -2700 },
];

export function subjects(w: World): Subject[] {
  const s = w.state;
  if (!s.subjects) s.subjects = INITIAL.filter((x) => s.nations[x.subject] && s.nations[x.overlord]).map((x) => ({ ...x }));
  return s.subjects;
}
/** Unico punto in cui nasce un legame di soggezione: toglie il vecchio signore del soggetto e, se il nuovo
 *  signore era a sua volta soggetto del suo nuovo soggetto, quel legame (niente catene circolari). */
export function setSubject(w: World, subject: Tag, overlord: Tag, level: SubjectLevel, liberty: number) {
  const s = w.state;
  s.subjects = subjects(w).filter((x) => x.subject !== subject && !(x.subject === overlord && x.overlord === subject));
  s.subjects.push({ subject, overlord, level, liberty, since: s.day });
}
/** Fine del legame fra due nazioni, in qualunque verso (indipendenza, guerra fra signore e soggetto). */
export function endSubjection(w: World, a: Tag, b: Tag) {
  w.state.subjects = subjects(w).filter((x) => !((x.subject === a && x.overlord === b) || (x.subject === b && x.overlord === a)));
}
export const subjectOf = (w: World, tag: Tag) => subjects(w).find((x) => x.subject === tag);
export const subjectsOf = (w: World, tag: Tag) => subjects(w).filter((x) => x.overlord === tag);
export const isProtectorate = (w: World, tag: Tag) => subjectOf(w, tag)?.level === 'protettorato';

const army = (w: World, t: Tag) => w.state.units.filter((u) => u.nation === t).reduce((a, u) => a + u.strength, 0);

/** Obiettivo del desiderio di indipendenza, con le voci (per l'interfaccia). */
export function libertyTarget(w: World, x: Subject): { target: number; parts: [string, number][] } {
  const s = w.state;
  const parts: [string, number][] = [];
  parts.push([`base (${x.level})`, LEVEL_INFO[x.level].base]);
  const power = Math.min(1.5, army(w, x.subject) / Math.max(1, army(w, x.overlord)));
  parts.push(['forza relativa', Math.round(power * 30)]);
  const ov = s.nations[x.overlord];
  const weak = ov.warExhaustion * 0.3 + Math.max(0, 50 - ov.stability) * 0.3 + (warsOf(s, x.overlord).length ? 5 : 0);
  if (weak) parts.push(['debolezza del signore', Math.round(weak)]);
  parts.push(['stima verso il signore', Math.round(-opinion(s, x.subject, x.overlord) * 0.15)]);
  let sponsor = 0;
  for (const t of Object.keys(s.nations)) if (t !== x.overlord && t !== x.subject && w.profiles[t]?.major) sponsor = Math.max(sponsor, (opinion(s, t, x.subject) - 30) * 0.2);
  if (sponsor > 0) parts.push(['sostegno straniero', Math.round(sponsor)]);
  const trade = (s.trades ?? []).filter((c) => (c.buyer === x.subject && c.seller === x.overlord) || (c.seller === x.subject && c.buyer === x.overlord)).length;
  if (trade) parts.push(['commerci col signore', -trade * 3]);
  if (x.invested) parts.push(['investimenti del signore', -Math.round(Math.min(20, x.invested * 0.25))]);
  const garrison = s.units.filter((u) => u.nation === x.overlord && s.owner[u.location] === x.subject).reduce((a, u) => a + u.strength, 0);
  if (garrison) parts.push(['truppe del signore', -Math.round(Math.min(15, garrison / 5000))]);
  const target = clamp(parts.reduce((a, [, v]) => a + v, 0), 0, 100);
  return { target, parts };
}

/** Tributo settimanale (milioni): positivo per il signore, negativo per il soggetto. */
export function tributeOf(w: World, tag: Tag): number {
  const s = w.state;
  let t = 0;
  for (const x of subjects(w)) {
    const inc = Math.max(0, s.nations[x.subject]?.lastBudget?.income ?? 0);
    const due = inc * LEVEL_INFO[x.level].tribute * (x.liberty >= 75 ? 0 : 1); // sopra 75 il tributo non arriva più
    if (x.overlord === tag) t += due;
    if (x.subject === tag) t -= due;
  }
  return Math.round(t * 100) / 100;
}

/** Il soggetto può dichiarare guerra? (null = sì) */
export function warBlock(w: World, a: Tag, b: Tag): string | null {
  const x = subjectOf(w, a);
  if (!x || x.level === 'tributario' || b === x.overlord) return null;
  if (x.level === 'protettorato') return `${nationName(w, a)} è un protettorato: la politica estera la decide ${nationName(w, x.overlord)}`;
  return atWar(w.state, x.overlord, b) ? null : `un vassallo dichiara guerra solo insieme al suo signore`;
}

/** Soggetti che entrano in guerra col signore (vassalli e protettorati, se non vogliono già andarsene). */
export function followers(w: World, overlord: Tag): Tag[] {
  return subjectsOf(w, overlord).filter((x) => x.level !== 'tributario' && x.liberty < 60).map((x) => x.subject);
}

// --- azioni ---

/**
 * Giorni fra due azioni sul legame con lo stesso soggetto (corte 06, giurato 3.2): sei cicli di allenta e stringi
 * nello stesso giorno abbassavano il desiderio d'indipendenza da 24 a 15 senza costi.
 */
export const BOND_GAP = 182;
const bondRefusal = (w: World, x: Subject) => (w.state.day - x.since < BOND_GAP ? `il legame è cambiato da meno di sei mesi: si potrà toccare di nuovo fra ${BOND_GAP - (w.state.day - x.since)} giorni` : null);

export function tighten(w: World, overlord: Tag, sub: Tag, sink: GameEvent[] = []): string | null {
  const x = subjectOf(w, sub);
  if (!x || x.overlord !== overlord) return 'non è un nostro soggetto';
  const i = LEVELS.indexOf(x.level);
  if (i >= LEVELS.length - 1) return 'è già un protettorato';
  const wait = bondRefusal(w, x);
  if (wait) return wait;
  if (x.liberty >= 25) return `desiderio di indipendenza troppo alto (${Math.round(x.liberty)}, serve sotto 25)`;
  x.level = LEVELS[i + 1]; x.liberty = clamp(x.liberty + 15, 0, 100); x.since = w.state.day;
  changeOpinion(w.state, sub, overlord, -10);
  emit(w, { type: 'subject', nations: [overlord, sub], text: `${nationName(w, sub)} diventa ${x.level} ${di(w, overlord)}.` }, sink);
  return null;
}

export function loosen(w: World, overlord: Tag, sub: Tag, sink: GameEvent[] = []): string | null {
  const s = w.state;
  const x = subjectOf(w, sub);
  if (!x || x.overlord !== overlord) return 'non è un nostro soggetto';
  const i = LEVELS.indexOf(x.level);
  const wait = bondRefusal(w, x);
  if (wait) return wait;
  changeOpinion(s, sub, overlord, 10);
  if (i === 0) {
    s.subjects = subjects(w).filter((y) => y !== x);
    changeOpinion(s, sub, overlord, 15);
    emit(w, { type: 'subject', nations: [overlord, sub], text: `${nationName(w, overlord)} riconosce la piena indipendenza ${di(w, sub)}.` }, sink);
    return null;
  }
  x.level = LEVELS[i - 1]; x.liberty = clamp(x.liberty - 20, 0, 100); x.since = s.day;
  emit(w, { type: 'subject', nations: [overlord, sub], text: `${nationName(w, overlord)} allenta la presa: ${nationName(w, sub)} ora è ${x.level}.` }, sink);
  return null;
}

export function annexRefusal(w: World, overlord: Tag, sub: Tag): string | null {
  const x = subjectOf(w, sub);
  if (!x || x.overlord !== overlord) return 'non è un nostro soggetto';
  if (x.level !== 'protettorato') return 'si annette solo un protettorato';
  if (x.liberty >= 20) return `desiderio di indipendenza troppo alto (${Math.round(x.liberty)}, serve sotto 20)`;
  if (w.state.day - x.since < 730) return 'serve almeno due anni di protettorato';
  if (w.profiles[sub]?.major) return 'una grande potenza non si annette';
  return null;
}

export function annex(w: World, overlord: Tag, sub: Tag, sink: GameEvent[] = []): string | null {
  const err = annexRefusal(w, overlord, sub);
  if (err) return err;
  const s = w.state;
  for (let p = 0; p < s.owner.length; p++) if (s.owner[p] === sub) { s.owner[p] = overlord; s.controller[p] = overlord; }
  checkAlive(w); // la nazione annessa esce da guerre, trattati, contratti, cantieri e ricerche
  for (const t of Object.keys(s.nations)) if (t !== overlord && t !== sub && w.profiles[t]?.major) changeOpinion(s, t, overlord, -6);
  emit(w, { type: 'subject', nations: [overlord, sub], text: `${nationName(w, overlord)} annette ${nationName(w, sub)}.` }, sink);
  return null;
}

/**
 * Dichiarazione d'indipendenza (desiderio ≥ 75). Se il signore è debole o impegnato altrove la accetta;
 * altrimenti è guerra.
 */
export function declareIndependence(w: World, sub: Tag, sink: GameEvent[] = []): string | null {
  const s = w.state;
  const x = subjectOf(w, sub);
  if (!x) return 'non è uno stato soggetto';
  if (x.liberty < 75) return `il paese non è pronto (desiderio di indipendenza ${Math.round(x.liberty)}, serve 75)`;
  const ov = x.overlord;
  s.subjects = subjects(w).filter((y) => y !== x);
  const busy = warsOf(s, ov).length > 0 && s.nations[ov].warExhaustion > 40;
  const weak = army(w, ov) < army(w, sub) * 1.5;
  changeOpinion(s, ov, sub, -30);
  if (busy || weak) {
    emit(w, { type: 'subject', nations: [ov, sub], text: `${nationName(w, sub)} proclama l'indipendenza; ${nationName(w, ov)}, ${busy ? 'impegnato altrove' : 'troppo debole'}, la accetta.` }, sink);
    return null;
  }
  emit(w, { type: 'subject', nations: [ov, sub], text: `${nationName(w, sub)} proclama l'indipendenza: ${nationName(w, ov)} non la riconosce.` }, sink);
  return declareWar(w, sub, ov, 'guerra d\'indipendenza', sink);
}

/** In guerra, occupata la capitale di uno stato minore: pace con protettorato (come il Bardo, 1881). */
export function protectorateRefusal(w: World, overlord: Tag, target: Tag): string | null {
  const s = w.state;
  if (!atWar(s, overlord, target)) return 'serve essere in guerra';
  if (w.profiles[target]?.major) return 'una grande potenza non diventa un protettorato';
  if (s.controller[s.nations[target].capital] !== overlord) return 'bisogna occuparne la capitale';
  if (subjectOf(w, overlord)) return 'uno stato soggetto non impone protettorati';
  return stanceRefusal(w, overlord, target);
}

/** La posizione di un regno locale (corte 00, principio 8): chi rifiuta ogni protettore si annette o si lascia, non
 *  si protegge. Vale per i trattati, per `imposeProtectorate` e per la richiesta di vassallaggio nella pace. */
export function stanceRefusal(w: World, overlord: Tag, target: Tag): string | null {
  const st = LOCAL_STANCE[target];
  if (st?.hostile === '*' || st?.hostile?.includes(overlord) || (st?.toward && st.toward !== overlord)) return 'non accetterà mai un protettore: si prendono le province';
  if (st?.notBefore && dateOf(w.state.day).getUTCFullYear() < st.notBefore) return `non accetta un protettore prima del ${st.notBefore}: per ora si prendono le province`;
  return null;
}

export function imposeProtectorate(w: World, overlord: Tag, target: Tag, sink: GameEvent[] = []): string | null {
  const err = protectorateRefusal(w, overlord, target);
  if (err) return err;
  const s = w.state;
  const old = subjectOf(w, target);
  makePeace(w, overlord, target, {}, sink);
  if (old && old.overlord !== overlord) { changeOpinion(s, old.overlord, overlord, -20); emit(w, { type: 'subject', nations: [old.overlord, target], text: `${nationName(w, old.overlord)} perde ogni sovranità su ${nationName(w, target)}.` }, sink); }
  setSubject(w, target, overlord, 'protettorato', 55);
  for (const t of Object.keys(s.nations)) if (t !== overlord && t !== target && w.profiles[t]?.major) changeOpinion(s, t, overlord, -3);
  emit(w, { type: 'subject', nations: [overlord, target], text: `Trattato di pace: ${nationName(w, target)} diventa protettorato ${di(w, overlord)}.` }, sink);
  return null;
}

const di = (w: World, t: Tag) => `di ${nationName(w, t)}`;

/** Fine settimana: desiderio di indipendenza, scelte delle nazioni non giocanti. */
export function weeklySubjects(w: World, sink: GameEvent[]) {
  const s = w.state;
  for (const x of [...subjects(w)]) {
    if (!s.nations[x.subject]?.alive || !s.nations[x.overlord]?.alive) { s.subjects = subjects(w).filter((y) => y !== x); continue; }
    const { target } = libertyTarget(w, x);
    const before = x.liberty;
    x.liberty = Math.round((x.liberty + (target - x.liberty) * 0.08) * 10) / 10;
    if (before < 75 && x.liberty >= 75 && (x.subject === s.player || x.overlord === s.player)) emit(w, { type: 'subject', nations: [x.overlord, x.subject], text: `${nationName(w, x.subject)} non versa più il tributo: il desiderio di indipendenza è alto.` }, sink);
    const r = rand(s.seed, 'vassallo', x.subject, s.day);
    // si proclama l'indipendenza solo se anche l'obiettivo la sostiene (corte 06, capo 5): Canada, Corea, Maldive,
    // Kongo, Kuwait, Tibet e Terengganu partono sopra 80 per i dati del 1881, ma l'obiettivo li riporta in basso; prima
    // il 15% delle partite cominciava con una guerra d'indipendenza canadese
    if (x.subject !== s.player && x.liberty >= 80 && target >= 75 && r < 0.06) { declareIndependence(w, x.subject, sink); continue; }
    if (x.overlord !== s.player) {
      if (x.level === 'protettorato' && !annexRefusal(w, x.overlord, x.subject) && r > 0.97 && s.day - x.since > 5 * 365) annex(w, x.overlord, x.subject, sink);
      else if (x.liberty < 20 && r > 0.95) tighten(w, x.overlord, x.subject, sink);
    }
  }
  // un legame finito toglie il passaggio alle truppe del signore e del soggetto
  settleOccupations(w);
}
