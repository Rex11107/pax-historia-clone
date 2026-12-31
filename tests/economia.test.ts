// Blocco A2 (corti 03 e 04): peso coloniale ovunque, debiti storici, ricerca sull'industria di oggi, sblocchi,
// giacimenti, mitragliatrice, cantieri altrui e debito volontario del giocatore.
import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/setup';
import { aiDemobilize, aiFinances, budget, loanRoom, recruit, repayDebt, setPolicy, takeLoan, weeklyEconomy } from '../src/engine/economy';
import { controlOf, debtCap, debtRate } from '../src/engine/credit';
import { payIndemnity } from '../src/engine/peace';
import { popAt } from '../src/engine/population';
import type { GameEvent } from '../src/engine/types';
import { navalOf, setAuto, weeklyNavy } from '../src/engine/navy';
import { FINANCE_1881 } from '../src/scenario/finance1881';
import { colonialWeight } from '../src/engine/ethnic';
import { nationResources } from '../src/engine/resources';
import { effectiveResources } from '../src/engine/trade';
import * as C from '../src/engine/construction';
import * as R from '../src/engine/research';
import { MAP } from './helpers';

const at = (w: ReturnType<typeof newGame>, lon: number, lat: number) => w.map.locate(lon, lat)!;

describe('peso coloniale', () => {
  it('le risorse delle colonie rendono l\'8% alla madrepatria (corte 03, capo 2)', () => {
    const w = newGame(MAP);
    const s = w.state;
    const colony = (i: number) => s.owner[i] === 'GBR' && colonialWeight(w, 'GBR', i) < 1;
    const ind = C.industryOf(w, 'GBR');
    const full = nationResources(w.map, w.map.resources, s.controller, s.owner, 'GBR', ind, (i) => C.extraLots(w, i));
    const colonial = nationResources(w.map, w.map.resources, s.controller, s.owner, 'GBR', ind, (i) => C.extraLots(w, i), (i) => (colony(i) ? 1 : 0));
    expect(colonial.income).toBeGreaterThan(5);
    // la rendita effettiva perde almeno l'80% della parte coloniale (i contratti del 1881 la spostano di poco)
    const eff = effectiveResources(w, 'GBR');
    expect(eff.income).toBeLessThan(full.income - 0.8 * colonial.income + 2);
  });

  it('occupare non rende più che annettere (corte 03, capo 11)', () => {
    const w = newGame(MAP);
    const s = w.state;
    // la provincia cinese più popolosa
    const p = w.map.provinces.filter((x) => s.owner[x.id] === 'CHI' && !x.impassable).sort((a, b) => b.pop - a.pop)[0].id;
    expect(colonialWeight(w, 'JAP', p)).toBeLessThan(1);
    const base = budget(w, 'JAP').income;
    s.controller[p] = 'JAP';
    C.touchBuildings();
    const occupied = budget(w, 'JAP').income - base;
    s.owner[p] = 'JAP';
    C.touchBuildings();
    const annexed = budget(w, 'JAP').income - base;
    expect(occupied).toBeGreaterThan(0);
    expect(annexed).toBeGreaterThanOrEqual(occupied);
  });

  it('opere e logistica pesano la popolazione coloniale (corte 04, capo 2)', () => {
    const w = newGame(MAP);
    const s = w.state;
    const b = C.buildings(w);
    const india = w.map.provinces.filter((x) => s.owner[x.id] === 'GBR' && s.controller[x.id] === 'GBR' && colonialWeight(w, 'GBR', x.id) < 1 && !b[x.id].tessile).sort((a, c) => c.pop - a.pop)[0];
    const london = at(w, -0.12, 51.5);
    expect(india.pop).toBeGreaterThan(w.map.provinces[london].pop);
    const i0 = C.buildingIncome(w, 'GBR');
    b[india.id].tessile = 1; C.touchBuildings();
    const dIndia = C.buildingIncome(w, 'GBR') - i0;
    delete b[india.id].tessile;
    const l0 = b[london].tessile ?? 0;
    b[london].tessile = l0 + 1; C.touchBuildings();
    const dLondon = C.buildingIncome(w, 'GBR') - i0;
    b[london].tessile = l0 || undefined; C.touchBuildings();
    expect(dIndia).toBeLessThan(dLondon);
    // la logistica britannica non conta più trecento milioni di indiani come carbone e fucili (prima 1580)
    expect(C.logistics(w, 'GBR').capacity).toBeLessThan(1000);
  });
});

describe('debiti storici (corte 03, capo 10)', () => {
  it('Stati Uniti, Giappone e Cina partono indebitati', () => {
    const w = newGame(MAP);
    expect(w.state.nations.USA.debt).toBeGreaterThan(10000);
    expect(w.state.nations.USA.debt).toBeLessThan(11500);
    expect(w.state.nations.JAP.debt).toBeGreaterThan(500);
    expect(w.state.nations.CHI.debt).toBeGreaterThan(0);
    expect(budget(w, 'USA').interest).toBeGreaterThan(5);
  });
});

describe('ricerca e opere (corte 04)', () => {
  it('la ricerca segue l\'industria di oggi, non quella del 1881 (capo 3)', () => {
    const w = newGame(MAP);
    const s = w.state;
    expect(w.profiles.SPA.industry).toBeLessThan(35);
    expect(R.researchSlots(w, 'SPA')).toBe(1);
    R.startResearch(w, 'SPA', 'telefono');
    const before = R.researchSlots(w, 'SPA');
    const proj = R.projectsOf(w, 'SPA')[0];
    const v0 = proj ? R.speedOf(w, proj) : 0;
    // la Spagna si industrializza: siderurgie nelle province più popolose (carbone delle Asturie, ferro di Biscaglia)
    const b = C.buildings(w);
    for (const p of w.map.provinces.filter((x) => s.owner[x.id] === 'SPA' && s.controller[x.id] === 'SPA' && !x.impassable).slice(0, 12)) b[p.id].siderurgia = 3;
    C.touchBuildings();
    expect(C.industryOf(w, 'SPA')).toBeGreaterThanOrEqual(35);
    expect(R.researchSlots(w, 'SPA')).toBeGreaterThan(before);
    if (proj) expect(R.speedOf(w, proj)).toBeGreaterThan(v0);
  });

  it('ogni opera si può portare al livello massimo con la ricerca (capo 1)', () => {
    for (const [k, info] of Object.entries(C.BUILDINGS) as [C.BuildingId, C.BuildingInfo][])
      for (let l = 2; l <= info.max; l++) expect(R.unlockTech(k, l), `${k} livello ${l}`).toBeTruthy();
  });

  it('la mitragliatrice non stanca chi la possiede (capo 10)', () => {
    expect(R.tech('mitragliatrice')!.effects.exhaustion).toBeUndefined();
  });

  it('i giacimenti rendono anche dove la risorsa c\'è già, e oro e diamanti si scavano (capi 7 e 8)', () => {
    const w = newGame(MAP);
    const s = w.state;
    // ogni giacimento della ricerca dà un lotto a chi controlla la provincia e conosce la tecnica
    for (const x of R.TECHS) for (const [r, lon, lat, name] of x.sites ?? []) {
      const p = w.map.locate(lon, lat);
      if (p === null || w.map.provinces[p].impassable) continue;
      const ctrl = s.controller[p];
      if (!R.knows(w, ctrl, x.id)) (R.research(w).known[ctrl] ??= []).push(x.id);
      expect(R.siteLots(w, p), name).toContain(r);
    }
    // la minette lorenese: la Mosella ha già il ferro, Thomas ne aggiunge un lotto
    const mosella = at(w, 6.05, 49.33);
    expect(w.map.resources[mosella]).toContain('ferro');
    expect(C.extraLots(w, mosella)).toContain('ferro');
    // Kimberley: la miniera del 1881 scava diamanti
    expect(C.extraLots(w, at(w, 24.77, -28.74)).filter((r) => r === 'diamanti').length).toBeGreaterThanOrEqual(1);
    // il Witwatersrand si apre nel 1886, per chiunque controlli la provincia
    const rand = at(w, 28.0, -26.2);
    expect(R.siteLots(w, rand)).not.toContain('oro');
    s.day = 365 * 5 + 200;
    expect(R.siteLots(w, rand)).toContain('oro');
    expect(C.buildRefusal(w, s.controller[rand], rand, 'miniera')).not.toMatch(/risorse minerarie/);
  });

  it('il Borinage è in Belgio', () => {
    const w = newGame(MAP);
    const p = at(w, 3.89, 50.41);
    expect(w.state.owner[p]).toBe('BEL');
    expect(C.level(w, p, 'miniera')).toBeGreaterThanOrEqual(1);
    expect(C.level(w, at(w, 3.6, 50.4), 'miniera')).toBe(0); // il Nord francese ha solo bestiame
  });

  it('un cantiere lo chiude solo chi l\'ha aperto, e l\'investimento nel vassallo torna indietro (capo 13)', () => {
    const w = newGame(MAP);
    const s = w.state;
    s.nations.ITA.treasury = 500;
    const milano = at(w, 9.19, 45.46);
    expect(C.startProject(w, 'ITA', milano, 'agricoltura')).toBeNull();
    const id = C.projects(w).find((x) => x.nation === 'ITA')!.id;
    expect(C.cancelProject(w, id, 'FRA')).toMatch(/nostro/);
    expect(C.projects(w).some((x) => x.id === id)).toBe(true);
    const t0 = s.nations.ITA.treasury;
    expect(C.cancelProject(w, id, 'ITA')).toBeNull();
    expect(s.nations.ITA.treasury).toBeGreaterThan(t0);
    // in un vassallo: aprire e chiudere non lascia investimento
    const sub = (s.subjects ?? []).find((x) => x.level !== 'tributario' && s.nations[x.overlord]?.alive && s.nations[x.subject]?.alive);
    if (!sub) return;
    const p = w.map.provinces.find((x) => s.owner[x.id] === sub.subject && s.controller[x.id] === sub.subject && !x.impassable && !C.buildRefusal(w, sub.overlord, x.id, 'ferrovia'));
    if (!p) return;
    s.nations[sub.overlord].treasury = 1000;
    const inv0 = sub.invested ?? 0;
    expect(C.startProject(w, sub.overlord, p.id, 'ferrovia')).toBeNull();
    expect(sub.invested).toBeGreaterThan(inv0);
    const pid = C.projects(w).find((x) => x.nation === sub.overlord && x.province === p.id)!.id;
    expect(C.cancelProject(w, pid, sub.overlord)).toBeNull();
    expect(sub.invested).toBe(inv0);
  });
});

describe('debito volontario (corte 03, capo 6)', () => {
  it('il giocatore rimborsa e prende in prestito passando dal registro', () => {
    const w = newGame(MAP, 'ITA');
    const n = w.state.nations.ITA;
    n.treasury = 300;
    const d0 = n.debt;
    expect(repayDebt(w, 'ITA', 100)).toBeNull();
    expect(n.debt).toBeCloseTo(d0 - 100);
    expect(n.treasury).toBeCloseTo(200);
    expect(n.extra?.rimborso).toBeCloseTo(-100);
    // non si rimborsa più di quanto c'è in cassa
    expect(repayDebt(w, 'ITA', 10000)).toBeNull();
    expect(n.treasury).toBe(0);
    expect(n.debt).toBeCloseTo(d0 - 300);
    expect(repayDebt(w, 'ITA', 10)).toMatch(/vuote/);
    // prestito: entra l'importo, il debito cresce del 10% in più
    const d1 = n.debt;
    expect(takeLoan(w, 'ITA', 200)).toBeNull();
    expect(n.treasury).toBeCloseTo(200);
    expect(n.debt).toBeCloseTo(d1 + 220);
    expect(n.extra?.prestito).toBeCloseTo(200);
    // c'è un tetto: oltre, i banchieri non prestano
    expect(takeLoan(w, 'ITA', loanRoom(w, 'ITA') + 1)).toMatch(/banchieri/);
    expect(takeLoan(w, 'ITA', -5)).toMatch(/importo/);
  });
});

describe('bilanci del 1881 (corte 03, punti 5-6)', () => {
  it('entrate, esercito e flotta sono quelli delle fonti', () => {
    const w = newGame(MAP);
    for (const [tag, f] of Object.entries(FINANCE_1881)) {
      const b = budget(w, tag);
      expect(b.income * 52 / f.income, `${tag}: entrate`).toBeCloseTo(1, 1);
      expect(Math.abs(b.upkeep * 52 - f.army), `${tag}: esercito`).toBeLessThan(1 + f.army * 0.05);
      expect(Math.abs((b.fleet ?? 0) * 52 - f.navy), `${tag}: flotta`).toBeLessThan(1 + f.navy * 0.05);
    }
  });

  it('in pace una grande potenza risparmia al più il 15% delle entrate', () => {
    const w = newGame(MAP);
    for (const tag of ['GBR', 'FRA', 'GER', 'RUS', 'AUH', 'ITA', 'USA', 'TUR']) {
      const b = budget(w, tag);
      expect(b.net / b.income, tag).toBeGreaterThan(0.03);
      expect(b.net / b.income, tag).toBeLessThan(0.17);
    }
  });

  it('le opere rendono fra il 5 e il 20% l\'anno del loro costo, manutenzione tolta (punto 8)', () => {
    const w = newGame(MAP);
    const b = C.buildings(w);
    const k = 'tessile';
    for (const tag of ['FRA', 'GER', 'ITA', 'RUS']) {
      // dodici opere insieme: l'industria è un numero intero e una sola opera cadrebbe sull'arrotondamento
      const where = w.map.provinces.filter((x) => w.state.owner[x.id] === tag && !x.impassable && !(b[x.id][k] ?? 0)).sort((x, y) => y.pop - x.pop || x.id - y.id).slice(0, 12);
      const net = () => { C.touchBuildings(); return budget(w, tag).income - C.maintenanceOf(w, tag); };
      const n0 = net();
      for (const p of where) b[p.id][k] = 1;
      const gain = ((net() - n0) * 52) / (where.length * C.BUILDINGS[k].cost(1));
      expect(gain, tag).toBeGreaterThan(0.05);
      expect(gain, tag).toBeLessThan(0.2);
    }
  });
});

describe('credito (corte 03, punto 9)', () => {
  it('ogni paese paga il suo tasso, più caro vicino al tetto', () => {
    const w = newGame(MAP);
    const y = (t: string) => budget(w, t).income * 52;
    expect(debtRate(w, 'GBR', y('GBR'))).toBeLessThan(debtRate(w, 'ITA', y('ITA')));
    const r0 = debtRate(w, 'ITA', y('ITA'));
    w.state.nations.ITA.debt *= 1.6;
    expect(debtRate(w, 'ITA', y('ITA'))).toBeGreaterThan(r0);
  });

  it('chi supera il tetto ed è in disavanzo fallisce: debito ridotto, creditori in casa', () => {
    const w = newGame(MAP, 'ITA');
    const n = w.state.nations.ITA;
    n.debt = debtCap(w, 'ITA', budget(w, 'ITA').income * 52) * 1.1;
    n.treasury = 0;
    const d0 = n.debt;
    const sink: GameEvent[] = [];
    weeklyEconomy(w, sink);
    expect(sink.some((e) => e.type === 'default' && e.nations?.includes('ITA'))).toBe(true);
    expect(n.debt).toBeLessThan(d0 * 0.6);
    expect(controlOf(w, 'ITA')).toBeTruthy();
    expect(loanRoom(w, 'ITA')).toBe(0);
    expect(setPolicy(w, 'ITA', 'tax', 'low')).toMatch(/creditori/);
    // un solo fallimento: finché dura il controllo non se ne aggiunge un altro la settimana dopo
    const again: GameEvent[] = [];
    w.state.day += 7;
    weeklyEconomy(w, again);
    expect(again.some((e) => e.type === 'default' && e.nations?.includes('ITA'))).toBe(false);
  });

  it('il decreto di Muharrem: nel dicembre 1881 la Porta si accorda coi creditori', () => {
    const w = newGame(MAP);
    expect(budget(w, 'TUR').interest).toBe(0);
    w.state.day = 360;
    const sink: GameEvent[] = [];
    weeklyEconomy(w, sink);
    expect(sink.some((e) => e.type === 'default' && e.nations?.includes('TUR'))).toBe(true);
    expect(w.state.nations.TUR.debt).toBeCloseTo(5200 * 0.55, -1);
  });
});

describe('scelte di spesa (corte 03, punti 7, 10, 11)', () => {
  it('il programma navale costa e fa crescere la flotta', () => {
    const w = newGame(MAP, 'GER');
    const f0 = budget(w, 'GER').fleet!;
    expect(setPolicy(w, 'GER', 'navy', 'program')).toBeNull();
    expect(budget(w, 'GER').fleet!).toBeGreaterThan(f0);
    setAuto(w, 'GER', true); // i cantieri lavorano solo su ordine
    for (let i = 0; i < 156; i++) { w.state.day += 7; weeklyEconomy(w, []); weeklyNavy(w, []); }
    expect(navalOf(w, 'GER')).toBeGreaterThan(37);
    expect(setPolicy(w, 'SWI', 'navy', 'program')).toMatch(/coste/);
  });

  it('chi ha un avanzo largo lo spende, chi è in disavanzo stringe', () => {
    const w = newGame(MAP, 'SMR');
    const n = w.state.nations.GBR;
    n.lastBudget = { ...budget(w, 'GBR'), net: 10 };
    n.treasury = 1000;
    for (let i = 0; i < 13; i++) { w.state.day += 7; aiFinances(w, 'GBR'); }
    // dal blocco D3 l'avanzo può andare anche alle grandi manovre
    expect([n.policies.navy, n.policies.reserve, n.policies.infrastructure]).not.toEqual(['normal', 'normal', 'normal']);
    n.lastBudget = { ...n.lastBudget, net: -10 };
    n.treasury = 0;
    for (let i = 0; i < 39; i++) { w.state.day += 7; aiFinances(w, 'GBR'); }
    expect(n.policies.tax).toBe('high');
    expect(n.policies.navy).not.toBe('program');
  });

  it('finita la guerra si congedano i corpi arruolati', () => {
    const w = newGame(MAP, 'SMR');
    const s = w.state, n = s.nations.ITA;
    n.treasury = 1000; n.manpower = 500000;
    for (let i = 0; i < 6; i++) expect(recruit(w, 'ITA', 'infantry', n.capital)).toBeNull();
    for (const u of s.units) if (u.nation === 'ITA') u.strength = u.maxStrength;
    const men = () => s.units.reduce((a, u) => a + (u.nation === 'ITA' ? u.strength : 0), 0);
    const m0 = men();
    for (let i = 0; i < 40; i++) { s.day += 7; aiDemobilize(w, 'ITA'); }
    expect(men()).toBeLessThan(m0);
    expect(men()).toBeGreaterThan(w.profiles.ITA.armyPeace * 0.9);
  });

  it('la popolazione cresce con la data, più in Russia che in Francia', () => {
    const w = newGame(MAP);
    const paris = at(w, 2.35, 48.86), moscow = at(w, 37.6, 55.75);
    const f0 = popAt(w, paris), r0 = popAt(w, moscow);
    expect(f0).toBe(w.map.provinces[paris].pop);
    w.state.day = 6939;
    expect(popAt(w, moscow) / r0).toBeCloseTo(1.285, 1);
    expect(popAt(w, moscow) / r0).toBeGreaterThan(popAt(w, paris) / f0);
  });

  it('un\'indennità si paga con le entrate, non con le casse', () => {
    const w = newGame(MAP);
    const s = w.state;
    s.nations.FRA.lastBudget = budget(w, 'FRA');
    s.nations.FRA.treasury = 5000;
    const t0 = s.nations.GER.treasury;
    payIndemnity(w, 'FRA', 'GER', 5000);
    expect(s.nations.GER.treasury - t0).toBeLessThan(500);
    const r = s.reparations!.at(-1)!;
    expect(r.perWeek).toBeLessThanOrEqual(0.21 * s.nations.FRA.lastBudget!.income);
    expect(r.weeksLeft).toBeGreaterThan(52);
  });
});
