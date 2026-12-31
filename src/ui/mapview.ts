// Mappa su canvas: province come Path2D, confini disegnati per arco (spessi dove cambia il
// proprietario), occupazioni tratteggiate, unità come pedine. Disegno solo quando serve.

import { decodeArcs, nearX, provinceRings, SEAM_X, WRAP_KM } from '../engine/map';
import { unitPosition } from '../engine/orders';
import { RESOURCES } from '../engine/resources';
import { BUILDINGS, buildings, type BuildingId } from '../engine/construction';
import { composition, ETHNICITIES } from '../engine/ethnic';
import type { MapData, Unit } from '../engine/types';
import type { World } from '../engine/world';
import { placeName } from '../scenario/nomiProvince';
import { navyOf, seaPowers } from '../engine/navy';
import { seaName, SEAS } from '../engine/seas';
import type { Tag } from '../engine/types';
import type { DiploPaint } from './diplo-map';
import { boxOf, Strokes, type Box } from './strokes';

export const INK = '#1f2a33';
const SEA = '#c4d3d4';
const SEA_DEEP = '#b5c7c9';
const FRAME = '#26303b'; // fuori dalla mappa
// livelli semplificati della vista da lontano: [scala sotto cui si usano, km fra due punti tenuti negli archi].
// Il secondo serve alla vista del mondo intero (1 pixel ≈ 100 km), dove anche 6 km sono decine di punti per pixel
// e la sola costa costava 200 ms per fotogramma sul telefono.
const LODS: [number, number][] = [[0.4, 2], [0.1, 6], [0.03, 25]];
// Il fondo (terre, confini, fiumi) si dipinge una volta su una tela più grande dello schermo di questo fattore; mentre si
// trascina o si pizzica si sposta la tela già dipinta, e si ridipinge nitida quando le dita si fermano (SETTLE ms).
const MARGIN = 1.4;
const SETTLE = 130;
const FRAME_LINE = '#8c7b56';
const BRASS = '#b08d3c';
const WAX = '#8e2430';
const SAND = '#ead9ad';      // deserto di nessuno
const NOMANS = '#d5d0c3';    // oasi e terre di nessuno transitabili (grigio chiaro, distinto dall'Egitto)

/** Nomi dei grandi possedimenti staccati dalla madrepatria, per paese moderno prevalente. */
const COLONY_LABEL: Record<string, string> = {
  'GBR:IND': 'India britannica', 'GBR:PAK': 'India britannica', 'GBR:BGD': 'India britannica', 'GBR:ZAF': 'Colonia del Capo', 'GBR:LKA': 'Ceylon',
  'FRA:DZA': 'Algeria', 'FRA:SEN': 'Senegal', 'POR:AGO': 'Angola', 'POR:MOZ': 'Mozambico', 'EGY:SDN': 'Sudan egiziano', 'TUR:LBY': 'Tripolitania', 'TUR:SAU': 'Hegiaz', 'TUR:YEM': 'Yemen',
};

interface Camera { x: number; y: number; scale: number } // centro in km, pixel per km

/**
 * Polilinea -> curva morbida: Catmull-Rom convertita in bezier cubiche.
 * Le piste carovaniere hanno pochi punti e angoli secchi; con le curve si
 * leggono come tracce nel deserto invece che come spezzate.
 */
function smoothPath(path: Path2D, pts: ArrayLike<number>) {
  const n = pts.length / 2;
  const px = (i: number) => pts[Math.min(n - 1, Math.max(0, i)) * 2];
  const py = (i: number) => pts[Math.min(n - 1, Math.max(0, i)) * 2 + 1];
  path.moveTo(px(0), py(0));
  for (let i = 0; i < n - 1; i++) {
    const x0 = px(i - 1), y0 = py(i - 1);
    const x1 = px(i), y1 = py(i);
    const x2 = px(i + 1), y2 = py(i + 1);
    const x3 = px(i + 2), y3 = py(i + 2);
    path.bezierCurveTo(
      x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6,
      x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6,
      x2, y2,
    );
  }
}

export interface MapCallbacks {
  onProvince(id: number | null): void;
  onUnit(u: Unit): void;
  onSea(id: string): void;
}

/** Un mare con un nome, disegnato (public/data/mari1881.json). */
interface SeaShape { id: string; path: Path2D; lines: string[]; x: number; y: number; /** km d'acqua libera attorno al nome */ r: number }
/** Le navi di una nazione in un mare, come le mostra la mappa. */
interface SeaCounter { tag: Tag; divisions: number; port: boolean }

export class MapView {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private world: World;
  private paths: Path2D[] = [];
  private bboxes: Float32Array;
  /** Limite reale della mappa (coordinate di disegno): oltre c'è la cornice e la telecamera non ci va. */
  private frame = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private arcPaths: Path2D[] = [];
  private arcBoxes: Box[] = [];
  private coast = new Strokes();
  private national = new Strokes();
  // livelli semplificati per la vista da lontano (LODS): stessi archi condivisi, meno punti
  private lods: { k: number; paths: Path2D[]; arcPaths: Path2D[]; coast: Strokes; national: Strokes; regionBorder: Strokes; groupsKey: string; groups: [string, Path2D][] }[] = [];
  private internal = new Strokes();
  /** fondo già dipinto: tela, camera con cui è stata dipinta e chiave di ciò che mostra */
  private base: { c: HTMLCanvasElement; x: number; y: number; k: number; W: number; H: number; key: string } | null = null;
  private stamp = '';
  private lastMove = 0;
  private hatches = new Map<string, CanvasPattern>();
  private hit: CanvasRenderingContext2D;
  private dirty = true;
  cam: Camera = { x: 300, y: 900, scale: 0.25 };
  selectedProvince: number | null = null;
  selectedUnit: string | null = null;
  /** livello fisico: laghi sempre, rilievi solo se attivato */
  showRelief = false;
  /** icone delle risorse sulle province */
  showResources = false;
  showWorks = false;
  /** mappa etnica: le province prendono il colore della maggioranza (tratteggio se sotto il 50%) */
  showEthnic = false;
  /** carta diplomatica: i paesi prendono questi colori al posto dei propri */
  paint: DiploPaint | null = null;
  /** parte dello schermo coperta dal pannello: la camera tiene il suo centro in ciò che resta */
  private inset = { right: 0, bottom: 0 };
  private phys: { relief: { cls: string; path: Path2D; bb: number[] }[]; rivers: { rank: number; path: Path2D; bb: number[] }[]; lakes: { path: Path2D; bb: number[] }[] } | null = null;
  private mountainPattern: CanvasPattern | null = null;
  previewPath: number[] | null = null;
  /** tratto per mare del percorso in anteprima (rotta fra le zone di mare) */
  previewSea: { from: number; to: number; pts?: number[] } | null = null;
  /** posizioni animate (durante il riepilogo del turno) */
  override: Record<string, [number, number]> | null = null;
  highlight: Set<number> | null = null;
  private labels: { text: string; x: number; y: number; size: number }[] = [];
  /** province troppo piccole per la geometria: disegnate come simbolo */
  private tiny: number[] = [];
  private dpr = 1;
  /** canali (Suez): sempre visibili, disegnati come acqua */
  private canals: { name: string; path: Path2D; mid: [number, number] }[] = [];
  /** regioni del deserto: contorno e nome */
  private regionBorder = new Strokes();
  private regionLabels: { text: string; x: number; y: number; size: number }[] = [];
  /** piste carovaniere */
  private routes = new Strokes();
  /** estremita delle piste, cioe le oasi: disegnate come nodi quando lo zoom lo consente */
  private routeEnds: [number, number][] = [];
  private sandPattern: CanvasPattern | null = null;
  /** mari con un nome: confini, nomi e squadre si vedono sempre; con `showSeas` anche il colore di chi li tiene */
  showSeas = false;
  selectedSea: string | null = null;
  private seas: SeaShape[] = [];
  private seaLines = new Strokes();
  private seaInfo: Map<string, { powers: { tag: Tag; power: number }[]; counters: SeaCounter[] }> | null = null;

  constructor(canvas: HTMLCanvasElement, world: World, private cb: MapCallbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.world = world;
    this.hit = document.createElement('canvas').getContext('2d')!;
    const arcs = decodeArcs(world.map.data);
    this.bboxes = new Float32Array(world.map.size * 4);
    world.map.provinces.forEach((p, i) => {
      const path = new Path2D();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const ring of provinceRings(p, arcs)) {
        for (let j = 0; j < ring.length; j += 2) {
          const x = ring[j], y = ring[j + 1];
          if (j === 0) path.moveTo(x, y); else path.lineTo(x, y);
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        path.closePath();
      }
      this.paths.push(path);
      this.bboxes.set([x0, y0, x1, y1], i * 4);
    });
    // la mappa finisce dove finiscono le terre: a est e a ovest la cucitura dello stretto di Bering (le terre ci
    // arrivano tagliate), a nord e a sud un poco di mare oltre l'ultima costa
    let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
    for (let i = 0; i < world.map.size; i++) {
      fx0 = Math.min(fx0, this.bboxes[i * 4]); fy0 = Math.min(fy0, this.bboxes[i * 4 + 1]);
      fx1 = Math.max(fx1, this.bboxes[i * 4 + 2]); fy1 = Math.max(fy1, this.bboxes[i * 4 + 3]);
    }
    const sea = (fy1 - fy0) * 0.03;
    this.frame = { x0: fx0, y0: fy0 - sea, x1: fx1, y1: fy1 + sea };
    this.arcPaths = arcs.map((a) => {
      const p = new Path2D();
      for (let i = 0; i < a.length; i += 2) if (i === 0) p.moveTo(a[i], a[i + 1]); else p.lineTo(a[i], a[i + 1]);
      return p;
    });
    this.arcBoxes = arcs.map((a) => boxOf(a));
    world.map.data.arcSides.forEach(([, b], i) => { if (b < 0) this.coast.add(this.arcPaths[i], this.arcBoxes[i]); });
    // da lontano migliaia di province a piena risoluzione rallentano il telefono: archi sfoltiti (un punto ogni
    // tol km, estremi sempre tenuti, così province vicine e confini restano agganciati)
    for (const [lk, tol] of LODS) {
      const arcsLo = arcs.map((a) => {
        const out = [a[0], a[1]];
        for (let i = 2; i < a.length - 2; i += 2) if (Math.abs(a[i] - out[out.length - 2]) + Math.abs(a[i + 1] - out[out.length - 1]) >= tol) out.push(a[i], a[i + 1]);
        if (a.length > 2) out.push(a[a.length - 2], a[a.length - 1]);
        return Float32Array.from(out);
      });
      const arcPaths = arcsLo.map((a) => {
        const p = new Path2D();
        for (let i = 0; i < a.length; i += 2) if (i === 0) p.moveTo(a[i], a[i + 1]); else p.lineTo(a[i], a[i + 1]);
        return p;
      });
      const paths = world.map.provinces.map((p) => {
        const path = new Path2D();
        for (const ring of provinceRings(p, arcsLo)) {
          for (let j = 0; j < ring.length; j += 2) if (j === 0) path.moveTo(ring[j], ring[j + 1]); else path.lineTo(ring[j], ring[j + 1]);
          path.closePath();
        }
        return path;
      });
      const coast = new Strokes();
      world.map.data.arcSides.forEach(([, b], i) => { if (b < 0) coast.add(arcPaths[i], this.arcBoxes[i]); });
      this.lods.push({ k: lk, paths, arcPaths, coast, national: new Strokes(), regionBorder: new Strokes(), groupsKey: '', groups: [] });
    }
    this.tiny = world.map.provinces.filter((p) => p.tiny).map((p) => p.id);
    // regioni del deserto (Sahara, Deserto Libico…): province maggiori che ne contengono altre
    const reg = (i: number) => (i >= 0 ? world.map.provinces[i].region : undefined);
    world.map.data.arcSides.forEach(([a, b], i) => { if (b >= 0 && (reg(a) || reg(b)) && reg(a) !== reg(b)) { this.regionBorder.add(this.arcPaths[i], this.arcBoxes[i]); for (const l of this.lods) l.regionBorder.add(l.arcPaths[i], this.arcBoxes[i]); } });
    const byRegion = new Map<string, { x: number; y: number; a: number }>();
    for (const p of world.map.provinces) {
      if (!p.region) continue;
      const r = byRegion.get(p.region) ?? { x: 0, y: 0, a: 0 };
      r.x += p.c[0] * p.area; r.y += -p.c[1] * p.area; r.a += p.area;
      byRegion.set(p.region, r);
    }
    for (const [name, r] of byRegion) this.regionLabels.push({ text: name, x: r.x / r.a, y: r.y / r.a, size: Math.min(80, Math.max(14, Math.sqrt(r.a) / 11)) });
    this.routeEnds = [];
    for (const r of world.map.data.routes ?? []) {
      const [pts] = decodeArcs({ arcs: [r.pts] } as MapData);
      if (pts.length >= 4) { const p = new Path2D(); smoothPath(p, pts); this.routes.add(p, boxOf(pts)); }
      if (pts.length >= 2) {
        this.routeEnds.push([pts[0], pts[1]]);
        this.routeEnds.push([pts[pts.length - 2], pts[pts.length - 1]]);
      }
    }
    for (const c of world.map.data.canals ?? []) {
      const [pts] = decodeArcs({ arcs: [c.pts] } as MapData);
      const path = new Path2D();
      for (let i = 0; i < pts.length; i += 2) if (i === 0) path.moveTo(pts[i], pts[i + 1]); else path.lineTo(pts[i], pts[i + 1]);
      const m = (pts.length >> 2) << 1;
      this.canals.push({ name: c.name, path, mid: [pts[m], pts[m + 1]] });
    }
    this.refreshPolitical();
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    const cap = world.map.provinces[world.state.nations[world.state.player].capital].c;
    this.cam = { x: cap[0], y: -cap[1], scale: 0.28 }; // scala Miller: alle latitudini europee 1,5 unità per km
    const loop = () => {
      if (!this.dirty && this.base && this.base.k !== this.cam.scale && performance.now() - this.lastMove > SETTLE) this.dirty = true;
      if (this.dirty) { this.dirty = false; this.draw(); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  setWorld(w: World) { this.world = w; this.refreshPolitical(); }


  /** Carica rilievi, fiumi e laghi (file separato, facoltativo). */
  async loadPhysical(url: string) {
    try {
      const d = await (await fetch(url)).json() as { relief: { cls: string; rings: number[][] }[]; rivers: { rank: number; pts: number[] }[]; lakes: { rings: number[][] }[] };
      const toPath = (flat: number[], close: boolean, p: Path2D, bb: number[]) => {
        let x = 0, y = 0;
        for (let i = 0; i < flat.length; i += 2) {
          x += flat[i]; y += flat[i + 1];
          if (i === 0) p.moveTo(x, y); else p.lineTo(x, y);
          if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y;
        }
        if (close) p.closePath();
      };
      const nb = () => [Infinity, Infinity, -Infinity, -Infinity];
      this.phys = {
        lakes: d.lakes.map((l) => { const p = new Path2D(), bb = nb(); for (const ring of l.rings) toPath(ring, true, p, bb); return { path: p, bb }; }),
        relief: d.relief.map((r) => { const p = new Path2D(), bb = nb(); for (const ring of r.rings) toPath(ring, true, p, bb); return { cls: r.cls, path: p, bb }; }),
        rivers: d.rivers.map((r) => { const p = new Path2D(), bb = nb(); toPath(r.pts, false, p, bb); return { rank: r.rank, path: p, bb }; }),
      };
      this.base = null;
      this.dirty = true;
    } catch { /* il gioco funziona anche senza */ }
  }

  /** Carica i confini dei mari (file separato, facoltativo). */
  async loadSeas(url: string) {
    try {
      const d = await (await fetch(url)).json() as { ids: string[]; arcs: number[][]; seen: number[]; rings: number[][][]; label: [number, number, number][] };
      const arcs = d.arcs.map((a) => { const o = a.slice(); for (let i = 2; i < o.length; i++) o[i] += o[i - 2]; return o; });
      this.seaLines = new Strokes();
      arcs.forEach((a, k) => {
        if (!d.seen[k]) return;
        const p = new Path2D();
        for (let i = 0; i < a.length; i += 2) if (i) p.lineTo(a[i], a[i + 1]); else p.moveTo(a[i], a[i + 1]);
        this.seaLines.add(p, boxOf(a));
      });
      this.seas = d.ids.map((id, s) => {
        const path = new Path2D();
        for (const ring of d.rings[s]) {
          let first = true;
          for (const ref of ring) {
            const a = arcs[ref >= 0 ? ref : ~ref], n = a.length / 2;
            for (let j = 0; j < n; j++) { const i = (ref >= 0 ? j : n - 1 - j) * 2; if (first) { path.moveTo(a[i], a[i + 1]); first = false; } else path.lineTo(a[i], a[i + 1]); }
          }
          path.closePath();
        }
        const words = seaName(id).split(' '), lines = [''];
        for (const x of words) { if (lines[lines.length - 1] && (lines[lines.length - 1] + ' ' + x).length > 14) lines.push(''); lines[lines.length - 1] = (lines[lines.length - 1] + ' ' + x).trim(); }
        const [x, y, r] = d.label[s];
        return { id, path, lines, x, y, r };
      });
      this.base = null;
      this.dirty = true;
    } catch { /* senza i confini restano la terra e le liste della scheda Marina */ }
  }

  /** Chi tiene ogni mare e quante divisioni vi ha ciascuno (rifatto a ogni `invalidate`). */
  private seaData() {
    if (this.seaInfo) return this.seaInfo;
    const s = this.world.state;
    this.seaInfo = new Map(SEAS.map((x) => [x.id, { powers: seaPowers(this.world, x.id), counters: [] as SeaCounter[] }]));
    for (const tag of Object.keys(s.navies ?? {})) for (const q of navyOf(this.world, tag).squadrons) {
      const l = this.seaInfo.get(q.sea)?.counters;
      if (!l) continue;
      const c = l.find((x) => x.tag === tag), port = q.mission === 'porto' && !q.move;
      if (c) { c.divisions += q.ships.length; c.port &&= port; } else l.push({ tag, divisions: q.ships.length, port });
    }
    for (const { counters } of this.seaInfo.values()) counters.sort((a, b) => Number(b.tag === s.player) - Number(a.tag === s.player) || b.divisions - a.divisions || (a.tag < b.tag ? -1 : 1));
    return this.seaInfo;
  }

  /** Inquadra un mare nella parte libera dello schermo. `keep` = senza cambiare zoom, e solo se il pannello lo copre. */
  focusSea(id: string, keep = false) {
    const m = this.seas.find((x) => x.id === id);
    if (!m) return;
    if (keep) {
      const [w, h] = this.free(), [x, y] = this.worldToScreen(m.x, m.y);
      if (x > 20 && x < w - 20 && y > 30 && y < h - 20) return;
    } else this.cam.scale = Math.min(0.3, Math.max(0.05, Math.min(75, ...this.free().map((v) => v * 0.3)) / m.r));
    this.cam.x = m.x; this.cam.y = m.y;
    this.dirty = true;
  }

  /** Nomi dei mari e squadre (coordinate di schermo). */
  private drawSeas(W: number, H: number) {
    const ctx = this.ctx, k = this.cam.scale, me = this.world.state.player;
    const info = this.seaData();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const m of this.seas) {
      const [x, y] = this.worldToScreen(m.x, m.y);
      if (x < -120 || y < -60 || x > W + 120 || y > H + 60) continue;
      const room = m.r * k, chosen = this.selectedSea === m.id;
      const size = Math.min(19, Math.max(this.showSeas || chosen ? 10 : 0, room * 0.36));
      const named = size >= 9 && (chosen || room > (this.showSeas ? 15 : 22));
      let below = y;
      if (named) {
        ctx.font = `italic ${chosen ? 700 : 500} ${size}px Alegreya, Georgia, serif`;
        ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(214,226,227,0.75)'; ctx.fillStyle = 'rgba(28,68,98,0.92)';
        m.lines.forEach((t, i) => { const ty = y + (i - m.lines.length + 0.5) * size * 0.95; ctx.strokeText(t, x, ty); ctx.fillText(t, x, ty); });
        below = y + 10;
      }
      const all = info.get(m.id)!.counters;
      const list = (this.showSeas || k > 0.2 ? all : all.filter((c) => c.tag === me)).slice(0, 4);
      if (!this.showSeas && !named && !list.some((c) => c.tag === me)) continue;
      list.forEach((c, i) => this.drawFleet(c, x + (i - (list.length - 1) / 2) * 29, below));
    }
  }

  /** Una pedina navale: scafo e fumaiolo coi colori della nazione, numero di divisioni; chiara se tutta in porto. */
  private drawFleet(c: SeaCounter, x: number, y: number) {
    const ctx = this.ctx, mine = c.tag === this.world.state.player;
    ctx.globalAlpha = c.port ? 0.6 : 1;
    ctx.fillStyle = this.world.profiles[c.tag]?.color ?? '#999';
    ctx.strokeStyle = INK; ctx.lineWidth = mine ? 2 : 1.1; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 13, y); ctx.lineTo(x - 5, y); ctx.lineTo(x - 5, y - 6); ctx.lineTo(x + 1, y - 6); ctx.lineTo(x + 1, y); ctx.lineTo(x + 13, y); ctx.lineTo(x + 9, y + 10); ctx.lineTo(x - 10, y + 10); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = '700 11px "Alegreya Sans", sans-serif';
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(247,244,234,0.9)'; ctx.fillStyle = INK;
    ctx.strokeText(String(c.divisions), x, y + 5.5); ctx.fillText(String(c.divisions), x, y + 5.5);
  }

  private reliefPattern(): CanvasPattern {
    if (this.mountainPattern) return this.mountainPattern;
    const c = document.createElement('canvas');
    c.width = 14; c.height = 12;
    const g = c.getContext('2d')!;
    g.strokeStyle = 'rgba(70,52,34,0.55)'; g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(2, 9); g.lineTo(5.5, 3.5); g.lineTo(9, 9); g.stroke();
    this.mountainPattern = this.ctx.createPattern(c, 'repeat')!;
    return this.mountainPattern;
  }
  /** puntinato di sabbia per il deserto */
  private desertPattern(): CanvasPattern {
    if (this.sandPattern) return this.sandPattern;
    const c = document.createElement('canvas');
    c.width = 12; c.height = 12;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(140,100,45,0.38)';
    for (const [x, y] of [[2, 3], [8, 1], [5, 8], [11, 6], [1, 10]]) { g.beginPath(); g.arc(x, y, 0.75, 0, Math.PI * 2); g.fill(); }
    this.sandPattern = this.ctx.createPattern(c, 'repeat')!;
    return this.sandPattern;
  }
  /** Ridisegna senza che sia cambiato nulla nel mondo (animazione delle pedine). */
  redraw() { this.dirty = true; }
  /** Colore di uno Stato sulla carta: il suo, o quello della carta diplomatica. */
  private tint(tag: Tag, other = '#aaa'): string { return this.paint && this.world.profiles[tag] ? this.paint.color(tag) : this.world.profiles[tag]?.color ?? other; }
  invalidate() { this.seaInfo = null; this.stamp = ''; this.dirty = true; }

  /** Ricalcola confini nazionali ed etichette dopo un cambio di proprietà. */
  refreshPolitical() {
    this.seaInfo = null;
    this.stamp = '';
    this.base = null;
    const s = this.world.state;
    this.national = new Strokes();
    for (const l of this.lods) l.national = new Strokes();
    this.internal = new Strokes();
    this.world.map.data.arcSides.forEach(([a, b], i) => {
      if (b < 0) return;
      if (s.owner[a] !== s.owner[b]) { this.national.add(this.arcPaths[i], this.arcBoxes[i]); for (const l of this.lods) l.national.add(l.arcPaths[i], this.arcBoxes[i]); }
      else this.internal.add(this.arcPaths[i], this.arcBoxes[i]);
    });
    // etichette: nel blocco di territorio contiguo che contiene la capitale (la Francia in Francia, non in Algeria);
    // i grandi possedimenti staccati (l'India britannica) hanno un'etichetta propria
    const map = this.world.map;
    const seen = new Uint8Array(map.size);
    const blocks = new Map<string, { ids: number[]; pop: number; area: number }[]>();
    for (const p of map.provinces) {
      if (seen[p.id]) continue;
      const o = s.owner[p.id];
      const ids: number[] = [p.id];
      seen[p.id] = 1;
      for (let i = 0; i < ids.length; i++) for (const e of map.adj[ids[i]]) if (!e.strait && !seen[e.to] && s.owner[e.to] === o) { seen[e.to] = 1; ids.push(e.to); }
      const pop = ids.reduce((x, id) => x + map.provinces[id].pop, 0);
      const area = ids.reduce((x, id) => x + map.provinces[id].area, 0);
      if (!blocks.has(o)) blocks.set(o, []);
      blocks.get(o)!.push({ ids, pop, area });
    }
    this.labels = [];
    const place = (text: string, e: { ids: number[]; area: number }, italic = false) => {
      let x = 0, y = 0, wsum = 0;
      for (const id of e.ids) { const pr = map.provinces[id]; const wgt = pr.area + pr.pop / 400; x += pr.c[0] * wgt; y += -pr.c[1] * wgt; wsum += wgt; }
      const cx = x / wsum, cy = y / wsum;
      let anchor = e.ids[0], bd = Infinity;
      for (const id of e.ids) { const c = map.provinces[id].c; const d = (c[0] - cx) ** 2 + (-c[1] - cy) ** 2; if (d < bd) { bd = d; anchor = id; } }
      const c = map.provinces[anchor].c;
      this.labels.push({ text, x: c[0], y: -c[1], size: Math.min(90, Math.max(14, Math.sqrt(e.area) / 9)) * (italic ? 0.8 : 1) });
    };
    for (const [tag, list] of blocks) {
      if (tag === 'NUL' || tag === '' || !this.world.profiles[tag]) continue;
      const cap = s.nations[tag]?.capital;
      const main = list.find((e) => cap !== undefined && e.ids.includes(cap)) ?? list.reduce((a, b) => (b.pop > a.pop ? b : a));
      place(this.world.profiles[tag].short[1], main);
      for (const e of list) {
        if (e === main || e.area < 250000) continue;
        const modern = new Map<string, number>();
        for (const id of e.ids) { const m = map.provinces[id].modern; modern.set(m, (modern.get(m) ?? 0) + map.provinces[id].area); }
        const top = [...modern.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
        place(COLONY_LABEL[`${tag}:${top}`] ?? this.world.profiles[tag].short[1], e, true);
      }
    }
    this.dirty = true;
  }

  private resize() {
    this.base = null;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.dirty = true;
  }

  /** Province della vista lontana raggruppate per colore (velatura già mescolata), rifatte quando cambiano i padroni. */
  private loGroups(lod: MapView['lods'][number]): [string, Path2D][] {
    const s = this.world.state, map = this.world.map;
    const key = s.player + '|' + (this.paint?.key ?? '') + '|' + s.owner.join(',');
    if (key === lod.groupsKey) return lod.groups;
    const groups = new Map<string, Path2D>();
    for (let i = 0; i < lod.paths.length; i++) {
      const owner = s.owner[i];
      const base = owner === '' ? (map.provinces[i].impassable ? SAND : NOMANS) : this.tint(owner);
      const color = owner === s.player || this.paint ? base : this.veiled(base);
      let path = groups.get(color);
      if (!path) groups.set(color, (path = new Path2D()));
      path.addPath(lod.paths[i]);
    }
    lod.groupsKey = key;
    lod.groups = [...groups];
    return lod.groups;
  }

  /** Colore già coperto dalla velatura carta (238,240,234 al 18%), per la vista da lontano. */
  private veiledCache = new Map<string, string>();
  private veiled(c: string): string {
    let v = this.veiledCache.get(c);
    if (v) return v;
    const m = /^#([0-9a-f]{6})$/i.exec(c) ?? /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c);
    if (!m) return c;
    const hex = m.length === 4 ? m.slice(1).map((x) => x + x).join('') : m[1];
    const mix = (j: number, t: number) => Math.round(parseInt(hex.slice(j, j + 2), 16) * 0.82 + t * 0.18);
    v = `rgb(${mix(0, 238)},${mix(2, 240)},${mix(4, 234)})`;
    this.veiledCache.set(c, v);
    return v;
  }

  private hatch(color: string): CanvasPattern {
    let p = this.hatches.get(color);
    if (p) return p;
    const c = document.createElement('canvas');
    c.width = c.height = 10;
    const g = c.getContext('2d')!;
    g.strokeStyle = color; g.lineWidth = 3.2;
    g.beginPath(); g.moveTo(-2, 12); g.lineTo(12, -2); g.moveTo(8, 12); g.lineTo(12, 8); g.moveTo(-2, 2); g.lineTo(2, -2); g.stroke();
    p = this.ctx.createPattern(c, 'repeat')!;
    this.hatches.set(color, p);
    return p;
  }

  /** Punto del mondo al centro geometrico della tela (la camera sta al centro della parte libera). */
  private get gx() { return this.cam.x + this.inset.right / 2 / this.cam.scale; }
  private get gy() { return this.cam.y + this.inset.bottom / 2 / this.cam.scale; }
  setInset(right: number, bottom: number) {
    if (right === this.inset.right && bottom === this.inset.bottom) return;
    this.inset = { right, bottom };
    this.dirty = true;
  }
  /** Larghezza e altezza della parte libera. */
  private free(): [number, number] { return [Math.max(80, this.canvas.width / this.dpr - this.inset.right), Math.max(80, this.canvas.height / this.dpr - this.inset.bottom)]; }

  private worldToScreen(x: number, y: number): [number, number] {
    const W = this.canvas.width / this.dpr, H = this.canvas.height / this.dpr;
    return [(nearX(x, this.gx) - this.gx) * this.cam.scale + W / 2, (y - this.gy) * this.cam.scale + H / 2];
  }
  private screenToWorld(sx: number, sy: number): [number, number] {
    const W = this.canvas.width / this.dpr, H = this.canvas.height / this.dpr;
    return [(sx - W / 2) / this.cam.scale + this.gx, (sy - H / 2) / this.cam.scale + this.gy];
  }

  /** Allontana la vista finché la parte libera non mostra almeno `km` in larghezza (mai avvicina). */
  widen(km: number) { this.cam.scale = Math.min(this.cam.scale, this.free()[0] / km); this.dirty = true; }

  centerOn(provinceId: number, scale?: number) {
    const c = this.world.map.provinces[provinceId].c;
    this.cam.x = c[0]; this.cam.y = -c[1];
    if (scale) this.cam.scale = scale;
    this.dirty = true;
  }

  /** Inquadra due province nella parte libera dello schermo. */
  focusBetween(a: number, b: number) {
    const pa = this.world.map.provinces[a].c, pb0 = this.world.map.provinces[b].c;
    const pb = [nearX(pb0[0], pa[0]), pb0[1]]; // attraverso il Pacifico se è più corto
    const [w, h] = this.free();
    const span = Math.max(Math.abs(pa[0] - pb[0]) / (w * 0.8), Math.abs(pa[1] - pb[1]) / (h * 0.7), 1 / 1.2);
    this.cam.scale = Math.min(this.cam.scale, 1 / span);
    this.cam.x = (pa[0] + pb[0]) / 2;
    this.cam.y = -(pa[1] + pb[1]) / 2;
    this.dirty = true;
  }

  /** Linea di un percorso (km, y verso il basso): centri delle province, e per la tappa in mare la rotta fra le
   *  zone di mare (dalla frazione `t` già percorsa); senza salti alla cucitura del Pacifico. */
  private routeLine(start: [number, number], from: number, path: number[], sea: { from: number; to: number; pts?: number[] } | null | undefined, t: number): number[] {
    const pv = this.world.map.provinces;
    const raw: number[] = [...start];
    let prev = from;
    path.forEach((id, i) => {
      if (sea?.pts && prev === sea.from && id === sea.to) {
        // punti della rotta oltre la frazione già percorsa (sulla prima tappa)
        const p = sea.pts, seg: number[] = [0];
        for (let j = 2; j < p.length; j += 2) seg.push(seg[seg.length - 1] + Math.hypot(p[j] - p[j - 2], p[j + 1] - p[j - 1]));
        const done = (i === 0 ? t : 0) * seg[seg.length - 1];
        for (let j = 1; j < seg.length; j++) if (seg[j] > done) raw.push(p[2 * j], p[2 * j + 1]);
      } else raw.push(pv[id].c[0], -pv[id].c[1]);
      prev = id;
    });
    for (let i = 2; i < raw.length; i += 2) raw[i] = nearX(raw[i], raw[i - 2]);
    return raw;
  }

  unitScreenPos(u: Unit): [number, number] {
    const p = this.override?.[u.id] ?? unitPosition(this.world, u);
    return this.worldToScreen(p[0], p[1]);
  }

  /** Tutto ciò da cui dipende il fondo, camera a parte. Padroni e controllori si rileggono solo dopo un `invalidate`. */
  private baseKey(): string {
    if (!this.stamp) this.stamp = this.world.state.owner.join() + '|' + this.world.state.controller.join();
    let seas = '';
    if (this.showSeas) for (const [id, v] of this.seaData()) seas += id + v.powers.slice(0, 2).map((x) => x.tag + x.power).join();
    return [this.world.state.player, this.paint?.key ?? '', this.showEthnic, this.showRelief, this.selectedSea, this.highlight ? [...this.highlight].join() : '', seas, this.stamp].join('|');
  }

  /** Porta sullo schermo il fondo già dipinto, spostato e scalato; lo ridipinge solo se non basta più. */
  private blitBase(W: number, H: number) {
    const x = this.gx, y = this.gy, k = this.cam.scale, key = this.baseKey();
    let b = this.base;
    const moving = performance.now() - this.lastMove < SETTLE;
    const covers = (q: NonNullable<typeof b>) => {
      const z = k / q.k, dx = Math.abs(nearX(q.x, x) - x) * k, dy = Math.abs(q.y - y) * k;
      return (q.W * z) / 2 - dx >= W / 2 - 1 && (q.H * z) / 2 - dy >= H / 2 - 1 && z < 2.5;
    };
    if (!b || b.key !== key || !covers(b) || (b.k !== k && !moving)) {
      const c = b?.c ?? document.createElement('canvas');
      // su schermi molto grandi un margine più stretto: la tela non deve pesare più di una sessantina di megabyte
      const m = this.canvas.width * this.canvas.height > 6e6 ? 1.15 : MARGIN;
      const w = Math.round(this.canvas.width * m), h = Math.round(this.canvas.height * m);
      const g = c.getContext('2d')!;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); }
      b = this.base = { c, x, y, k, W: w / this.dpr, H: h / this.dpr, key };
      this.paintBase(g, x, y, k, b.W, b.H);
    }
    const z = k / b.k, w = b.c.width * z, h = b.c.height * z;
    const px = this.canvas.width / 2 + (nearX(b.x, x) - x) * k * this.dpr - w / 2, py = this.canvas.height / 2 + (b.y - y) * k * this.dpr - h / 2;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (z === 1) this.ctx.drawImage(b.c, Math.round(px), Math.round(py)); else this.ctx.drawImage(b.c, px, py, w, h);
  }

  /** Dipinge il fondo (mari, terre, confini, fiumi, piste) per una camera qualsiasi: `W`×`H` pixel, centro (cx, cy). */
  private paintBase(ctx: CanvasRenderingContext2D, cx: number, cy: number, k: number, W: number, H: number) {
    const s = this.world.state, prof = this.world.profiles;
    const sx0 = cx - W / 2 / k, sx1 = cx + W / 2 / k, vy0 = cy - H / 2 / k, vy1 = cy + H / 2 / k;
    let lod: MapView['lods'][number] | undefined;
    for (const l of this.lods) if (k < l.k) lod = l;
    const lo = !!lod, P = lod ? lod.paths : this.paths;
    // la mappa si ripete in orizzontale (WRAP_KM): si disegnano le copie che cadono nella vista, al massimo due
    const offs = [-WRAP_KM, 0, WRAP_KM].filter((o) => this.frame.x1 + o > sx0 && this.frame.x0 + o < sx1);
    for (const off of offs) {
      ctx.setTransform(this.dpr * k, 0, 0, this.dpr * k, this.dpr * (W / 2 - (cx - off) * k), this.dpr * (H / 2 - cy * k));
      const vx0 = sx0 - off, vx1 = sx1 - off;
      const visible = (i: number) => !(this.bboxes[i * 4 + 2] < vx0 || this.bboxes[i * 4] > vx1 || this.bboxes[i * 4 + 3] < vy0 || this.bboxes[i * 4 + 1] > vy1);

      // mari: chi li tiene (tratteggiato se un altro gli sta vicino) e i confini
      if (this.showSeas) for (const m of this.seas) {
        const [a, b] = this.seaData().get(m.id)!.powers;
        if (!a) continue;
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = prof[a.tag]?.color ?? '#999'; ctx.fill(m.path);
        if (b && b.power * 1.5 > a.power) { const pat = this.hatch(prof[b.tag]?.color ?? '#777'); pat.setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0])); ctx.fillStyle = pat; ctx.fill(m.path); }
        ctx.globalAlpha = 1;
      }
      const chosen = this.selectedSea ? this.seas.find((m) => m.id === this.selectedSea) : undefined;
      if (chosen) { ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill(chosen.path); }
      ctx.lineJoin = 'round';
      ctx.strokeStyle = this.showSeas ? 'rgba(28,68,98,0.75)' : 'rgba(28,68,98,0.5)';
      ctx.lineWidth = (this.showSeas ? 1.5 : 1.1) / k;
      ctx.setLineDash([7 / k, 4 / k]);
      this.seaLines.stroke(ctx, vx0, vy0, vx1, vy1);
      ctx.setLineDash([]);
      if (chosen) { ctx.strokeStyle = BRASS; ctx.lineWidth = 3 / k; ctx.stroke(chosen.path); }

      // costa: alone d'acqua bassa
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 7 / k;
      ctx.lineJoin = 'round';
      (lod ? lod.coast : this.coast).stroke(ctx, vx0, vy0, vx1, vy1);

      // da lontano le province dello stesso colore si riempiono in un colpo solo: con 4500 riempimenti separati
      // la vista del mondo costava 230 ms per fotogramma, con un riempimento per colore pochi millisecondi
      const grouped = lo && !this.showEthnic;
      if (grouped) for (const [color, path] of this.loGroups(lod!)) { ctx.fillStyle = color; ctx.fill(path); }
      for (let i = 0; i < this.paths.length; i++) {
        if (!visible(i)) continue;
        const owner = s.owner[i], ctrl = s.controller[i];
        const pv = this.world.map.provinces[i];
        if (this.showEthnic && !pv.impassable) {
          const comp = [...composition(this.world, i)].sort((a, b) => b.share - a.share);
          ctx.fillStyle = ETHNICITIES[comp[0].eth]?.color ?? '#aaa';
          ctx.fill(P[i]);
          if (comp[0].share < 50 && comp[1]) {
            const pat = this.hatch(ETHNICITIES[comp[1].eth]?.color ?? '#777');
            pat.setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]));
            ctx.fillStyle = pat;
            ctx.fill(P[i]);
          }
          if (this.highlight?.has(i)) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill(P[i]); }
          continue;
        }
        if (!grouped) {
          const c = owner === '' ? (pv.impassable ? SAND : NOMANS) : this.tint(owner);
          ctx.fillStyle = owner === s.player || this.paint ? c : this.veiled(c);
          ctx.fill(P[i]);
        }
        if (pv.impassable) {
          const pat = this.desertPattern();
          pat.setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]));
          ctx.fillStyle = pat;
          ctx.fill(P[i]);
        }
        if (ctrl !== owner) {
          const pat = this.hatch(this.tint(ctrl, '#000'));
          pat.setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]));
          ctx.fillStyle = pat;
          ctx.fill(P[i]);
        }
        if (this.highlight?.has(i)) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill(P[i]); }
      }
      // velatura carta: le terre del giocatore restano piene, le altre leggermente schiarite
      ctx.fillStyle = 'rgba(238,240,234,0.18)';
      if (this.showEthnic) for (let i = 0; i < this.paths.length; i++) if (visible(i) && s.owner[i] !== s.player) ctx.fill(P[i]);

      // laghi, rilievi, fiumi
      if (this.phys) {
        const inView = (bb: number[]) => !(bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1);
        if (this.showRelief) {
          for (const r of this.phys.relief) {
            if (!inView(r.bb)) continue;
            ctx.fillStyle = r.cls === 'Range/mtn' ? 'rgba(96,72,46,0.22)' : 'rgba(140,112,70,0.12)';
            ctx.fill(r.path);
            if (r.cls === 'Range/mtn') {
              const pat = this.reliefPattern();
              pat.setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]));
              ctx.fillStyle = pat;
              ctx.fill(r.path);
            }
          }
        }
        ctx.fillStyle = SEA;
        for (const l of this.phys.lakes) if (inView(l.bb)) ctx.fill(l.path);
        const maxRank = this.showRelief ? (k > 0.4 ? 12 : 10) : k > 0.6 ? 9 : k > 0.3 ? 7 : 5;
        ctx.strokeStyle = this.showRelief ? 'rgba(52,104,150,0.9)' : 'rgba(70,112,150,0.55)';
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        for (const r of this.phys.rivers) {
          if (r.rank > maxRank || !inView(r.bb)) continue;
          ctx.lineWidth = (r.rank <= 5 ? 2.2 : r.rank <= 7 ? 1.6 : r.rank <= 10 ? 1.1 : 0.8) / k;
          ctx.stroke(r.path);
        }
        ctx.strokeStyle = 'rgba(31,42,51,0.4)';
        ctx.lineWidth = 0.7 / k;
        for (const l of this.phys.lakes) if (inView(l.bb)) ctx.stroke(l.path);
      }

      // canali: acqua con un filo d'inchiostro ai lati
      if (this.canals.length) {
        ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
        for (const c of this.canals) {
          ctx.strokeStyle = 'rgba(31,42,51,0.6)'; ctx.lineWidth = 4.2 / k; ctx.stroke(c.path);
          ctx.strokeStyle = SEA; ctx.lineWidth = 2.6 / k; ctx.stroke(c.path);
        }
      }

      if (k > 0.233) {
        ctx.strokeStyle = 'rgba(31,42,51,0.28)';
        ctx.lineWidth = 0.7 / k;
        this.internal.stroke(ctx, vx0, vy0, vx1, vy1);
      }

      ctx.strokeStyle = 'rgba(31,42,51,0.55)';
      ctx.lineWidth = 0.9 / k;
      (lod ? lod.coast : this.coast).stroke(ctx, vx0, vy0, vx1, vy1);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.1 / k;
      (lod ? lod.national : this.national).stroke(ctx, vx0, vy0, vx1, vy1);
      // regioni del deserto: contorno tratteggiato color sabbia bruciata
      ctx.strokeStyle = 'rgba(128,88,34,0.75)';
      // da lontano un'oasi è più piccola di un trattino: linea intera e sottile
      ctx.lineWidth = (k < 0.16 ? 1.1 : 2.4) / k;
      if (k >= 0.16) ctx.setLineDash([10 / k, 5 / k]);
      (lod ? lod.regionBorder : this.regionBorder).stroke(ctx, vx0, vy0, vx1, vy1);
      ctx.setLineDash([]);
      // piste carovaniere: un filo tenue per la continuita, puntini radi per la pista,
      // nodi alle oasi. A zoom lontano restano solo i puntini, piu leggeri del tratteggio.
      if (k > 0.14) {
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(107,74,34,0.22)';
        ctx.lineWidth = 1 / k;
        this.routes.stroke(ctx, vx0, vy0, vx1, vy1);
        ctx.strokeStyle = 'rgba(107,74,34,0.72)';
        ctx.lineWidth = 2.1 / k;
        ctx.setLineDash([0.01, 9 / k]);
        this.routes.stroke(ctx, vx0, vy0, vx1, vy1);
        ctx.setLineDash([]);
        if (k > 0.26 && this.routeEnds.length) {
          const r = 2.1 / k;
          ctx.beginPath();
          for (const [x, y] of this.routeEnds) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
          ctx.fillStyle = 'rgba(244,239,227,0.95)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(107,74,34,0.7)';
          ctx.lineWidth = 0.9 / k;
          ctx.stroke();
        }
      }
    }
  }

  private draw() {
    const ctx = this.ctx;
    const s = this.world.state;
    const W = this.canvas.width / this.dpr, H = this.canvas.height / this.dpr;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // mare con leggera vignettatura
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.8);
    g.addColorStop(0, SEA); g.addColorStop(1, SEA_DEEP);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    this.clampCam(W, H);
    const k = this.cam.scale;
    const [sx0, vy0] = this.screenToWorld(0, 0), [sx1, vy1] = this.screenToWorld(W, H);
    this.blitBase(W, H);
    const offs = [-WRAP_KM, 0, WRAP_KM].filter((o) => this.frame.x1 + o > sx0 && this.frame.x0 + o < sx1);
    for (const off of offs) {
      ctx.setTransform(this.dpr * k, 0, 0, this.dpr * k, this.dpr * (W / 2 - (this.gx - off) * k), this.dpr * (H / 2 - this.gy * k));
      ctx.lineJoin = 'round';
      if (this.selectedProvince !== null) {
        ctx.strokeStyle = BRASS;
        ctx.lineWidth = 3 / k;
        ctx.stroke(this.paths[this.selectedProvince]);
      }

      // percorso in anteprima
      if (this.previewPath?.length && this.selectedUnit) {
        const u = s.units.find((x) => x.id === this.selectedUnit);
        if (u) {
          const c0 = this.world.map.provinces[u.location].c;
          const line = this.routeLine([c0[0], -c0[1]], u.location, this.previewPath, this.previewSea, 0);
          ctx.strokeStyle = WAX;
          ctx.lineWidth = 3 / k;
          ctx.setLineDash([8 / k, 6 / k]);
          ctx.beginPath();
          for (let i = 0; i < line.length; i += 2) if (i) ctx.lineTo(line[i], line[i + 1]); else ctx.moveTo(line[i], line[i + 1]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = WAX;
          ctx.beginPath(); ctx.arc(line[line.length - 2], line[line.length - 1], 6 / k, 0, Math.PI * 2); ctx.fill();
        }
      }
      // percorsi in corso delle unità del giocatore
      ctx.strokeStyle = 'rgba(31,42,51,0.55)';
      ctx.lineWidth = 1.6 / k;
      ctx.setLineDash([4 / k, 4 / k]);
      for (const u of s.units) {
        if (u.nation !== s.player || !u.move?.path.length || this.override) continue;
        const t = u.move.legDays > 0 ? Math.min(1, u.move.progress / u.move.legDays) : 0;
        const line = this.routeLine(unitPosition(this.world, u), u.location, u.move.path, u.move.sea, t);
        ctx.beginPath();
        for (let i = 0; i < line.length; i += 2) if (i) ctx.lineTo(line[i], line[i + 1]); else ctx.moveTo(line[i], line[i + 1]);
        ctx.stroke();
      }
      // rotte delle squadre del giocatore, dal mare di partenza a quello d'arrivo
      for (const q of navyOf(this.world, s.player).squadrons) {
        const a = this.seas.find((m) => m.id === q.sea), b = q.move && this.seas.find((m) => m.id === q.move!.to);
        if (!a || !b) continue;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(nearX(b.x, a.x), b.y); ctx.stroke();
        ctx.fillStyle = 'rgba(31,42,51,0.7)'; ctx.beginPath(); ctx.arc(nearX(b.x, a.x), b.y, 4 / k, 0, Math.PI * 2); ctx.fill();
      }
      ctx.setLineDash([]);
    }
    // per ultima la cornice (solo a nord e a sud: a est e a ovest la mappa continua)
    ctx.setTransform(this.dpr * k, 0, 0, this.dpr * k, this.dpr * (W / 2 - this.gx * k), this.dpr * (H / 2 - this.gy * k));
    this.drawFrame(ctx, sx0, vy0, sx1, vy1, k);
    // per le etichette e le pedine (coordinate di schermo) conta la copia più vicina al centro della vista
    const visible = (i: number) => {
      const b = i * 4, o = nearX(this.bboxes[b], this.gx) - this.bboxes[b];
      return !(this.bboxes[b + 2] + o < sx0 || this.bboxes[b] + o > sx1 || this.bboxes[b + 3] < vy0 || this.bboxes[b + 1] > vy1);
    };

    // etichette: nazioni da lontano, province da vicino
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSeas(W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (k < 0.367) {
      for (const l of this.labels) {
        const size = l.size * k * 2.2;
        if (size < 9) continue;
        const [x, y] = this.worldToScreen(l.x, l.y);
        ctx.font = `italic 600 ${Math.min(30, size)}px Alegreya, Georgia, serif`;
        (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${Math.min(6, size / 5)}px`;
        ctx.fillStyle = 'rgba(31,42,51,0.62)';
        ctx.fillText(l.text, x, y);
      }
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
    } else {
      // nomi delle province: da lontano solo le più estese, senza sovrapposizioni
      const minArea = k < 0.633 ? 4500 : k < 0.867 ? 2000 : 0;
      const taken: number[][] = [];
      const held = new Set(s.units.map((u) => u.location)); // sotto una pedina il nome scende, per non coprirne la forza
      ctx.font = '500 11px "Alegreya Sans", sans-serif';
      ctx.fillStyle = 'rgba(31,42,51,0.75)';
      const order = this.world.map.provinces.filter((p) => visible(p.id) && p.area >= minArea && !p.tiny).sort((a, b) => b.area - a.area);
      for (const p of order) {
        const [x, y1] = this.worldToScreen(p.c[0], -p.c[1]), y = held.has(p.id) ? y1 + 11 : y1;
        const tw = ctx.measureText(placeName(p)).width;
        const box = [x - tw / 2 - 3, y + 9, x + tw / 2 + 3, y + 23];
        if (taken.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
        taken.push(box);
        ctx.fillText(placeName(p), x, y + 16);
      }
    }

    // nomi delle regioni del deserto, da lontano e a media distanza
    if (k < 0.733) {
      for (const l of this.regionLabels) {
        const size = Math.min(34, l.size * k * 2.2);
        if (size < 10) continue;
        const [x, y] = this.worldToScreen(l.x, l.y);
        ctx.font = `italic 500 ${size}px Alegreya, Georgia, serif`;
        (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${Math.min(8, size / 4)}px`;
        ctx.fillStyle = 'rgba(122,84,40,0.6)';
        ctx.fillText(l.text.toUpperCase(), x, y);
      }
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
    }
    // risorse: icone al centro delle province (le strategiche anche da lontano)
    if (this.showResources) {
      const res = this.world.map.resources;
      const size = k < 0.233 ? 11 : k < 0.533 ? 14 : 17;
      ctx.font = `${size}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const p of this.world.map.provinces) {
        if (!visible(p.id) || !res[p.id].length) continue;
        const list = k < 0.367 ? res[p.id].filter((r) => RESOURCES[r].strategic) : res[p.id];
        if (!list.length) continue;
        const [x, y] = this.worldToScreen(p.c[0], -p.c[1]);
        const txt = list.map((r) => RESOURCES[r].icon).join('');
        const tw = ctx.measureText(txt).width;
        ctx.fillStyle = 'rgba(247,244,234,0.85)';
        ctx.beginPath(); ctx.roundRect(x - tw / 2 - 3, y - size / 2 - 6, tw + 6, size + 6, 4); ctx.fill();
        ctx.fillStyle = '#000';
        ctx.fillText(txt, x, y - 2);
      }
    }
    if (this.showWorks) {
      const b = buildings(this.world);
      const size = k < 0.233 ? 11 : k < 0.533 ? 13 : 16;
      ctx.font = `${size}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const major: BuildingId[] = ['fortezza', 'porto', 'siderurgia', 'bellica', 'tessile', 'chimica', 'miniera', 'agricoltura'];
      for (const p of this.world.map.provinces) {
        if (!visible(p.id)) continue;
        const l = b[p.id];
        const rail = l.ferrovia ?? 0;
        const [x, y0] = this.worldToScreen(p.c[0], -p.c[1]);
        const y = y0 + (this.showResources ? size + 10 : 0); // sotto le icone delle risorse
        if (rail && k >= 0.2) { ctx.fillStyle = ['', 'rgba(60,60,60,0.35)', 'rgba(60,60,60,0.6)', 'rgba(30,30,30,0.85)'][rail]; ctx.fillRect(x - 9, y + size / 2 + 2, 18 * rail / 3, 3); }
        const list = major.filter((m) => l[m] && (k >= 0.367 || m === 'fortezza' || m === 'porto' || m === 'siderurgia' || m === 'bellica'));
        if (!list.length) continue;
        const txt = list.map((m) => BUILDINGS[m].icon).join('');
        const tw = ctx.measureText(txt).width;
        ctx.fillStyle = 'rgba(247,244,234,0.85)';
        ctx.beginPath(); ctx.roundRect(x - tw / 2 - 3, y - size / 2 - 6, tw + 6, size + 6, 4); ctx.fill();
        ctx.fillStyle = '#000';
        ctx.fillText(txt, x, y - 2);
      }
    }
    // nome del canale, da vicino (una volta sola anche se il canale ha più tratti)
    if (k >= 0.467) {
      const seen = new Set<string>();
      ctx.font = 'italic 500 11px Alegreya, Georgia, serif';
      ctx.fillStyle = 'rgba(40,82,120,0.9)';
      for (const c of this.canals) {
        if (seen.has(c.name)) continue;
        seen.add(c.name);
        const [x, y] = this.worldToScreen(c.mid[0], c.mid[1]);
        ctx.textAlign = 'left';
        ctx.fillText(c.name, x + 8, y);
        ctx.textAlign = 'center';
      }
    }

    // province-simbolo (microstati, Gibilterra…): un sigillo col colore del proprietario
    for (const id of this.tiny) {
      const p = this.world.map.provinces[id];
      const [x, y] = this.worldToScreen(p.c[0], -p.c[1]);
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
      const r = k < 0.2 ? 3.5 : 5.5;
      ctx.fillStyle = this.tint(s.owner[id]);
      ctx.strokeStyle = this.selectedProvince === id ? BRASS : INK;
      ctx.lineWidth = this.selectedProvince === id ? 3 : 1.4;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (s.controller[id] !== s.owner[id]) { ctx.fillStyle = this.tint(s.controller[id], '#000'); ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fill(); }
      if (k >= 0.333) { ctx.font = '500 10px "Alegreya Sans", sans-serif'; ctx.fillStyle = 'rgba(31,42,51,0.8)'; ctx.fillText(placeName(p), x, y + r + 8); }
    }

    // pedine
    const stacks = new Map<number, Unit[]>();
    for (const u of s.units) {
      const key = this.override ? -1 : u.location;
      if (key >= 0 && !u.move?.progress) { const l = stacks.get(key) ?? []; l.push(u); stacks.set(key, l); }
    }
    const offset = (u: Unit) => { const l = stacks.get(u.location); if (!l || this.override || u.move?.progress) return 0; return l.indexOf(u); };
    const showAll = k > 0.2 && !this.paint; // sulla carta diplomatica contano i colori
    for (const u of s.units) {
      if (!showAll && u.nation !== s.player) continue;
      const [x, y] = this.unitScreenPos(u);
      if (x < -30 || y < -30 || x > W + 30 || y > H + 30) continue;
      const i = offset(u);
      this.drawCounter(u, x + i * 5, y - i * 5);
    }
  }

  private drawCounter(u: Unit, x: number, y: number) {
    const ctx = this.ctx;
    const s = this.world.state;
    const mine = u.nation === s.player;
    const w = mine ? 26 : 20, h = mine ? 18 : 14;
    ctx.fillStyle = this.world.profiles[u.nation].color;
    ctx.strokeStyle = this.selectedUnit === u.id ? BRASS : INK;
    ctx.lineWidth = this.selectedUnit === u.id ? 3 : 1.3;
    ctx.beginPath(); ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill(); ctx.stroke();
    // simbolo d'arma
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
    const ix = x - w / 2 + 3, iy = y - h / 2 + 3, iw = w - 6, ih = h - 6;
    ctx.beginPath();
    if (u.type === 'infantry') { ctx.moveTo(ix, iy); ctx.lineTo(ix + iw, iy + ih); ctx.moveTo(ix + iw, iy); ctx.lineTo(ix, iy + ih); }
    else if (u.type === 'cavalry') { ctx.moveTo(ix, iy + ih); ctx.lineTo(ix + iw, iy); }
    ctx.stroke();
    if (u.type === 'artillery') { ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill(); }
    if (u.inBattle) { ctx.fillStyle = WAX; ctx.beginPath(); ctx.arc(x + w / 2, y - h / 2, 4, 0, Math.PI * 2); ctx.fill(); }
    if (u.supply < 0.3) { ctx.fillStyle = '#e0b040'; ctx.beginPath(); ctx.arc(x - w / 2, y - h / 2, 3.5, 0, Math.PI * 2); ctx.fill(); }
    if (mine || this.cam.scale > 0.533) {
      ctx.font = '700 10px "Alegreya Sans", sans-serif';
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(u.strength / 1000)}k`, x, y + h / 2 + 8);
    }
  }

  // --- input: trascinamento, pizzico, rotella, tocco ---
  private bindInput() {
    const c = this.canvas;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch: { d: number; scale: number } | null = null;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), scale: this.cam.scale }; } });
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.scale * d) / pinch.d / this.cam.scale);
        moved += 10;
      } else if (pts.size === 1) {
        this.lastMove = performance.now();
        this.cam.x -= dx / this.cam.scale; this.cam.y -= dy / this.cam.scale;
        moved += Math.abs(dx) + Math.abs(dy);
        this.dirty = true;
      }
    });
    const up = (e: PointerEvent) => {
      const wasTap = pts.size === 1 && moved < 8;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (wasTap) this.tap(e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); pinch = null; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  }

  /** Tiene la vista dentro la mappa: zoom minimo = mondo intero, niente spostamenti oltre il bordo. */
  private clampCam(W: number, H: number) {
    const f = this.frame, eh = f.y1 - f.y0;
    if (!(eh > 0)) return;
    // zoom minimo: il giro del mondo intero sta nella larghezza dello schermo (mai due volte la stessa terra)
    const min = W / WRAP_KM;
    if (this.cam.scale < min) this.cam.scale = min;
    const hh = (H - this.inset.bottom) / 2 / this.cam.scale;
    // in orizzontale la mappa continua: la camera resta nel giro [SEAM_X, SEAM_X + WRAP_KM)
    this.cam.x = SEAM_X + (((this.cam.x - SEAM_X) % WRAP_KM) + WRAP_KM) % WRAP_KM;
    // in verticale al bordo si vede una fascia di cornice (fino al 15% dello schermo); se la vista è più alta
    // della mappa, la mappa sta al centro
    const my = ((H - this.inset.bottom) * 0.15) / this.cam.scale;
    this.cam.y = hh * 2 >= eh + 2 * my ? (f.y0 + f.y1) / 2 : Math.min(f.y1 - hh + my, Math.max(f.y0 + hh - my, this.cam.y));
  }

  /** Cornice oltre l'ultima costa a nord e a sud, con la linea del bordo. */
  private drawFrame(ctx: CanvasRenderingContext2D, vx0: number, vy0: number, vx1: number, vy1: number, k: number) {
    const f = this.frame;
    ctx.fillStyle = FRAME;
    if (vy0 < f.y0) ctx.fillRect(vx0, vy0, vx1 - vx0, f.y0 - vy0);
    if (vy1 > f.y1) ctx.fillRect(vx0, f.y1, vx1 - vx0, vy1 - f.y1);
    ctx.strokeStyle = FRAME_LINE;
    ctx.lineWidth = 2.5 / k;
    ctx.beginPath();
    ctx.moveTo(vx0, f.y0); ctx.lineTo(vx1, f.y0);
    ctx.moveTo(vx0, f.y1); ctx.lineTo(vx1, f.y1);
    ctx.stroke();
  }

  zoomAt(cx: number, cy: number, f: number) {
    this.lastMove = performance.now();
    const r = this.canvas.getBoundingClientRect();
    const sx = cx - r.left, sy = cy - r.top;
    const [wx, wy] = this.screenToWorld(sx, sy);
    this.cam.scale = Math.max(0.03, Math.min(3, this.cam.scale * f));
    const [nx, ny] = this.screenToWorld(sx, sy);
    this.cam.x += wx - nx; this.cam.y += wy - ny;
    this.dirty = true;
  }

  private tap(cx: number, cy: number) {
    const r = this.canvas.getBoundingClientRect();
    const sx = cx - r.left, sy = cy - r.top;
    // prima le pedine (bersaglio generoso per le dita)
    const s = this.world.state;
    let best: Unit | null = null, bd = 20;
    for (const u of s.units) {
      if ((this.cam.scale <= 0.2 || this.paint) && u.nation !== s.player) continue;
      const [x, y] = this.unitScreenPos(u);
      const d = Math.hypot(x - sx, y - sy);
      if (d < bd || (d === bd && u.nation === s.player)) { bd = d; best = u; }
    }
    if (best && !this.previewPick) { this.cb.onUnit(best); return; }
    // province-simbolo: bersaglio di 14 px attorno al sigillo
    for (const id of this.tiny) {
      const c = this.world.map.provinces[id].c;
      const [x, y] = this.worldToScreen(c[0], -c[1]);
      if (Math.hypot(x - sx, y - sy) < 14) { this.cb.onProvince(id); return; }
    }
    const [wx0, wy] = this.screenToWorld(sx, sy);
    const wx = SEAM_X + (((wx0 - SEAM_X) % WRAP_KM) + WRAP_KM) % WRAP_KM; // il punto nel giro principale
    for (let i = 0; i < this.paths.length; i++) {
      if (wx < this.bboxes[i * 4] || wx > this.bboxes[i * 4 + 2] || wy < this.bboxes[i * 4 + 1] || wy > this.bboxes[i * 4 + 3]) continue;
      if (this.hit.isPointInPath(this.paths[i], wx, wy)) { this.cb.onProvince(i); return; }
    }
    if (!this.previewPick) for (const m of this.seas) if (this.hit.isPointInPath(m.path, wx, wy)) { this.cb.onSea(m.id); return; }
    this.cb.onProvince(null);
  }

  /** durante la scelta di una destinazione i tocchi vanno alle province */
  previewPick = false;
}
