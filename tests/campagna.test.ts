import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/setup';
import { runTurn } from '../src/engine/turn';
import { declareWar } from '../src/engine/diplomacy';
import { setSubject, subjectOf } from '../src/engine/vassals';
import { supplyMap } from '../src/engine/supply';
import { campaignEnd, campaignUnits, openCampaign, CAMPAIGN_DAYS } from '../src/engine/campaign';
import * as C from '../src/engine/colonial';
import { MAP, find } from './helpers';

/** Il Sudan dopo la caduta di Khartum, con l'Egitto vassallo di Londra, nel 1896. */
function sudan() {
  const w = newGame(MAP, 'SMR', 'camp');
  const names = ['El Obeid', 'Khartum', 'Berber', 'Dongola', 'Cassala', 'Sennar', 'Taka', 'Uad Medani'];
  C.spawnNation(w, 'MAH', w.map.provinces.filter((p) => w.state.owner[p.id] === 'EGY' && names.some((n) => p.name === n || p.name.startsWith(`${n} (`))).map((p) => p.id), []);
  setSubject(w, 'EGY', 'GBR', 'vassallo', 40);
  w.state.day = 15 * 365;
  C.colonial(w).done['gbr-egitto'] = 600;
  return w;
}
const war = (w: ReturnType<typeof newGame>) => w.state.wars.find((x) => x.defenders[0] === 'MAH')!;
const open = (w: ReturnType<typeof newGame>) => { expect(declareWar(w, 'GBR', 'MAH', 'prova')).toBeNull(); openCampaign(w, 'GBR', C.BY_ID.get('gbr-sudan')!, 'MAH'); };

describe('campagne coloniali (corte 00, passo 4)', () => {
  it('niente campagne contro Stati europei; Tunisi, Marocco ed Egitto sono coloniali', () => {
    const w = newGame(MAP);
    for (const t of ['POR', 'BEL', 'SPA', 'GRE']) expect(C.isEuropean(w, t), t).toBe(true);
    for (const t of ['TUN', 'MOR', 'EGY', 'ARO']) expect(C.isEuropean(w, t), t).toBe(false);
  });

  it('un fronte solo: segue il signore chi confina col teatro, e i suoi porti riforniscono il corpo', () => {
    const w = sudan();
    const suakin = find(w, 'Suakin (sud)');
    open(w);
    expect(war(w).attackers).toContain('EGY');
    expect(war(w).attackers).not.toContain('HYD');
    expect(supplyMap(w, 'GBR')[suakin]).toBeGreaterThan(0.8);
  });

  it('il corpo di spedizione riconquista il Sudan, il resto dell\'esercito non parte', () => {
    const w = sudan();
    open(w);
    let used = 0;
    for (let i = 0; i < 130 && w.state.nations.MAH.alive; i++) {
      runTurn(w);
      const x = war(w);
      if (x) { used = Math.max(used, campaignUnits(w, 'GBR')!.size); }
    }
    expect(used).toBeGreaterThan(0);
    expect(used).toBeLessThan(w.state.units.filter((u) => u.nation === 'GBR').length);
    expect(w.state.nations.MAH.alive).toBe(false);
    expect(w.state.owner[find(w, 'Khartum')]).toBe('GBR');
    expect(subjectOf(w, 'EGY')?.overlord).toBe('GBR');
  }, 60000);

  it('la pace segue ciò che si è occupato: nulla, un trattato limitato, tutto l\'obiettivo', () => {
    const w = sudan(), s = w.state;
    open(w);
    const x = war(w);
    x.campaign!.until = s.day + CAMPAIGN_DAYS;
    expect(campaignEnd(w, x)).toBeNull();
    s.day += CAMPAIGN_DAYS;
    expect(campaignEnd(w, x)).toEqual({ result: 'ritiro', demands: [] });
    s.controller[find(w, 'Dongola')] = 'GBR';
    expect(campaignEnd(w, x)).toEqual({ result: 'trattato', demands: [{ type: 'cede', from: 'MAH', to: 'GBR', provinces: [find(w, 'Dongola')] }] });
    for (let p = 0; p < s.owner.length; p++) if (s.owner[p] === 'MAH') s.controller[p] = 'GBR';
    expect(campaignEnd(w, x)).toEqual({ result: 'vittoria', demands: [{ type: 'annex', from: 'MAH', to: 'GBR' }] });
  });
});
