// Che aspetto dare al gioco, dalle misure della finestra: deciso qui e in nessun altro posto. Il CSS legge `data-layout`
// sull'elemento radice, il codice legge `layout()`.

export type Layout = 'telefono' | 'orizzontale' | 'tablet' | 'computer';

/** Telefono: pannello dal basso. Gli altri: pannello di lato (stretto su telefono coricato e tablet, sempre aperto su computer). */
export function layoutOf(w: number, h: number): Layout {
  if (h < 560 && w > h) return 'orizzontale';
  if (w < 700) return 'telefono';
  return w < 1100 ? 'tablet' : 'computer';
}

export const layout = (): Layout => layoutOf(window.innerWidth, window.innerHeight);
/** Il pannello sta di lato? */
export const sideways = () => layout() !== 'telefono';

/** Segue la finestra (rotazione, finestra ridimensionata, schermo pieghevole); `changed` a ogni cambio di aspetto. */
export function followLayout(changed: () => void) {
  let now: Layout | '' = '';
  const update = () => {
    const l = layout();
    if (l === now) return;
    now = document.documentElement.dataset.layout = l;
    changed();
  };
  window.addEventListener('resize', update);
  update();
}

export type TextSize = 'normale' | 'grande' | 'massima';
export const TEXT_SIZES: [TextSize, string][] = [['normale', 'Normale'], ['grande', 'Grande'], ['massima', 'Molto grande']];
export const setTextSize = (t: TextSize = 'normale') => { document.documentElement.dataset.testo = t; };
