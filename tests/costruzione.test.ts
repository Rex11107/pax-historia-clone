import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/setup';
import { MAP } from './helpers';

describe('costruzione', () => {
  it('opere del 1881, cantieri, ferrovie, fortezze e logistica', async () => {
    const C = await import('../src/engine/construction');
    const w = newGame(MAP);
    const at = (lon: number, lat: number) => w.map.locate(lon, lat)!;
    expect(C.level(w, at(6.18, 49.12), 'fortezza')).toBe(3); // Metz
    expect(C.level(w, at(8.93, 44.41), 'porto')).toBe(3); // Genova
    expect(C.level(w, at(7.01, 51.45), 'bellica')).toBe(3); // Krupp
    expect(C.level(w, at(-2.24, 53.48), 'ferrovia')).toBeGreaterThan(1); // Lancashire
    expect(C.industryOf(w, 'GER')).toBe(w.profiles.GER.industry); // nel 1881 nessun bonus
    // un cantiere: costa, occupa uno slot, finisce dopo le settimane previste
    const milano = at(9.19, 45.46);
    const R = await import('../src/engine/research');
    R.research(w).known.ITA.push('binari_acciaio', 'doppio_binario');
    const t0 = w.state.nations.ITA.treasury;
    const cur = C.level(w, milano, 'ferrovia');
    expect(C.startProject(w, 'ITA', milano, 'ferrovia')).toBeNull();
    expect(w.state.nations.ITA.treasury).toBe(t0 - C.BUILDINGS.ferrovia.cost(cur + 1));
    expect(C.startProject(w, 'ITA', milano, 'ferrovia')).toMatch(/cantiere/);
    expect(C.startProject(w, 'ITA', at(2.35, 48.86), 'fortezza')).not.toBeNull(); // Parigi non è nostra
    for (let i = 0; i < C.BUILDINGS.ferrovia.weeks(cur + 1); i++) C.weeklyConstruction(w, []);
    expect(C.level(w, milano, 'ferrovia')).toBe(cur + 1);
    // l'industria cresce con le industrie costruite (se ci sono le materie prime)
    const b = C.buildings(w);
    b[milano].siderurgia = 3; C.touchBuildings();
    expect(C.industryOf(w, 'ITA')).toBeGreaterThan(w.profiles.ITA.industry);
    // logistica: più eserciti, rapporto più basso
    const l0 = C.logistics(w, 'ITA');
    w.state.units.push(...w.state.units.filter((u) => u.nation === 'ITA').map((u, i) => ({ ...u, id: `${u.id}-x${i}` })));
    C.touchBuildings();
    expect(C.logistics(w, 'ITA').ratio).toBeLessThan(l0.ratio);
    expect(C.provinceCapacity(w, milano)).toBeGreaterThan(30);
  });

  it('i lavori durano mesi o anni e i cantieri crescono con le entrate', async () => {
    const C = await import('../src/engine/construction');
    for (const info of Object.values(C.BUILDINGS)) expect(info.weeks(1)).toBeGreaterThanOrEqual(26);
    const w = newGame(MAP);
    w.state.nations.ITA.lastBudget = { income: 0 } as never;
    expect(C.slots(w, 'ITA')).toBe(2);
    w.state.nations.ITA.lastBudget = { income: 30 } as never;
    expect(C.slots(w, 'ITA')).toBe(7);
    w.state.nations.ITA.lastBudget = { income: 500 } as never;
    expect(C.slots(w, 'ITA')).toBe(16);
    // chi incassa poco costruisce in economia, ma non quasi gratis
    expect(C.priceOf(w, 'ITA', 'ferrovia', 1)).toBe(C.BUILDINGS.ferrovia.cost(1));
    w.state.nations.ITA.lastBudget = { income: 0.1 } as never;
    expect(C.priceOf(w, 'ITA', 'ferrovia', 1)).toBe(Math.round(C.BUILDINGS.ferrovia.cost(1) * 0.3));
  });

  it('l\'IA costruisce in molte province e apre porti (corte 04, capo 4)', async () => {
    const C = await import('../src/engine/construction');
    const w = newGame(MAP, 'SMR');
    const count = (t: string) => {
      const b = C.buildings(w);
      let prov = 0, ports = 0, lv = 0;
      for (let p = 0; p < b.length; p++) if (w.state.owner[p] === t) { const ks = Object.values(b[p]); if (ks.length) prov++; ports += b[p].porto ?? 0; lv += ks.reduce((a, x) => a + x, 0); }
      let rail = 0;
      for (let p = 0; p < b.length; p++) if (w.state.owner[p] === t) rail += b[p].ferrovia ?? 0;
      return { prov, ports, lv, rail };
    };
    const before = count('RUS');
    for (let i = 0; i < 700; i++) {
      w.state.nations.RUS.treasury = 2000;
      w.state.nations.RUS.lastBudget = { income: 90 } as never;
      w.state.day += 7;
      C.weeklyConstruction(w, []);
    }
    const after = count('RUS');
    expect(after.lv).toBeGreaterThan(before.lv + 40);
    expect(after.prov).toBeGreaterThan(before.prov + 8);
    expect(after.ports).toBeGreaterThan(before.ports);
    // anche coi costi alti l'IA continua a posare ferrovie
    expect(after.rail).toBeGreaterThan(before.rail);
    // nessun livello oltre il massimo
    for (const row of C.buildings(w)) for (const [k, l] of Object.entries(row)) expect(l).toBeLessThanOrEqual(C.BUILDINGS[k as keyof typeof C.BUILDINGS].max);
  });
});
