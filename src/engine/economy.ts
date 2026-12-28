import { reparationsOf } from './peace';
import { colonialWeight, ethnicStability } from './ethnic';
import { researchCost, techEffects } from './research';
import { ROMAN, UNIT_LABEL } from './setup';
import type { Budget, GameEvent, Policies, Tag, UnitType } from './types';
import { clamp, emit, enemiesOf, hostileUnitsAt, warsOf, type World } from './world';
import { effectiveResources } from './trade';
import { govEffects } from './politics';
import { buildingIncome, industryOf, maintenanceOf, manpowerBonus, recruitDiscount } from './construction';
import { tributeOf } from './vassals';
import { colonyIncome } from './colonial';
import { applyBudget, borrow, LOAN_MARKUP, post, repay } from './ledger';
import { placeName } from '../scenario/nomiProvince';

// Effetti meccanici delle politiche interne (il pannello "Interno" li mostra così come sono).
export const POLICY_EFFECTS = {
  tax: {
    low: { income: 0.85, stability: 5, label: 'Imposte basse' },
    normal: { income: 1, stability: 0, label: 'Imposte ordinarie' },
    high: { income: 1.2, stability: -8, label: 'Imposte alte' },
  },
  mobilization: {
    peace: { upkeep: 1, manpower: 1, stability: 0, label: 'Esercito di pace' },
    partial: { upkeep: 1.5, manpower: 2.2, stability: -2, label: 'Mobilitazione parziale' },
    full: { upkeep: 2.2, manpower: 4, stability: -6, label: 'Mobilitazione generale' },
  },
  infrastructure: {
    none: { cost: 0, rail: 0, label: 'Nessun investimento' },
    normal: { cost: 0.02, rail: 0.03, label: 'Investimenti ordinari' },
    heavy: { cost: 0.08, rail: 0.15, label: 'Grandi opere ferroviarie' },
  },
  press: {
    free: { stability: -3, exhaustion: 1.15, label: 'Stampa libera' },
    guided: { stability: 0, exhaustion: 1, label: 'Stampa orientata' },
    censored: { stability: 4, exhaustion: 0.75, label: 'Censura' },
  },
} as const;

export const RECRUIT: Record<UnitType, { men: number; cost: number; label: string }> = {
  infantry: { men: 20000, cost: 12, label: 'corpo d\'armata' },
  cavalry: { men: 8000, cost: 7, label: 'divisione di cavalleria' },
  artillery: { men: 8000, cost: 9, label: 'brigata d\'artiglieria' },
};

/** costo settimanale (milioni) di mille uomini in armi in tempo di pace */
/** Stanchezza di fondo di una guerra, a settimana: per una grande potenza un quinto contro soli Stati minori (fase C,
 *  corte 05, capo 12: prima la Francia contro il Uassulu si stancava quanto contro la Germania). */
export function baseWeariness(w: World, tag: Tag): number {
  const s = w.state;
  if (!w.profiles[tag]?.major) return 0.3;
  const foes = warsOf(s, tag).flatMap((x) => (x.attackers.includes(tag) ? x.defenders : x.attackers));
  return foes.some((f) => w.profiles[f]?.major) ? 0.3 : 0.06;
}

export const UPKEEP_PER_THOUSAND = 0.035;
/** Mantenimento per arma, rispetto alla fanteria: foraggio e rimonta per la cavalleria, pezzi, munizioni e traino per l'artiglieria. */
export const UPKEEP_ARM: Record<UnitType, number> = { infantry: 1, cavalry: 1.4, artillery: 1.5 };

/**
 * Province per nazione, in ordine di indice: `owned` quelle di cui è padrone, `touched` quelle di cui è padrone o che
 * controlla. Un solo passaggio sulla mappa per tutta la fase economica, invece di uno per nazione (168 × 4.500
 * province: era un terzo del turno). Si costruisce al momento e non si conserva: padroni e controllori cambiano
 * durante il turno. L'ordine di indice rende le somme identiche a quelle del ciclo su tutta la mappa.
 */
export interface ProvinceIndex { owned: Map<Tag, number[]>; touched: Map<Tag, number[]> }
export function provinceIndex(w: World): ProvinceIndex {
  const s = w.state;
  const owned = new Map<Tag, number[]>(), touched = new Map<Tag, number[]>();
  const push = (m: Map<Tag, number[]>, t: Tag, i: number) => { let a = m.get(t); if (!a) m.set(t, (a = [])); a.push(i); };
  for (let i = 0; i < s.owner.length; i++) {
    push(owned, s.owner[i], i);
    push(touched, s.owner[i], i);
    if (s.controller[i] !== s.owner[i]) push(touched, s.controller[i], i);
  }
  return { owned, touched };
}

/** Sotto questa stabilità ci sono disordini: entrate −5% e rischio di crisi doppio. */
export const UNREST = 30;
/** Peso della stabilità su entrate e leva: 0,85 a stabilità 0, 1 a 75, 1,05 a 100. */
export const stabilityFactor = (stability: number) => 0.85 + 0.2 * clamp(stability, 0, 100) / 100;

export function budget(w: World, tag: Tag, idx?: ProvinceIndex): Budget {
  const s = w.state;
  const n = s.nations[tag];
  const pol = n.policies;
  let popEff = 0, popOwn = 0, provinces = 0, occupied = 0;
  const fiscal = w.profiles[tag]?.fiscal ?? 1;
  // senza indice (interfaccia, IA) se ne fa uno: costa un passaggio sulla mappa, come il ciclo di prima
  for (const i of (idx ?? provinceIndex(w)).touched.get(tag) ?? []) {
    // il peso coloniale vale anche per le province occupate (corte 03, capo 11): prima un'occupata in Cina rendeva
    // al Giappone il 25% della popolazione, un'annessa l'8%, e occupare conveniva più che annettere
    const p = w.map.provinces[i].pop * fiscal * colonialWeight(w, tag, i);
    if (s.owner[i] === tag) { popOwn += p; if (!w.map.provinces[i].impassable) provinces++; }
    if (s.owner[i] === tag && s.controller[i] === tag) popEff += p;
    else if (s.controller[i] === tag) { popEff += p * 0.25; occupied++; } // requisizioni nelle province occupate
  }
  const trade = s.treaties.filter((t) => t.type === 'trade' && !t.violated && (t.a === tag || t.b === tag)).length;
  const res = effectiveResources(w, tag);
  const gov = govEffects(w, tag);
  // senza carbone le nazioni industriali lo comprano all'estero: entrate ridotte del 5%
  const ind = industryOf(w, tag);
  // l'idroelettrico ("carbone bianco") lo attenua, se il paese ha montagne
  const te = techEffects(w, tag);
  const relief = te.coalRelief && w.map.provinces.filter((p) => s.owner[p.id] === tag && p.terrain === 'mountain').length >= 3 ? te.coalRelief : 0;
  const coalMalus = ind >= 50 && res.missing.includes('carbone') ? 1 - 0.05 * (1 - relief) : 1;
  const works = buildingIncome(w, tag);
  // la stabilità conta (corte 05, capo 1): un paese in ordine riscuote e arruola meglio, uno in disordine peggio.
  // Fattore 0,85 a stabilità 0, 1 a 75, 1,05 a 100; sotto 30 i disordini tolgono un altro 5% delle entrate.
  // Prima l'Italia a stabilità 80 e a 15 aveva entrate e leva identiche
  const order = stabilityFactor(n.stability);
  const income = ((popEff / 1e6) * (0.6 + (0.8 * ind) / 100) * POLICY_EFFECTS.tax[pol.tax].income * (1 + Math.min(0.15, trade * 0.03)) * coalMalus * gov.income + res.income + works) * order * (n.stability < UNREST ? 0.95 : 1);
  // costo per arma (corte 01, capo 12): cavalli e pezzi costano più dei fanti
  const men = s.units.filter((u) => u.nation === tag).reduce((x, u) => x + u.strength * UPKEEP_ARM[u.type], 0);
  const war = warsOf(s, tag).length > 0;
  const upkeep = (men / 1000) * UPKEEP_PER_THOUSAND * POLICY_EFFECTS.mobilization[pol.mobilization].upkeep * (war ? 1.6 : 1) * gov.upkeep;
  // amministrazione: cresce con la dimensione dello Stato; governare territori occupati costa
  const administration = income * (0.28 + Math.min(0.12, provinces * 0.0004)) + occupied * 0.05;
  // spese civili (scuole, giustizia, sanità) per abitante; manutenzione delle opere
  const civil = (popOwn / 1e6) * 0.1;
  const maintenance = maintenanceOf(w, tag);
  const researchSpend = researchCost(w, tag);
  const interest = ((n.debt * 0.045) / 52) * gov.interest;
  const infrastructure = income * POLICY_EFFECTS.infrastructure[pol.infrastructure].cost;
  const manpowerGain = Math.round(popEff * 7e-5 * POLICY_EFFECTS.mobilization[pol.mobilization].manpower * gov.manpower * manpowerBonus(w, tag) * order);
  const r = (v: number) => Math.round(v * 100) / 100;
  const tradeNet = res.earn - res.pay;
  const tribute = tributeOf(w, tag);
  const repar = reparationsOf(w, tag);
  const colonies = colonyIncome(w, tag);
  return { income: r(income), resources: r(res.income), trade: r(tradeNet), tribute: r(tribute), reparations: r(repar), colonies: r(colonies), works: r(works), upkeep: r(upkeep), administration: r(administration), civil: r(civil), maintenance: r(maintenance), research: r(researchSpend), interest: r(interest), infrastructure: r(infrastructure), net: r(income + tradeNet + tribute + repar + colonies - upkeep - administration - civil - maintenance - researchSpend - interest - infrastructure), manpowerGain };
}

/** `own`: le province della nazione, se chi chiama ha già l'indice (fase economica); altrimenti si cercano. */
export function stabilityTarget(w: World, tag: Tag, own?: number[]): number {
  const n = w.state.nations[tag];
  const pol = n.policies;
  return clamp(w.profiles[tag].cohesion * 0.6 + 30 + POLICY_EFFECTS.tax[pol.tax].stability + POLICY_EFFECTS.mobilization[pol.mobilization].stability + POLICY_EFFECTS.press[pol.press].stability + govEffects(w, tag).stability + ethnicStability(w, tag, own) - n.warExhaustion * 0.4, 0, 100);
}

/** Aggiornamento economico settimanale (fine turno). */
export function weeklyEconomy(w: World, sink: GameEvent[]) {
  const s = w.state;
  // i bilanci si calcolano tutti prima di applicarne uno: tributi e spese di ricerca in comune leggono le entrate
  // dell'altra parte, e così tutte e due usano la stessa settimana (quello che uno paga, l'altro lo incassa)
  const budgets = new Map<Tag, Budget>();
  // la fase non cambia padroni né controllori: un indice solo per tutti i bilanci e le stabilità
  const idx = provinceIndex(w);
  for (const tag of Object.keys(s.nations)) if (s.nations[tag].alive) budgets.set(tag, budget(w, tag, idx));
  for (const [tag, b] of budgets) {
    const n = s.nations[tag];
    const pr = w.profiles[tag];
    n.lastBudget = b;
    if (applyBudget(w, tag, b.net) > 0) {
      n.stability = clamp(n.stability - (1.2 - pr.finance / 100), 0, 100);
      if (tag === s.player) emit(w, { type: 'deficit', nations: [tag], text: 'Le casse sono vuote: il governo emette nuovo debito.' }, sink);
    }
    n.manpower += b.manpowerGain;
    n.rail = clamp(n.rail + POLICY_EFFECTS.infrastructure[n.policies.infrastructure].rail + govEffects(w, tag).rail, 0, 100);
    let pop = 0;
    for (const i of idx.owned.get(tag) ?? []) pop += w.map.provinces[i].pop * colonialWeight(w, tag, i);
    pop ||= 1;
    if (warsOf(s, tag).length) n.warExhaustion = clamp(n.warExhaustion + (n.turnLosses / (pop / 1e6)) * 0.01 * POLICY_EFFECTS.press[n.policies.press].exhaustion * govEffects(w, tag).exhaustion * (1.3 - pr.cohesion / 100) + baseWeariness(w, tag), 0, 100);
    else n.warExhaustion = clamp(n.warExhaustion - 1.5, 0, 100);
    n.turnLosses = 0;
    const target = stabilityTarget(w, tag, idx.owned.get(tag) ?? []);
    n.stability = clamp(n.stability + clamp(target - n.stability, -1.5, 1), 0, 100);
    if (n.stability < 25 && tag === s.player) emit(w, { type: 'unrest', nations: [tag], text: 'Disordini e scioperi nelle città: la stabilità interna è pericolosamente bassa.' }, sink);
  }
}

export function setPolicy<K extends keyof Policies>(w: World, tag: Tag, key: K, value: Policies[K]): string | null {
  const opts = Object.keys(POLICY_EFFECTS[key]);
  if (!opts.includes(value as string)) return `valore non valido per ${key}: ${value}`;
  w.state.nations[tag].policies[key] = value;
  return null;
}

/** Arruolamento: costa denaro subito; l'unità nasce al 25% e si completa con la riserva. */
export function recruit(w: World, tag: Tag, type: UnitType, province: number, sink?: GameEvent[]): string | null {
  const s = w.state;
  const n = s.nations[tag];
  const spec = RECRUIT[type];
  if (!spec) return `tipo di unità sconosciuto: ${type}`;
  if (s.owner[province] !== tag || s.controller[province] !== tag) return 'si può arruolare solo in province proprie e controllate';
  if (!w.map.passable(province)) return 'nel deserto non si arruola';
  if (hostileUnitsAt(s, tag, province).length) return 'la provincia è contesa';
  // l'artiglieria senza ferro proprio costa il 30% in più (cannoni comprati all'estero)
  const base = (type === 'artillery' && effectiveResources(w, tag).missing.includes('ferro') ? spec.cost * 1.3 : spec.cost) * recruitDiscount(w, tag);
  const cost = Math.round(base * 10) / 10;
  if (n.treasury < cost) return `fondi insufficienti (servono ${cost} M)`;
  if (n.manpower < spec.men * 0.25) return 'riserva di uomini insufficiente';
  post(w, tag, 'arruolamenti', -cost);
  const men = Math.round(spec.men * 0.25);
  n.manpower -= men;
  const count = s.units.filter((u) => u.nation === tag && u.type === type).length + 1;
  const id = `${tag}-r${++s.nextId}`;
  s.units.push({
    id, nation: tag, type, name: `${ROMAN(count)} ${UNIT_LABEL[type]}${tag === s.player ? '' : ` ${w.profiles[tag].adjective}`} (nuova leva)`,
    strength: men, maxStrength: spec.men, morale: 0.5, supply: 1, experience: 0, entrench: 0,
    location: province, move: null, orders: [], inBattle: false, recovering: 0,
  });
  emit(w, { type: 'unit_raised', province, nations: [tag], text: `Arruolato un nuovo ${spec.label} a ${placeName(w.map.provinces[province])}.` }, sink);
  return null;
}


/** Riserva che una nazione non giocante vuole tenere in cassa: 20 settimane di entrate. */
export const reserveOf = (w: World, tag: Tag) => 20 * Math.max(1, w.state.nations[tag]?.lastBudget?.income ?? 10);

/** Finanze delle nazioni non giocanti: oltre la riserva rimborsano il debito; in deficit alzano le imposte. */
/** Mobilitazione di una nazione non giocante, proporzionata al nemico: generale se il nemico è in casa o vale
 *  almeno il 60% del proprio esercito, parziale dal 20%, nessuna per una guerra coloniale contro un piccolo
 *  stato. Prima ogni guerra era mobilitazione generale: la Francia contro Tunisi triplicava la spesa militare. */
export function aiMobilize(w: World, tag: Tag) {
  const s = w.state, n = s.nations[tag];
  const foes = enemiesOf(s, tag);
  if (!foes.size) { n.policies.mobilization = 'peace'; return; }
  let mine = 0, theirs = 0;
  for (const u of s.units) { if (u.nation === tag) mine += u.strength; else if (foes.has(u.nation)) theirs += u.strength; }
  const invaded = s.owner.some((o, p) => o === tag && foes.has(s.controller[p]) && w.map.provinces[p].modern === w.map.provinces[n.capital].modern);
  n.policies.mobilization = invaded || theirs >= mine * 0.6 ? 'full' : theirs >= mine * 0.2 ? 'partial' : 'peace';
}

export function aiFinances(w: World, tag: Tag) {
  const n = w.state.nations[tag];
  const b = n.lastBudget;
  if (!b) return;
  const reserve = reserveOf(w, tag);
  if (n.treasury > reserve && n.debt > 0) {
    repay(w, tag, (n.treasury - reserve) * 0.25);
  }
  if (b.net < 0 && n.treasury < 4 * b.income) n.policies.tax = 'high';
  else if (n.policies.tax === 'high' && b.net > 0.15 * b.income && n.stability < 60) n.policies.tax = 'normal';
}

// --- debito volontario (corte 03, capo 6) ---
// Il registro unico sapeva già rimborsare, ma lo usavano solo le nazioni non giocanti: il giocatore non poteva né
// azzerare il debito né indebitarsi per una guerra. Le due azioni passano dal registro come tutte le altre.

/**
 * Tetto provvisorio al debito volontario: dodici anni di entrate (il Regno Unito del 1881 ne aveva circa nove,
 * l'Italia sette e mezzo). Il tasso per paese e il default arrivano con il bilanciamento (corte 03, punto 9).
 */
export const DEBT_CAP_YEARS = 12;

/** Quanto si può ancora prendere in prestito (milioni incassati, sovrapprezzo escluso). */
export function loanRoom(w: World, tag: Tag): number {
  const n = w.state.nations[tag];
  const inc = n?.lastBudget?.income ?? budget(w, tag).income;
  return Math.max(0, Math.floor((DEBT_CAP_YEARS * 52 * Math.max(0, inc) - n.debt) / LOAN_MARKUP));
}

/** Rimborso volontario: restituisce il motivo del rifiuto, o null. */
export function repayDebt(w: World, tag: Tag, amount: number): string | null {
  const n = w.state.nations[tag];
  if (!n?.alive) return 'nazione inesistente';
  if (!(amount > 0)) return 'importo non valido';
  if (n.debt <= 0) return 'non abbiamo debito';
  if (n.treasury <= 0) return 'le casse sono vuote';
  repay(w, tag, amount);
  return null;
}

/** Nuovo prestito volontario: il debito cresce del 10% in più di quanto entra (commissioni e sconto d'emissione). */
export function takeLoan(w: World, tag: Tag, amount: number): string | null {
  const n = w.state.nations[tag];
  if (!n?.alive) return 'nazione inesistente';
  if (!(amount > 0)) return 'importo non valido';
  const room = loanRoom(w, tag);
  if (amount > room) return room > 0 ? `i banchieri non prestano più di ${room} M` : `i banchieri non prestano più: il debito supera ${DEBT_CAP_YEARS} anni di entrate`;
  borrow(w, tag, amount);
  return null;
}
