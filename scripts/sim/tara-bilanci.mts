// Ricalcola i coefficienti di `TARATURA` (src/scenario/finance1881.ts) perché il modello dia, il 1° gennaio 1881, i bilanci di
// `FINANCE_1881`: entrate, spesa per l'esercito, avanzo. Si rilancia se cambiano popolazioni, risorse, opere o formule del bilancio.
// Uso: npx tsx scripts/sim/tara-bilanci.mts
import fs from 'node:fs';
import { newGame } from '../../src/engine/setup';
import { budget } from '../../src/engine/economy';
import { FINANCE_1881 } from '../../src/scenario/finance1881';

const w = newGame(JSON.parse(fs.readFileSync(new URL('../../public/data/europe1881.json', import.meta.url), 'utf8')), 'SMR');
const r = (v: number) => Math.round(v * 10000) / 10000;
const lines: string[] = [];
for (const [tag, f] of Object.entries(FINANCE_1881)) {
  const p = w.profiles[tag];
  // pochi passi bastano: ogni voce è quasi proporzionale al suo coefficiente
  p.fiscal ??= 0.5; p.armyCost ??= 1; p.civil ??= 0.4;
  for (let i = 0; i < 40; i++) {
    let b = budget(w, tag);
    p.fiscal *= f.income / 52 / b.income;
    b = budget(w, tag);
    p.armyCost *= f.army / 52 / Math.max(0.001, b.upkeep);
    b = budget(w, tag);
    // tributi e contratti restano fuori: l'avanzo si misura sul bilancio dello Stato
    const net = b.net - (b.tribute ?? 0) - (b.trade ?? 0);
    p.civil = Math.max(0.02, p.civil + (net / b.income - f.surplus));
  }
  lines.push(`  ${tag}: { fiscal: ${r(p.fiscal)}, armyCost: ${r(p.armyCost)}, civil: ${r(p.civil)} },`);
}
const file = new URL('../../src/scenario/finance1881.ts', import.meta.url);
const src = fs.readFileSync(file, 'utf8');
fs.writeFileSync(file, src.replace(/( {2}\/\/ <taratura>\n)[\s\S]*?( {2}\/\/ <\/taratura>)/, `$1${lines.join('\n')}\n$2`));
console.log(lines.join('\n'));
