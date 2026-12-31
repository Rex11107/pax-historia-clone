import { describe, expect, it } from 'vitest';
import { declareWar } from '../src/engine/diplomacy';
import { blocs, diploPaint, relation } from '../src/ui/diplo-map';
import { layoutOf } from '../src/ui/layout';
import { newGame } from '../src/engine/setup';
import { MAP } from './helpers';

const game = () => newGame(MAP, 'ITA', 'prova');

describe('aspetto secondo lo schermo (corte 11, capi 3 e 4)', () => {
  it.each([[390, 844, 'telefono'], [360, 640, 'telefono'], [844, 390, 'orizzontale'], [932, 430, 'orizzontale'], [820, 1180, 'tablet'], [1024, 768, 'tablet'], [1180, 820, 'computer'], [1440, 900, 'computer'], [673, 841, 'telefono'], [500, 500, 'telefono']])('%i×%i è %s', (w, h, l) => {
    expect(layoutOf(w, h)).toBe(l);
  });
});

describe('carta diplomatica (corte 11, capo 7)', () => {
  it('la Duplice del 1879 fa un blocco, la guerra del Pacifico due colori', () => {
    const w = game();
    expect(relation(w, 'GER', 'AUH').label).toBe('alleato');
    const b = blocs(w).find((g) => g.includes('GER'))!;
    expect(b).toContain('AUH');
    expect(b).not.toContain('FRA');
    const p = diploPaint(w, 'guerre', 'ITA');
    expect(p.color('CHL')).not.toBe(p.color('PER'));
    expect(p.color('ITA')).toBe(diploPaint(w, 'guerre', 'ITA').color('SUI'));
    const a = diploPaint(w, 'alleanze', 'ITA');
    expect(a.color('GER')).toBe(a.color('AUH'));
    expect(a.color('GER')).not.toBe(a.color('FRA'));
  });
  it('una guerra nuova cambia colore e chiave: la mappa si ridipinge', () => {
    const w = game();
    const before = diploPaint(w, 'relazioni', 'ITA');
    const calm = before.color('FRA');
    declareWar(w, 'ITA', 'FRA', 'prova');
    const after = diploPaint(w, 'relazioni', 'ITA');
    expect(relation(w, 'ITA', 'FRA').label).toBe('in guerra');
    expect(after.color('FRA')).not.toBe(calm);
    expect(after.key).not.toBe(before.key);
    expect(after.legend.map((x) => x.label)).toContain('in guerra');
  });
});
