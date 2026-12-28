// Quanto si costruisce in 19 anni (1881-1899), solo nazioni non giocanti: cantieri aperti, spesa in quota delle entrate,
// livelli aggiunti per tipo e cantieri occupati (costi e tempi delle opere, fase C). Circa 3 minuti.
// Uso: npx tsx scripts/sim/opere.mts [seme=regnum] [sigle]
import fs from 'node:fs';
import { newGame } from '../../src/engine/setup';
import { runTurn } from '../../src/engine/turn';
import { BUILDINGS, buildings, projects, slots, type BuildingId } from '../../src/engine/construction';

const seed = process.argv[2] ?? 'regnum';
const tags = (process.argv[3] ?? 'GBR,FRA,GER,RUS,AUH,ITA,TUR,SPA,BEL,SWE,USA,JAP').split(',');
const M = JSON.parse(fs.readFileSync(new URL('../../public/data/europe1881.json', import.meta.url), 'utf8'));
const w = newGame(M, 'SMR', seed);
const kinds = Object.keys(BUILDINGS) as BuildingId[];
const levels = () => Object.fromEntries(kinds.map((k) => [k, buildings(w).reduce((a, l) => a + (l[k] ?? 0), 0)])) as Record<BuildingId, number>;
const start = levels();
const seen = new Set<string>();
const stat: Record<string, { n: number; cost: number; income: number; busy: number; slot: number }> = {};
for (const t of tags) stat[t] = { n: 0, cost: 0, income: 0, busy: 0, slot: 0 };
let weeks = 0;
while (w.state.day < 6939) {
  runTurn(w);
  weeks++;
  for (const p of projects(w)) if (!seen.has(p.id)) { seen.add(p.id); const s = stat[p.nation]; if (s) { s.n++; s.cost += p.cost; } }
  for (const t of tags) {
    const s = stat[t];
    s.income += w.state.nations[t]?.lastBudget?.income ?? 0;
    s.busy += projects(w).filter((p) => p.nation === t).length;
    s.slot += slots(w, t);
  }
}
const end = levels();
console.log(`cantieri aperti nel mondo: ${seen.size}`);
console.log('livelli: ' + kinds.map((k) => `${k} ${start[k]}→${end[k]} (+${Math.round((end[k] / Math.max(1, start[k]) - 1) * 100)}%)`).join(', '));
for (const t of tags) {
  const s = stat[t];
  console.log(`${t.padEnd(4)} cantieri ${String(s.n).padStart(4)}  spesa ${String(Math.round(s.cost)).padStart(6)} M = ${((s.cost / Math.max(1, s.income)) * 100).toFixed(1).padStart(4)}% delle entrate  in media ${(s.busy / weeks).toFixed(1)} di ${(s.slot / weeks).toFixed(1)} cantieri`);
}
