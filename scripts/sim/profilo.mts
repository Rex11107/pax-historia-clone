// Quanto costa un turno: tempo per fase settimanale e per i sette giorni. Uso: npx tsx scripts/sim/profilo.mts [settimane] [nazione]
import fs from 'node:fs';
import { newGame } from '../../src/engine/setup';
import { runTurn, WEEKLY_PHASES } from '../../src/engine/turn';

const [weeks = '104', player = 'ITA'] = process.argv.slice(2);
const w = newGame(JSON.parse(fs.readFileSync(new URL('../../public/data/europe1881.json', import.meta.url), 'utf8')), player, 'profilo');
const spent = new Map<string, number>();
for (const p of WEEKLY_PHASES as unknown as [string, (...a: unknown[]) => unknown][]) {
  const f = p[1];
  p[1] = (...a) => { const t = performance.now(); const r = f(...a); spent.set(p[0], (spent.get(p[0]) ?? 0) + performance.now() - t); return r; };
}
const n = Number(weeks), turns: number[] = [];
for (let i = 0; i < n; i++) { const t = performance.now(); runTurn(w); turns.push(performance.now() - t); }
const tot = turns.reduce((a, b) => a + b, 0), sorted = [...turns].sort((a, b) => a - b);
console.log(`${n} settimane: media ${(tot / n).toFixed(1)} ms, mediana ${sorted[n >> 1].toFixed(1)}, peggiore ${sorted[n - 1].toFixed(1)}; salvataggio ${(JSON.stringify(w.state).length / 1024).toFixed(0)} KB`);
const phases = [...spent].sort((a, b) => b[1] - a[1]);
console.log(`giorni (battaglie, ordini, rifornimenti): ${((tot - phases.reduce((a, [, v]) => a + v, 0)) / n).toFixed(2)} ms`);
for (const [k, v] of phases) console.log(`  ${k}: ${(v / n).toFixed(2)} ms`);
