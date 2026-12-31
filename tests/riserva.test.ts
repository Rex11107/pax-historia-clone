import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/setup';
import { applyFooting, baseOf, calledUp, footingOf, quota, trainedOf, weeklyReserve } from '../src/engine/levy';
import { updateSupply } from '../src/engine/supply';
import { aiMobilize, budget, setPolicy } from '../src/engine/economy';
import { borderThreats } from '../src/engine/ai';
import { declareWar } from '../src/engine/diplomacy';
import { migrate, SAVE_VERSION } from '../src/engine/migrate';
import type { World } from '../src/engine/world';
import { MAP } from './helpers';

const men = (w: World, t: string) => w.state.units.reduce((a, u) => a + (u.nation === t ? u.strength : 0), 0);
const weeks = (w: World, n: number) => { for (let i = 0; i < n * 7; i++) { w.state.day++; updateSupply(w, []); if (i % 7 === 6) { w.state.turn++; weeklyReserve(w, []); } } };

describe('riserva istruita e mobilitazione', () => {
  it('le riserve del 1881 stanno nell\'ordine del piede di guerra dell\'epoca', () => {
    const w = newGame(MAP, 'SMR', 'riserva');
    const war = (t: string) => men(w, t) + trainedOf(w, t);
    // Köppen e Gleichen, 1890: Russia 1,8 milioni, Austria 0,78 di prima linea e oltre un milione istruiti, Grecia 80.000, Romania 150.000
    expect(war('RUS')).toBeGreaterThan(1.4e6); expect(war('RUS')).toBeLessThan(2e6);
    expect(war('AUH')).toBeGreaterThan(0.75e6); expect(war('AUH')).toBeLessThan(1.1e6);
    expect(war('GRE')).toBeGreaterThan(60000); expect(war('GRE')).toBeLessThan(95000);
    expect(war('ROM')).toBeGreaterThan(120000); expect(war('ROM')).toBeLessThan(170000);
    expect(trainedOf(w, 'USA')).toBe(0);
  });

  it('la mobilitazione generale raddoppia i corpi in circa tre settimane, e la pace li rimanda a casa', () => {
    const w = newGame(MAP, 'GER', 'riserva');
    w.state.nations.GER.manpower = 0; // solo riservisti
    const before = men(w, 'GER'), stock = trainedOf(w, 'GER');
    expect(setPolicy(w, 'GER', 'mobilization', 'full')).toBeNull();
    weeks(w, 1);
    expect(men(w, 'GER')).toBeGreaterThan(before * 1.25);
    expect(men(w, 'GER')).toBeLessThan(before * 1.7);
    weeks(w, 3);
    expect(men(w, 'GER')).toBeGreaterThan(before * 1.85);
    expect(calledUp(w, 'GER')).toBeGreaterThan(before * 0.8);
    setPolicy(w, 'GER', 'mobilization', 'peace');
    weeks(w, 10);
    expect(w.state.units.some((u) => u.nation === 'GER' && u.base !== undefined)).toBe(false);
    expect(men(w, 'GER')).toBeLessThanOrEqual(before * 1.01);
    // nessuno sparisce e nessuno nasce dal nulla: la riserva torna quella di prima, più o meno le classi di quattordici settimane
    expect(Math.abs(trainedOf(w, 'GER') / stock - 1)).toBeLessThan(0.06);
  });

  it('chi non ha riserva non raddoppia, e una riserva piccola accorcia il piede di guerra', () => {
    const w = newGame(MAP, 'SMR', 'riserva');
    w.state.nations.USA.policies.mobilization = 'full';
    expect(footingOf(w, 'USA')).toBe(1);
    w.state.nations.ITA.policies.mobilization = 'full';
    w.state.nations.ITA.trained = 20000;
    expect(footingOf(w, 'ITA')).toBeLessThan(1.15);
    applyFooting(w, 'ITA');
    for (const u of w.state.units.filter((x) => x.nation === 'ITA')) expect(u.maxStrength).toBeLessThan(baseOf(u) * 1.15);
  });

  it('la mobilitazione di una nazione non giocante non oscilla quando i suoi corpi si riempiono', () => {
    const w = newGame(MAP, 'SMR', 'riserva');
    declareWar(w, 'GER', 'FRA', 'prova');
    expect(w.state.nations.GER.policies.mobilization).toBe('full');
    weeks(w, 4);
    aiMobilize(w, 'GER');
    expect(w.state.nations.GER.policies.mobilization).toBe('full');
  });

  it('le manovre costano e istruiscono, senza leva non si può', () => {
    const w = newGame(MAP, 'FRA', 'riserva');
    const up = budget(w, 'FRA').upkeep;
    expect(setPolicy(w, 'FRA', 'reserve', 'large')).toBeNull();
    expect(budget(w, 'FRA').upkeep / up).toBeCloseTo(1.12, 2);
    expect(setPolicy(w, 'USA', 'reserve', 'large')).toMatch(/leva obbligatoria/);
    const v = newGame(MAP, 'FRA', 'riserva');
    for (let i = 0; i < 52; i++) { weeklyReserve(w, []); weeklyReserve(v, []); }
    expect(trainedOf(w, 'FRA')).toBeGreaterThan(trainedOf(v, 'FRA') * 1.03);
  });

  it('in smobilitazione nessuno parte più per il reparto', () => {
    const w = newGame(MAP, 'GER', 'riserva');
    setPolicy(w, 'GER', 'mobilization', 'full');
    weeks(w, 1);
    setPolicy(w, 'GER', 'mobilization', 'peace');
    const u = w.state.units.find((x) => x.nation === 'GER' && x.base !== undefined)!;
    expect(quota(w, u)).toBe(u.base);
  });

  it('le guarnigioni cinesi sparse sul confine non tengono in allarme la Russia', () => {
    const w = newGame(MAP, 'SMR', 'riserva');
    const t = borderThreats(w);
    expect(t.near.get('RUS')?.get('CHI') ?? 0).toBeLessThan(0.4 * t.armies.get('CHI')!);
  });

  it('un salvataggio della versione 7 riceve la riserva', () => {
    const w = newGame(MAP, 'ITA', 'riserva');
    const old = JSON.parse(JSON.stringify(w.state));
    old.version = 7;
    for (const n of Object.values(old.nations) as { trained?: number; policies: { reserve?: string } }[]) { delete n.trained; delete n.policies.reserve; }
    const { state } = migrate(old, MAP);
    expect(state.version).toBe(SAVE_VERSION);
    expect(state.nations.ITA.trained).toBe(w.state.nations.ITA.trained);
    expect(state.nations.ITA.policies.reserve).toBe('normal');
  });
});
