import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/setup';
import { declareWar } from '../src/engine/diplomacy';
import { supplyMap } from '../src/engine/supply';
import { mayAnnex, BY_ID, interestProvinces } from '../src/engine/colonial';
import { MAP, find } from './helpers';

describe('rifornimento per chilometri e terreno (corte 01, capo 4)', () => {
  it('Siberia, Sahara e Bajkal non sono più riforniti come la capitale, ma in patria i rinforzi arrivano', () => {
    const w = newGame(MAP, 'SMR');
    const rus = supplyMap(w, 'RUS');
    expect(rus[w.state.nations.RUS.capital]).toBeGreaterThan(0.95);
    for (const n of ['Vladivostok', 'Ochotsk', 'Irkutsk']) { expect(rus[find(w, n)], n).toBeLessThan(0.8); expect(rus[find(w, n)], n).toBeGreaterThanOrEqual(0.6); }
    expect(supplyMap(w, 'TUR')[find(w, 'Murzuk')]).toBeLessThan(0.8);
  });

  it('una provincia occupata è retrovia, ma peggiore di com\'era in mano al padrone', () => {
    const w = newGame(MAP, 'SMR');
    declareWar(w, 'ITA', 'AUH', '');
    // senza la guarnigione austriaca, che renderebbe la provincia contesa
    for (const u of w.state.units) if (u.nation === 'AUH') u.location = w.state.nations.AUH.capital;
    const tr = find(w, 'Trento'), before = supplyMap(w, 'ITA')[tr];
    w.state.controller[tr] = 'ITA';
    const occupied = supplyMap(w, 'ITA')[tr];
    w.state.owner[tr] = 'ITA';
    const owned = supplyMap(w, 'ITA')[tr];
    expect(occupied).toBeGreaterThan(before);
    expect(owned).toBeGreaterThan(occupied);
  });

  it('l\'IA di una potenza annette solo terre di nessuno dei suoi obiettivi; il giocatore no', () => {
    const w = newGame(MAP, 'SMR');
    const mine = interestProvinces(w, BY_ID.get('fra-sudan')!)[0], togo = find(w, 'Togo');
    expect(mayAnnex(w, 'FRA', mine)).toBe(true);
    expect(mayAnnex(w, 'FRA', togo)).toBe(false);
    w.state.player = 'FRA';
    expect(mayAnnex(w, 'FRA', togo)).toBe(true);
  });
});
