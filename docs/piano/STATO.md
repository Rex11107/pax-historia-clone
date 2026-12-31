# Stato del lavoro

Aggiornato al 31 dicembre 2026: **prestazioni e interfaccia rifatte** (corte 11); la fase D è finita. Si aggiorna alla fine di ogni blocco (vedi `README.md`, sezione 6).

## In breve

- **Gioco**: Regnum Historia, grande strategia dal 1° gennaio 1881. TypeScript, Vite, Capacitor; APK nelle Releases.
- **Ultima release**: v0.1.121 (prestazioni #64, corte 11 #65, firma dell'APK #66). Fino alla v0.1.118 ogni versione aveva una firma diversa: per passare alla v0.1.120 o dopo serve disinstallare una volta, esportando prima la partita. La chiave sta nella cache di Actions, che può scadere dopo 7 giorni senza build: la soluzione definitiva sono i segreti `ANDROID_KEYSTORE_*`, già previsti dal workflow.
- **Prossimo**: rivedere col giocatore le scelte dei blocchi D2-D5 (sono elencate in ogni scheda), poi i sospesi: ultimo elenco in [`D-sistemi-nuovi.md`](blocchi/D-sistemi-nuovi.md)

## Nomi delle province (ramo `dati/nomi`, 28 dicembre 2026)

Le 600 province con un punto cardinale o un numero nel nome hanno ora un nome mostrato al giocatore (`src/scenario/nomiProvince.ts`,
`placeName`). La mappa non cambia e il nome della mappa resta l'identificativo per scenari e salvataggi: chi scrive un testo per il
giocatore usa `placeName`, chi confronta province usa `p.name`. Fonte e certezza per voce in `docs/dati/nomi-province.csv`
(298 verificate su GeoNames o Natural Earth, 213 toponimi scelti a mano, 89 in terre senza centri: da ricontrollare).

## Prestazioni e interfaccia (31 dicembre 2026)

- **Mappa** (#64): il fondo si dipinge su una tela più grande dello schermo (`paintBase`, `blitBase` in `mapview.ts`) e trascinando si sposta quella. Chi aggiunge qualcosa di disegnato nel fondo lo metta anche in `baseKey()`, altrimenti non si aggiorna.
- **Turno** (#64): da 195 a 117 ms di media. Per ottimizzare senza cambiare il gioco: `scripts/sim/profilo.mts` (dove va il tempo) e `scripts/sim/impronta.mts` (stesse righe prima e dopo).
- **Interfaccia** (corte 11, `docs/corti/11-interfaccia-2/verdetto.md`): l'aspetto si decide solo in `src/ui/layout.ts`; carta diplomatica in `src/ui/diplo-map.ts`; impostazioni in `src/ui/settings-view.ts`; «Leggi e decreti» separate dal Bilancio.

## PR aperte

Nessuna.

Le PR #28-#66 sono unite (A1 e A2 sono in `main` dalla #31, A3 dalla #33, B1-B4 dalla #34 alla #37, fase C dalla #38).

## Blocchi

Il piano completo e le sue ragioni sono in [`docs/corti/PIANO.md`](../corti/PIANO.md).

| blocco | corti | ramo | stato |
|---|---|---|---|
| Fase 1 — mappa mondiale | — | — | fatto |
| Fase 2 — struttura dei motori (passi 1-6) | — | — | fatto |
| A1 — guerra e IA | 01, 02 | `fix/a1-guerra` | fatto (#29, in `main` con #31) |
| A2 — economia, costruzione, ricerca | 03, 04 | `fix/a2-economia` | fatto (#30, in `main` con #31) |
| A3 — salvataggi, aggiornamenti, sicurezza | 08, 09, 10 | `fix/a3-salvataggi` | fatto (#33) — [scheda ed esito](blocchi/A3-salvataggi.md) |
| B1 — una sola pace | 07, 02, 00 | `fix/b1-pace` | fatto (#34) — [scheda ed esito](blocchi/B1-pace.md) |
| B2 — diplomazia coerente | 06 | `fix/b2-diplomazia` | fatto (#35) — [scheda ed esito](blocchi/B2-diplomazia.md) |
| B3 — politica che conta | 05 | `fix/b3-politica` | fatto (#36) — [scheda ed esito](blocchi/B3-politica.md) |
| B4 — coloniale, passi 1-3 | 00 | `fix/b4-coloniale` | fatto (#37) — [scheda ed esito](blocchi/B4-coloniale.md) |
| **C — bilanciamento** | 00-05 | un ramo per area | **fatto**: intelligenza (#38), correzioni piccole (#39), guerra (#40), politica (#41), costruzione e ricerca (#42), coloniale prima parte (#43), economia (#48), costi delle opere (#49), coloniale seconda parte (#50), rifornimenti: **finito** — [scheda](blocchi/C-bilanciamento.md) |
| D — sistemi nuovi | varie | un ramo per sistema | fatta: [D1 mare](blocchi/D1-mare.md) finito, [D2 alleanze](blocchi/D2-alleanze.md) e [D3 riserva](blocchi/D3-riserva.md), [D4 agenda](blocchi/D4-agenda.md), [D5 chiave](blocchi/D5-chiave.md) — [scheda](blocchi/D-sistemi-nuovi.md) |

## Misure di riferimento (dopo C, politica)

Governi in 19 anni (`governi.mts`, semi `regnum` e `b`): Italia 8-12, Francia 15-21 (dal 28 dicembre), Regno Unito 4-10, Spagna 6-8, Paesi Bassi 6-7, Belgio 4-5, Russia 6 (con l'assassinio di Alessandro II).

Servono a capire se un blocco ha rotto o rallentato qualcosa.

| misura | valore |
|---|---|
| test | 213 in 23 file, tutti verdi |
| determinismo | 260 turni identici |
| invarianti (`--fasi --caos` compreso) | 0 violazioni |
| turno medio nel rapporto 1881-1899 | 168 ms contro 159 di `main` sulla stessa macchina (rifornimenti 71, economia 32, piani 17): assedi e guerre coloniali più lunghe. I tempi assoluti dipendono dalla macchina: per un confronto si misura `main` sulla stessa macchina (`docs/piano/README.md`, sezione 7) |
| guerre nel rapporto 1881-1899 | 14 dichiarate, 15 paci (con la Guerra del Pacifico); Francia-Tunisi febbraio-luglio 1881; Samori protettorato nell'aprile 1887; la riconquista del Sudan dal luglio 1898; tre paci «senza condizioni» (Regno Unito con Bornu e Buganda, Francia col Uassulu nel 1882) |
| versione dei salvataggi | `SAVE_VERSION = 6` in `src/engine/migrate.ts`: chi cambia la forma dello stato aggiunge un passo e alza il numero |
| politica, 19 anni (`scripts/sim/governi.mts`) | Francia 17 governi, Paesi Bassi 18, Belgio 11, Regno Unito 5, Italia 1, Spagna 1, Russia 0 crisi: vedi la scheda B3 |
| risparmio in pace nel 1881 (saldo/entrate) | Regno Unito 6%, Francia 5%, Germania 8%, Russia 5%, Austria-Ungheria 5%, Italia 5%, Stati Uniti 15%; fino al 1899 fra 0 e 13% (`scripts/sim/bilanci.mts`) |
| casse e debito del mondo a fine 1899 | 6075 M e 110.706 M (seme `regnum`; prima 314.179 e 26.504) |
| Guerra del Pacifico | ancora di Ancón, esercito cileno davanti a Lima, occupazione dopo una sosta: finisce nell'ottobre 1881 su 4 semi, col Perù che cede Tarapacá e Arica. Per il 1883 servono armate e un fronte (fase D, sistema 16 della corte 01) |
| traguardi coloniali (`scripts/sim/traguardi.mts`, 4 semi) | Tunisi 1881, Tel el-Kebir 1882, Khartum 1885, Congo 1885, Samori 1887-1890, Sudan aprile-settembre 1897: tutti 4 su 4 (il Congo in un seme a marzo 1886); 8-10 guerre coloniali, 0 paci senza condizioni, al più 2,4 anni senza eventi coloniali |

## Voti delle corti (1-10)

Mappa 7,6 · LLM 6,8 · Interfaccia 6,4 · Guerra 5,7 · Economia 5,6 · Costruzione e ricerca 5,1 ·
Intelligenza 5,0 · Pace 4,9 · Diplomazia 4,8 · Politica 4,5.

Filo comune delle critiche: il mondo è fermo al 1881; le conseguenze non costano; il giocatore è immune o privilegiato.

## Dove stanno le cose

| cosa | dove |
|---|---|
| regole per chi scrive codice | `AGENTS.md` |
| specifica del gioco | `docs/SPEC.md` |
| corti (accusa, verdetto) e piano | `docs/corti/` |
| rapporto di simulazione 1881-1899 | `docs/rapporti/1881-1899.md` |
| turno e ordine delle fasi | `src/engine/turn.ts` (`WEEKLY_PHASES`, `runTurn`) |
| contabilità (unico punto che scrive casse e debito) | `src/engine/ledger.ts` |
| bilancio, politica di spesa dell'IA | `src/engine/economy.ts` |
| credito, insolvenze | `src/engine/credit.ts` |
| bilanci del 1881 e loro fonti | `src/scenario/finance1881.ts` (coefficienti: `scripts/sim/tara-bilanci.mts`) |
| crescita della popolazione | `src/engine/population.ts` |
| invarianti dello stato | `src/engine/invariants.ts` |
| IA delle nazioni | `src/engine/ai.ts` |
| campagne coloniali dell'IA | `src/engine/campaign.ts` |
| guerra, ordini, rotte navali | `combat.ts`, `orders.ts`, `sea.ts` |
| pace, diplomazia, soggetti | `peace.ts`, `diplomacy.ts`, `vassals.ts` |
| politica interna | `politics.ts`, `ministers.ts` |
| colonie e peso coloniale | `colonial.ts`, `ethnic.ts` (`colonialWeight`) |
| dati del 1881 | `src/scenario/` |
| modello linguistico | `src/llm/` |
| salvataggi, impostazioni, aggiornamenti | `src/storage/storage.ts`, `src/engine/migrate.ts`, `src/game.ts`, `src/update.ts` |
| interfaccia | `src/ui/` |
| test | `tests/*.test.ts`, mappa e ricerca per nome in `tests/helpers.ts` |
