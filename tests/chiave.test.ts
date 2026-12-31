import { afterEach, describe, expect, it } from 'vitest';
import { loadSettings, saveSettings, type Settings, type SettingsIO } from '../src/storage/storage';
import { newWebKey, openText, sealText, webLocker, type Locker } from '../src/storage/vault';
import { costOf, DEFAULT_CONFIG, setTransport, usage, usageText } from '../src/llm/client';
import { MAX_PROVINCES, nationsBlock, provinceIndex, relevantNations } from '../src/llm/context';
import { narrate } from '../src/llm/gm';
import { newGame } from '../src/engine/setup';
import { runTurn } from '../src/engine/turn';
import { MAP } from './helpers';

const FAKE = 'chiave-finta-di-prova';
function disk(over: Partial<SettingsIO> = {}, key = newWebKey()) {
  const data = new Map<string, string>(), box = webLocker(() => key);
  const io: SettingsIO = { get: async (k) => data.get(k) ?? null, set: async (k, v) => { data.set(k, v); }, remove: async (k) => { data.delete(k); }, seal: (t) => sealText(t, [box]), open: (x) => openText(x, [box]), ...over };
  return { io, data, text: () => [...data.values()].join('\n') };
}
const settings = (o: Partial<Settings> = {}): Settings => ({ apiKey: FAKE, ...DEFAULT_CONFIG, animate: true, ...o });

describe('la chiave API è cifrata', () => {
  it('sul disco non c\'è mai in chiaro, e si rilegge', async () => {
    const d = disk();
    await saveSettings(settings({ antiGore: false }), d.io);
    expect(d.text()).not.toContain(FAKE);
    const back = await loadSettings(d.io);
    expect(back.apiKey).toBe(FAKE);
    expect(back.antiGore).toBe(false);
  });

  it('ogni salvataggio usa un vettore diverso, e cancellare la chiave la toglie', async () => {
    const d = disk();
    await saveSettings(settings(), d.io); const a = d.text();
    await saveSettings(settings(), d.io); expect(d.text()).not.toBe(a);
    await saveSettings(settings({ apiKey: '' }), d.io);
    expect(d.data.has('regnum.secret.v1')).toBe(false);
  });

  it('le impostazioni vecchie in chiaro si cifrano alla prima apertura', async () => {
    const d = disk();
    d.data.set('regnum.settings.v1', JSON.stringify({ apiKey: FAKE, model: 'm', peaceMode: 'own' }));
    const s = await loadSettings(d.io);
    expect([s.apiKey, s.model, s.peaceMode]).toEqual([FAKE, 'm', 'own']);
    expect(d.text()).not.toContain(FAKE);
    expect((await loadSettings(d.io)).apiKey).toBe(FAKE);
  });

  it('se non si può cifrare: la chiave vecchia non si perde, una nuova non finisce in chiaro', async () => {
    const broken = { seal: async () => { throw new Error('rotto'); } };
    const old = disk(broken);
    old.data.set('regnum.settings.v1', JSON.stringify({ apiKey: FAKE }));
    const s = await loadSettings(old.io);
    expect(s.apiKey).toBe(FAKE);
    expect(s.keyNotice).toMatch(/cifrare/);
    expect(old.text()).toContain(FAKE); // l'unica copia resta dov'era
    const fresh = disk(broken);
    await expect(saveSettings(settings({ peaceMode: 'all' }), fresh.io)).rejects.toThrow('rotto');
    expect(fresh.text()).not.toContain(FAKE);
    expect(fresh.text()).toContain('"all"'); // le altre scelte si salvano
  });

  it('su un altro dispositivo non si apre: si chiede di reinserirla', async () => {
    const a = disk(); await saveSettings(settings(), a.io);
    const b = disk(); for (const [k, v] of a.data) b.data.set(k, v);
    const s = await loadSettings(b.io);
    expect(s.apiKey).toBe('');
    expect(s.keyNotice).toMatch(/inserita di nuovo/);
  });

  it('se il Keystore non risponde si usa la cassaforte del browser', async () => {
    const key = newWebKey(), bad: Locker = { by: 'keystore', seal: async () => { throw new Error('no'); }, open: async () => '' };
    const x = await sealText(FAKE, [bad, webLocker(() => key)]);
    expect(x.by).toBe('web');
    expect(await openText(x, [bad, webLocker(() => key)])).toBe(FAKE);
  });
});

describe('contesto ridotto e spesa visibile', () => {
  afterEach(() => setTransport((u, i) => fetch(u, i)));

  it('al modello vanno solo le nazioni che contano, e un elenco di province con un tetto', () => {
    const w = newGame(MAP, 'GBR', 'spesa');
    expect(relevantNations(w)).toEqual(expect.arrayContaining(['GBR', 'FRA', 'GER', 'RUS', 'ITA', 'TRA']));
    expect(nationsBlock(w).length).toBeLessThan(nationsBlock(w, Object.keys(w.state.nations)).length * 0.6);
    const idx = provinceIndex(w, 'Manda la flotta e il I Corpo verso Pretoria');
    expect(idx.split('\n').length).toBeLessThanOrEqual(MAX_PROVINCES);
    expect(idx.length).toBeLessThan(20000);
    expect(idx).toMatch(/ Pretoria \[/);
    const i = newGame(MAP, 'ITA', 'spesa');
    for (const u of i.state.units.filter((x) => x.nation === 'ITA')) expect(provinceIndex(i)).toContain(`${u.location} `);
  });

  it('la spesa si stima dai prezzi inseriti, la cache a parte', () => {
    const u = { calls: 2, promptTokens: 10000, cachedTokens: 4000, completionTokens: 1000 };
    expect(costOf(settings(), u)).toBeNull();
    expect(costOf(settings({ priceIn: 1, priceOut: 2 }), u)).toBeCloseTo(0.012, 9);
    expect(costOf(settings({ priceIn: 1, priceCached: 0.1, priceOut: 2 }), u)).toBeCloseTo(0.0084, 9);
    expect(usageText(settings({ priceIn: 1, priceOut: 2 }), u)).toMatch(/2 chiamate, 11.000 token, circa 0,012/);
  });

  it('oltre il tetto non parte nessuna chiamata', async () => {
    let calls = 0;
    setTransport(async () => { calls++; return { status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: '{"narrative":"ok"}' } }], usage: { prompt_tokens: 5, completion_tokens: 5 } }) }; });
    const w = newGame(MAP, 'ITA', 'spesa'), report = runTurn(w), before = usage.calls;
    await expect(narrate(settings(), w, report, report.events, undefined, 100)).rejects.toThrow(/tetto/);
    expect(calls).toBe(0);
    expect((await narrate(settings(), w, report, report.events)).narrative).toBe('ok');
    expect(usage.calls).toBe(before + 1);
  });
});
