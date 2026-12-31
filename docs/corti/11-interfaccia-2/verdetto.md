# Corte 11 — Aspetto, impostazioni e governo della partita: verdetto

> **Dichiarazione**: accusa, difesa e verdetto sono scritti nella stessa sessione dallo stesso modello, in quest'ordine. A differenza della corte 10, le prove sono schermate e misure, non solo lettura del codice. Tre richieste vengono dal giocatore e la corte non le discute, ne decide solo la forma: mappa diplomatica a colori, impostazioni in una tenda a scomparsa, aspetto diverso per telefono, tablet e computer.

I tre giurati: (1) chi gioca sul telefono in autobus, (2) chi viene da Hearts of Iron 4, (3) chi dovrà mantenere il codice.

## A. Capo per capo

| capo | esito | che cosa si fa |
|---|---|---|
| 1 | **confermato** | Il fondo della mappa si dipinge una volta e poi si sposta (fatto prima della corte: 15–21 ms per fotogramma). |
| 2 | **confermato** | I confini si rifanno solo se è cambiato un padrone; l'animazione ridisegna e basta. |
| 3, 4 | **confermati** | Quattro aspetti scelti dalle misure della finestra e aggiornati se cambia: *telefono* (pannello dal basso), *telefono in orizzontale*, *tablet* e *computer* (pannello di lato). Una soglia sola fra basso e lato: 700 px di larghezza, o schermo più basso di 560 px in orizzontale. Su telefono e tablet il pannello di lato si chiude. |
| 5 | **confermato** | La camera conosce la parte libera dello schermo e tiene lì il suo centro. |
| 6 | **confermato con la riserva della difesa** | Un bottone «Carta» con quattro viste (politica, diplomatica, etnie, mari) e tre livelli (rilievi, risorse, opere). Diplomazia e Marina accendono da sole la loro vista. |
| 7 | **confermato** | La mappa diventa la schermata: con Diplomazia aperta si colora per *relazioni*, *guerre* o *alleanze*, con la legenda. Un tocco su un paese apre la sua pagina, e la mappa passa alle sue relazioni. L'elenco si raggruppa (guerra, trattati, grandi potenze, vicini) e gli altri stanno chiusi. Parole al posto dei numeri; il numero resta nella pagina della nazione. |
| 8 | **confermato** | Tenda che entra da destra sopra qualunque scheda, con cinque sezioni che si aprono una alla volta: Partite, Regole della partita, Schermo, Modello AI, Aggiornamenti. Tutto si salva da solo. L'avviso della chiave apre direttamente la sezione giusta. |
| 9 | **confermato** | Interruttore nella sezione Schermo. |
| 10 | **confermato con la riserva della difesa** | «Leggi e decreti» diventa una sezione a sé, col saldo in cima. Le risorse passano al Commercio. Una barra delle sezioni sta in cima a ogni pagina del Governo. |
| 11 | **confermato** | Le spiegazioni lunghe si aprono a richiesta («Come funziona»). |
| 12 | **confermato con la riserva della difesa** | Senza chiave la settimana parte subito, tranne quando c'è una decisione urgente: allora la finestra la elenca. Con la chiave la finestra resta. |
| 13 | **confermato** | Bersagli di almeno 40 px sugli schermi a tocco; tre dimensioni del testo. `user-scalable=no` resta. |
| 14, 15 | **confermati** | Corretti. |

## B. Ciò che nessuna delle due parti ha detto

1. (telefono) **Il tasto indietro di Android** chiudeva il gioco anche con una scheda aperta. Deve chiudere prima la tenda, poi il pannello.
2. (Hearts of Iron) **I numeri in alto non portano da nessuna parte**: toccando il tesoro ci si aspetta il bilancio.
3. (manutenzione) La soglia di 900 px era scritta in sei punti fra CSS e codice: l'aspetto va deciso in un posto solo.

## C. Respinto

- **Rifare i colori o il carattere**: nessuna prova d'intralcio.
- **Sostituire le emoji delle sezioni con disegni**: le stesse icone stanno sulla mappa, cambiarle a metà confonde. Si può riaprire per tutte insieme.
- **Livelli di semplicità (principiante/esperto)**: due giochi da mantenere. Meglio chiudere i dettagli.

## D. I voti (1-10, prima dell'intervento)

| | aspetto | chiarezza | comodità su schermi piccoli | manutenibilità |
|---|---|---|---|---|
| Telefono | 8 | 5 | 4 | — |
| Hearts of Iron 4 | 7 | 4 | 6 | — |
| Codice | — | — | 5 | 6 |

## E. Come si verifica

Le stesse schermate, sugli stessi quattro schermi: la mappa si vede sempre per almeno un terzo; nessun elemento esce dal pannello; nessun pulsante sotto i 40 px al tocco; il paese scelto cade nella parte libera. Le regole dei colori (`src/ui/diplo-map.ts`) e delle misure (`src/ui/layout.ts`) hanno test propri.
