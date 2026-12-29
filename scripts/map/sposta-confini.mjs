// Sposta un confine fra due province sulla linea storica, direttamente sulla topologia della mappa.
//
//   node scripts/map/sposta-confini.mjs [public/data/europe1881.json]
//
// La Papaguería, deserto statunitense preso da un'ecoregione, scendeva in Messico con due lingue di 4.200 km² e si teneva
// l'isola di Guadalupe. Il confine è la linea dell'acquisto Gadsden (trattato del 1853), presa da Natural Earth 1:10m.
// Come riempi-buchi.mjs: ordine e numero delle province non cambiano, e build-map.mjs lo applica dopo i riempimenti.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const R = 6371;
const proj = ([lon, lat]) => [Math.round((R * lon * Math.PI) / 18), Math.round(12.5 * R * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180)))];
const dec = (r) => (r < 0 ? ~r : r);
const polysOf = (p) => (!p.arcs?.length ? [] : typeof p.arcs[0][0] === 'number' ? [p.arcs] : p.arcs);
const signed = (c) => { let s = 0; for (let i = 0, j = c.length - 1; i < c.length; j = i++) s += (c[j][0] - c[i][0]) * (c[j][1] + c[i][1]); return s / 2; };
const inside = (pt, c) => { let o = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i][1] > pt[1]) !== (c[j][1] > pt[1]) && pt[0] < ((c[j][0] - c[i][0]) * (pt[1] - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) o = !o; return o; };
/** km² veri: la proiezione dilata, la correzione è quella alla latitudine del pezzo. */
const km2 = (c) => { const y = c.reduce((s, q) => s + q[1], 0) / c.length / 10, lat = ((Math.atan(Math.exp(y / (1.25 * R))) - Math.PI / 4) / 0.4); return (Math.abs(signed(c)) / 100) * Math.cos(lat) * Math.cos(0.8 * lat); };

/** Confini: `da` cede ad `a` ciò che sta a sud della linea; `isole` = pezzi staccati che cambiano provincia. */
export const CONFINI = [{ nome: 'linea Gadsden', da: 'Papaguería', a: 'Sonora settentrionale', linea: [[-114.8136, 32.4943], [-111.0671, 31.3339]] }];
export const ISOLE = [{ nome: 'isola di Guadalupe', da: 'Papaguería', a: 'Baja California', punto: [-118.29, 29.03] }];

export function spostaConfini(M, log = console.log) {
  const P = M.provinces;
  const pts = M.arcs.map((flat) => { const o = []; let x = 0, y = 0; for (let i = 0; i < flat.length; i += 2) { x += flat[i]; y += flat[i + 1]; o.push([x, y]); } return o; });
  const sides = M.arcSides.map((s) => [...s]), morti = new Set();
  const coords = (ring) => ring.flatMap((r, i) => { const s = r < 0 ? [...pts[dec(r)]].reverse() : pts[dec(r)]; return i ? s.slice(1) : s; });
  const areaDi = (p) => polysOf(p).reduce((t, poly) => t + poly.reduce((u, ring, i) => u + (i ? -1 : 1) * km2(coords(ring)), 0), 0);
  const prov = (n) => P.find((p) => p.name === n);
  const spezza = (i, k, pt) => { // dopo il segmento k-1→k, nel punto pt
    const c = pts[i], j = pts.length;
    pts[i] = [...c.slice(0, k), pt]; pts.push([pt, ...c.slice(k)]); sides.push([...sides[i]]);
    for (const p of sides[i]) if (p >= 0) for (const poly of polysOf(P[p])) for (const ring of poly) for (let z = 0; z < ring.length; z++) {
      if (ring[z] === i) { ring.splice(z, 1, i, j); z++; } else if (ring[z] === ~i) { ring.splice(z, 1, ~j, ~i); z++; }
    }
    return j;
  };
  const ricuci = (p, refs) => {
    const esterno = Math.sign(signed(coords(polysOf(p)[0][0]))), key = (c) => c[0] + ',' + c[1];
    const ends = (z) => { const s = pts[dec(z)]; return z < 0 ? [s[s.length - 1], s[0]] : [s[0], s[s.length - 1]]; };
    const da = new Map(); for (const z of refs) { const k = key(ends(z)[0]); da.set(k, [...(da.get(k) ?? []), z]); }
    const usati = new Set(), rings = [];
    for (const z0 of refs) {
      if (usati.has(z0)) continue;
      const ring = [];
      for (let z = z0; z != null && !usati.has(z);) { usati.add(z); ring.push(z); z = (da.get(key(ends(z)[1])) ?? []).find((q) => !usati.has(q)) ?? null; }
      if (key(ends(ring[0])[0]) !== key(ends(ring[ring.length - 1])[1])) throw new Error(`${p.name}: anello aperto`);
      rings.push(ring);
    }
    const out = rings.filter((x) => Math.sign(signed(coords(x))) === esterno).sort((x, y) => Math.abs(signed(coords(y))) - Math.abs(signed(coords(x)))).map((x) => [x]);
    for (const h of rings.filter((x) => Math.sign(signed(coords(x))) !== esterno)) { const c = coords(h); out.find((o) => inside([(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2], coords(o[0]))).push(h); }
    return out.length === 1 ? out[0] : out;
  };
  let fatti = 0;
  for (const f of CONFINI) {
    const A = prov(f.da), B = prov(f.a);
    if (!A || !B) { log(`${f.nome}: provincia mancante`); continue; }
    const [L0, L1] = f.linea.map(proj);
    const lato = (q) => ((L1[0] - L0[0]) * (q[1] - L0[1]) - (L1[1] - L0[1]) * (q[0] - L0[0])) / Math.hypot(L1[0] - L0[0], L1[1] - L0[1]); // > 0 a nord
    const comuni = () => sides.map((s, i) => i).filter((i) => !morti.has(i) && sides[i].includes(A.id) && sides[i].includes(B.id));
    const SOGLIA = 40; // 4 km: il confine disegnato non è mai esatto sulla linea
    // taglia gli archi comuni dove attraversano la linea (spostata della soglia verso sud: sotto è una lingua)
    for (const i0 of comuni()) for (let i = i0; i != null;) {
      let j = null;
      for (let k = 1; k < pts[i].length; k++) {
        const a = lato(pts[i][k - 1]) + SOGLIA, b = lato(pts[i][k]) + SOGLIA;
        if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 1) { const t = a / (a - b), q = pts[i][k - 1], z = pts[i][k]; j = spezza(i, k, [Math.round(q[0] + t * (z[0] - q[0])), Math.round(q[1] + t * (z[1] - q[1]))]); break; }
      }
      i = j;
    }
    const sud = comuni().filter((i) => pts[i].reduce((s, q) => s + lato(q), 0) / pts[i].length < -SOGLIA - 5);
    if (!sud.length) { log(`${f.nome}: già a posto`); continue; }
    // catene di archi a sud: ognuna è una lingua, chiusa da un arco nuovo lungo la linea
    const key = (c) => c[0] + ',' + c[1], grado = new Map();
    for (const i of sud) for (const e of [pts[i][0], pts[i][pts[i].length - 1]]) grado.set(key(e), [...(grado.get(key(e)) ?? []), e]);
    const capi = [...grado.values()].filter((v) => v.length % 2).map((v) => v[0]).sort((x, y) => x[0] - y[0]);
    const prima = areaDi(A), refA = polysOf(A).flat(2).filter((z) => !sud.includes(dec(z))), refB = polysOf(B).flat(2).filter((z) => !sud.includes(dec(z)));
    // il lato della lingua che confina con un terzo a sud della linea passa con lei (nessuno, qui: Tucson finisce sulla linea)
    for (const i of sud) morti.add(i);
    for (let k = 0; k + 1 < capi.length; k += 2) {
      const n = pts.length; pts.push([capi[k], capi[k + 1]]); sides.push([A.id, B.id]);
      // verso: quello con cui l'anello di A si richiude
      const fine = new Set(refA.map((z) => key(z < 0 ? pts[dec(z)][0] : pts[z][pts[z].length - 1]))), inizio = new Set(refA.map((z) => key(z < 0 ? pts[dec(z)][pts[dec(z)].length - 1] : pts[z][0])));
      const avanti = fine.has(key(capi[k])) && inizio.has(key(capi[k + 1]));
      refA.push(avanti ? n : ~n); refB.push(avanti ? ~n : n);
    }
    A.arcs = ricuci(A, refA); B.arcs = ricuci(B, refB);
    const d = Math.round(prima - areaDi(A));
    A.area -= d; B.area += d; fatti++;
    log(`${f.nome}: ${d} km² da ${A.name} a ${B.name}`);
  }
  for (const f of ISOLE) {
    const A = prov(f.da), B = prov(f.a), q = proj(f.punto);
    const poly = A && polysOf(A).find((x) => inside(q, coords(x[0])));
    if (!poly || polysOf(A).length < 2) { log(`${f.nome}: già a posto`); continue; }
    const resto = polysOf(A).filter((x) => x !== poly), d = Math.round(km2(coords(poly[0])));
    A.arcs = resto.length === 1 ? resto[0] : resto;
    B.arcs = [...polysOf(B), poly];
    for (const r of poly.flat()) sides[dec(r)] = sides[dec(r)].map((x) => (x === A.id ? B.id : x));
    A.area -= d; B.area += d; fatti++;
    log(`${f.nome}: ${d} km² da ${A.name} a ${B.name}`);
  }
  const nid = new Map(); let k = 0;
  pts.forEach((_, i) => { if (!morti.has(i)) nid.set(i, k++); });
  const ra = (z) => (z < 0 ? ~nid.get(~z) : nid.get(z));
  for (const p of P) if (p.arcs?.length) p.arcs = typeof p.arcs[0][0] === 'number' ? p.arcs.map((ring) => ring.map(ra)) : p.arcs.map((poly) => poly.map((ring) => ring.map(ra)));
  M.arcs = pts.filter((_, i) => !morti.has(i)).map((c) => c.flatMap((q, i) => (i ? [q[0] - c[i - 1][0], q[1] - c[i - 1][1]] : q)));
  M.arcSides = sides.filter((_, i) => !morti.has(i));
  for (const f of [...CONFINI, ...ISOLE]) { const p = prov(f.da); if (p) p.coast = M.arcSides.some(([a, b]) => (a === p.id || b === p.id) && (a < 0 || b < 0)); }
  return fatti;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const file = process.argv[2] ?? 'public/data/europe1881.json';
  const raw = fs.readFileSync(file, 'utf8'), M = JSON.parse(raw);
  if (spostaConfini(M)) fs.writeFileSync(file, JSON.stringify(M) + (raw.endsWith('\n') ? '\n' : ''));
}
