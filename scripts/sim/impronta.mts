// Impronta dello stato, per ottimizzare senza cambiare il risultato: si lancia prima e dopo, e le righe devono coincidere.
// Uso: npx tsx scripts/sim/impronta.mts [settimane=208] [semi=regnum,a]   (la seconda partita ha una guerra fra grandi potenze)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { newGame } from '../../src/engine/setup';
import { runTurn } from '../../src/engine/turn';
import { declareWar } from '../../src/engine/diplomacy';

const [weeks = '208', seeds = 'regnum,a'] = process.argv.slice(2);
const M = JSON.parse(fs.readFileSync(new URL('../../public/data/europe1881.json', import.meta.url), 'utf8'));
for (const [k, seed] of seeds.split(',').entries()) {
  const w = newGame(M, 'ITA', seed);
  const out: string[] = [];
  for (let i = 1; i <= Number(weeks); i++) {
    if (k % 2 && i === 5) declareWar(w, 'GER', 'FRA', 'prova');
    if (k % 2 && i === 9) declareWar(w, 'RUS', 'GBR', 'prova');
    runTurn(w);
    if (i % 26 === 0) out.push(createHash('md5').update(JSON.stringify(w.state)).digest('hex').slice(0, 8));
  }
  console.log(seed, out.join(' '));
}
