// Diario diplomatico di una partita senza giocatore: trattati, crisi, guerre fra Stati, anno per anno.
// Uso: npx tsx scripts/sim/diplomazia.mts <seme> <storica|plausibile|libera> [anno finale, 1914]
import fs from 'node:fs';
import { newGame } from '../../src/engine/setup';
import { runTurn } from '../../src/engine/turn';
import { formatDate, warsOf } from '../../src/engine/world';
import type { WorldMode } from '../../src/engine/chancery';

const [seed = 'regnum', mode = 'storica', end = '1914'] = process.argv.slice(2);
const w = newGame(JSON.parse(fs.readFileSync(new URL('../../public/data/europe1881.json', import.meta.url), 'utf8')), 'SMR', seed);
const s = w.state;
s.options = { worldMode: mode as WorldMode };
const last = Math.round((Date.UTC(Number(end), 0, 1) - Date.UTC(1881, 0, 1)) / 864e5);
const keep = new Set(['treaty_signed', 'treaty_expired', 'crisis', 'war_joined', 'offer']);
console.log(`## seme ${seed}, partita ${mode}`);
while (s.day < last) for (const e of runTurn(w).events) {
  if (keep.has(e.type) && !/commerciale|accesso/.test(e.text)) console.log(`${formatDate(e.day)} · ${e.text}`);
  if ((e.type === 'war_declared' || e.type === 'peace') && !/impresa coloniale/.test(e.text) && e.nations.filter((t) => w.profiles[t]?.major || w.map.provinces[s.nations[t]?.capital]?.lonlat[0] > -20).length) console.log(`${formatDate(e.day)} * ${e.text.slice(0, 230)}`);
}
console.log('stima', ['GER>AUH', 'ITA>AUH', 'AUH>RUS', 'FRA>GER', 'FRA>RUS', 'GBR>FRA', 'GBR>GER', 'RUS>TUR'].map((k) => `${k} ${s.nations[k.slice(0, 3)].opinion[k.slice(4)] ?? 0}`).join(', '), '· guerre', s.wars.length, warsOf(s, 'GBR').length);
