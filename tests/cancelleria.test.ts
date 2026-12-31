import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/setup';
import { answerOffer, chancery, engineAnswer, opinionBase, sendNote, weeklyChancery, type WorldMode } from '../src/engine/chancery';
import { chooseCrisis, crisisOf, intervene, sendUltimatum, ULTIMATUM_DAYS, REFUSAL_DAYS, ultimatumRefusal, weeklyCrises, yieldOdds } from '../src/engine/crises';
import { applyProposal, calledBy, declareWar, expireTreaties, settleOccupations } from '../src/engine/diplomacy';
import { checkInvariants } from '../src/engine/invariants';
import { atWar, changeOpinion, opinion, treatyBetween, type World } from '../src/engine/world';
import type { GameEvent } from '../src/engine/types';
import { CRISES, EPOCH_EVENTS, PACTS } from '../src/scenario/diplomacy1881';
import { dayOf } from '../src/scenario/politics1881';
import { MAP } from './helpers';

const game = (player: string, mode: WorldMode = 'storica', seed = 'corte') => { const w = newGame(MAP, player, seed); w.state.options = { worldMode: mode }; w.state.wars = []; settleOccupations(w); return w; };
/** Solo le fasi diplomatiche: una partita intera non serve a queste regole. */
const run = (w: World, until: number) => { const out: GameEvent[] = []; while (w.state.day < until) { w.state.day += 7; weeklyChancery(w, out); weeklyCrises(w, out); expireTreaties(w, out); } return out; };

describe('agenda diplomatica', () => {
  it('i dati nominano nazioni e province vere, in ordine e senza doppioni', () => {
    const w = game('SMR');
    for (const x of [...PACTS, ...CRISES]) for (const t of [x.a, x.b]) expect(w.state.nations[t], `${x.id}: ${t}`).toBeTruthy();
    for (const e of EPOCH_EVENTS) expect(w.state.nations[e.nation], e.id).toBeTruthy();
    for (const c of CRISES) if (c.holds) expect(w.map.provinces.find((p) => p.name === c.holds)?.owner, c.id).toBe(c.b);
    const ids = [...PACTS, ...CRISES].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('partita storica: Triplice nel 1882, rinnovata; controassicurazione fino al 1890; Francia e Russia nel 1894', () => {
    const w = game('SMR');
    run(w, dayOf(1882, 6, 1));
    expect(treatyBetween(w.state, 'ITA', 'AUH', 'alliance')?.against).toEqual(['FRA']);
    expect(treatyBetween(w.state, 'ITA', 'GER', 'alliance')).toBeTruthy();
    run(w, dayOf(1888, 1, 1));
    expect(treatyBetween(w.state, 'ITA', 'GER', 'alliance')).toBeTruthy();
    expect(treatyBetween(w.state, 'GER', 'RUS', 'non_aggression')).toBeTruthy();
    run(w, dayOf(1894, 2, 1));
    expect(treatyBetween(w.state, 'GER', 'RUS', 'non_aggression')).toBeUndefined();
    expect(treatyBetween(w.state, 'FRA', 'RUS', 'alliance')).toBeTruthy();
    expect(checkInvariants(w)).toEqual([]);
  });

  it('se l\'Italia ha avuto Tunisi non entra nella Triplice', () => {
    const w = game('SMR');
    w.state.owner[w.state.nations.TUN.capital] = 'ITA';
    run(w, dayOf(1883, 1, 1));
    expect(treatyBetween(w.state, 'ITA', 'GER', 'alliance')).toBeUndefined();
  });

  it('partita libera: nessun trattato dell\'agenda', () => {
    const w = game('SMR', 'libera');
    run(w, dayOf(1882, 6, 1));
    expect(Object.keys(chancery(w).done)).toEqual([]);
  });

  it('al giocatore il trattato si propone: firma, rifiuto, silenzio', () => {
    const w = game('ITA');
    run(w, dayOf(1882, 5, 27));
    const from = chancery(w).offers.map((o) => o.from).sort();
    expect(from).toEqual(['AUH', 'GER']);
    const ger = chancery(w).offers.find((o) => o.from === 'GER')!;
    expect(answerOffer(w, ger.id, true)).toBeNull();
    expect(treatyBetween(w.state, 'ITA', 'GER', 'alliance')?.against).toEqual(['FRA']);
    const before = opinion(w.state, 'AUH', 'ITA');
    run(w, dayOf(1882, 7, 20));
    expect(chancery(w).offers).toEqual([]);
    expect(treatyBetween(w.state, 'ITA', 'AUH', 'alliance')).toBeUndefined();
    expect(opinion(w.state, 'AUH', 'ITA')).toBeLessThan(before);
  });
});

describe('caso d\'alleanza', () => {
  it('la Duplice vale solo contro la Russia', () => {
    const w = game('ITA');
    declareWar(w, 'ITA', 'AUH', 'prova');
    expect(atWar(w.state, 'ITA', 'GER')).toBe(false);
    const v = game('SMR');
    declareWar(v, 'RUS', 'AUH', 'prova');
    expect(atWar(v.state, 'RUS', 'GER')).toBe(true);
  });
  it('un\'alleanza senza nemici indicati vale contro tutti, con [] mai da sola', () => {
    const t = { id: 'x', type: 'alliance', a: 'GBR', b: 'JAP', startDay: 0, endDay: null } as const;
    expect(calledBy({ ...t }, 'RUS', 'JAP')).toBe(true);
    expect(calledBy({ ...t, against: [] }, 'RUS', 'JAP')).toBe(false);
  });
});

describe('note ufficiali senza modello', () => {
  it('chi stima accetta, chi è ostile rifiuta, e un rifiuto non si ritenta subito', () => {
    const w = game('ITA');
    expect(engineAnswer(w, 'ITA', 'AUH', { type: 'alliance' }).ok).toBe(false);
    changeOpinion(w.state, 'GBR', 'ITA', 60);
    expect(sendNote(w, 'GBR', { type: 'alliance' }).ok).toBe(true);
    expect(treatyBetween(w.state, 'ITA', 'GBR', 'alliance')).toBeTruthy();
    expect(sendNote(w, 'FRA', { type: 'alliance' }).ok).toBe(false);
    changeOpinion(w.state, 'FRA', 'ITA', 100);
    expect(sendNote(w, 'FRA', { type: 'non_aggression' }).ok).toBe(true); // un'altra proposta sì
    expect(sendNote(w, 'FRA', { type: 'alliance' }).reason).toMatch(/riproporre/);
  });
  it('nessuno regala province in pace', () => {
    const w = game('ITA');
    const p = w.map.provinces.find((x) => x.owner === 'AUH' && x.id !== w.state.nations.AUH.capital)!.id;
    expect(engineAnswer(w, 'ITA', 'AUH', { type: 'cede_provinces', giver: 'AUH', provinces: [p] }).ok).toBe(false);
  });
});

describe('crisi fra Stati', () => {
  it('storica: Penjdeh in conferenza, Schnaebelé senza guerra, la Serbia attacca la Bulgaria e la Porta resta fuori', () => {
    const w = game('SMR');
    const ev = run(w, dayOf(1887, 5, 10)).filter((e) => e.type === 'crisis' || e.type === 'war_declared').map((e) => e.text).join('\n');
    expect(ev).toMatch(/Penjdeh: le parti si accordano/);
    expect(ev).toMatch(/Schnaebelé: la Germania lascia cadere/);
    expect(ev).toMatch(/La Serbia dichiara guerra alla Bulgaria/);
    expect(atWar(w.state, 'SER', 'TUR')).toBe(false);
    expect(atWar(w.state, 'GER', 'FRA')).toBe(false);
  });

  it('ultimatum del giocatore: risposta, rifiuto, ritirata con un costo', () => {
    const w = game('ITA');
    expect(sendUltimatum(w, 'FRA', { type: 'scuse' })).toBeNull();
    expect(ultimatumRefusal(w, 'ITA', 'AUH')).toMatch(/crisi aperta/);
    const x = crisisOf(w, 'ITA')!;
    x.backB = ['GBR', 'RUS', 'USA']; // un avversario così appoggiato quasi mai cede: il seme scelto rifiuta
    expect(yieldOdds(w, x)).toBeLessThan(0.1);
    const st = w.state.nations.ITA.stability;
    w.state.day += ULTIMATUM_DAYS;
    weeklyCrises(w, []);
    expect(x.stage).toBe('rifiuto');
    expect(chooseCrisis(w, x.id, 'cedere')).toMatch(/non possibile/);
    w.state.day += REFUSAL_DAYS;
    weeklyCrises(w, []);
    expect(crisisOf(w, 'ITA')).toBeUndefined();
    expect(w.state.nations.ITA.stability).toBe(st - 4);
    expect(atWar(w.state, 'ITA', 'FRA')).toBe(false);
    expect(ultimatumRefusal(w, 'ITA', 'FRA')).toMatch(/settimane|mesi/);
  });

  it('dopo un rifiuto la guerra scelta comincia alla scadenza', () => {
    const w = game('ITA');
    sendUltimatum(w, 'TUR', { type: 'indennita', amount: 9999 });
    const x = crisisOf(w, 'ITA')!;
    expect(x.demand.type === 'indennita' && x.demand.amount).toBeLessThan(9999);
    x.stage = 'rifiuto'; x.deadline = w.state.day + REFUSAL_DAYS;
    expect(chooseCrisis(w, x.id, 'guerra')).toBeNull();
    w.state.day += REFUSAL_DAYS;
    weeklyCrises(w, []);
    expect(atWar(w.state, 'ITA', 'TUR')).toBe(true);
    expect(checkInvariants(w)).toEqual([]);
  });

  it('chi riceve un ultimatum e cede paga; il denaro non si crea', () => {
    const w = game('FRA');
    run(w, dayOf(1887, 4, 9));
    const x = crisisOf(w, 'FRA')!;
    expect(x.a).toBe('GER');
    x.demand = { type: 'indennita', amount: 20 };
    w.state.nations.FRA.treasury = 100; w.state.nations.GER.treasury = 100;
    chooseCrisis(w, x.id, 'cedere');
    w.state.day = x.deadline;
    weeklyCrises(w, []);
    expect([w.state.nations.FRA.treasury, w.state.nations.GER.treasury]).toEqual([80, 120]);
  });

  it('una grande potenza terza media o si schiera, una volta sola', () => {
    const w = game('ITA');
    run(w, dayOf(1885, 3, 20));
    const x = crisisOf(w, 'RUS')!;
    changeOpinion(w.state, 'RUS', 'ITA', 30);
    expect(intervene(w, x.id, 'mediare')).toBeNull();
    expect(intervene(w, x.id, 'a')).toMatch(/già preso posizione/);
    const before = opinion(w.state, 'RUS', 'ITA');
    w.state.day = x.deadline;
    weeklyCrises(w, []);
    expect(opinion(w.state, 'RUS', 'ITA')).toBe(before + 6);
  });

  it('una guerra scoppiata nel frattempo chiude la crisi', () => {
    const w = game('SMR');
    run(w, dayOf(1885, 3, 20));
    declareWar(w, 'RUS', 'GBR', 'prova');
    weeklyCrises(w, []);
    expect(crisisOf(w, 'RUS')).toBeUndefined();
    expect(w.state.situations.some((x) => /Penjdeh/.test(x.title))).toBe(false);
  });
});

it('i giudizi tornano piano verso la base, e un favore non dura per sempre', () => {
  const w = game('SMR', 'libera');
  changeOpinion(w.state, 'SPA', 'POR', 60);
  expect(opinionBase(w, 'SPA', 'POR')).toBe(0);
  run(w, 5 * 365);
  expect(opinion(w.state, 'SPA', 'POR')).toBeLessThan(45);
  expect(opinion(w.state, 'SPA', 'POR')).toBeGreaterThan(30);
  applyProposal(w, 'SPA', 'POR', { type: 'alliance' });
  expect(opinionBase(w, 'SPA', 'POR')).toBe(35);
});
