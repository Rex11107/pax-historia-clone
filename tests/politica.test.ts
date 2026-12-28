import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/setup';
import { runTurn } from '../src/engine/turn';
import { baseWeariness, setPolicy } from '../src/engine/economy';
import { declareWar } from '../src/engine/diplomacy';
import * as P2 from '../src/engine/politics';
import { dayOf } from '../src/scenario/politics1881';
import { foreignness } from '../src/engine/ethnic';
import type { GameEvent } from '../src/engine/types';
import { MAP } from './helpers';

describe('politica', () => {
  it('dati del 1881, rischio graduale, crisi ed elezioni', async () => {
    const P = await import('../src/engine/politics');
    const w = newGame(MAP);
    const ita = P.politicsOf(w, 'ITA')!;
    expect(ita.head).toBe('Benedetto Cairoli');
    expect(ita.regime).toBe('parliamentary');
    expect(P.politicsOf(w, 'GER')!.head).toBe('Otto von Bismarck');
    expect(P.politicsOf(w, 'RUS')!.nextElection).toBeNull();
    expect(P.politicsOf(w, 'SMR')).toBeNull();
    // niente soglia rigida: il rischio cresce con continuità
    const at = (c: number) => P.crisisChance({ ...ita, confidence: c });
    expect(at(60)).toBe(0);
    expect(at(52)).toBeGreaterThan(0);
    expect(at(52)).toBeLessThan(0.05);
    expect(at(40)).toBeGreaterThan(at(48));
    expect(at(0)).toBeLessThanOrEqual(0.6);
    // crisi: elezioni anticipate
    ita.crisis = { day: 0, options: P.crisisOptions(ita) };
    expect(P.resolveCrisis(w, 'ITA', 'decree')).not.toBeNull(); // niente decreti in un regime parlamentare
    expect(P.resolveCrisis(w, 'ITA', 'dissolve')).toBeNull();
    expect(ita.nextElection).toBe(28);
    // il voto cambia la maggioranza se il consenso è cambiato
    ita.parties.find((p) => p.id === 'sinistra')!.pop = 30;
    ita.parties.find((p) => p.id === 'destra')!.pop = 66;
    P.holdElection(w, 'ITA', ita, []);
    expect(ita.gov[0]).toBe('destra');
    expect(ita.head).toBe('Marco Minghetti');
    // il rimpasto nello stesso partito fa subentrare il secondo capo (Cairoli → Depretis)
    const w2 = newGame(MAP);
    const i2 = P.politicsOf(w2, 'ITA')!;
    i2.crisis = { day: 0, options: P.crisisOptions(i2) };
    P.resolveCrisis(w2, 'ITA', 'reshuffle');
    expect(i2.head).toBe('Agostino Depretis');
  });

  it('un governo debole pesa sulla stabilità, la stampa censurata irrita i liberali', async () => {
    const P = await import('../src/engine/politics');
    const { stabilityTarget } = await import('../src/engine/economy');
    const w = newGame(MAP);
    const ps = P.politicsOf(w, 'ITA')!;
    const t0 = stabilityTarget(w, 'ITA');
    ps.confidence = 20;
    expect(stabilityTarget(w, 'ITA')).toBeLessThan(t0);
    const c0 = P.confidence(w, 'ITA', ps);
    setPolicy(w, 'ITA', 'press', 'censored');
    expect(P.confidence(w, 'ITA', ps)).toBeLessThan(c0);
    // due anni di gioco: le crisi arrivano, ma non a raffica
    const w3 = newGame(MAP);
    let crises = 0, elections = 0;
    for (let i = 0; i < 60; i++) for (const e of runTurn(w3).events) { if (e.type === 'crisis_open') crises++; if (e.type === 'election') elections++; }
    expect(elections).toBeGreaterThan(3);
    expect(crises).toBeLessThan(40);
  }, 60000);
});

describe('ministri', () => {
  it('gabinetto 1881, vincoli di partito e anni, effetti', async () => {
    const M = await import('../src/engine/ministers');
    const P = await import('../src/engine/politics');
    const w = newGame(MAP);
    const ita = M.cabinetOf(w, 'ITA')!;
    expect(M.minister(ita.posts.finanze)!.name).toBe('Agostino Magliani');
    expect(M.headMinister(w, 'ITA')!.name).toBe('Benedetto Cairoli');
    expect(M.cabinetOf(w, 'SER')).toBeNull();
    // un uomo della Destra non entra in un governo della Sinistra; Boulanger non prima del 1886
    expect(M.appoint(w, 'ITA', 'finanze', 'sella')).not.toBeNull();
    expect(M.appoint(w, 'FRA', 'guerra', 'boulanger')).not.toBeNull();
    // Ricotti alla Guerra: qualità militare in più, un punto di stabilità in meno
    const st = w.state.nations.ITA.stability;
    const q0 = P.govEffects(w, 'ITA').quality;
    expect(M.appoint(w, 'ITA', 'guerra', 'ricotti')).toBeNull();
    expect(P.govEffects(w, 'ITA').quality).toBeGreaterThan(q0);
    expect(w.state.nations.ITA.stability).toBe(st - 1);
    expect(M.appoint(w, 'ITA', 'guerra', 'ferrero')).toMatch(/quattro settimane/);
    // Mancini agli Esteri migliora l'opinione austriaca e tedesca
    w.state.day = 60;
    expect(M.appoint(w, 'ITA', 'esteri', 'mancini')).toBeNull();
    const op = w.state.nations.AUH.opinion.ITA ?? 0;
    for (let i = 0; i < 10; i++) M.weeklyMinisters(w, []);
    expect(w.state.nations.AUH.opinion.ITA).toBeGreaterThan(op);
    // cambio di maggioranza: i ministri della Sinistra lasciano, il motore li rimpiazza
    const ps = P.politicsOf(w, 'ITA')!;
    ps.parties.find((p) => p.id === 'sinistra')!.pop = 30;
    ps.parties.find((p) => p.id === 'destra')!.pop = 66;
    P.holdElection(w, 'ITA', ps, []);
    M.weeklyMinisters(w, []);
    expect(M.minister(ita.posts.esteri)?.party).not.toBe('sinistra');
    expect(M.minister(ita.posts.interno)?.party ?? null).not.toBe('sinistra');
  });
});

// Blocco B3 (corte 05): politica che conta
describe('politica che conta (corte 05)', () => {
  const at = (y: number, m: number, d: number) => Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1881, 0, 1)) / 86400000);

  it('i capi muoiono e si ritirano: nessun capo del 1881 dove la storia lo esclude (capo 2)', async () => {
    const P = await import('../src/engine/politics');
    const w = newGame(MAP, 'SMR');
    const s = w.state;
    const tags = ['ITA', 'FRA', 'GBR', 'GER', 'USA'];
    const first = Object.fromEntries(tags.map((t) => [t, P.politicsOf(w, t)!.head]));
    expect(P.leaderActive(w, 'FRA', 'Léon Gambetta')).toBe(true);
    s.day = at(1885, 6, 1);
    expect(P.leaderActive(w, 'FRA', 'Léon Gambetta')).toBe(false); // morto il 31 dicembre 1882
    s.day = at(1899, 6, 1);
    const sink: import('../src/engine/types').GameEvent[] = [];
    P.weeklyPolitics(w, sink);
    for (const t of tags) {
      const head = P.politicsOf(w, t)!.head;
      expect(head, t).not.toBe(first[t]);
      expect(P.leaderActive(w, t, head), `${t}: ${head}`).toBe(true);
      expect(head, t).not.toMatch(/^il |capo del governo/);
    }
    // la Corona tedesca sceglie un cancelliere con scheda: dopo Bismarck (1890) Caprivi, poi Hohenlohe
    expect(P.politicsOf(w, 'GER')!.head).toBe('Chlodwig zu Hohenlohe-Schillingsfürst');
    expect(sink.some((e) => e.type === 'government' && /lascia la guida/.test(e.text))).toBe(true);
    const ita = P.politicsOf(w, 'ITA')!;
    ita.gov = ['estrema'];
    s.day = at(1899, 6, 1);
    ita.head = 'Agostino Bertani';
    P.weeklyPolitics(w, []);
    expect(ita.head).toBe('Ettore Sacchi'); // succede a Cavallotti, ucciso nel 1898
    // un partito senza capi attivi ha un notabile, non un segnaposto
    const ned = P.politicsOf(w, 'NED')!;
    ned.gov = ['conservatori'];
    ned.head = 'Jan Heemskerk';
    P.weeklyPolitics(w, []);
    expect(ned.head).toMatch(/notabile/);
  });

  it('la stabilità pesa su entrate e leva; sotto 30 i disordini (capo 1)', async () => {
    const { budget, stabilityFactor } = await import('../src/engine/economy');
    const w = newGame(MAP, 'SMR');
    const n = w.state.nations.ITA;
    n.stability = 80; const hi = budget(w, 'ITA');
    n.stability = 15; const lo = budget(w, 'ITA');
    expect(lo.income).toBeLessThan(hi.income * 0.9);
    expect(lo.manpowerGain).toBeLessThan(hi.manpowerGain);
    expect(stabilityFactor(75)).toBeCloseTo(1);
  });

  it('dopo un decreto la Corona cede; le autocrazie hanno crisi (capo 3)', async () => {
    const P = await import('../src/engine/politics');
    const w = newGame(MAP, 'SMR');
    const auh = P.politicsOf(w, 'AUH')!;
    const used: string[] = [];
    let decrees = 0;
    for (let i = 0; i < 4; i++) {
      auh.confidence = 10;
      auh.crisis = { day: w.state.day, options: P.crisisOptions(auh) };
      const opt = P.defaultOption(w, 'AUH', auh);
      if (opt === 'decree') decrees++;
      expect(P.resolveCrisis(w, 'AUH', opt)).toBeNull();
      used.push(opt);
      auh.decreeUntil = undefined;
    }
    expect(decrees).toBeLessThan(4);
    // la Corona cede alla Camera (qui la Camera vuole ancora l'anello di ferro di Taaffe: il governo resta suo)
    expect(used).toContain('concede');
    // con il capo che sceglie la Corona (Germania) dopo un decreto si scioglie la Camera
    const ger = P.politicsOf(w, 'GER')!;
    ger.lastOption = 'decree';
    expect(P.defaultOption(w, 'GER', ger)).toBe('dissolve');
    // la Russia a stabilità 0 rischia la crisi
    const rus = P.politicsOf(w, 'RUS')!;
    w.state.nations.RUS.stability = 0;
    rus.confidence = P.confidence(w, 'RUS', rus);
    expect(P.crisisChance(rus)).toBeGreaterThan(0);
  });

  it('il consenso non diventa seggi (capo 4)', async () => {
    const P = await import('../src/engine/politics');
    const w = newGame(MAP, 'SMR');
    const spa = P.politicsOf(w, 'SPA')!;
    w.state.day = dayOf(1884, 4, 27); // il voto del 1881 ha il suo ancoraggio storico
    for (const p of spa.parties) p.pop = p.id === 'conservatori' ? 40 : p.id === 'fusionisti' ? 50 : 5;
    P.holdElection(w, 'SPA', spa, []);
    expect(spa.parties.find((p) => p.id === 'conservatori')!.seats).toBeGreaterThan(50); // l'encasillado fa il voto
    expect(spa.parties.find((p) => p.id === 'fusionisti')!.pop).toBeGreaterThan(44); // ma non il paese
  });

  it('repubbliche presidenziali e date di voto sfalsate (capo 5)', async () => {
    const P = await import('../src/engine/politics');
    const w = newGame(MAP, 'SMR');
    const usa = P.politicsOf(w, 'USA')!;
    expect(usa.regime).toBe('presidential');
    expect(P.crisisChance({ ...usa, confidence: 0 })).toBe(0);
    expect(P.callElection(w, 'USA')).toMatch(/fisso/);
    expect(usa.nextElection).toBe(at(1884, 11, 4));
    w.state.day = usa.nextElection!;
    P.holdElection(w, 'USA', usa, []);
    expect(Math.abs(usa.nextElection! - at(1888, 11, 6))).toBeLessThanOrEqual(3);
    expect(P.leaderActive(w, 'USA', usa.head)).toBe(true);
    expect(P.politicsOf(w, 'BOL')!.regime).toBe('presidential');
    expect(P.politicsOf(w, 'YOR')?.regime).not.toBe('presidential'); // repubblica militare
    const days = new Map<number, number>();
    for (const t of Object.keys(w.state.nations)) { const d = P.politicsOf(w, t)?.nextElection; if (d != null) days.set(d, (days.get(d) ?? 0) + 1); }
    expect(Math.max(...days.values())).toBeLessThanOrEqual(3);
  });

  it('crisi contate una volta e opzioni della Corona parlamentare (capi 8 e 13)', async () => {
    const P = await import('../src/engine/politics');
    const w = newGame(MAP, 'SMR');
    const ita = P.politicsOf(w, 'ITA')!, fra = P.politicsOf(w, 'FRA')!;
    expect(P.crisisOptions(ita)).toContain('concede');
    expect(P.crisisOptions(fra)).not.toContain('concede');
    ita.crisis = { day: 0, options: P.crisisOptions(ita) };
    const sink: import('../src/engine/types').GameEvent[] = [];
    P.resolveCrisis(w, 'ITA', 'resist', sink);
    expect(sink.map((e) => e.type)).toEqual(['crisis_end']);
  });

  it('le colonie pesano sulla stabilità come sul bilancio (capo 7)', async () => {
    const E = await import('../src/engine/ethnic');
    const w = newGame(MAP, 'SMR');
    const s = w.state;
    expect(E.ethnicStability(w, 'BEL')).toBeCloseTo(0);
    // il Belgio prende venti province del bacino del Congo
    const congo = w.map.provinces.filter((p) => !p.impassable && p.lonlat[0] > 14 && p.lonlat[0] < 30 && p.lonlat[1] > -8 && p.lonlat[1] < 4).slice(0, 20);
    expect(congo.length).toBe(20);
    for (const p of congo) { s.owner[p.id] = 'BEL'; s.controller[p.id] = 'BEL'; }
    // prima −8 (il tetto), poi −2,6 (B3); la misura della corte chiede meno di −2
    expect(E.ethnicStability(w, 'BEL')).toBeGreaterThan(-2);
    expect(E.ethnicStability(w, 'BEL')).toBeLessThan(0);
  });
});

// Fase C, area politica (corte 05, «Da fare nella fase di bilanciamento», punti 9-11 e 13).
describe('fase C: politica', () => {
  const weeks = (w: ReturnType<typeof newGame>, n: number, sink: GameEvent[] = []) => { for (let i = 0; i < n; i++) { w.state.day += 7; w.state.turn++; P2.weeklyPolitics(w, sink); } return sink; };

  it('nei Paesi Bassi si rinnova metà della Camera: i seggi si muovono per metà verso il voto', () => {
    const w = newGame(MAP, 'SMR', 'c-meta');
    const ps = P2.politicsOf(w, 'NED')!;
    const before = ps.parties.map((p) => p.seats);
    for (const p of ps.parties) p.pop = p.id === 'liberali' ? 10 : 30;
    P2.holdElection(w, 'NED', ps, []);
    const lib = ps.parties.findIndex((p) => p.id === 'liberali');
    // da 55 verso circa 10: a metà strada, non a 10
    expect(ps.parties[lib].seats).toBeGreaterThan(25);
    expect(ps.parties[lib].seats).toBeLessThan(before[lib]);
  });

  it('in Italia i gabinetti cadono anche con la maggioranza, e cambia il capo nella stessa Sinistra', () => {
    const w = newGame(MAP, 'SMR', 'c-trasformismo');
    const heads = new Set<string>();
    for (let y = 0; y < 10; y++) { weeks(w, 52); heads.add(P2.politicsOf(w, 'ITA')!.head); }
    expect(heads.size).toBeGreaterThanOrEqual(2);
  });

  it('in Spagna il turno porta al governo i fusionisti, che fanno le loro elezioni', () => {
    const w = newGame(MAP, 'SMR', 'c-turno');
    const sink = weeks(w, 52 * 8);
    expect(sink.some((e) => e.type === 'government' && e.nations[0] === 'SPA' && /turno/.test(e.text))).toBe(true);
  });

  it('il 13 marzo 1881 Alessandro II è ucciso e cade Loris-Melikov', () => {
    const w = newGame(MAP, 'SMR', 'c-zar');
    const sink = weeks(w, 11);
    expect(P2.politicsOf(w, 'RUS')!.head).toBe('Nikolaj Ignat\'ev');
    expect(sink.some((e) => e.type === 'crisis_open' && e.nations[0] === 'RUS')).toBe(true);
  });

  it('una pace persa pesa sul governo, una vinta lo aiuta', () => {
    const w = newGame(MAP, 'SMR', 'c-pace-politica');
    const fra = P2.politicsOf(w, 'FRA')!, ger = P2.politicsOf(w, 'GER')!;
    const f0 = P2.confidence(w, 'FRA', fra), g0 = P2.confidence(w, 'GER', ger);
    P2.peaceVerdict(w, [{ from: 'FRA', to: 'GER' }], ['GER'], ['FRA', 'GER']);
    expect(fra.confidence).toBeLessThan(f0);
    expect(ger.confidence).toBeGreaterThan(g0);
  });

  it('una grande potenza in guerra contro soli Stati minori si stanca meno', () => {
    const w = newGame(MAP, 'SMR', 'c-stanchezza');
    declareWar(w, 'FRA', 'WAS', 'prova');
    expect(baseWeariness(w, 'FRA')).toBeLessThan(0.1);
    declareWar(w, 'FRA', 'GER', 'prova');
    expect(baseWeariness(w, 'FRA')).toBe(0.3);
  });

  it('perdere popoli altrui non rende più stabili', async () => {
    const E = await import('../src/engine/ethnic');
    const w = newGame(MAP, 'SMR', 'c-nazioni');
    E.ethnicStability(w, 'AUH');
    // l'Austria-Ungheria perde le province dove i tedeschi non sono la maggioranza più vicine a Trieste
    const lost = w.map.provinces.filter((p) => w.state.owner[p.id] === 'AUH').slice(0, 40);
    for (const p of lost) { w.state.owner[p.id] = 'ITA'; w.state.controller[p.id] = 'ITA'; }
    expect(E.ethnicStability(w, 'AUH')).toBeLessThanOrEqual(0);
  });
});


describe('ministri fino al 1900 (H1, dati)', () => {
  it('ogni ministro ha un partito che esiste nel suo paese (o nessuno), e anni in ordine', async () => {
    const { MINISTERS } = await import('../src/scenario/ministers1881');
    const { POLITICS } = await import('../src/scenario/politics1881');
    for (const x of MINISTERS) {
      expect(x.years[0], x.id).toBeLessThanOrEqual(x.years[1]);
      if (x.party === null) continue;
      const parties = POLITICS[x.nation]?.parties.map((p) => p.id) ?? [];
      expect(parties, `${x.id}: partito «${x.party}» in ${x.nation}`).toContain(x.party);
    }
  });

  it('nel 1899 ogni grande potenza ha un ministro per ogni portafoglio, con il governo storico di quell\'anno', async () => {
    const { MINISTERS } = await import('../src/scenario/ministers1881');
    const GOV = { ITA: ['destra', 'sinistra'], FRA: ['opportunisti', 'radicali'], GBR: ['conservatori'], GER: ['conservatori', 'nazionalliberali'], AUH: ['anello'], RUS: ['reazionari'], TUR: ['palazzo'], SPA: ['conservatori'] } as const;
    const gaps: string[] = [];
    for (const [tag, gov] of Object.entries(GOV)) {
      for (const o of ['esteri', 'guerra', 'finanze', 'interno'] as const) {
        const ok = MINISTERS.some((x) => x.nation === tag && x.portfolios.includes(o) && 1899 >= x.years[0] && 1899 <= x.years[1]
          && (!x.party || (gov as readonly string[]).includes(x.party)));
        if (!ok) gaps.push(`${tag}:${o}`);
      }
    }
    expect(gaps).toEqual([]);
  });

  it('capi di partito tedeschi: date con fonte (H2); nel 1899 conservatori, SPD e progressisti hanno un capo attivo', async () => {
    const { LEADER_YEARS } = await import('../src/scenario/politics1881');
    const active = (k: string, y: number) => LEADER_YEARS[k] && y >= LEADER_YEARS[k][0] && y <= LEADER_YEARS[k][1];
    expect(active('GER:Otto von Manteuffel', 1899)).toBe(true);
    expect(active('GER:August Bebel', 1899)).toBe(true);
    expect(active('GER:Eugen Richter', 1899)).toBe(true);
    expect(active('GER:Ludwig Windthorst', 1899)).toBe(false); // morto nel 1891
  });

  it('capi di partito dopo il 1890: nel 1899 ogni partito dei paesi in scope ha un capo attivo, salvo le lacune note', async () => {
    const { POLITICS, LEADER_YEARS } = await import('../src/scenario/politics1881');
    const { MINISTERS } = await import('../src/scenario/ministers1881');
    // lacune storiche: i due partiti sono scomparsi prima del 1899 (vedi C-bilanciamento.md); la lista non deve allargarsi
    const OPEN = [
      'NED:conservatori', // Jan Heemskerk morto nel 1897, nessun successore
      'SWE:ministeriali', // De Geer morto nel 1896, nessun successore trovato
      'USA:greenback', // partito greenback fuori dalla scena dopo il 1892
    ];
    const scope = ['GBR', 'GER', 'ITA', 'FRA', 'SPA', 'RUS', 'AUH', 'TUR', 'NED', 'BEL', 'SWE', 'USA'];
    const gaps: string[] = [];
    for (const tag of scope) {
      for (const party of POLITICS[tag as keyof typeof POLITICS].parties) {
        const ok = party.leaders.some((name) => {
          if (!name || name[0] === name[0].toLowerCase()) return true; // «un notabile»: nessun nome da datare
          const sheet = MINISTERS.find((x) => x.nation === tag && x.name === name);
          const y = sheet?.years ?? LEADER_YEARS[`${tag}:${name}`] ?? [1881, 1890];
          return 1899 >= y[0] && 1899 <= y[1];
        });
        if (!ok) gaps.push(`${tag}:${party.id}`);
      }
    }
    expect(gaps.sort()).toEqual([...OPEN].sort());
  });
});

describe('voto: ancoraggi, operai e nazionalità (corte 05, voci 12 e 13)', () => {
  const quota = (ps: P2.PoliticsState, id: string) => ps.parties.find((p) => p.id === id)!.seats;
  const vota = (tag: string, data: [number, number, number]) => {
    const w = newGame(MAP, 'SMR');
    const ps = P2.politicsOf(w, tag)!;
    w.state.day = dayOf(...data);
    P2.holdElection(w, tag, ps, []);
    return ps;
  };

  it('le prime elezioni del 1881-82 stanno vicine al risultato storico', () => {
    const ger = vota('GER', [1881, 10, 27]);
    expect(quota(ger, 'progressisti')).toBeGreaterThan(20);
    expect(quota(ger, 'nazionalliberali')).toBeLessThan(17);
    expect(quota(vota('FRA', [1881, 8, 21]), 'opportunisti')).toBeGreaterThan(65);
    expect(quota(vota('ITA', [1882, 10, 29]), 'sinistra')).toBeGreaterThan(55);
    expect(quota(vota('SPA', [1881, 8, 21]), 'fusionisti')).toBeGreaterThan(55);
  });

  it('dopo il primo voto l\'ancoraggio non agisce più', () => {
    const fra = vota('FRA', [1885, 10, 4]);
    expect(quota(fra, 'opportunisti')).toBeLessThan(65);
  });

  it('i socialisti crescono con l\'industria negli anni', () => {
    const w = newGame(MAP, 'SMR');
    const ps = P2.politicsOf(w, 'GER')!;
    const spd = () => ps.parties.find((p) => p.id === 'spd')!.pop;
    const assesta = (anno: number) => { w.state.day = dayOf(anno, 3, 1); for (let i = 0; i < 40; i++) P2.drift(w, 'GER', ps); return spd(); };
    const prima = assesta(1882);
    const dopo = assesta(1898);
    expect(dopo).toBeGreaterThan(prima + 5);
  });

  it('il partito di un popolo cresce con la repressione e cala se le sue terre si perdono', () => {
    const run = (prepara: (w: ReturnType<typeof newGame>) => void) => {
      const w = newGame(MAP, 'SMR');
      const ps = P2.politicsOf(w, 'GBR')!;
      prepara(w);
      for (let i = 0; i < 40; i++) P2.drift(w, 'GBR', ps);
      return ps.parties.find((p) => p.id === 'homerule')!.pop;
    };
    const quieto = run((w) => { w.state.nations.GBR.policies.press = 'free'; });
    const censura = run((w) => { w.state.nations.GBR.policies.press = 'censored'; });
    const persa = run((w) => { for (const p of w.map.provinces) if (p.modern === 'IRL') w.state.owner[p.id] = 'FRA'; });
    expect(censura).toBeGreaterThan(quieto + 0.5);
    expect(persa).toBeLessThan(quieto - 3);
  });

  it('per l\'Austria i polacchi sono un popolo di casa a metà', () => {
    expect(foreignness('AUH', 'polacchi')).toBe(0.5);
  });
});
