// Guerre forzate fra due nazioni non giocanti: come si riempiono le unità, quanto costa, come finisce.
// Uso: npx tsx scripts/sim/mobilitazione.mts GER-FRA ITA-AUH
import fs from 'node:fs';
import { newGame } from '../../src/engine/setup';
import { runTurn } from '../../src/engine/turn';
import { declareWar } from '../../src/engine/diplomacy';
import { warsOf } from '../../src/engine/world';

const M = JSON.parse(fs.readFileSync(new URL('../../public/data/europe1881.json', import.meta.url), 'utf8'));
const k = (n: number) => `${Math.round(n / 1000)}k`;
for (const pair of process.argv.slice(2)) {
  const [a, b] = pair.split('-');
  const w = newGame(M, 'SMR', 'mobilitazione'), s = w.state;
  for (let i = 0; i < 4; i++) runTurn(w);
  const row = (t: string) => {
    const u = s.units.filter((x) => x.nation === t), n = s.nations[t];
    return `${t} ${k(u.reduce((x, y) => x + y.strength, 0))} su ${k(u.reduce((x, y) => x + y.maxStrength, 0))}, riserva ${k(n.trained ?? 0)}, leva ${k(n.manpower)}, ${n.policies.mobilization}, viveri ${(u.reduce((x, y) => x + y.supply, 0) / Math.max(1, u.length)).toFixed(2)}, saldo ${n.lastBudget?.net}, stanchezza ${Math.round(n.warExhaustion)}`;
  };
  console.log(`## ${pair}\nprima: ${row(a)} | ${row(b)}`);
  declareWar(w, a, b, 'prova');
  for (let i = 1; i <= 80; i++) {
    runTurn(w);
    const war = warsOf(s, a).find((x) => x.defenders.includes(b));
    if ([1, 2, 3, 4, 8, 16, 30, 50, 80].includes(i)) console.log(`settimana ${i}: ${row(a)} | ${row(b)} ${JSON.stringify(war?.casualties ?? {})}`);
    if (war) continue;
    for (let j = 0; j < 8; j++) runTurn(w);
    console.log(`pace alla settimana ${i}, otto settimane dopo: ${row(a)} | ${row(b)}`);
    break;
  }
}
