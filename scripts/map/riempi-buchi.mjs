// Terra che il generatore perde e che nella mappa diventava mare: la aggiunge a una provincia confinante.
//
//   node scripts/map/riempi-buchi.mjs [public/data/europe1881.json]
//
// Il giocatore ha visto un taglio fra Messico e Stati Uniti: il Gran Desierto de Altar era mare. Confrontando tutta la
// mappa con le terre di Natural Earth 1:10m sono usciti altri quindici buchi (Taipei, la costa di Kosŏng, la punta della
// Bassa California…), quasi sempre un bacino costiero scartato. `riempimenti.geojson` contiene la terra mancante e la
// provincia che la riceve; build-map.mjs applica il file alla fine, così le aggiunte sopravvivono a `npm run map`.
//
// Lavora sulla topologia, come unisci-province.mjs: gli archi di costa lungo il buco diventano confini di terra (o
// spariscono, se erano già della provincia che riceve) e la costa vera entra come arco nuovo. Un pezzo già terra si salta.
// Numero e ordine delle province non cambiano: i salvataggi restano validi.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as turf from '@turf/turf';

const R = 6371;
const proj = ([lon, lat]) => [Math.round((R * lon * Math.PI) / 18), Math.round(12.5 * R * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180)))];
const TOL_BASE = 12; // 1,2 km: oltre, il bordo del buco è costa vera e non un arco della mappa
const PASSO = 20, CORTO_BASE = 60, SEMPLICE = 25, NODO = 35;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dec = (r) => (r < 0 ? ~r : r);
const signed = (c) => { let s = 0; for (let i = 0, j = c.length - 1; i < c.length; j = i++) s += (c[j][0] - c[i][0]) * (c[j][1] + c[i][1]); return s / 2; };
const inside = (pt, c) => { let o = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i][1] > pt[1]) !== (c[j][1] > pt[1]) && pt[0] < ((c[j][0] - c[i][0]) * (pt[1] - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) o = !o; return o; };
const polysOf = (p) => (!p.arcs?.length ? [] : typeof p.arcs[0][0] === 'number' ? [p.arcs] : p.arcs);
const lungo = (c) => { let s = 0; for (let i = 1; i < c.length; i++) s += dist(c[i], c[i - 1]); return s; };
/** Punto più vicino su una spezzata: distanza, segmento, parametro. */
function vicino(q, c) {
  let best = { d: Infinity, i: 0, pt: c[0] };
  for (let i = 1; i < c.length; i++) {
    const [ax, ay] = c[i - 1], dx = c[i][0] - ax, dy = c[i][1] - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - ay) * dy) / l)) : 0;
    const pt = [ax + t * dx, ay + t * dy], d = dist(q, pt);
    if (d < best.d) best = { d, i, pt };
  }
  return best;
}
function semplifica(c, e) { // Douglas-Peucker
  if (c.length < 3) return c;
  let k = 0, m = 0;
  for (let i = 1; i < c.length - 1; i++) { const d = vicino(c[i], [c[0], c[c.length - 1]]).d; if (d > m) { m = d; k = i; } }
  return m <= e ? [c[0], c[c.length - 1]] : [...semplifica(c.slice(0, k + 1), e).slice(0, -1), ...semplifica(c.slice(k), e)];
}

export function riempiBuchi(M, fc, log = console.log) {
  const P = M.provinces;
  const pts = M.arcs.map((flat) => { const o = []; let x = 0, y = 0; for (let i = 0; i < flat.length; i += 2) { x += flat[i]; y += flat[i + 1]; o.push([x, y]); } return o; });
  const sides = M.arcSides.map((s) => [...s]);
  const coords = (ring) => ring.flatMap((r, i) => { const s = r < 0 ? [...pts[dec(r)]].reverse() : pts[dec(r)]; return i ? s.slice(1) : s; });
  const mare = (i) => sides[i] && (sides[i][0] < 0 || sides[i][1] < 0) && sides[i][0] !== sides[i][1];
  const morti = new Set();
  let fatti = 0;

  /** Spezza un arco in un punto; tutti i riferimenti seguono. */
  const spezza = (i, v) => {
    const c = pts[i], q = vicino(v, c), pt = q.pt.map(Math.round);
    // vicino a un nodo ci si aggancia al nodo: un arco di poche centinaia di metri non chiude gli anelli
    if (dist(pt, c[0]) < NODO) return c[0];
    if (dist(pt, c[c.length - 1]) < NODO) return c[c.length - 1];
    const k = c.findIndex((z) => dist(z, pt) < 8);
    if (k === 0 || k === c.length - 1) return c[k];
    const at = k > 0 ? c[k] : pt, prima = k > 0 ? c.slice(0, k + 1) : [...c.slice(0, q.i), at], dopo = k > 0 ? c.slice(k) : [at, ...c.slice(q.i)];
    const j = pts.length;
    pts[i] = prima; pts.push(dopo); sides.push([...sides[i]]);
    for (const p of sides[i]) if (p >= 0) for (const poly of polysOf(P[p])) for (const ring of poly) for (let z = 0; z < ring.length; z++) {
      if (ring[z] === i) { ring.splice(z, 1, i, j); z++; } else if (ring[z] === ~i) { ring.splice(z, 1, ~j, ~i); z++; }
    }
    return at;
  };

  for (const f of fc.features) {
    const { nome, provincia } = f.properties, TOL = f.properties.tol ?? TOL_BASE, CORTO = f.properties.corto ?? CORTO_BASE;
    const T = P.find((p) => p.name === provincia);
    if (!T) { log(`riempimento ${nome}: manca la provincia ${provincia}`); continue; }
    const t = T.id;
    const tolti = new Set(), refs = []; // archi interni da togliere, riferimenti nuovi della provincia
    const esterno = Math.sign(signed(coords(polysOf(T)[0][0])));
    const anelli = f.geometry.coordinates.map((r) => r.slice(0, -1).map(proj));
    const dentroPt = proj(turf.pointOnFeature(f).geometry.coordinates);
    if (P.some((p) => polysOf(p).some((poly) => inside(dentroPt, coords(poly[0])) && !poly.slice(1).some((h) => inside(dentroPt, coords(h)))))) { log(`riempimento ${nome}: è già terra, saltato`); continue; }
    let ok = true;
    anelli.forEach((r0, ai) => {
      if (Math.sign(signed(r0)) !== (ai ? -esterno : esterno)) r0.reverse();
      // campioni fitti lungo il bordo
      const r = [];
      r0.forEach((a, i) => { const b = r0[(i + 1) % r0.length], n = Math.max(1, Math.ceil(dist(a, b) / PASSO)); for (let k = 0; k < n; k++) r.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
      const xs = r.map((q) => q[0]), ys = r.map((q) => q[1]);
      const bb = [Math.min(...xs) - 200, Math.min(...ys) - 200, Math.max(...xs) + 200, Math.max(...ys) + 200];
      const vicini = () => pts.map((_, i) => i).filter((i) => mare(i) && !morti.has(i) && pts[i].some((q, k) => k && Math.max(q[0], pts[i][k - 1][0]) > bb[0] && Math.min(q[0], pts[i][k - 1][0]) < bb[2] && Math.max(q[1], pts[i][k - 1][1]) > bb[1] && Math.min(q[1], pts[i][k - 1][1]) < bb[3]));
      const cand = vicini();
      const arco = r.map((q) => cand.some((i) => vicino(q, pts[i]).d <= TOL));
      // tratti alterni; quelli troppo corti si fondono col vicino
      const tratti = () => {
        const inizio = arco.findIndex((v, i) => v !== arco[(i + arco.length - 1) % arco.length]);
        if (inizio < 0) return null;
        const out = [];
        for (let k = 0; k < r.length; k++) { const i = (inizio + k) % r.length; if (!out.length || out[out.length - 1].v !== arco[i]) out.push({ v: arco[i], idx: [] }); out[out.length - 1].idx.push(i); }
        return out;
      };
      for (;;) { const tr = tratti(); if (!tr) break; const c = tr.filter((x) => x.idx.length * PASSO < CORTO).sort((a, b) => a.idx.length - b.idx.length)[0]; if (!c) break; for (const i of c.idx) arco[i] = !c.v; }
      const tr = tratti();
      const nuovi = [];
      if (tr) {
        // estremi dei tratti d'arco: punti sugli archi della mappa, dove la costa nuova si attacca
        for (const x of tr.filter((y) => y.v)) for (const [k, i] of [['a', x.idx[0]], ['b', x.idx[x.idx.length - 1]]]) {
          const best = vicini().map((j) => ({ j, d: vicino(r[i], pts[j]).d })).sort((p, q) => p.d - q.d || p.j - q.j)[0];
          x[k] = spezza(best.j, r[i]);
        }
        tr.forEach((x, k) => { if (!x.v) nuovi.push([tr[(k + tr.length - 1) % tr.length].b, ...x.idx.map((i) => r[i].map(Math.round)), tr[(k + 1) % tr.length].a]); });
      } else if (!arco[0]) { nuovi.push([...r.map((q) => q.map(Math.round)), r[0].map(Math.round)]); }
      // archi di costa che ora danno sulla terra nuova: tutto l'arco corre lungo i tratti d'arco del bordo
      const bordo = [...r, r[0]];
      for (const i of vicini()) {
        const c = pts[i], L = lungo(c);
        let s = 0, vic = 0, n = 0;
        for (let k = 1; k < c.length; k++) for (const u of [0.1, 0.5, 0.9]) { const q = [c[k - 1][0] + u * (c[k][0] - c[k - 1][0]), c[k - 1][1] + u * (c[k][1] - c[k - 1][1])]; const w = dist(c[k], c[k - 1]); n += w; if (vicino(q, bordo).d <= TOL * 3) vic += w; }
        void s; void L;
        if (vic < 0.8 * n) continue;
        // è un tratto d'arco, non una costa che corre vicino alla costa nuova
        const mid = c[Math.floor(c.length / 2)], near = r.reduce((b, q, k) => (dist(q, c.length > 2 ? mid : [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2]) < b.d ? { d: dist(q, c.length > 2 ? mid : [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2]), k } : b), { d: Infinity, k: 0 });
        if (!arco[near.k]) continue;
        const o = Math.max(...sides[i]);
        if (o === t) { tolti.add(i); morti.add(i); continue; }
        const ref = polysOf(P[o]).flat(2).find((z) => dec(z) === i);
        refs.push(~ref);
        sides[i] = [o, t];
      }
      for (const n of nuovi) { const c = semplifica(n, SEMPLICE).filter((q, k, a) => !k || dist(q, a[k - 1]) > 0); pts.push(c); sides.push([t, -1]); refs.push(pts.length - 1); }
    });
    // ricucitura degli anelli della provincia
    const tutti = [...polysOf(T).flat(2).filter((z) => !tolti.has(dec(z))), ...refs];
    const key = (c) => c[0] + ',' + c[1];
    const ends = (z) => { const s = pts[dec(z)]; return z < 0 ? [s[s.length - 1], s[0]] : [s[0], s[s.length - 1]]; };
    const byStart = new Map();
    for (const z of tutti) { const k = key(ends(z)[0]); if (!byStart.has(k)) byStart.set(k, []); byStart.get(k).push(z); }
    const usati = new Set(), rings = [];
    for (const z0 of tutti) {
      if (usati.has(z0)) continue;
      const ring = [];
      for (let z = z0; z != null && !usati.has(z);) { usati.add(z); ring.push(z); z = (byStart.get(key(ends(z)[1])) ?? []).find((q) => !usati.has(q)) ?? null; }
      if (key(ends(ring[0])[0]) !== key(ends(ring[ring.length - 1])[1])) { ok = false; log(`riempimento ${nome}: anello aperto fra ${key(ends(ring[0])[0])} e ${key(ends(ring[ring.length - 1])[1])}`); }
      rings.push(ring);
    }
    if (!ok) throw new Error(`riempimento ${nome}: la topologia non si chiude`);
    const outers = rings.filter((x) => Math.sign(signed(coords(x))) === esterno).sort((x, y) => Math.abs(signed(coords(y))) - Math.abs(signed(coords(x)))).map((x) => [x]);
    for (const h of rings.filter((x) => Math.sign(signed(coords(x))) !== esterno)) {
      const c = coords(h), p0 = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
      const host = outers.find((o) => inside(p0, coords(o[0])));
      if (!host) throw new Error(`riempimento ${nome}: buco senza anello esterno`);
      host.push(h);
    }
    T.arcs = outers.length === 1 ? outers[0] : outers;
    const km2 = turf.area(f) / 1e6;
    T.area = Math.round(T.area + km2);
    fatti++;
    log(`riempimento ${nome}: ${Math.round(km2)} km² a ${provincia}`);
  }

  // archi interni via, numerazione nuova
  const nid = new Map(); let k = 0;
  pts.forEach((_, i) => { if (!morti.has(i)) nid.set(i, k++); });
  const ra = (z) => (z < 0 ? ~nid.get(~z) : nid.get(z));
  for (const p of P) if (p.arcs?.length) p.arcs = typeof p.arcs[0][0] === 'number' ? p.arcs.map((ring) => ring.map(ra)) : p.arcs.map((poly) => poly.map((ring) => ring.map(ra)));
  M.arcs = pts.filter((_, i) => !morti.has(i)).map((c) => c.flatMap((q, i) => (i ? [q[0] - c[i - 1][0], q[1] - c[i - 1][1]] : q)));
  M.arcSides = sides.filter((_, i) => !morti.has(i));
  // vicini nuovi, stretti che ora sono terra, coste perdute
  const costa = new Map();
  M.arcSides.forEach(([a, b], i) => {
    if (a >= 0 && b >= 0 && a !== b) { for (const [x, y] of [[a, b], [b, a]]) if (!P[x].n.includes(y)) P[x].n = [...P[x].n, y].sort((u, v) => u - v); }
    else { const p = Math.max(a, b); const c = M.arcs[i]; let L = 0; for (let z = 2; z < c.length; z += 2) L += Math.hypot(c[z], c[z + 1]); costa.set(p, (costa.get(p) ?? 0) + L); }
  });
  M.straits = M.straits.filter(([a, b]) => !M.arcSides.some(([x, y]) => (x === a && y === b) || (x === b && y === a)));
  for (const p of P) if (p.coast && p.arcs?.length && !(costa.get(p.id) > 0)) { p.coast = false; log(`${p.name} non è più costiera`); }
  return fatti;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const file = process.argv[2] ?? 'public/data/europe1881.json';
  const raw = fs.readFileSync(file, 'utf8'), M = JSON.parse(raw);
  const n = riempiBuchi(M, JSON.parse(fs.readFileSync(new URL('./riempimenti.geojson', import.meta.url), 'utf8')));
  if (n) fs.writeFileSync(file, JSON.stringify(M) + (raw.endsWith('\n') ? '\n' : ''));
  console.log(`${n} buchi riempiti`);
}
