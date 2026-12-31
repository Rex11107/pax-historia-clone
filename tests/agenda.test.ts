import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/setup';
import { runTurn } from '../src/engine/turn';
import { agendaOf, frontsOf, rivalsOf } from '../src/engine/agenda';
import { chancery } from '../src/engine/chancery';
import { sendUltimatum, crisisOf } from '../src/engine/crises';
import { declareWar } from '../src/engine/diplomacy';
import { MAP } from './helpers';

describe('agenda e fronti', () => {
  it('l\'agenda mette in cima ciò che scade e non cambia lo stato', () => {
    const w = newGame(MAP, 'ITA', 'agenda');
    runTurn(w);
    sendUltimatum(w, 'FRA', { type: 'scuse' });
    const x = crisisOf(w, 'ITA')!;
    x.stage = 'rifiuto';
    chancery(w).offers.push({ id: 'o1', from: 'GER', type: 'alliance', years: 5, day: w.state.day, until: w.state.day + 42 });
    const before = JSON.stringify(w.state);
    const items = agendaOf(w, 'ITA');
    frontsOf(w, 'ITA'); rivalsOf(w, 'ITA');
    expect(JSON.stringify(w.state)).toBe(before);
    expect(items[0].level).toBe('urgente');
    expect(items[0].text).toMatch(/respinto/);
    expect(items.some((i) => /Proposta della Germania: alleanza/.test(i.text) && i.by === w.state.day + 42)).toBe(true);
    x.choice = 'ritirarsi';
    expect(agendaOf(w, 'ITA').some((i) => /respinto/.test(i.text))).toBe(false);
  });

  it('i fronti contano gli uomini delle due parti dove si toccano', () => {
    const w = newGame(MAP, 'ITA', 'agenda');
    expect(frontsOf(w, 'ITA')).toEqual([]);
    declareWar(w, 'ITA', 'AUH', 'prova');
    const [v] = frontsOf(w, 'ITA');
    expect(v.enemies).toContain('AUH');
    expect(v.fronts.length).toBeGreaterThan(0);
    const f = v.fronts[0];
    const sum = (t: string) => w.state.units.filter((u) => u.nation === t && f.provinces.includes(u.location)).reduce((a, u) => a + u.strength, 0);
    expect(f.ours).toBe(sum('ITA'));
    expect(f.theirs).toBe(sum('AUH'));
    expect(f.provinces.some((p) => w.state.owner[p] === 'ITA') && f.provinces.some((p) => w.state.owner[p] === 'AUH')).toBe(true);
  });

  it('le potenze si leggono in fasce, senza la nostra e senza gli Stati minori', () => {
    const w = newGame(MAP, 'ITA', 'agenda');
    const r = rivalsOf(w, 'ITA');
    expect(r.map((x) => x.tag).sort()).toEqual(['AUH', 'FRA', 'GBR', 'GER', 'RUS', 'TUR', 'USA']);
    expect(r.find((x) => x.tag === 'AUH')!.mood).toBe('freddi');
    declareWar(w, 'AUH', 'ITA', 'prova');
    expect(rivalsOf(w, 'ITA').find((x) => x.tag === 'AUH')!.mood).toBe('in guerra');
  });
});
