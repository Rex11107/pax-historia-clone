import { BLOCKADE_STABILITY, BLOCKADE_WEARINESS, seaTradeIncome, seaTradeOf } from './sea-trade';
import { reparationsOf } from './peace';
import { colonialWeight, ethnicStability } from './ethnic';
import { researchCost, techEffects } from './research';
import { ROMAN, UNIT_LABEL } from './setup';
import type { Budget, GameEvent, Policies, Tag, UnitType } from './types';
import { clamp, emit, enemiesOf, hostileUnitsAt, rand, warsOf, type World } from './world';
import { BUILD_SHARE, fleet1881, fleetUpkeep, navalOf, navyOf, setAside, program } from './navy';
import { effectiveResources } from './trade';
import { govEffects } from './politics';
import { buildingIncome, industryOf, maintenanceOf, manpowerBonus, recruitDiscount } from './construction';
import { tributeOf } from './vassals';
import { colonyIncome } from './colonial';
import { applyBudget, borrow, LOAN_MARKUP, post, repay } from './ledger';
import { controlOf, CONTROL_STABILITY, debtCap, debtCapYears, debtRate, weeklyCredit } from './credit';
import { serviceOf, standing } from './levy';
import { RESERVE_POLICY } from '../scenario/levy1881';
import { popAt, populations } from './population';
import { placeName } from '../scenario/nomiProvince';

// Effetti meccanici delle politiche interne (il pannello "Interno" li mostra così come sono).
export const POLICY_EFFECTS = {
  tax: {
    low: { income: 0.85, stability: 5, label: 'Imposte basse' },
    normal: { income: 1, stability: 0, label: 'Imposte ordinarie' },
    high: { income: 1.2, stability: -8, label: 'Imposte alte' },
  },
  // gli uomini in più li chiama la riserva (levy.ts) e si pagano da sé: qui resta il sovrapprezzo di cavalli, treni e indennità
  mobilization: {
    peace: { upkeep: 1, manpower: 1, stability: 0, label: 'Esercito di pace' },
    partial: { upkeep: 1.1, manpower: 2.2, stability: -2, label: 'Mobilitazione parziale' },
    full: { upkeep: 1.2, manpower: 4, stability: -6, label: 'Mobilitazione generale' },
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
  // la flotta è una scelta di bilancio (corte 03, capo 12): in economia mezzi equipaggi e scali fermi, col programma più denaro ai cantieri
  navy: {
    reduced: { cost: 0.75, label: 'Flotta in economia' },
    normal: { cost: 1, label: 'Flotta ordinaria' },
    program: { cost: 1, label: 'Programma navale' },
  },
  reserve: RESERVE_POLICY,
} as const;

export const RECRUIT: Record<UnitType, { men: number; cost: number; label: string }> = {
  infantry: { men: 20000, cost: 12, label: 'corpo d\'armata' },
  cavalry: { men: 8000, cost: 7, label: 'divisione di cavalleria' },
  artillery: { men: 8000, cost: 9, label: 'brigata d\'artiglieria' },
};

/** Stanchezza di fondo di una guerra, a settimana: per una grande potenza un quinto contro soli Stati minori (fase C,
 *  corte 05, capo 12: prima la Francia contro il Uassulu si stancava quanto contro la Germania). */
export function baseWeariness(w: World, tag: Tag): number {
  const s = w.state;
  if (!w.profiles[tag]?.major) return 0.3;
  const foes = warsOf(s, tag).flatMap((x) => (x.attackers.includes(tag) ? x.defenders : x.attackers));
  return foes.some((f) => w.profiles[f]?.major) ? 0.3 : 0.06;
}

/** Quanto costa in più l'esercito in guerra: tutto contro una grande potenza, il solo corpo di spedizione contro soli Stati minori. */
function warCost(w: World, tag: Tag): number {
  if (!warsOf(w.state, tag).length) return 1;
  return w.profiles[tag]?.major && baseWeariness(w, tag) < 0.3 ? 1.15 : 1.6;
}

/** Costo settimanale (milioni) di mille fanti in tempo di pace: 1.150 franchi l'anno a testa; ogni paese ha il suo `armyCost`. */
export const UPKEEP_PER_THOUSAND = 0.022;
/** Dove non c'è un bilancio storico, l'esercito di pace vive della terra e costa al più questa parte delle entrate ordinarie. */
const LEVY_SHARE = 0.3;
/** Quanto l'industria costruita in partita pesa sulle entrate, rispetto a quella del 1881 (il resto dell'opera rende in `WORKS_YIELD`). */
export const WORKS_INDUSTRY = 0.04;
/** Le spese civili crescono più della ricchezza (Adolph Wagner, 1883): scuole, poste, assicurazioni, sei millesimi l'anno. */
export const WAGNER = 0.006;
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
  const pr = w.profiles[tag];
  let popEff = 0, provinces = 0, occupied = 0;
  const fiscal = pr?.fiscal ?? 1;
  const pops = populations(w);
  // senza indice (interfaccia, IA) se ne fa uno: costa un passaggio sulla mappa, come il ciclo di prima
  for (const i of (idx ?? provinceIndex(w)).touched.get(tag) ?? []) {
    // il peso coloniale vale anche per le province occupate (corte 03, capo 11): prima un'occupata in Cina rendeva
    // al Giappone il 25% della popolazione, un'annessa l'8%, e occupare conveniva più che annettere
    const p = pops[i] * colonialWeight(w, tag, i);
    if (s.owner[i] === tag && !w.map.provinces[i].impassable) provinces++;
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
  // l'industria del 1881 e le conoscenze contano per intero, le opere costruite poco: un opificio non cambia il fisco di un impero
  const indTax = clamp((pr?.industry ?? 30) + te.industry * 0.5 + (ind - (pr?.industry ?? 30) - te.industry * 0.5) * WORKS_INDUSTRY, 0, 130);
  const taxed = (popEff / 1e6) * (0.6 + (0.8 * indTax) / 100) * fiscal * (1 + Math.min(0.15, trade * 0.03)) * coalMalus * gov.income;
  const calm = order * (n.stability < UNREST ? 0.95 : 1);
  const income = (taxed * POLICY_EFFECTS.tax[pol.tax].income + res.income + works) * calm;
  // entrate con imposte ordinarie: la misura delle spese che non seguono la pressione fiscale
  const ordinary = (taxed + res.income + works) * calm;
  const years = s.day / 365.25;
  // costo per arma (corte 01, capo 12): cavalli e pezzi costano più dei fanti
  const men = s.units.filter((u) => u.nation === tag).reduce((x, u) => x + u.strength * UPKEEP_ARM[u.type], 0);
  const soldier = pr?.armyCost ?? Math.min(1, (LEVY_SHARE * ordinary) / (UPKEEP_PER_THOUSAND * Math.max(1, (pr?.armyPeace ?? 5000) / 1000)));
  const upkeep = (men / 1000) * UPKEEP_PER_THOUSAND * soldier * POLICY_EFFECTS.mobilization[pol.mobilization].upkeep * RESERVE_POLICY[pol.reserve ?? 'normal'].upkeep * warCost(w, tag) * gov.upkeep;
  // amministrazione: cresce con la dimensione dello Stato; governare territori occupati costa
  const administration = income * (0.08 + Math.min(0.06, provinces * 0.0003)) + occupied * 0.02;
  // spese civili (scuole, giustizia, sanità, lavori): una parte delle entrate ordinarie che cresce negli anni
  const civil = ordinary * (pr?.civil ?? 0.45) * (1 + WAGNER * years);
  const fleet = fleetCost(w, tag);
  const maintenance = maintenanceOf(w, tag);
  const researchSpend = researchCost(w, tag);
  const interest = ((n.debt * debtRate(w, tag, income * 52)) / 52) * gov.interest;
  const infrastructure = income * POLICY_EFFECTS.infrastructure[pol.infrastructure].cost;
  const manpowerGain = Math.round(popEff * (pr?.levy ?? 1) * 7e-5 * POLICY_EFFECTS.mobilization[pol.mobilization].manpower * gov.manpower * manpowerBonus(w, tag) * order);
  const r = (v: number) => Math.round(v * 100) / 100;
  const tradeNet = res.earn - res.pay;
  const tribute = tributeOf(w, tag);
  const repar = reparationsOf(w, tag);
  const colonies = colonyIncome(w, tag);
  const atSea = seaTradeIncome(w, tag, income);
  return { income: r(income), resources: r(res.income), trade: r(tradeNet), tribute: r(tribute), reparations: r(repar), ...(atSea ? { sea: r(atSea) } : {}), colonies: r(colonies), works: r(works), upkeep: r(upkeep), fleet: r(fleet), administration: r(administration), civil: r(civil), maintenance: r(maintenance), research: r(researchSpend), interest: r(interest), infrastructure: r(infrastructure), net: r(income + tradeNet + tribute + repar + colonies + atSea - upkeep - fleet - administration - civil - maintenance - researchSpend - interest - infrastructure), manpowerGain };
}

/**
 * Bilancio settimanale della marina: `keep` mantiene le navi che ci sono, `build` va al fondo delle costruzioni.
 * Il bilancio del 1881 (o una stima dalla forza navale) vale per la flotta del 1881 e segue il mantenimento di quella di oggi
 * (classe, serie e aggiornamenti di ogni divisione), con prezzi che rincarano del 2% l'anno. In economia non si costruisce; un
 * programma navale aggiunge denaro agli scali. A cantieri fermi il fondo si riempie fino a un anno, poi quella parte non si spende.
 */
export function navyBudget(w: World, tag: Tag): { keep: number; build: number; yearly: number } {
  const pr = w.profiles[tag], v = navyOf(w, tag);
  const pol = w.state.nations[tag].policies.navy;
  const was = fleet1881(tag).upkeep, now = fleetUpkeep(w, tag);
  const old = pr?.navyCost ?? 0.03 * (pr?.naval ?? 0) ** 2 * (pr?.fiscal ?? 1);
  const dear = (1 + (0.02 * w.state.day) / 365.25) / 52;
  const base = (was > 0 ? old * (now / was) : old + (now * (w.profiles.GBR?.navyCost ?? 270)) / fleet1881('GBR').upkeep) * dear;
  if (!(was > 0 || now > 0 || v.yard.length || pol === 'program')) return { keep: base * POLICY_EFFECTS.navy[pol].cost, build: 0, yearly: 0 };
  // le leggi navali storiche (PROGRAMS): denaro in più agli scali delle IA che le hanno avute
  const law = tag === w.state.player ? 0 : (program(w, tag)?.fondi ?? 0) * (w.state.nations[tag].lastBudget?.income ?? 0);
  const share = pol === 'reduced' ? 0 : BUILD_SHARE * base + law + (pol === 'program' ? 0.1 + 0.02 * navalOf(w, tag) : 0);
  const idle = !v.yard.length && v.fund >= share * 52;
  return { keep: base * (1 - BUILD_SHARE) * (pol === 'reduced' ? 0.9 : 1), build: idle ? 0 : share, yearly: share * 52 };
}
export const fleetCost = (w: World, tag: Tag): number => { const b = navyBudget(w, tag); return b.keep + b.build; };

/** `own`: le province della nazione, se chi chiama ha già l'indice (fase economica); altrimenti si cercano. */
export function stabilityTarget(w: World, tag: Tag, own?: number[]): number {
  const n = w.state.nations[tag];
  const pol = n.policies;
  return clamp(w.profiles[tag].cohesion * 0.6 + 30 + POLICY_EFFECTS.tax[pol.tax].stability + POLICY_EFFECTS.mobilization[pol.mobilization].stability + POLICY_EFFECTS.press[pol.press].stability + govEffects(w, tag).stability + ethnicStability(w, tag, own) - n.warExhaustion * 0.4 - (seaTradeOf(w, tag)?.blockade ?? 0) * BLOCKADE_STABILITY + (controlOf(w, tag) ? CONTROL_STABILITY : 0), 0, 100);
}

/** Aggiornamento economico settimanale (fine turno). */
export function weeklyEconomy(w: World, sink: GameEvent[]) {
  const s = w.state;
  // i bilanci si calcolano tutti prima di applicarne uno: tributi e spese di ricerca in comune leggono le entrate
  // dell'altra parte, e così tutte e due usano la stessa settimana (quello che uno paga, l'altro lo incassa)
  const budgets = new Map<Tag, Budget>();
  // la fase non cambia padroni né controllori: un indice solo per tutti i bilanci e le stabilità
  const idx = provinceIndex(w);
  const borrowed = new Set<Tag>();
  for (const tag of Object.keys(s.nations)) if (s.nations[tag].alive) budgets.set(tag, budget(w, tag, idx));
  for (const [tag, b] of budgets) {
    const n = s.nations[tag];
    const pr = w.profiles[tag];
    n.lastBudget = b;
    if (applyBudget(w, tag, b.net) > 0) {
      borrowed.add(tag);
      n.stability = clamp(n.stability - (1.2 - pr.finance / 100), 0, 100);
      if (tag === s.player) emit(w, { type: 'deficit', nations: [tag], text: 'Le casse sono vuote: il governo emette nuovo debito.' }, sink);
    }
    n.manpower += b.manpowerGain;
    n.rail = clamp(n.rail + POLICY_EFFECTS.infrastructure[n.policies.infrastructure].rail + govEffects(w, tag).rail, 0, 100);
    setAside(w, tag, navyBudget(w, tag).build);
    let pop = 0;
    for (const i of idx.owned.get(tag) ?? []) pop += popAt(w, i) * colonialWeight(w, tag, i);
    pop ||= 1;
    if (warsOf(s, tag).length) n.warExhaustion = clamp(n.warExhaustion + (n.turnLosses / (pop / 1e6)) * 0.01 * POLICY_EFFECTS.press[n.policies.press].exhaustion * govEffects(w, tag).exhaustion * (1.3 - pr.cohesion / 100) + baseWeariness(w, tag) + (seaTradeOf(w, tag)?.blockade ?? 0) * BLOCKADE_WEARINESS, 0, 100);
    else n.warExhaustion = clamp(n.warExhaustion - 1.5, 0, 100);
    n.turnLosses = 0;
    const target = stabilityTarget(w, tag, idx.owned.get(tag) ?? []);
    n.stability = clamp(n.stability + clamp(target - n.stability, -1.5, 1), 0, 100);
    if (n.stability < 25 && tag === s.player) emit(w, { type: 'unrest', nations: [tag], text: 'Disordini e scioperi nelle città: la stabilità interna è pericolosamente bassa.' }, sink);
  }
  weeklyCredit(w, borrowed, sink);
}

export function setPolicy<K extends keyof Policies>(w: World, tag: Tag, key: K, value: Policies[K]): string | null {
  const opts = Object.keys(POLICY_EFFECTS[key]);
  if (!opts.includes(value as string)) return `valore non valido per ${key}: ${value}`;
  if (key === 'reserve' && !serviceOf(tag).reserve) return 'senza leva obbligatoria non c\'è una riserva da istruire';
  if (key === 'tax' && value === 'low' && controlOf(w, tag)) return 'i creditori che amministrano le entrate non permettono di abbassare le imposte';
  if (key === 'navy' && value === 'program' && !w.map.provinces.some((p) => p.coast && w.state.owner[p.id] === tag)) return 'senza coste non si costruisce una flotta';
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


/** Riserva che una nazione non giocante vuole tenere in cassa: 15 settimane di entrate. */
export const reserveOf = (w: World, tag: Tag) => 15 * Math.max(1, w.state.nations[tag]?.lastBudget?.income ?? 10);

/** Mobilitazione di una nazione non giocante, proporzionata al nemico: generale se il nemico è in casa o vale
 *  almeno il 60% del proprio esercito, parziale dal 20%, nessuna per una guerra coloniale contro un piccolo
 *  stato. Prima ogni guerra era mobilitazione generale: la Francia contro Tunisi triplicava la spesa militare. */
export function aiMobilize(w: World, tag: Tag) {
  const s = w.state, n = s.nations[tag];
  const foes = enemiesOf(s, tag);
  if (!foes.size) { n.policies.mobilization = 'peace'; return; }
  let mine = 0, theirs = 0;
  for (const u of s.units) { if (u.nation === tag) mine += standing(u); else if (foes.has(u.nation)) theirs += standing(u); }
  const invaded = s.owner.some((o, p) => o === tag && foes.has(s.controller[p]) && w.map.provinces[p].modern === w.map.provinces[n.capital].modern);
  n.policies.mobilization = invaded || theirs >= mine * 0.6 ? 'full' : theirs >= mine * 0.2 ? 'partial' : 'peace';
}

/** Quota delle entrate che una nazione non giocante lascia al risparmio prima di spendere di più. */
const MARGIN_LOW = 0.05, MARGIN_HIGH = 0.12;

/**
 * Politica di bilancio delle nazioni non giocanti, a fasce (corte 03, punto 7): riserva, poi flotta ed esercito, poi opere, poi
 * imposte più basse; in disavanzo lo stesso cammino all'indietro. Una decisione al trimestre: un governo non cambia bilancio
 * ogni settimana, e il risultato della scelta prima deve vedersi nel saldo.
 */
export function aiFinances(w: World, tag: Tag) {
  const s = w.state, n = s.nations[tag], pr = w.profiles[tag];
  const b = n.lastBudget;
  if (!b) return;
  const reserve = reserveOf(w, tag);
  if (n.treasury > reserve && n.debt > 0) {
    // il debito pubblico si ammortizza, non si estingue: il Regno Unito tolse 3.000 milioni di franchi in vent'anni. Chi ha due
    // riserve in cassa rimborsa di più, come gli Stati Uniti
    const quota = n.treasury > 2 * reserve ? n.debt * 0.0015 : n.debt * 0.00025;
    repay(w, tag, Math.min((n.treasury - reserve) * 0.25, Math.max(quota, 0.02 * b.income)));
  }
  if (Math.floor(s.day / 7) % 13 !== Math.floor(rand(s.seed, 'bilancio', tag) * 13)) return;
  const margin = b.net / Math.max(0.01, b.income);
  const pol = n.policies;
  const war = warsOf(s, tag).length > 0;
  // in guerra si va prima a debito: le imposte si alzano solo a casse quasi vuote
  if (margin < 0 && n.treasury < (war ? 0.15 : 0.5) * reserve) {
    if (pol.navy === 'program') pol.navy = 'normal';
    else if (pol.reserve === 'large') pol.reserve = 'normal';
    else if (pol.infrastructure === 'heavy') pol.infrastructure = 'normal';
    else if (pol.tax === 'low') pol.tax = 'normal';
    else if (pol.tax === 'normal') pol.tax = 'high';
    else if (pol.infrastructure === 'normal') pol.infrastructure = 'none';
    else if (pol.navy === 'normal' && pr.naval > 0 && !war && !program(w, tag)?.fondi) pol.navy = 'reduced'; // una legge navale non si ferma
    return;
  }
  // le imposte alte sono un'emergenza (fanno cadere i governi): si tolgono appena c'è una scorta, o se senza di loro si resta in pari
  if (pol.tax === 'high' && !war) { if (margin > 0.16 || (margin > 0.04 && n.treasury > 0.15 * reserve)) pol.tax = 'normal'; return; }
  if (war || margin < MARGIN_LOW) return;
  // prima si torna alla normalità
  if (pol.infrastructure === 'none') { pol.infrastructure = 'normal'; return; }
  if (pol.navy === 'reduced') { pol.navy = 'normal'; return; }
  if (margin < MARGIN_HIGH || n.treasury < 0.5 * reserve) return;
  // poi si spende l'avanzo
  const coast = w.map.provinces.some((p) => p.coast && s.owner[p.id] === tag);
  if (pol.navy === 'normal' && coast && pr.naval >= 15 && navalOf(w, tag) < 100) pol.navy = 'program';
  else if (pol.reserve === 'normal' && pr.major && serviceOf(tag).reserve && pr.rivals.length) pol.reserve = 'large';
  else if (pol.infrastructure === 'normal' && n.rail < 100) pol.infrastructure = 'heavy';
  else if (margin > 0.2 && pol.tax === 'normal' && !controlOf(w, tag)) pol.tax = 'low';
}

/**
 * Smobilitazione: finita la guerra si congeda un corpo arruolato in partita ogni quattro settimane, finché l'esercito torna a
 * quello di pace (che cresce dell'1,5% l'anno, `peaceArmy` in ai.ts). Gli uomini tornano nella riserva.
 */
export function aiDemobilize(w: World, tag: Tag) {
  if (Math.floor(w.state.day / 7) % 4) return;
  const s = w.state;
  const mine = s.units.filter((u) => u.nation === tag);
  if (mine.reduce((a, u) => a + standing(u), 0) <= w.profiles[tag].armyPeace * (1 + (0.015 * s.day) / 365.25) * 1.1) return;
  const u = mine.filter((x) => x.id.startsWith(`${tag}-r`) && !x.inBattle && s.controller[x.location] === tag).pop();
  if (!u) return;
  s.nations[tag].manpower += Math.round(standing(u));
  if (serviceOf(tag).reserve) s.nations[tag].trained = (s.nations[tag].trained ?? 0) + (u.strength - standing(u));
  s.units.splice(s.units.indexOf(u), 1);
}

// --- debito volontario (corte 03, capo 6) ---
// Il registro unico sapeva già rimborsare, ma lo usavano solo le nazioni non giocanti: il giocatore non poteva né
// azzerare il debito né indebitarsi per una guerra. Le due azioni passano dal registro come tutte le altre.

/** Quanto si può ancora prendere in prestito (milioni incassati, sovrapprezzo escluso). */
export function loanRoom(w: World, tag: Tag): number {
  const n = w.state.nations[tag];
  const inc = n?.lastBudget?.income ?? budget(w, tag).income;
  if (controlOf(w, tag)) return 0;
  return Math.max(0, Math.floor((debtCap(w, tag, inc * 52) - n.debt) / LOAN_MARKUP));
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
  if (amount > room) return room > 0 ? `i banchieri non prestano più di ${room} M` : controlOf(w, tag) ? 'i banchieri non prestano a chi è sotto il controllo dei creditori' : `i banchieri non prestano più: il debito supera ${Math.round(debtCapYears(w, tag))} anni di entrate`;
  borrow(w, tag, amount);
  return null;
}
