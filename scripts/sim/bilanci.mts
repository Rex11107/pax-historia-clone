// Bilanci delle grandi potenze in 19 anni (1881-1899), solo nazioni non giocanti (corte 03, fase C): composizione del
// bilancio del 1881 in milioni l'anno, risparmio, casse in anni di entrate, debito, insolvenze, e la ricchezza netta del
// mondo contro le entrate del mondo. Uso: npx tsx scripts/sim/bilanci.mts [seme=regnum] [anni=19] [sigle]
import fs from 'node:fs';
import { newGame } from '../../src/engine/setup';
import { runTurn } from '../../src/engine/turn';
import { navalOf } from '../../src/engine/world';
import { budget } from '../../src/engine/economy';

const seed = process.argv[2] ?? 'regnum';
const years = Number(process.argv[3] ?? 19);
const tags = (process.argv[4] ?? 'GBR,FRA,GER,RUS,AUH,ITA,TUR,USA,SPA,JAP,CHI,EGY,GRE,BEL,NED,BRA').split(',');
const M = JSON.parse(fs.readFileSync(new URL('../../public/data/europe1881.json', import.meta.url), 'utf8'));
const w = newGame(M, 'SMR', seed);
const n0 = (v: number) => String(Math.round(v)).padStart(7);
const y = (v?: number) => n0((v ?? 0) * 52);
console.log('1881, milioni l\'anno\n     entrate esercito flotta   amm.  civili manut. interessi ferrovie  saldo   debito  risparmio');
for (const t of tags) {
  const b = budget(w, t) as ReturnType<typeof budget> & { fleet?: number };
  console.log(t, y(b.income), y(b.upkeep), y(b.fleet), y(b.administration), y(b.civil), y(b.maintenance), y(b.interest), y(b.infrastructure), y(b.net), n0(w.state.nations[t].debt), `${Math.round((b.net / b.income) * 100)}%`.padStart(6));
}
const world = () => {
  let inc = 0, cash = 0, debt = 0;
  for (const n of Object.values(w.state.nations)) if (n.alive) { inc += (n.lastBudget?.income ?? 0) * 52; cash += n.treasury; debt += n.debt; }
  return { inc, cash, debt };
};
const defaults: string[] = [];
const hist: Record<string, string[]> = {};
const avg: Record<string, { net: number; inc: number }> = {};
let first: ReturnType<typeof world> | null = null;
for (let yr = 1; yr <= years; yr++) {
  for (const t of tags) avg[t] = { net: 0, inc: 0 };
  while (w.state.day < Math.round(yr * 365.25)) {
    for (const e of runTurn(w).events) if (e.type === ('default' as string)) defaults.push(`${1880 + yr} ${e.nations?.join(',')}`);
    for (const t of tags) { const b = w.state.nations[t]?.lastBudget; if (b) { avg[t].net += b.net; avg[t].inc += b.income; } }
  }
  first ??= world();
  if ([1, 5, 10, 15, years].includes(yr)) for (const t of tags) {
    const n = w.state.nations[t], b = n?.lastBudget;
    (hist[t] ??= []).push(!n?.alive || !b ? '—'.padStart(30) : `${n0(b.income * 52)}${`${Math.round((avg[t].net / avg[t].inc) * 100)}%`.padStart(5)}${(n.treasury / (b.income * 52)).toFixed(1).padStart(6)}${n0(n.debt)}  |`);
  }
}
console.log(`\nfine anno ${[1, 5, 10, 15, years].map((v) => 1880 + v).join(', ')}: entrate, risparmio medio dell'anno, casse in anni di entrate, debito`);
for (const t of tags) console.log(t, hist[t].join(''));
for (const t of tags) if (w.state.nations[t]?.alive) console.log(t, `flotta ${w.profiles[t].naval} → ${Math.round(navalOf(w, t))}  esercito ${Math.round(w.profiles[t].armyPeace / 1000)} → ${Math.round(w.state.units.reduce((a, u) => a + (u.nation === t ? u.strength : 0), 0) / 1000)} mila  imposte ${w.state.nations[t].policies.tax}`);
const last = world();
console.log(`\nmondo: entrate ${n0(first!.inc)} → ${n0(last.inc)}; casse ${n0(first!.cash)} → ${n0(last.cash)}; debito ${n0(first!.debt)} → ${n0(last.debt)}`);
const over = Object.values(w.state.nations).filter((n) => n.alive && n.lastBudget && n.treasury > 104 * n.lastBudget.income).map((n) => n.tag);
console.log(`oltre due anni di entrate in cassa: ${over.length} (${over.slice(0, 30).join(' ')})\ninsolvenze: ${defaults.length} ${defaults.join('; ')}`);
