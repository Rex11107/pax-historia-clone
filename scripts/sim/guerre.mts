// Tutte le guerre di una partita di sole nazioni non giocanti (1881-1899): durata, perdite, pace; e il rifornimento medio
// delle unità in campagna (corte 01). Circa 2 minuti a seme. Uso: npx tsx scripts/sim/guerre.mts [seme=regnum]
import fs from 'node:fs';
import { newGame } from '../../src/engine/setup';
import { runTurn } from '../../src/engine/turn';
import { formatDate } from '../../src/engine/world';
import type { War } from '../../src/engine/types';

const seed = process.argv[2] ?? 'regnum';
const M = JSON.parse(fs.readFileSync(new URL('../../public/data/europe1881.json', import.meta.url), 'utf8'));
const w = newGame(M, 'SMR', seed), s = w.state;
const open = new Map<string, { war: War; sum: number; n: number; low: number }>();
let peaceN = 0, peaceLow = 0, ms = 0, turns = 0;
while (s.day < 6939) {
  for (const x of s.wars) if (!open.has(x.id)) open.set(x.id, { war: x, sum: 0, n: 0, low: 0 });
  const t = performance.now();
  const ev = runTurn(w).events;
  ms += performance.now() - t; turns++;
  const abroad = new Set<string>();
  for (const o of open.values()) for (const u of s.units) {
    const side = o.war.attackers.includes(u.nation) ? o.war.defenders : o.war.defenders.includes(u.nation) ? o.war.attackers : null;
    if (side?.includes(s.owner[u.location])) { o.sum += u.supply; o.n++; if (u.supply < 0.25) o.low++; abroad.add(u.id); }
  }
  for (const u of s.units) if (!abroad.has(u.id)) { peaceN++; if (u.supply < 0.6) peaceLow++; }
  for (const [id, o] of open) if (!s.wars.some((x) => x.id === id)) {
    const end = ev.filter((e) => e.type === 'peace' && e.nations.includes(o.war.defenders[0])).map((e) => (/senza condizioni/.test(e.text) ? 'senza condizioni' : 'con condizioni'))[0] ?? '?';
    console.log(`${o.war.name}: ${formatDate(Math.max(0, o.war.startDay))} - ${formatDate(s.day)}; perdite ${Object.entries(o.war.casualties).map(([t2, c]) => `${t2} ${c}`).join(', ') || 'nessuna'}; in terra nemica rifornimento ${o.n ? (o.sum / o.n).toFixed(2) : '-'}, affamati ${o.n ? Math.round((o.low / o.n) * 100) : 0}%; ${end}`);
    open.delete(id);
  }
}
for (const o of open.values()) console.log(`${o.war.name}: ancora aperta`);
console.log(`fuori dalle terre nemiche, unità sotto 0,6 di rifornimento: ${((peaceLow / peaceN) * 100).toFixed(1)}%; ${(ms / turns).toFixed(0)} ms a turno`);
