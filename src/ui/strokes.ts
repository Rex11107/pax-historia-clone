// Linee della mappa (coste, confini, fiumi) divise in riquadri: si disegnano solo quelli in vista. Prima ogni fotogramma
// tracciava le linee del mondo intero, anche con lo schermo sulla sola Sicilia.

const CELL = 1200; // km

export type Box = [number, number, number, number];

export function boxOf(pts: ArrayLike<number>): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) { const x = pts[i], y = pts[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}

export class Strokes {
  private cells = new Map<number, { path: Path2D; box: Box }>();

  add(path: Path2D, b: Box) {
    if (!(b[2] >= b[0])) return;
    const key = Math.floor((b[0] + b[2]) / 2 / CELL) * 1000 + Math.floor((b[1] + b[3]) / 2 / CELL);
    let c = this.cells.get(key);
    if (!c) this.cells.set(key, (c = { path: new Path2D(), box: [...b] }));
    c.path.addPath(path);
    const o = c.box;
    if (b[0] < o[0]) o[0] = b[0]; if (b[1] < o[1]) o[1] = b[1]; if (b[2] > o[2]) o[2] = b[2]; if (b[3] > o[3]) o[3] = b[3];
  }

  stroke(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
    for (const { path, box } of this.cells.values()) if (box[2] >= x0 && box[0] <= x1 && box[3] >= y0 && box[1] <= y1) ctx.stroke(path);
  }
}
