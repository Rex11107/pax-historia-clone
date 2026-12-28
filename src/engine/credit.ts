// Credito degli Stati (corte 03, punto 9): tasso per paese, tetto al debito, insolvenza e controllo internazionale.
//
// Prima ogni Stato pagava il 4,5% e poteva indebitarsi senza fine. Ora i banchieri prestano fino a un multiplo delle entrate che
// dipende dalla solidità delle finanze; chi ha superato il tetto e si trova ancora in disavanzo non trova chi gli presti, e
// fallisce: i creditori rinunciano a una parte del debito e in cambio amministrano le sue entrate, come la Commissione di Tunisi
// (1869), la Cassa del debito in Egitto (1876), il decreto di Muharrem (20 dicembre 1881) e il controllo in Grecia (1898).
import { dayOf } from '../scenario/politics1881';
import { restructure } from './ledger';
import type { GameEvent, Tag } from './types';
import { emit, The, type World } from './world';

/** Anni di entrate che i banchieri sono disposti a prestare. Nel 1881: Regno Unito 17,6 (ne ha 8,9), Italia 12,8 (7,5), Grecia 11,2. */
export const debtCapYears = (w: World, tag: Tag) => 10 + 0.08 * (w.profiles[tag]?.finance ?? 40);
/** Quanto resta del debito dopo un concordato: il decreto di Muharrem lo portò da 191 a 106 milioni di sterline. */
export const DEFAULT_CUT = 0.45;
/** Durata minima del controllo dei creditori, in giorni. */
export const CONTROL_DAYS = 10 * 365;
/** Tasso concordato durante il controllo: il minimo garantito dal decreto di Muharrem era l'1%, più l'ammortamento. */
export const CONTROL_RATE = 0.02;
/** Stabilità che costa avere i creditori in casa. */
export const CONTROL_STABILITY = -4;

export const debtCap = (w: World, tag: Tag, yearlyIncome: number) => debtCapYears(w, tag) * Math.max(0, yearlyIncome);
export const controlOf = (w: World, tag: Tag) => w.state.credit?.[tag];

/** Interesse annuo sul debito: quello del 1881 (o dalla solidità delle finanze), più un premio quando ci si avvicina al tetto. */
export function debtRate(w: World, tag: Tag, yearlyIncome: number): number {
  const c = controlOf(w, tag);
  if (c) return c.moratorium ? 0 : c.rate;
  const pr = w.profiles[tag];
  const base = pr?.rate ?? 0.028 + 0.00035 * (100 - (pr?.finance ?? 40));
  const load = w.state.nations[tag].debt / Math.max(1, debtCap(w, tag, yearlyIncome));
  return base + 0.03 * Math.min(1, Math.max(0, load - 0.75));
}

/** Situazione di partenza: l'Impero ottomano non paga dal 1875 e tratta coi creditori,
 *  Tunisi (dal 1869) e l'Egitto sono già sotto i commissari dei creditori. */
export function seedCredit(w: World) {
  const c: NonNullable<World['state']['credit']> = {};
  if (w.state.nations.TUR) c.TUR = { since: dayOf(1875, 10, 30), rate: 0, moratorium: dayOf(1881, 12, 20) };
  if (w.state.nations.EGY) c.EGY = { since: dayOf(1880, 7, 17), rate: 0.04 };
  if (w.state.nations.TUN) c.TUN = { since: dayOf(1869, 7, 5), rate: CONTROL_RATE };
  w.state.credit = c;
}

function settle(w: World, tag: Tag, sink: GameEvent[], text: string) {
  const n = w.state.nations[tag];
  const cut = restructure(w, tag, DEFAULT_CUT);
  (w.state.credit ??= {})[tag] = { since: w.state.day, rate: CONTROL_RATE };
  if (n.policies.tax === 'low') n.policies.tax = 'normal';
  emit(w, { type: 'default', nations: [tag], text: `${text} I creditori rinunciano a ${Math.round(cut)} milioni e amministrano una parte delle entrate.` }, sink);
}

/** Dopo i bilanci della settimana. `borrowed`: chi non aveva casse e ha dovuto emettere nuovo debito. */
export function weeklyCredit(w: World, borrowed: Set<Tag>, sink: GameEvent[]) {
  const s = w.state;
  for (const tag of Object.keys(s.nations)) {
    const n = s.nations[tag];
    const c = s.credit?.[tag];
    if (w.profiles[tag]?.micro) continue;
    if (!n.alive) { if (c) delete s.credit![tag]; continue; }
    const year = Math.max(0, n.lastBudget?.income ?? 0) * 52;
    if (c?.moratorium) {
      if (s.day >= c.moratorium) settle(w, tag, sink, `${The(w, tag)} si accorda coi creditori: nasce un'amministrazione del debito pubblico.`);
      continue;
    }
    if (c) {
      // il controllo finisce quando il debito torna leggero; se torna oltre il tetto dopo anni si ricomincia
      if (s.day - c.since < CONTROL_DAYS) continue;
      if (n.debt < 0.4 * debtCap(w, tag, year)) {
        delete s.credit![tag];
        emit(w, { type: 'default', nations: [tag], text: `${The(w, tag)} ha rimesso in ordine le finanze: finisce il controllo dei creditori.` }, sink);
      } else if (borrowed.has(tag) && n.debt > debtCap(w, tag, year)) settle(w, tag, sink, `${The(w, tag)} non paga di nuovo i suoi debiti.`);
      continue;
    }
    if (borrowed.has(tag) && n.debt > debtCap(w, tag, year) && n.debt > 1) {
      settle(w, tag, sink, `${The(w, tag)} è insolvente: nessuno le presta più denaro.`);
      n.stability = Math.max(0, n.stability - 8);
    }
  }
}
