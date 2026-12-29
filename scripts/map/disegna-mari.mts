// Disegna i confini dei mari con un nome (seas1881.ts) → public/data/mari1881.json. Da rilanciare quando cambiano i mari, le
// zone di mare o le coste: npx tsx scripts/map/disegna-mari.mts
//
// Su una griglia di 20 km ogni cella d'acqua prende il mare della zona più vicina *per acqua*; poi i mari si allargano sotto le
// terre, che li coprono nel disegno, così lungo le coste non restano fessure. I confini fra due mari si tracciano una volta
// sola (come gli archi delle province), si semplificano e si ammorbidiscono.
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeArcs, laea, provinceRings, SEAM_X, WRAP_KM } from '../../src/engine/map';
import { seaIndex, SEAS } from '../../src/engine/seas';
import { newGame } from '../../src/engine/setup';
import type { MapData } from '../../src/engine/types';

const data = JSON.parse(readFileSync('public/data/europe1881.json', 'utf8')) as MapData;
const w = newGame(data, 'ITA');
const ix = seaIndex(w)!;
const arcs = decodeArcs(data);
const NX = 2000, C = WRAP_KM / NX;
let y0 = Infinity, y1 = -Infinity;
for (const a of arcs) for (let i = 1; i < a.length; i += 2) { y0 = Math.min(y0, a[i]); y1 = Math.max(y1, a[i]); }
const pad = (y1 - y0) * 0.03 + C;
y0 -= pad; y1 += pad;
const NY = Math.ceil((y1 - y0) / C);

// terre: riempimento per righe
const land = new Uint8Array(NX * NY);
for (const p of w.map.provinces) {
  const rows = new Map<number, number[]>();
  for (const r of provinceRings(p, arcs)) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const [xa, ya, xb, yb] = [r[j], r[j + 1], r[i], r[i + 1]];
    const lo = Math.ceil((Math.min(ya, yb) - y0) / C - 0.5), hi = Math.floor((Math.max(ya, yb) - y0) / C - 0.5);
    for (let k = lo; k <= hi; k++) { const y = y0 + (k + 0.5) * C; if ((ya > y) !== (yb > y)) { let l = rows.get(k); if (!l) rows.set(k, (l = [])); l.push(xa + ((xb - xa) * (y - ya)) / (yb - ya)); } }
  }
  for (const [k, xs] of rows) { xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) for (let c = Math.ceil((xs[i] - SEAM_X) / C - 0.5); c <= (xs[i + 1] - SEAM_X) / C - 0.5; c++) if (c >= 0 && c < NX && k >= 0 && k < NY) land[k * NX + c] = 1; }
}

// mare di ogni cella: onda dalle zone, prima per acqua e poi sotto le terre
const NONE = -9;
const own = new Int16Array(NX * NY).fill(NONE), dist = new Float64Array(NX * NY).fill(Infinity);
const heap: [number, number][] = [];
const push = (d: number, c: number) => { heap.push([d, c]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
const spread = (all: boolean) => { while (heap.length) { const [d, c] = pop(); if (d > dist[c]) continue; const x = c % NX, y = (c / NX) | 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const ny = y + dy; if ((!dx && !dy) || ny < 0 || ny >= NY) continue; const n = ny * NX + ((x + dx + NX) % NX); if (!all && land[n]) continue; const e = d + (dx && dy ? 1.414 : 1); if (e < dist[n]) { dist[n] = e; own[n] = own[c]; push(e, n); } } } };
data.sea!.zones.forEach((z, i) => { const [x, y] = laea(z[0], z[1]); const c = Math.max(0, Math.min(NY - 1, Math.floor((-y - y0) / C))) * NX + Math.max(0, Math.min(NX - 1, Math.floor((x - SEAM_X) / C))); dist[c] = 0; own[c] = ix.ofZone[i]; push(0, c); });
spread(false);
const wet = own.slice();
for (let c = 0; c < own.length; c++) if (own[c] !== NONE) push(dist[c], c);
spread(true);

// posto del nome: la cella d'acqua più lontana da terre e altri mari, con un po' di preferenza per chi sta al centro
const edge = new Int32Array(NX * NY).fill(-1);
let front: number[] = [];
for (let c = 0; c < own.length; c++) { const x = c % NX, y = (c / NX) | 0; const nb = [y * NX + ((x + 1) % NX), y * NX + ((x + NX - 1) % NX), Math.max(0, y - 1) * NX + x, Math.min(NY - 1, y + 1) * NX + x]; if (land[c] || wet[c] === NONE || nb.some((n) => land[n] || own[n] !== own[c])) { edge[c] = 0; front.push(c); } }
for (let d = 1; front.length; d++) { const next: number[] = []; for (const c of front) { const x = c % NX, y = (c / NX) | 0; for (const n of [y * NX + ((x + 1) % NX), y * NX + ((x + NX - 1) % NX), Math.max(0, y - 1) * NX + x, Math.min(NY - 1, y + 1) * NX + x]) if (edge[n] < 0) { edge[n] = d; next.push(n); } } front = next; }
const label = SEAS.map((s, i) => { const [lx, ly0] = laea(...s.at), ly = -ly0; let best = -Infinity, at = [lx, ly, 0]; for (let c = 0; c < own.length; c++) if (own[c] === i && !land[c]) { const x = SEAM_X + ((c % NX) + 0.5) * C, y = y0 + (((c / NX) | 0) + 0.5) * C; const v = edge[c] * C - Math.hypot(x - lx, y - ly) * 0.15; if (v > best) { best = v; at = [x, y, edge[c] * C]; } } return at.map(Math.round); });

// confini: spigoli della griglia fra celle di mari diversi, uniti in catene fra un nodo e l'altro
const at = (x: number, y: number) => (x < 0 || y < 0 || x >= NX || y >= NY ? -2 : own[y * NX + x]);
const V = NX + 1, edges = new Map<number, [number, number, number][]>(); // vertice → [altro, sinistra, destra]
const add = (a: number, b: number, l: number, r: number) => { (edges.get(a) ?? edges.set(a, []).get(a)!).push([b, l, r]); (edges.get(b) ?? edges.set(b, []).get(b)!).push([a, r, l]); };
for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) {
  const v = y * V + x;
  if (x < NX && at(x, y - 1) !== at(x, y)) add(v, v + 1, at(x, y - 1), at(x, y)); // verso est: a sinistra (nord) la riga sopra
  if (y < NY && at(x - 1, y) !== at(x, y)) add(v, v + V, at(x, y), at(x - 1, y)); // verso sud: a sinistra l'est
}
const node = (v: number) => { const e = edges.get(v)!; if (e.length !== 2) return true; const p = (q: [number, number, number]) => [q[1], q[2]].sort((a, b) => a - b).join(); return p(e[0]) !== p(e[1]); };
const used = new Set<string>(), key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
interface Chain { l: number; r: number; v: number[] }
const chains: Chain[] = [];
const walk = (a: number, first: [number, number, number]) => { const ch: Chain = { l: first[1], r: first[2], v: [a, first[0]] }; used.add(key(a, first[0])); let prev = a, cur = first[0]; while (!node(cur) && cur !== a) { const n = edges.get(cur)!.find((e) => e[0] !== prev)!; used.add(key(cur, n[0])); ch.v.push(n[0]); prev = cur; cur = n[0]; } chains.push(ch); };
for (const v of edges.keys()) if (node(v)) for (const e of edges.get(v)!) if (!used.has(key(v, e[0]))) walk(v, e);
for (const v of edges.keys()) for (const e of edges.get(v)!) if (!used.has(key(v, e[0]))) walk(v, e);

type P = [number, number];
const pt = (v: number): P => [SEAM_X + (v % V) * C, y0 + Math.floor(v / V) * C];
function simplify(p: P[], tol: number): P[] {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let m = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = L > 1 ? Math.abs((b[0] - a[0]) * (p[i][1] - a[1]) - (b[1] - a[1]) * (p[i][0] - a[0])) / L : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > m) { m = d; k = i; } }
  return m <= tol ? [a, b] : [...simplify(p.slice(0, k + 1), tol).slice(0, -1), ...simplify(p.slice(k), tol)];
}
const chaikin = (p: P[]): P[] => { if (p.length < 3) return p; const o: P[] = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]]; if (i) o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]); if (i < p.length - 2) o.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(p[p.length - 1]); return o; };
const lines = chains.map((c) => { let p = simplify(c.v.map(pt), 28); if (c.l !== -2 && c.r !== -2) p = chaikin(chaikin(p)); const out: number[] = []; let px = 0, py = 0; for (const [x, y] of p) { const X = Math.round(x), Y = Math.round(y); out.push(X - px, Y - py); px = X; py = Y; } return out; });
// tratto d'acqua o solo sotto le terre? (questi servono al riempimento, non si disegnano)
const seen = chains.map((c) => c.l >= -1 && c.r >= -1 && c.v.some((v) => { const x = v % V, y = Math.floor(v / V); return [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]].some(([a, b]) => a >= 0 && b >= 0 && a < NX && b < NY && !land[b * NX + a]); }));

// anelli di ogni mare: gli archi col mare a sinistra, attaccati testa a coda (~i = arco i percorso al contrario)
const rings = SEAS.map((_, s) => {
  const from = new Map<number, number[]>(), end = (a: number) => (a >= 0 ? chains[a].v[chains[a].v.length - 1] : chains[~a].v[0]);
  chains.forEach((c, i) => { for (const a of [c.l === s ? i : null, c.r === s ? ~i : null]) if (a !== null) { const st = a >= 0 ? c.v[0] : c.v[c.v.length - 1]; (from.get(st) ?? from.set(st, []).get(st)!).push(a); } });
  const out: number[][] = [];
  for (const [st, l] of from) while (l.length) { const ring = [l.pop()!]; let cur = end(ring[0]); while (cur !== st) { const n = from.get(cur)?.pop(); if (n === undefined) throw new Error(`anello aperto: ${SEAS[s].name}`); ring.push(n); cur = end(n); } out.push(ring); }
  return out;
});
writeFileSync('public/data/mari1881.json', JSON.stringify({ nota: 'generato da scripts/map/disegna-mari.mts: non modificare a mano', ids: SEAS.map((s) => s.id), arcs: lines, seen: seen.map(Number), rings, label }));
console.log(`${chains.length} archi (${seen.filter(Boolean).length} visibili), ${rings.map((r) => r.length).reduce((a, b) => a + b)} anelli, ${Math.round(readFileSync('public/data/mari1881.json').length / 1024)} KB`);
console.log(SEAS.map((s, i) => `${s.id} ${label[i][2]}`).join(', '));
