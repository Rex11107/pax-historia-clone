# D2 — Alleanze, crisi e un mondo che si muove senza modello

Secondo sistema della fase D (corti 06 e 09; voci 9, 10 in parte, 11, 14 del verdetto della corte 06). Ramo `mondo/alleanze`.
Il giocatore il 31 dicembre 2026 ha chiesto di procedere senza aspettare l'approvazione della scheda: le scelte di gioco sono
elencate sotto, da rivedere con lui.

## Dove sta
| file | che cosa fa |
|---|---|
| `src/scenario/diplomacy1881.ts` | l'agenda: 18 trattati, 15 crisi, 29 fatti politici con data e fonte |
| `src/engine/chancery.ts` | fase «cancelleria»: agenda, proposte al giocatore, alleanze d'interesse, rinnovi, giudizi che tornano verso la base, note ufficiali |
| `src/engine/crises.ts` | fase «crisi»: ultimatum, risposta, mediazione, guerra |
| `src/ui/diplomacy-view.ts` | proposte e crisi in cima a Diplomazia, nota ufficiale e ultimatum nella pagina di una nazione |
| `scripts/sim/diplomazia.mts` | diario diplomatico di una partita: `npx tsx scripts/sim/diplomazia.mts regnum storica 1914` |

## Regole
- **Tre partite** (Impostazioni → Andamento del mondo): *storica* (predefinita: date ed esiti dell'epoca, se le condizioni reggono;
  nessuna guerra fra grandi potenze decisa dal motore), *plausibile* (date che scivolano, un esito su tre diverso, crisi e alleanze
  nuove), *libera* (niente agenda).
- **Caso d'alleanza**: un'alleanza può valere solo contro certi nemici (`Treaty.against`). La Duplice vale contro la Russia, la
  Triplice contro la Francia, l'anglo-giapponese mai da sola. Le alleanze del giocatore senza indicazione valgono contro tutti.
- **Proposte al giocatore**: sei settimane per rispondere; rifiuto e silenzio costano stima. L'alleato che ci stima propone il
  rinnovo tre mesi prima della scadenza.
- **Nota ufficiale**: ogni governo risponde subito con un punteggio leggibile, senza chiave API; un rifiuto si ritenta dopo otto settimane.
- **Ultimatum**: tre settimane; si chiedono scuse, un'indennità (quattro settimane di entrate) o una provincia di confine rivendicata.
  Dopo un rifiuto, due settimane per scegliere fra guerra, mediazione e ritirata (−4 stabilità). Uno ogni sei mesi, e ogni tre anni
  contro lo stesso Stato.
- **Terzi**: una grande potenza può mediare o schierarsi, una volta per crisi.
- **Giudizi**: un punto a trimestre verso la base (1881 più i legami di oggi).

## Scelte da rivedere col giocatore
- La partita storica è quella predefinita, anche per i salvataggi già iniziati (i trattati passati da più di due anni non arrivano).
- Agenda ed esiti finiscono nel 1912: la crisi del luglio 1914 non c'è, perché con le alleanze di oggi aprirebbe una guerra generale
  che il gioco non sa ancora chiudere.
- Tutte le soglie e gli effetti in punti sono nostri. Le date segnate [m] vengono dalla memoria e vanno ricontrollate.

## Rimandato
Trattati segreti, neutralità e consultazione come tipi a sé; Rumelia orientale autonoma; Convenzione di Cipro, garanzie di Svizzera e
Lussemburgo, Afghanistan protettorato (corte 06, voce 10).
