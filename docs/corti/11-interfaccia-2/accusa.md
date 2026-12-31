# Atto d'accusa: aspetto, impostazioni e governo della partita

Imputati: `src/ui/`, `index.html`. Prove: 48 schermate prese su quattro schermi (telefono 390×844, telefono in orizzontale 844×390, tablet 820×1180, computer 1440×900), misure dei tempi col processore rallentato di 4 volte, lettura del codice. Nessuna schermata ha dato errori di programma.

| capo | gravità | accusa e prova |
|---|---|---|
| 1. La mappa si trascina a scatti | critica | Ogni fotogramma ridisegnava il mondo intero: 508–1119 ms. |
| 2. Ogni clic ricostruisce i confini | media | `afterStateChange` chiama `refreshPolitical` (106 ms) anche per una firma, una nomina o una ricerca che non sposta un confine. Durante l'animazione del turno `invalidate` ricalcola i mari a ogni fotogramma. |
| 3. Telefono in orizzontale: il gioco non si gioca | critica | Il pannello copre il 64% di 390 px: restano 15 px di mappa e quattro righe di testo. |
| 4. Tablet trattato da telefono | alta | A 820 px il pannello sale dal basso a tutta larghezza, con righe di un metro e mezza mappa coperta. Sotto i 900 px esiste un solo aspetto. |
| 5. Col pannello aperto si guarda il paese sbagliato | alta | La camera sta al centro dello schermo intero: con l'Italia al centro e una scheda aperta, nella parte libera si vede la Germania. |
| 6. Cinque bottoni impilati sulla mappa | media | Rilievi, Risorse, Opere, Etnie e Mari occupano la colonna sinistra, e con una scheda aperta il quinto sparisce sotto il pannello. |
| 7. Diplomazia: un muro di testo e una colonna di numeri | critica | La scheda si apre con l'elenco in prosa di circa 80 Stati soggetti ad altri. Poi duecento nazioni con un numero da −100 a 100. Chi è alleato di chi, o in guerra con chi, sulla mappa non si vede. |
| 8. Impostazioni: una pagina sola e lunga | alta | Chiave API, prezzi, regole della pace, mondo, colonie, aggiornamenti e partite in fila. «Carica partita», la voce più usata, è l'ultima. Le regole della partita stanno in mezzo ai dati tecnici. Il testo scritto si perde se si chiude senza «Salva». |
| 9. L'interruttore delle animazioni non esiste | bassa | `settings.animate` si legge a ogni turno, ma nessuna schermata permette di cambiarlo. |
| 10. Governo: le leve sono sepolte | alta | Imposte, esercito, riserva, marina, ferrovie e stampa stanno in fondo al Bilancio, dopo 12 righe di conti, il debito e le risorse. Le risorse stanno nel Bilancio e non nel Commercio. Per passare da una sezione all'altra si torna ogni volta alla pagina iniziale. |
| 11. Spiegazioni sempre aperte | media | Politica, Costruzione e Bilancio ripetono ogni volta paragrafi di 40–80 parole che si leggono una volta sola. |
| 12. Un tocco in più a ogni settimana | alta | «Fine settimana» apre sempre la finestra delle direttive, anche senza chiave API, quando il campo è disattivato: 52 conferme inutili all'anno. Non dice che cosa resta da decidere. |
| 13. Bersagli piccoli e testo fisso | media | Fino a 22 pulsanti più bassi di 36 px in una schermata (Colonie), e il testo non si può ingrandire (`user-scalable=no`). |
| 14. Nomi e forze sovrapposti | bassa | Da vicino il nome della provincia («Udine») finisce sopra la forza dell'unità («29k»). |
| 15. Testi superati | bassa | La prima schermata promette «Europa e Mediterraneo»: la mappa è il mondo. |
