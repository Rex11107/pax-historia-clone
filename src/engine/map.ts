import type { MapData, ProvinceData, Terrain } from './types';
import { assignResources, type ResourceId } from './resources';

export interface Edge {
  to: number;
  km: number;
  strait: boolean;
  /** pista carovaniera attraverso il deserto (lenta) */
  route?: string;
}

export const TERRAIN_SPEED: Record<Terrain, number> = { plain: 1, hills: 0.8, forest: 0.75, marsh: 0.6, desert: 0.7, mountain: 0.5 };
export const TERRAIN_DEFENSE: Record<Terrain, number> = { plain: 1, hills: 1.3, forest: 1.2, marsh: 1.3, desert: 1.1, mountain: 1.6 };
export const TERRAIN_NAME: Record<Terrain, string> = { plain: 'pianura', hills: 'colline', forest: 'foreste', marsh: 'paludi', desert: 'deserto', mountain: 'montagna' };

/** Grafo delle province: adiacenze terrestri + stretti. */
export class GameMap {
  readonly provinces: ProvinceData[];
  readonly adj: Edge[][];
  readonly data: MapData;
  private riverEdges = new Map<string, string>();

  constructor(data: MapData) {
    this.data = data;
    this.provinces = data.provinces;
    this.adj = this.provinces.map(() => []);
    const dist = (a: number, b: number) => geoKm(this.provinces[a].lonlat, this.provinces[b].lonlat);
    for (const p of this.provinces) for (const q of p.n) if (q !== p.id) this.adj[p.id].push({ to: q, km: dist(p.id, q), strait: false });
    for (const [a, b, name] of data.rivers ?? []) { this.riverEdges.set(`${a},${b}`, name); this.riverEdges.set(`${b},${a}`, name); }
    for (const [a, b] of data.straits) {
      if (!this.adj[a].some((e) => e.to === b)) this.adj[a].push({ to: b, km: dist(a, b), strait: true });
      if (!this.adj[b].some((e) => e.to === a)) this.adj[b].push({ to: a, km: dist(a, b), strait: true });
    }
    for (const r of data.routes ?? []) {
      if (!this.adj[r.a].some((e) => e.to === r.b)) this.adj[r.a].push({ to: r.b, km: r.km, strait: false, route: r.name });
      if (!this.adj[r.b].some((e) => e.to === r.a)) this.adj[r.b].push({ to: r.a, km: r.km, strait: false, route: r.name });
    }
  }

  /** Risorse di ogni provincia (calcolate una volta, dalla geografia e dai giacimenti noti). */
  private resCache: ResourceId[][] | null = null;
  get resources(): ResourceId[][] { return (this.resCache ??= assignResources(this)); }

  /** Le truppe possono entrare nella provincia? (il deserto no) */
  passable(p: number): boolean { return !this.provinces[p].impassable; }

  get size() { return this.provinces.length; }

  /** nome del fiume che separa due province adiacenti, se c'è */
  river(a: number, b: number): string | undefined { return this.riverEdges.get(`${a},${b}`); }

  riversOf(a: number): { to: number; name: string }[] {
    return this.adj[a].filter((e) => !e.strait && this.river(a, e.to)).map((e) => ({ to: e.to, name: this.river(a, e.to)! }));
  }

  edge(a: number, b: number): Edge | undefined { return this.adj[a].find((e) => e.to === b); }

  isAdjacent(a: number, b: number) { return !!this.edge(a, b); }

  /** Provincia che contiene il punto lon/lat (stessa proiezione della mappa), se c'è. */
  locate(lon: number, lat: number, owner?: string): number | null {
    const [px, py] = laea(lon, lat);
    const y = -py;
    const arcs = (this.decoded ??= decodeArcs(this.data));
    if (!this.boxes) {
      this.boxes = this.provinces.map((p) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const r of provinceRings(p, arcs)) for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
        return [x0, y0, x1, y1];
      });
    }
    for (const p of this.provinces) {
      if (owner && p.owner !== owner) continue;
      const b = this.boxes[p.id];
      if (px < b[0] || px > b[2] || y < b[1] || y > b[3]) continue;
      let inside = false;
      for (const ring of provinceRings(p, arcs)) {
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
          const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1];
          if ((yi > y) !== (yj > y) && px < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        }
      }
      if (inside) return p.id;
    }
    return null;
  }
  private decoded: Float32Array[] | null = null;
  private boxes: number[][] | null = null;

  /** Provincia il cui centro è più vicino a lon/lat (con preferenza per un proprietario). */
  nearest(lon: number, lat: number, owner?: string): number {
    let best = -1, bd = Infinity;
    for (const p of this.provinces) {
      if (owner && p.owner !== owner) continue;
      const d = (p.lonlat[0] - lon) ** 2 * Math.cos((lat * Math.PI) / 180) ** 2 + (p.lonlat[1] - lat) ** 2;
      if (d < bd) { bd = d; best = p.id; }
    }
    return best;
  }

  /**
   * Dijkstra generico. `cost(from, edge)` restituisce il costo dell'arco o Infinity se vietato.
   * Restituisce il percorso (escluso l'inizio) o null.
   */
  shortestPath(start: number, goal: number, cost: (from: number, e: Edge) => number): { path: number[]; cost: number } | null {
    if (start === goal) return { path: [], cost: 0 };
    const n = this.size;
    const d = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const heap = new MinHeap();
    d[start] = 0;
    heap.push(0, start);
    while (heap.size) {
      const [du, u] = heap.pop();
      if (du > d[u]) continue;
      if (u === goal) break;
      for (const e of this.adj[u]) {
        const c = cost(u, e);
        if (!isFinite(c)) continue;
        const nd = du + c;
        if (nd < d[e.to]) { d[e.to] = nd; prev[e.to] = u; heap.push(nd, e.to); }
      }
    }
    if (!isFinite(d[goal])) return null;
    const path: number[] = [];
    for (let v = goal; v !== start; v = prev[v]) path.push(v);
    return { path: path.reverse(), cost: d[goal] };
  }

  /** Dijkstra da una sorgente verso tutte le province (costi in giorni). */
  distancesFrom(start: number, cost: (from: number, e: Edge) => number, limit = Infinity): Float64Array {
    const d = new Float64Array(this.size).fill(Infinity);
    const heap = new MinHeap();
    d[start] = 0;
    heap.push(0, start);
    while (heap.size) {
      const [du, u] = heap.pop();
      if (du > d[u] || du > limit) continue;
      for (const e of this.adj[u]) {
        const c = cost(u, e);
        if (!isFinite(c)) continue;
        const nd = du + c;
        if (nd < d[e.to]) { d[e.to] = nd; heap.push(nd, e.to); }
      }
    }
    return d;
  }

  /** Dijkstra da più sorgenti, ognuna col suo costo di partenza; oltre `limit` resta Infinity. */
  spread(sources: [number, number][], cost: (from: number, e: Edge) => number, limit: number): Float64Array {
    const d = new Float64Array(this.size).fill(Infinity);
    const heap = new MinHeap();
    for (const [p, c] of sources) if (c <= limit && c < d[p]) { d[p] = c; heap.push(c, p); }
    while (heap.size) {
      const [du, u] = heap.pop();
      if (du > d[u]) continue;
      for (const e of this.adj[u]) {
        const nd = du + cost(u, e);
        if (nd <= limit && nd < d[e.to]) { d[e.to] = nd; heap.push(nd, e.to); }
      }
    }
    return d;
  }

  /** Distanza in salti (BFS) da un insieme di sorgenti, limitata a `passable`. */
  hops(sources: number[], passable: (p: number) => boolean, maxHops = 30): Int16Array {
    const out = new Int16Array(this.size).fill(-1);
    const q: number[] = [];
    for (const s of sources) { out[s] = 0; q.push(s); }
    for (let i = 0; i < q.length; i++) {
      const u = q[i];
      if (out[u] >= maxHops) continue;
      for (const e of this.adj[u]) {
        if (out[e.to] >= 0 || !passable(e.to)) continue;
        out[e.to] = out[u] + 1;
        q.push(e.to);
      }
    }
    return out;
  }
}

class MinHeap {
  private k: number[] = [];
  private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    const k = this.k, v = this.v;
    k.push(key); v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const k = this.k, v = this.v;
    const top: [number, number] = [k[0], v[0]];
    const lk = k.pop()!, lv = v.pop()!;
    if (k.length) {
      k[0] = lk; v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

/** Decodifica gli archi delta-codificati in coordinate km (y verso il basso per il disegno). */
/** Proiezione cilindrica di Miller, km all'equatore: la stessa di scripts/map. */
export function laea(lon0: number, lat: number): [number, number] {
  // cucitura allo stretto di Bering (168° O): ciò che sta a ovest passa dopo il 180°
  const lon = lon0 < -168 ? lon0 + 360 : lon0;
  const R = 6371, p = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [(R * lon * Math.PI) / 180, R * 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * p))];
}

/** Larghezza del mondo in km sulla mappa (un giro intero all'equatore): la mappa si ripete con questo passo,
 *  così il Pacifico è continuo come in HOI4 (gli Stati Uniti guardano il Giappone, non l'Europa). */
export const WRAP_KM = 2 * Math.PI * 6371;
/** x della cucitura dello stretto di Bering (168° O): le terre stanno fra SEAM_X e SEAM_X + WRAP_KM. */
export const SEAM_X = (6371 * -168 * Math.PI) / 180;
/** La copia di x più vicina a `ref` (per disegnare e interpolare attraverso la cucitura). */
export function nearX(x: number, ref: number): number {
  return x + WRAP_KM * Math.round((ref - x) / WRAP_KM);
}

/** Distanza vera (km, sulla sfera) fra due punti lon/lat: la proiezione della mappa ingrandisce le alte latitudini. */
export function geoKm(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function decodeArcs(data: MapData): Float32Array[] {
  return data.arcs.map((flat) => {
    const out = new Float32Array(flat.length);
    let x = 0, y = 0;
    for (let i = 0; i < flat.length; i += 2) {
      x += flat[i]; y += flat[i + 1];
      out[i] = x / 10; out[i + 1] = -y / 10;
    }
    return out;
  });
}

/** Anelli di una provincia come liste di punti [x0,y0,x1,y1,...]. */
export function provinceRings(p: ProvinceData, arcs: Float32Array[]): number[][] {
  if (!p.arcs.length) return [];
  const polys = (typeof (p.arcs as number[][])[0][0] === 'number' ? [p.arcs] : p.arcs) as number[][][];
  const rings: number[][] = [];
  for (const poly of polys) {
    for (const ring of poly) {
      const pts: number[] = [];
      for (const a of ring) {
        const arc = arcs[a < 0 ? ~a : a];
        const n = arc.length / 2;
        for (let i = 0; i < n; i++) {
          const j = a < 0 ? n - 1 - i : i;
          if (pts.length && i === 0) continue;
          pts.push(arc[2 * j], arc[2 * j + 1]);
        }
      }
      rings.push(pts);
    }
  }
  return rings;
}
