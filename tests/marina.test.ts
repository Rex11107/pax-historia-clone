import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { newGame } from '../src/engine/setup';
import { budget, fleetCost, navyBudget, setPolicy, weeklyEconomy } from '../src/engine/economy';
import * as N from '../src/engine/navy';
import { seaIndex, seaNeighbors, SEAS, seaToSea } from '../src/engine/seas';
import { laea } from '../src/engine/map';
import { seaStatus, straitClosed, updateBlocks, weeklyNavalWar } from '../src/engine/naval-war';
import { updateSeaTrade } from '../src/engine/sea-trade';
import { planPath } from '../src/engine/orders';
import { migrate, SAVE_VERSION } from '../src/engine/migrate';
import { knows, research } from '../src/engine/research';
import { FLEETS_1881, PROGRAMS, REFITS, SHIP_CLASSES } from '../src/scenario/navy1881';
import { TECHS } from '../src/scenario/research1881';
import type { MapData } from '../src/engine/types';

const MAP = JSON.parse(readFileSync('public/data/europe1881.json', 'utf8')) as MapData;
const learn = (w: ReturnType<typeof newGame>, tag: string, ...ids: string[]) => { research(w).known[tag].push(...ids); };
const week = (w: ReturnType<typeof newGame>, n: number, money = 0) => { for (let i = 0; i < n; i++) { w.state.day += 7; if (money) N.setAside(w, w.state.player, money); N.weeklyNavy(w, []); } };

describe('i mari', () => {
  const w = newGame(MAP, 'ITA');
  it('ogni mare ha acqua, vicini e un nome solo; l\'istmo di Suez divide', () => {
    const ix = seaIndex(w)!;
    SEAS.forEach((x, i) => { expect(ix.ofZone.includes(i), x.name).toBe(true); expect(seaNeighbors(w, x.id).length, x.name).toBeGreaterThan(0); });
    expect(new Set(SEAS.map((x) => x.id)).size).toBe(SEAS.length);
    expect(seaNeighbors(w, 'levante')).not.toContain('rosso');
    expect(seaNeighbors(w, 'tirreno')).toEqual(['med_ovest', 'ionio']);
    // il canale accorcia, una guerra con chi lo tiene obbliga al Capo
    expect(seaToSea(w, 'ITA', 'levante', 'rosso')).toBeLessThan(2500);
  });
});

describe('i mari disegnati sulla mappa (disegna-mari.mts)', () => {
  const d = JSON.parse(readFileSync('public/data/mari1881.json', 'utf8')) as { ids: string[]; arcs: number[][]; rings: number[][][]; label: number[][] };
  const arcs = d.arcs.map((a) => { const o = a.slice(); for (let i = 2; i < o.length; i++) o[i] += o[i - 2]; return o; });
  const rings = d.rings.map((l) => l.map((r) => r.flatMap((x) => { const a = arcs[x >= 0 ? x : ~x], p: number[][] = []; for (let i = 0; i < a.length; i += 2) p.push([a[i], a[i + 1]]); return x >= 0 ? p : p.reverse(); })));
  const find = (x: number, y: number) => rings.findIndex((l) => { let inside = false; for (const r of l) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside; return inside; });
  it('ogni nome sta nel suo mare e le zone cadono nel mare che dice il motore', () => {
    expect(d.ids).toEqual(SEAS.map((x) => x.id));
    d.label.forEach(([x, y], i) => expect(find(x, y), d.ids[i]).toBe(i));
    const ix = seaIndex(newGame(MAP, 'ITA'))!;
    let ok = 0, n = 0;
    MAP.sea!.zones.forEach((z, i) => { if (ix.ofZone[i] < 0) return; const [x, y] = laea(z[0], z[1]); n++; if (find(x, -y) === ix.ofZone[i]) ok++; });
    expect(ok / n).toBeGreaterThan(0.95); // le differenze sono zone a ridosso di un confine ammorbidito
  });
});

describe('le marine del 1881', () => {
  it('scenario coerente: mari, compiti, limiti e ricerche esistono', () => {
    const w = newGame(MAP, 'ITA');
    const ids = new Set(TECHS.map((x) => x.id));
    for (const c of Object.values(SHIP_CLASSES)) for (const h of c.hulls) if (h.tech) expect(ids.has(h.tech), h.tech).toBe(true);
    for (const m of REFITS) expect(ids.has(m.tech), m.tech).toBe(true);
    for (const tag of Object.keys(FLEETS_1881)) {
      expect(w.state.navies![tag], tag).toBeDefined();
      expect(N.divisionsOf(w, tag)).toBeLessThanOrEqual(N.navyCap(w, tag));
      for (const q of N.navyOf(w, tag).squadrons) expect(N.orderRefusal(w, tag, q.id, q.sea, q.mission), `${tag} ${q.name}`).toBeNull();
    }
  });
  it('al 1° gennaio la forza navale e il costo sono quelli di prima', () => {
    const w = newGame(MAP, 'ITA');
    for (const tag of Object.keys(w.state.nations)) expect(N.navalOf(w, tag), tag).toBeCloseTo(w.profiles[tag].naval, 6);
    expect(fleetCost(w, 'GBR') * 52).toBeCloseTo(w.profiles.GBR.navyCost!, 0);
  });
});

describe('squadre', () => {
  it('vanno dove si ordina, coi limiti del mare, delle basi e delle navi costiere', () => {
    const w = newGame(MAP, 'ITA');
    const [a, b] = N.navyOf(w, 'ITA').squadrons;
    expect(N.orderSquadron(w, 'ITA', a.id, 'egeo', 'dominio')).toMatch(/guardacoste/);
    const coast = a.ships.filter(N.isCoastal).map((x) => x.id);
    expect(N.moveShips(w, 'ITA', coast, null)).toBeNull();
    expect(N.orderSquadron(w, 'ITA', a.id, 'egeo', 'porto')).toMatch(/porti/);
    expect(N.orderSquadron(w, 'ITA', a.id, 'egeo', 'dominio')).toBeNull();
    const days = a.move!.days;
    expect(days).toBeGreaterThan(2); expect(days).toBeLessThan(20);
    week(w, Math.ceil(days / 7));
    expect([a.sea, a.move]).toEqual(['egeo', undefined]);
    expect(N.seaPowers(w, 'egeo').map((x) => x.tag)).toContain('ITA');
    // il limite del mare: l'Adriatico regge otto divisioni in missione, in porto ce ne stanno quante si vuole
    const proto = b.ships.find((x) => x.cls === 'incrociatore')!;
    for (let i = 0; i < 6; i++) b.ships.push({ ...proto, id: `x${i}` });
    expect(N.orderRefusal(w, 'ITA', b.id, 'adriatico', 'dominio')).toMatch(/regge 8/);
    expect(N.orderSquadron(w, 'ITA', b.id, 'adriatico', 'porto')).toBeNull();
    expect(N.moveShips(w, 'ITA', b.ships.map((x) => x.id), null)).toMatch(/vuota/);
  });
  it('la squadra riunita conta metà nel suo mare e metà nei vicini; chi è in porto non conta', () => {
    const w = newGame(MAP, 'ITA');
    const q = N.navyOf(w, 'ITA').squadrons[0], p = N.squadronPower(q);
    const at = (sea: string) => N.seaPowers(w, sea).find((x) => x.tag === 'ITA')?.power ?? 0;
    expect(at('tirreno')).toBeCloseTo(p / 2, 0);
    expect(at('ionio')).toBeCloseTo(p / 2, 0);
    N.orderSquadron(w, 'ITA', q.id, 'tirreno', 'porto');
    expect(at('tirreno')).toBe(0);
  });
});

describe('cantieri', () => {
  it('una nave nuova chiede ricerca, denaro e tempo, e nasce in porto', () => {
    const w = newGame(MAP, 'ITA');
    expect(N.buildShip(w, 'ITA', 'corazzata', 3)).toBe('manca la ricerca');
    expect(N.buildShip(w, 'ITA', 'corazzata', 2)).toBeNull();
    const h = SHIP_CLASSES.corazzata.hulls[1], n0 = N.shipsOf(w, 'ITA').length;
    week(w, h.weeks - 2, 5);
    expect(N.shipsOf(w, 'ITA').length).toBe(n0);
    week(w, 4, 5);
    expect(N.shipsOf(w, 'ITA').length).toBe(n0 + 1);
    const q = N.navyOf(w, 'ITA').squadrons.find((x) => x.mission === 'porto')!;
    expect(q.ships[0]).toMatchObject({ cls: 'corazzata', tier: 2 });
    expect(N.navalOf(w, 'ITA')).toBeGreaterThan(45);
  });
  it('gli aggiornamenti si montano solo in porto, solo sullo scafo giusto, e lo scafo non cambia serie', () => {
    const w = newGame(MAP, 'ITA');
    learn(w, 'ITA', 'cannoni_navali_rapidi', 'corazza_harvey', 'incrociatore_torpediniere', 'policalibro');
    const q = N.navyOf(w, 'ITA').squadrons[0];
    const cor1 = q.ships.find((x) => x.cls === 'corazzata' && x.tier === 1)!, cor2 = q.ships.find((x) => x.tier === 2)!, inc = q.ships.find((x) => x.cls === 'incrociatore')!;
    expect(N.refitShip(w, 'ITA', cor2.id, 'tiro_rapido')).toMatch(/in porto/);
    expect(N.orderSquadron(w, 'ITA', q.id, 'tirreno', 'porto')).toBeNull();
    expect(N.refitShip(w, 'ITA', cor1.id, 'tiro_rapido')).toMatch(/scafo/);
    expect(N.refitShip(w, 'ITA', cor2.id, 'harvey')).toMatch(/scafo/);
    const u0 = N.shipUpkeep(cor2), p0 = N.shipPower(cor2);
    expect(N.refitShip(w, 'ITA', cor2.id, 'tiro_rapido')).toBeNull();
    expect(N.refitShip(w, 'ITA', inc.id, 'torpediniere')).toBeNull();
    // chi ha navi in arsenale non salpa
    expect(N.orderSquadron(w, 'ITA', q.id, 'ionio', 'dominio')).toMatch(/arsenale/);
    week(w, 60, 3);
    expect([cor2.tier, cor2.mods, inc.tier]).toEqual([2, ['tiro_rapido'], 1]);
    expect(N.shipName(inc)).toBe('3 incrociatori torpedinieri');
    expect(N.shipPower(cor2)).toBeGreaterThan(p0);
    expect(N.shipUpkeep(cor2)).toBeGreaterThan(u0);
    expect(N.orderSquadron(w, 'ITA', q.id, 'tirreno', 'dominio')).toBeNull();
  });
  it('il tetto della nazione ferma gli ordini, radiare libera il posto e abbassa la spesa', () => {
    const w = newGame(MAP, 'ITA');
    const v = N.navyOf(w, 'ITA'), cap = N.navyCap(w, 'ITA');
    const proto = v.squadrons[1].ships.find((x) => x.cls === 'incrociatore')!;
    for (let i = 0; N.divisionsOf(w, 'ITA') < cap; i++) v.squadrons[1].ships.push({ ...proto, id: `y${i}` });
    expect(N.buildShip(w, 'ITA', 'incrociatore', 1)).toMatch(/divisioni/);
    const c = fleetCost(w, 'ITA');
    expect(N.scrapShip(w, 'ITA', 'y0')).toBeNull();
    expect(fleetCost(w, 'ITA')).toBeLessThan(c);
    expect(N.buildShip(w, 'ITA', 'incrociatore', 1)).toBeNull();
  });
  it('a cantieri fermi il fondo si riempie fino a un anno e poi non si paga più', () => {
    const w = newGame(MAP, 'ITA');
    for (let i = 0; i < 60; i++) { w.state.day += 7; weeklyEconomy(w, []); N.weeklyNavy(w, []); }
    const v = N.navyOf(w, 'ITA');
    expect(v.fund).toBeGreaterThan(10); expect(v.fund).toBeLessThan(20);
    const idle = fleetCost(w, 'ITA');
    N.buildShip(w, 'ITA', 'corazzata', 2);
    expect(fleetCost(w, 'ITA')).toBeGreaterThan(idle * 1.3);
    setPolicy(w, 'ITA', 'navy', 'reduced');
    expect(fleetCost(w, 'ITA')).toBeLessThan(idle);
  });
  it('l\'IA rinnova la flotta senza passare i limiti', () => {
    const w = newGame(MAP, 'SMR');
    for (let i = 0; i < 260; i++) { w.state.day += 7; weeklyEconomy(w, []); N.weeklyNavy(w, []); }
    for (const [tag, v] of Object.entries(w.state.navies!)) {
      expect(N.divisionsOf(w, tag), tag).toBeLessThanOrEqual(Math.max(N.navyCap(w, tag), N.fleet1881(tag).count));
      expect(v.squadrons.length, tag).toBeLessThanOrEqual(N.MAX_SQUADRONS);
      expect(v.fund, tag).toBeGreaterThanOrEqual(0);
    }
    expect(N.shipsOf(w, 'GBR').filter((x) => x.cls === 'corazzata' && x.tier === 2).length).toBeGreaterThan(3);
  }, 120000);
});

describe('guerra per mare', () => {
  const at = (w: ReturnType<typeof newGame>, lon: number, lat: number) => w.map.locate(lon, lat)!;
  // una guerra sola: quella del Pacifico, in corso nel 1881, chiude già il mare del Perù a chi combatte il Cile
  const war = (w: ReturnType<typeof newGame>, a: string, b: string) => { w.state.wars = []; w.state.wars.push({ id: 'wx', name: 'prova', attackers: [a], defenders: [b], startDay: w.state.day, casualties: {} }); };
  it('un mare nemico chiude sbarchi e stretti, la pace li riapre', () => {
    const w = newGame(MAP, 'SMR');
    const u = w.state.units.find((x) => x.nation === 'FRA' && x.type === 'infantry')!;
    u.location = at(w, 1.86, 50.9); // Calais
    const dover = w.map.adj[u.location].find((e) => e.strait && w.state.owner[e.to] === 'GBR')!.to;
    war(w, 'FRA', 'GBR');
    updateBlocks(w);
    // la Royal Navy nella Manica: i francesi via, i britannici in dominio
    for (const q of N.navyOf(w, 'FRA').squadrons) q.mission = 'porto';
    N.navyOf(w, 'GBR').squadrons.find((q) => q.name === 'Home Reserve')!.mission = 'dominio';
    updateBlocks(w);
    expect(w.state.seaBlocks!.FRA).toEqual(expect.arrayContaining(['nord', 'manica']));
    expect([seaStatus(w, 'FRA', 'manica'), seaStatus(w, 'GBR', 'manica')]).toEqual(['nemico', 'libero']); // i francesi sono in porto
    expect(straitClosed(w, 'FRA', u.location, dover)).toBe(true);
    // resta solo il giro largo, per i mari che la Royal Navy non chiude: mai lo stretto, mai la Manica
    const plan = planPath(w, u, dover, true);
    if (plan) { expect(plan.path[0]).not.toBe(dover); expect(plan.sea!.seas).not.toContain('manica'); expect(plan.sea!.seas).not.toContain('nord'); }
    w.state.wars = [];
    updateBlocks(w);
    expect(w.state.seaBlocks).toBeUndefined();
  });
  it('le squadre nemiche si scontrano, chi perde rientra, la forza cala e non risorge', () => {
    const w = newGame(MAP, 'SMR');
    war(w, 'ITA', 'FRA');
    const it = N.navyOf(w, 'ITA').squadrons[0], fr = N.navyOf(w, 'FRA').squadrons[0];
    const p0 = N.fleetPower(w, 'ITA') + N.fleetPower(w, 'FRA');
    let battle = '';
    for (let i = 0; i < 40 && !battle; i++) {
      Object.assign(it, { sea: 'tirreno', mission: 'dominio' }); Object.assign(fr, { sea: 'tirreno', mission: 'dominio' }); delete it.move; delete fr.move;
      const sink: { type: string; text: string }[] = [];
      w.state.turn++; w.state.day += 7;
      weeklyNavalWar(w, sink as never);
      battle = sink.find((e) => e.type === 'naval_battle')?.text ?? '';
    }
    expect(battle).toMatch(/nel Mar Tirreno/);
    expect(N.fleetPower(w, 'ITA') + N.fleetPower(w, 'FRA')).toBeLessThan(p0 * 0.95);
    expect([it.mission, fr.mission]).toContain('porto');
  });
  it('il blocco toglie entrate e ferma i contratti per mare, non quelli per terra', () => {
    const w = newGame(MAP, 'SMR');
    war(w, 'GBR', 'JAP');
    const deal = (seller: string, buyer: string) => ({ id: seller + buyer, seller, buyer, res: 'carbone' as const, qty: 1, price: 1, startDay: 0 });
    w.state.trades = [deal('GBR', 'USA'), deal('USA', 'JAP')];
    const all = SEAS.map((x) => x.id);
    w.state.seaBlocks = { JAP: all };
    updateSeaTrade(w);
    expect(w.state.seaTrade!.JAP.blockade).toBe(1);
    expect(w.state.trades.map((c) => !!c.suspended)).toEqual([false, true]);
    const b = budget(w, 'JAP');
    expect(b.sea).toBeCloseTo(-b.income * 0.2, 1);
    expect(b.trade).toBe(0);
    // la Francia bloccata commercia ancora col Belgio, che confina
    war(w, 'GBR', 'FRA');
    w.state.trades = [deal('BEL', 'FRA'), deal('USA', 'FRA')];
    w.state.seaBlocks = { FRA: all };
    updateSeaTrade(w);
    expect(w.state.trades.map((c) => !!c.suspended)).toEqual([false, true]);
    w.state.wars = []; delete w.state.seaBlocks;
    updateSeaTrade(w);
    expect(w.state.seaTrade).toBeUndefined();
    expect(w.state.trades.some((c) => c.suspended)).toBe(false);
  });
  it('i corsari colpiscono i traffici e portano bottino, le scorte li frenano', () => {
    const w = newGame(MAP, 'SMR');
    w.state.nations.GBR.lastBudget = budget(w, 'GBR');
    war(w, 'FRA', 'GBR');
    for (const q of [...N.navyOf(w, 'GBR').squadrons, ...N.navyOf(w, 'FRA').squadrons]) q.mission = 'porto';
    const q = N.navyOf(w, 'FRA').squadrons.find((x) => x.sea === 'cina_sud')!;
    Object.assign(q, { sea: 'manica', mission: 'corsa' });
    updateSeaTrade(w);
    const raid = w.state.seaTrade!.GBR.raid;
    expect(raid).toBeGreaterThan(0.02);
    expect(w.state.seaTrade!.FRA.prizes).toBeGreaterThan(0);
    N.navyOf(w, 'GBR').squadrons.find((x) => x.name === 'Channel Squadron')!.mission = 'scorta';
    updateSeaTrade(w);
    expect(w.state.seaTrade!.GBR.raid).toBeLessThan(raid / 2);
  });
  it('contro chi non ha una flotta i mari restano aperti e le squadre dove sono', () => {
    const w = newGame(MAP, 'SMR');
    war(w, 'FRA', 'TUN');
    weeklyNavalWar(w, []);
    expect(w.state.seaBlocks?.FRA).toBeUndefined();
    expect(N.navyOf(w, 'FRA').squadrons.every((q) => !q.station)).toBe(true);
  });
});

it('un salvataggio della versione 6 riceve flotte e conoscenze navali di partenza', () => {
  const w = newGame(MAP, 'ITA');
  research(w);
  const old = JSON.parse(JSON.stringify(w.state));
  old.version = 6; delete old.navies; old.nations.GBR.fleet = 3;
  const naval = new Set(TECHS.filter((x) => x.cat === 'navale').map((x) => x.id));
  for (const t of Object.keys(old.research.known)) { old.research.known[t] = old.research.known[t].filter((x: string) => !naval.has(x)); old.research.start[t] = old.research.known[t].length; }
  const { state } = migrate(old, MAP);
  expect(state.version).toBe(SAVE_VERSION);
  expect(state.navies).toEqual(w.state.navies);
  expect(state.nations.GBR).not.toHaveProperty('fleet');
  expect(new Set(state.research!.known.ITA)).toEqual(new Set(research(w).known.ITA));
  expect(state.research!.start).toEqual(research(w).start);
  expect(knows({ ...w, state }, 'ITA', 'corazze_composte')).toBe(true);
});

describe('programmi navali storici', () => {
  const at = (w: ReturnType<typeof newGame>, year: number) => { w.state.day = Math.round((Date.UTC(year, 0, 2) - Date.UTC(1881, 0, 1)) / 864e5); };

  it('le voci sono in ordine di data e non chiedono più dreadnought che corazzate', () => {
    for (const [tag, list] of Object.entries(PROGRAMS)) {
      expect(list[0].da, tag).toBe(1881);
      list.forEach((x, i) => { if (i) expect(x.da, tag).toBeGreaterThan(list[i - 1].da); expect(x.mod + x.dn, tag).toBeLessThanOrEqual(x.bb); expect(x.dn, tag).toBeLessThanOrEqual(x.bb); });
    }
  });

  it('il Giappone del 1895 ordina in Inghilterra ciò che non sa progettare, col 10% in più', () => {
    const w = newGame(MAP, 'JAP', 'estero');
    at(w, 1895);
    learn(w, 'GBR', 'policalibro');
    expect(knows(w, 'JAP', 'policalibro')).toBe(false);
    expect(N.fromAbroad(w, 'JAP', 'corazzata', 3)).toBe(true);
    expect(N.buildShip(w, 'JAP', 'corazzata', 3)).toBeNull();
    expect(N.navyOf(w, 'JAP').yard[0].price).toBeCloseTo(SHIP_CLASSES.corazzata.hulls[2].price * 1.1, 5);
    // chi non ha un programma con cantieri esteri la ricerca la deve avere
    expect(N.fromAbroad(w, 'SPA', 'corazzata', 3)).toBe(false);
    w.state.wars.push({ id: 'x', attackers: ['GBR'], defenders: ['JAP'] } as never);
    expect(N.fromAbroad(w, 'JAP', 'corazzata', 3)).toBe(false);
  });

  it('l\'IA non supera il programma e radia le corazzate in più; il giocatore no', () => {
    const w = newGame(MAP, 'SMR', 'tetto');
    w.state.wars = [];
    const count = () => N.shipsOf(w, 'FRA').filter((x) => x.cls === 'corazzata').length;
    at(w, 1900);
    const before = count();
    for (let i = 0; i < 20; i++) N.admiralty(w, 'FRA', 0);
    expect(before).toBeGreaterThan(9);
    expect(count()).toBe(9);
    const p = newGame(MAP, 'FRA', 'tetto');
    p.state.wars = [];
    at(p, 1900);
    for (let i = 0; i < 20; i++) N.admiralty(p, 'FRA', 0);
    expect(N.shipsOf(p, 'FRA').filter((x) => x.cls === 'corazzata').length).toBe(before);
  });

  it('le leggi navali tedesche aggiungono denaro agli scali solo se la Germania è dell\'IA', () => {
    const build = (player: string) => {
      const w = newGame(MAP, player, 'legge');
      at(w, 1900);
      w.state.nations.GER.lastBudget = { income: 60 } as never;
      return navyBudget(w, 'GER').build;
    };
    expect(build('SMR') - build('GER')).toBeCloseTo(0.05 * 60, 5);
  });
});
