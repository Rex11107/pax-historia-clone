# D1 — Il mare

Scelte del giocatore (29 dicembre 2026): flotte sul modello di Hearts of Iron 4 senza il progettista di navi; navi ricercabili e
aggiornabili in porto, senza salti di serie; cambi di mestiere con la ricerca; tetto di unità per mare e per nazione; mantenimento
secondo classe e tecnologie; **il giocatore sceglie dove mandare le squadre**.

## Che cosa si è preso da HOI4 e che cosa no
- **Preso**: squadre con un compito in un mare, dominio del mare per zona, ammodernamento sullo stesso scafo, classi con ruoli.
- **Lasciato**: moduli e progettista, ammiragli, mine come sistema, portaerei. La scala è la divisione (da 2 a 10 navi), non la nave.

## Passi (una PR per passo)
| # | passo | stato |
|---|---|---|
| 1 | Mari, divisioni, squadre, cantieri, ricerche, limiti, bilancio, schermata Marina | **fatto** (`mare/flotte`) |
| 2 | Battaglie navali; dominio del mare su sbarchi, rifornimenti e stretti; l'IA muove le squadre in guerra | **fatto** (`mare/battaglie`) |
| 3 | Blocco e corsa: contratti coi neutrali, entrate dei porti, scorte | **fatto** (`mare/blocco`) |
| 4 | Equilibrio delle marine 1881-1914 con fonti (programma tedesco del 1898, Giappone, Italia) | prossimo — Sonnet |
| 5 | Mari, nomi, colori e squadre sulla mappa (anticipato: chiesto dal giocatore) | **fatto** (`mare/mappa`) |

Regole per tutti: deterministico; ancore coloniali 4 semi su 4; turno non oltre il 10% in più di `main`.

## Misure del passo 1
- Al 1° gennaio 1881 forza navale e costo di ogni nazione sono identici a prima (test).
- (Misura del passo 1.) Nel 1897, partita senza giocatore: Regno Unito 32 corazzate moderne, 16 delle quali policalibro (fonte: 30 in servizio e 22 in riserva), Francia 22.
- Traguardi storici: tengono su 4 semi; il Sudan nel seme `c` cade a febbraio 1897, due mesi prima della fascia aprile-settembre.
- Difetti noti: l'Italia cresce troppo (forza 96 nel 1899, costo 244 milioni), la Francia arriva a 100 e il Giappone cresce troppo poco: passo 4. Parte delle flotte del 1881 è stimata
  (`[~]` in `navy1881.ts`). I salvataggi vecchi ripartono dalla flotta del 1881. Una nazione annessa perde le navi.

## Misure del passo 2
- Traguardi storici su 4 semi: identici al passo 1 (nelle campagne coloniali il nemico non ha flotta).
- Guerre di prova: nella guerra russo-turca il Mar Nero passa di mano più volte e la flotta ottomana lo tiene per mesi; fra Regno
  Unito e Francia la Royal Navy perde una battaglia nel golfo di Biscaglia ma chiude Mare del Nord, Arabico e Bengala.
- La Guerra del Pacifico chiude il mare del Perù, com'era.

## Misure del passo 3
- Guerre di prova: contro la Francia l'Italia ha chiuso il 43% dei porti e perde circa 2,2 milioni a settimana; contro il Regno
  Unito la Francia arriva al 43% e perde 5,6 milioni; i corsari italiani e francesi costano al nemico 0,1-0,5 milioni.
- Traguardi storici: guerre e trattati come al passo 2 su 4 semi.
- L'IA non imbarca più su rotte già pericolose, ma perde ancora uomini quando il mare diventa nemico a viaggio iniziato.
