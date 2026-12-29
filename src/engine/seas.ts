// I mari con un nome (seas1881.ts) sulle zone di mare della mappa: chi confina con chi, dove sono i porti, quanto si naviga.
import { SEAS, type SeaDef } from '../scenario/seas1881';
import { canalKey, distances, graph } from './sea';
import type { MapData, Tag } from './types';
import type { World } from './world';

export { SEAS };
export type { SeaDef };

const BY_ID = new Map(SEAS.map((x) => [x.id, x]));
export const seaDef = (id: string): SeaDef | undefined => BY_ID.get(id);
export const seaName = (id: string) => BY_ID.get(id)?.name ?? id;

/** «nel Mar Tirreno», «nella Manica», «nelle Acque di Gibilterra…» */
export function seaIn(id: string): string {
  const n = seaName(id), first = n.split(' ')[0];
  const art = first === 'Acque' ? 'nelle ' : first === 'Mari' ? 'nei ' : first === 'Costa' ? 'presso la ' : first === 'Manica' ? 'nella ' : /^[AEIOU]/.test(first) ? 'nell\'' : 'nel ';
  return art + (['Costa', 'Acque', 'Mari'].includes(first) ? n[0].toLowerCase() + n.slice(1) : n);
}

interface SeaIndex {
  /** zona della mappa → indice del mare in SEAS (−1 = lago o mare chiuso) */
  ofZone: Int16Array;
  /** indice del mare → zona del suo punto di riferimento */
  seed: number[];
  adj: Map<string, string[]>;
  /** provincia costiera → mari che la bagnano */
  coast: Map<number, string[]>;
}
const index = new WeakMap<MapData, SeaIndex>();

export function seaIndex(w: World): SeaIndex | null {
  const data = w.map.data;
  const hit = index.get(data);
  if (hit) return hit;
  const g = graph(w);
  if (!g) return null;
  const zones = data.sea!.zones, rad = Math.PI / 180;
  const cosTo = (a: number[], b: number[]) => Math.sin(a[1] * rad) * Math.sin(b[1] * rad) + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((a[0] - b[0]) * rad);
  const seed = SEAS.map((x) => { let best = 0, d = -2; zones.forEach((z, i) => { const c = cosTo(z, x.at); if (c > d) { d = c; best = i; } }); return best; });
  // a canali chiusi: Suez e Panama dividono due mari, non li uniscono
  const closed = '0'.repeat(data.sea!.canals.length);
  const ofZone = new Int16Array(g.n).fill(-1), near = new Float64Array(g.n).fill(Infinity);
  seed.forEach((z, i) => { const { dist } = distances(g, closed, `z${z}`, [z, 0]); for (let k = 0; k < g.n; k++) if (dist[k] < near[k]) { near[k] = dist[k]; ofZone[k] = i; } });
  const adjSet = new Map<string, Set<string>>(SEAS.map((x) => [x.id, new Set<string>()]));
  for (let a = 0; a < g.n; a++) for (const e of g.adj[a]) {
    if (e.canal >= 0 || ofZone[a] < 0 || ofZone[e.to] < 0 || ofZone[a] === ofZone[e.to]) continue;
    adjSet.get(SEAS[ofZone[a]].id)!.add(SEAS[ofZone[e.to]].id);
  }
  const adj = new Map([...adjSet].map(([k, v]) => [k, SEAS.filter((x) => v.has(x.id)).map((x) => x.id)]));
  const coast = new Map<number, string[]>();
  for (const [p, row] of g.coast) {
    const set = new Set<number>();
    for (let i = 0; i < row.length; i += 2) if (ofZone[row[i]] >= 0) set.add(ofZone[row[i]]);
    coast.set(p, [...set].sort((a, b) => a - b).map((i) => SEAS[i].id));
  }
  const res = { ofZone, seed, adj, coast };
  index.set(data, res);
  g.seaOf = ofZone;
  return res;
}

export const seaNeighbors = (w: World, id: string): string[] => seaIndex(w)?.adj.get(id) ?? [];
export const seasOf = (w: World, province: number): string[] => seaIndex(w)?.coast.get(province) ?? [];

/** Km da un mare all'altro per una nazione (i canali chiusi si evitano); Infinity se il mare non li unisce. */
export function seaToSea(w: World, nation: Tag, a: string, b: string): number {
  if (a === b) return 0;
  const g = graph(w), ix = seaIndex(w);
  if (!g || !ix) return Infinity;
  const ia = SEAS.findIndex((x) => x.id === a), ib = SEAS.findIndex((x) => x.id === b);
  if (ia < 0 || ib < 0) return Infinity;
  return distances(g, canalKey(w, g, nation), `z${ix.seed[ia]}`, [ix.seed[ia], 0]).dist[ix.seed[ib]];
}
