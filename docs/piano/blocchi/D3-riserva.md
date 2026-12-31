# D3 — Riserva istruita e mobilitazione vera

Terzo sistema della fase D (corte 01, capo 2, voce 15; corte 03: la riserva è un pozzo di spesa in pace). Ramo `guerra/riserva`.
Fatto senza aspettare l'approvazione della scheda, su richiesta del giocatore del 31 dicembre 2026.

## Prima e dopo
Prima la mobilitazione moltiplicava costo e leva, ma non richiamava nessuno: i corpi restavano quelli di pace. Ora chi finisce la
ferma passa in riserva, e la mobilitazione lo richiama nella sua unità.

## Regole (`src/engine/levy.ts`, dati in `src/scenario/levy1881.ts`)
- **Riserva** = esercito di pace ÷ anni di ferma × anni di riserva. Fonte: Köppen e Gleichen, «The Armies of Europe», 1890.
  Controllo: Russia 750.000 + 838.000 nella partita, contro 1,8 milioni nel libro; Austria 0,83 milioni contro 0,78 di prima linea.
- **Piede di guerra**: parziale 135%, generale 200% del piede di pace, mai oltre quanto regge la riserva. Tre settimane per riempirsi in
  patria (5% al giorno), al ritmo dei complementi oltremare.
- **Smobilitazione**: metà dei richiamati torna a casa ogni settimana. Nessuno sparisce.
- **Costo**: gli uomini in più si pagano da sé, e il sovrapprezzo scende da ×1,5 e ×2,2 a ×1,1 e ×1,2. In tutto la mobilitazione costa
  quasi come prima.
- **Politica nuova**, «Riserva istruita»: trascurata (−6% di spesa, metà istruzione), richiami ordinari, grandi manovre (+12%, +40%).
- **Senza leva obbligatoria** (Stati Uniti, stati africani e asiatici, Cina): nessuna riserva, tutto come prima. Così le campagne
  coloniali già tarate non cambiano.
- **IA**: decide la mobilitazione sul piede di pace delle due parti, altrimenti oscillerebbe riempiendosi.
- **Allarme di confine**: conta le tre province più affollate. Le guarnigioni cinesi sparse tenevano in allarme la Russia dal primo giorno.

## Misure (`npx tsx scripts/sim/mobilitazione.mts GER-FRA ITA-AUH`)
Germania 372.000 → 677.000 uomini in due settimane; Francia 417.000 → 735.000; Italia 174.000 → 338.000.
I traguardi coloniali restano al loro posto (Sudan: luglio 1898 sul primo seme, contro il settembre 1898 della storia).

## Salvataggi
Versione 8: le partite vecchie ricevono la riserva calcolata dall'esercito che hanno.

## Da rivedere
Paesi Bassi, Spagna, Portogallo, Svezia e Giappone sono stimati [~]; gli altri hanno una fonte (`levy1881.ts`). Le ferrovie non hanno ancora un limite di transito (corte 01, voce 16).
