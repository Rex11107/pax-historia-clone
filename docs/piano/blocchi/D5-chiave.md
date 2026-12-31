# D5 — Chiave cifrata, contesto ridotto, spesa visibile

Quinto punto della fase D (corte 09, voci 2, 5 e 8). Ramo `llm/chiave`. Fatto senza aspettare l'approvazione della scheda, su
richiesta del giocatore del 31 dicembre 2026. Nessuna dipendenza npm nuova.

## Chiave API (`src/storage/vault.ts`, `VaultPlugin.java`)
- Nell'app Android la cifra una chiave AES-256 dell'Android Keystore, che non esce dal dispositivo. Nel browser, o se il Keystore non
  risponde, una chiave WebCrypto non esportabile in IndexedDB.
- La voce `regnum.secret.v1` contiene solo il testo cifrato; le impostazioni (`regnum.settings.v1`) non contengono più la chiave.
- Chi aveva la chiave in chiaro: si cifra alla prima apertura. Se la cifratura fallisce, la vecchia copia resta e il gioco lo dice; una
  chiave nuova non si scrive mai in chiaro e vale fino alla chiusura.
- Dati ripristinati su un altro telefono: la chiave va reinserita, e le impostazioni lo spiegano.
- **Limite**: protegge i file e i backup, non da chi controlla il telefono già sbloccato con strumenti di sviluppo. Nel browser la
  protezione è più debole che nel Keystore.
- **Da provare a mano sul telefono**: il plugin è compilato e la logica è coperta da test, ma il Keystore vero si prova solo sull'APK.

## Contesto e spesa
| al modello | prima | dopo |
|---|---|---|
| profili delle nazioni | 37.300 caratteri | 3.800 (Italia), 13.800 (Regno Unito) |
| province per gli ordini, Italia | 10.200 | 3.200 |
| province per gli ordini, Regno Unito | 99.600 | 8.200 |

- `relevantNations`: grandi potenze, vicini, guerre, trattati, questioni aperte, protagonisti degli eventi del turno.
- `provinceIndex`: al più 260 province, prima quelle nominate nella direttiva e quelle vicine alle unità.
- Dispaccio: 900 token al più (prima 1.400), temperatura 0,6; niente margine per il ragionamento dove il provider lo spegne.
- Impostazioni → «Spesa e tetto»: prezzi per milione di token (li scrive il giocatore, il gioco non li conosce) e tetto di token per
  settimana, oltre il quale il dispaccio lo scrive il motore. Il consumo della settimana si legge nei Dispacci.

## Rimandato
Il tetto ferma il dispaccio, non la traduzione delle direttive né i dialoghi, che il giocatore avvia di sua mano.
