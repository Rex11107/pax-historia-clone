// Popolazione che cresce (corte 03, capo 8). La crescita è una funzione della data, non uno stato: niente da salvare, niente
// da migrare, e due partite alla stessa data hanno la stessa popolazione. I confronti fra province (punteggi della pace,
// scelte dell'IA, quote dei popoli) restano sui numeri del 1881.
import { GROWTH, GROWTH_DEFAULT } from '../scenario/population1881';
import type { World } from './world';

const cache = new WeakMap<object, { day: number; pop: number[] }>();

/** Abitanti di ogni provincia alla data della partita. */
export function populations(w: World): number[] {
  const c = cache.get(w.map);
  if (c && c.day === w.state.day) return c.pop;
  const years = w.state.day / 365.25;
  const f = new Map<string, number>();
  const pop = w.map.provinces.map((p) => {
    let k = f.get(p.modern);
    if (k === undefined) f.set(p.modern, (k = (1 + (GROWTH[p.modern] ?? GROWTH_DEFAULT) / 100) ** years));
    return p.pop * k;
  });
  cache.set(w.map, { day: w.state.day, pop });
  return pop;
}
export const popAt = (w: World, p: number) => populations(w)[p];
