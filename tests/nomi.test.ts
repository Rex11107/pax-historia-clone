import { describe, expect, it } from 'vitest';
import { NOMI_PROVINCE, placeName } from '../src/scenario/nomiProvince';
import { newGame } from '../src/engine/setup';
import { runTurn } from '../src/engine/turn';
import { resolveProvince } from '../src/llm/context';
import { MAP } from './helpers';

const NUMERATA = /\((nord|sud|est|ovest|centro|costa)\)| [IVX]+$/;

describe('nomi delle province', () => {
  it('nessuna provincia si mostra con un punto cardinale o un numero', () => {
    expect(MAP.provinces.filter((p) => NUMERATA.test(placeName(p))).map((p) => p.name)).toEqual([]);
  });

  it('ogni voce riguarda una provincia della mappa e nessun nome mostrato si ripete', () => {
    const veri = new Set(MAP.provinces.map((p) => p.name));
    expect(Object.keys(NOMI_PROVINCE).filter((k) => !veri.has(k))).toEqual([]);
    const conta = new Map<string, number>();
    for (const p of MAP.provinces) conta.set(placeName(p), (conta.get(placeName(p)) ?? 0) + 1);
    expect([...conta].filter(([, n]) => n > 1)).toEqual([]);
  });

  it('il modello trova una provincia sia col nome mostrato sia con quello della mappa', () => {
    const w = newGame(MAP, 'ITA');
    const p = w.map.provinces.find((x) => x.name === 'Kola (ovest) II')!;
    expect(resolveProvince(w, 'Kola')).toBe(p.id);
    expect(resolveProvince(w, 'Kola (ovest) II')).toBe(p.id);
  });

  it('in un anno di gioco gli eventi non usano i vecchi nomi', () => {
    const w = newGame(MAP, 'ITA');
    const testi: string[] = [];
    for (let i = 0; i < 52; i++) testi.push(...runTurn(w).events.map((e) => e.text));
    const vecchi = Object.keys(NOMI_PROVINCE);
    expect(testi.filter((t) => vecchi.some((v) => t.includes(v)))).toEqual([]);
  });
});
