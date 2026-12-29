# C — Bilanciamento

Si fa dopo i blocchi A e B. **Una partita di misura dopo ogni intervento**: il rapporto 1881-1899
(`scripts/sim/storia.mts`) prima e dopo, confrontato nella descrizione della PR. Un ramo per area
(`bil/economia`, `bil/guerra`…), un intervento per commit.

I dettagli sono nella sezione «Da fare nella fase di bilanciamento» di ciascun verdetto (`docs/corti/NN-…/verdetto.md`).
Quasi tutto è 🔴: si cambiano numeri che muovono l'intera simulazione.

| area (corte) | interventi | misura |
|---|---|---|
| ~~Economia (03)~~ fatto (ramo `bil/economia`, esito in fondo) | punti 6-11 del verdetto | `scripts/sim/bilanci.mts` |
| ~~Guerra (01)~~ fatto (#40, esito sotto) | fuoco tecnologico; malattia e clima; rifornimento per km; occupazione dopo una sosta; assedi a contatore; artiglieria proporzionata | battaglie e perdite plausibili nelle guerre del rapporto |
| ~~Intelligenza (02)~~ fatto (#38, esito sotto) | piano per gruppi con un obiettivo per fronte; guarnigioni; arruolamento a debito. Dopo B4: il Cile manda l'esercito sull'altopiano (Tarma), dove muore senza rifornimenti, e perde la Guerra del Pacifico nel 1881; con il Regno Unito in guerra coloniale pianificano anche i trenta Stati indiani (141 ms a turno contro 106) | nessun fronte sguarnito; Guerra del Pacifico verso il 1883 (l'ancora di Ancón c'è già, `War.resistance`); tempo del turno di nuovo vicino a `main` |
| ~~Coloniale (00)~~ fatto: regolamento di Berlino (#43), campagne e Sudan (ramo `bil/coloniale-2`, esito in fondo) | `scripts/sim/traguardi.mts` su 4 semi: 0 paci senza condizioni (dopo B4: 0-3 per seme), 0 fasi ripetute; Sudan compiuto (dopo B4: mai) |
| ~~Politica (05)~~ fatto (#41, esito sotto) | frequenza delle crisi per paese: troppe nei Paesi Bassi e in Belgio (legislatura di 2 anni), nessuna in Italia, Spagna (manca il turno) e Russia; Belgio col Congo −2,6 di stabilità (obiettivo meno di −2) | `scripts/sim/governi.mts`: governi per paese vicini a quelli storici (scheda B3, tabella delle misure) |
| ~~Costruzione e ricerca (04)~~ fatto (#42, esito sotto) | IA che costruisce per valore, patti dell'IA, velocità legata alla massa economica, conoscenze del 1881 per paese; costi e tempi delle opere rifatti dopo l'economia (ramo `bil/opere`, esito in fondo); `provinceCapacity` resta (decisione sotto) | `scripts/sim/costruzione.mts` |

**Prima di cominciare**: rileggere in `STATO.md` le misure di riferimento e tenerle aggiornate dopo ogni intervento.

## Esito dell'area intelligenza (ramo `bil/ia`, 19 novembre 2026)

| punto del verdetto 02 | com'è stato fatto |
|---|---|
| 10, prestazioni | `planNation`: forza per provincia calcolata una volta, fronte e bersagli cercati solo intorno alle province nemiche (prima tutta la mappa per ognuna delle trenta nazioni al seguito del Regno Unito), alleanze in cache, Dijkstra fermato a 45 giorni. `updateSupply`: mappa dei belligeranti in cache finché non cambiano controllori, opere, logistica o posizioni nemiche. Primo commit identico al bit a `main` dopo 600 turni |
| 7, piano per gruppi | stima con la formula del combattimento (`attackPower`, `defensePower` in `combat.ts`); si attacca con 1,5 volte la difesa; chi non basta si concentra accanto al bersaglio (`concentramento`); bersagli pesati col rifornimento e con la capienza della provincia; chi è logoro si ritira dove arrivano i rifornimenti (`ritirata`) |
| 8, guarnigioni | la capitale non resta vuota e sul confine con un rivale maggiore in pace resta un corpo, al più un quarto dell'esercito, per chi ha almeno quattro unità |
| 9, arruolamento | forze del teatro (nemici a tre passi dalle nostre terre); in guerra difensiva si arruola a debito fino a `WAR_DEBT_YEARS` = 4 anni di entrate |
| 11, concentrazione ai confini | `borderAlert`: in pace, più di 30.000 uomini stranieri non alleati sul confine, metà del nostro esercito e il 40% del loro → mobilitazione parziale e un evento; in 300 turni del seme `b` scatta due volte (Russia-Qing nel 1881, Bolivia-Cile a guerra finita) |
| rifornimenti | con una marina almeno media riforniscono anche i porti occupati (il Cile a Iquique e Arica) |
| scenario | l'esercito cileno al 1° gennaio 1881 è diviso: 26.000 a Cañete, 8.000 a Tacna, il resto a Santiago; Pisco e Cañete occupate |

Test nuovi in `tests/ia.test.ts` (7). Tempo: 163 ms a turno contro 189 di `main`; `piani` da 42 a 15.

**Non raggiunto**: la Guerra del Pacifico finisce ancora nel settembre 1881 (4 semi su 4). Le unità prendono una
provincia indifesa appena ci entrano, quindi i corpi delle due parti razziano le retrovie del nemico invece di
tenere un fronte; il Cile perde Tarapacá e Iquique a un'unità boliviana di 4.000 uomini. È il punto «occupazione
dopo una sosta» dell'area guerra (01), da fare per prima.

## Correzioni piccole (ramo `fix/c-piccole`, 19 novembre 2026)

| correzione | com'è stata fatta | misura |
|---|---|---|
| cessioni | `applyDemand` calcola i resti piccoli staccati dalla capitale (prima `checkCession` senza `antiGore` non li calcolava e restavano exclavi del perdente) | test in `pace.test.ts`, fallisce su `main` (Finnmark (est) restava svedese) |
| Belgio col Congo (politica, 05) | `COLONIAL_STABILITY` = 0,5: sulla stabilità un suddito coloniale pesa la metà del suo peso sul bilancio. Salvataggi alla versione 4 (il riferimento `ethnicBase` si ricalcola) | da −2,6 a −1,4 (obiettivo: meno di −2) |
| Samori (coloniale, 00) | `LOCAL_STANCE.notBefore`: nessun protettorato prima del 1886. `stanceRefusal` unico per trattato, imposizione e **pace**: la richiesta di vassallaggio nella pace scavalcava le posizioni dei regni locali | protettorato fra il 1888 e il 1889 su 4 semi (prima: 1882) |

**Rimane una decisione del giocatore**: la Triplice Alleanza (1882) non può nascere con la regola delle alleanze
incompatibili (scheda B2): eccezione per le alleanze difensive, o fase D.

## Esito dell'area guerra (ramo `bil/guerra`, 21 novembre 2026)

| punto del verdetto 01 | com'è stato fatto |
|---|---|
| 10, occupazione e assedio | `besiege` in `orders.ts`: una provincia nemica senza difensori passa di mano dopo `OCCUPY_DAYS` = 3 giorni di sosta, una terra di nessuno dopo `NOBODY_DAYS` = 7, una fortezza dopo `SIEGE_DAYS_PER_LEVEL` = 30 giorni a livello (evento `siege`); chi passa senza fermarsi non prende nulla; la battaglia vinta non vale più la provincia; un ordine d'attacco resta attivo finché la provincia non è presa. L'IA soccorre le proprie province dove il nemico è entrato. L'interfaccia mostra «occupa X: d/n giorni» |
| 8, divario di fuoco | `firepower` in `combat.ts` (retrocarica 0,35, ripetizione 0,2, mitragliatrice 0,3, cannoni d'acciaio 0,15, tiro rapido 0,15, senza fumo 0,1): le perdite inflitte si moltiplicano per il rapporto di fuoco. Regno Unito 1,5 contro 1,0 dei regni africani; fra europei non cambia nulla |
| 11, ritirata ordinata | `disengage`: un'unità in battaglia con un ordine di marcia si sgancia verso la provincia amica più vicina alla meta, pagando l'inseguimento e un po' di morale |
| 12, armi | l'artiglieria vale fino a un cannoniere ogni due fanti (`artEfficiency`); la cavalleria nemica infligge fino al 10% a chi ripiega (`PURSUIT_LOSS`); mantenimento per arma (`UPKEEP_ARM`: cavalleria 1,4, artiglieria 1,5) |
| 9, febbri | `tropicalSickness` in `supply.ts`: 0,15% al giorno per le truppe di una nazione temperata in campagna fra i tropici, sotto montagne e deserti esclusi; chinino e medicina tropicale la riducono |
| 13, fronte | in una provincia combattono al più il doppio della sua capienza, mai meno di 40.000 uomini |

Test nuovi in `tests/guerra.test.ts` (8). Traguardi su 4 semi: Tunisi fra aprile e ottobre 1881; Samori protettorato
nel 1887 in due semi (storico), nel 1890 e nel 1894 negli altri; il Congo compiuto in un seme (1898); guerre coloniali
11-15 per seme (prima 8-11), paci senza condizioni 1-3.

**Non fatto**: il rifornimento per km e terreno e le province occupate «non subito retrovia» (punto 9, seconda
parte): cambiano la mappa dei rifornimenti di tutte le guerre e vanno misurati da soli. **Guerra del Pacifico**:
finisce fra gennaio e febbraio 1882 (prima settembre 1881); per arrivare ad Ancón servono armate e un fronte (fase D).

## Esito dell'area politica (ramo `bil/politica`, 21 novembre 2026)

| punto del verdetto 05 | com'è stato fatto |
|---|---|
| 10, frequenza dei governi | `halfRenewal` (Paesi Bassi, Belgio: si rinnova metà Camera); `crisisScale` (Belgio 0,3, Paesi Bassi 0,4); `cabinetYears` (Italia 1,3, Francia 2,5, Regno Unito 5, Spagna e Portogallo 3,5): crisi di gabinetto anche con la maggioranza, col capo successivo della stessa maggioranza; `turno` (Spagna, Portogallo): la Corona chiama l'opposizione dinastica, che fa le elezioni; con le elezioni fatte (`managed` ≥ 20) la fiducia guarda la Camera più del paese; un rimpasto con lo stesso capo non è un nuovo governo. Capi dopo il 1885 con gli anni (`LEADER_YEARS`) |
| capo 6, prima situazione | `POLITICAL_EVENTS`: l'assassinio di Alessandro II (13 marzo 1881, cade Loris-Melikov, Ignat'ev all'Interno) e Tolstoj (giugno 1882) |
| 11, la politica sente la pace | `peaceVerdict`: chi cede, paga o si sottomette −8 di luna di miele, chi guadagna +4, chi attacca e non ottiene nulla −4 |
| 9, stanchezza | `baseWeariness`: 0,06 a settimana invece di 0,3 per una grande potenza contro soli Stati minori |
| 13, nazionalità (prima parte) | perdere popoli altrui non dà più stabilità (era fino a +3) |

**Misure** (`governi.mts`, semi `regnum` e `b`; storia fra parentesi):

| paese | governi | prima | storia |
|---|---|---|---|
| Italia | 8-12 | 1 | una dozzina |
| Francia | 14-15 | 17 | una ventina |
| Regno Unito | 4-10 | 5 | 7 |
| Spagna | 6-8 | 1 | 8 (turno) |
| Paesi Bassi | 6-7 | 18 | 6-7 |
| Belgio | 4-5 | 11 | 5 |
| Russia | 6, 4 crisi | 1, nessuna | almeno una crisi (1881) |

In Italia la sequenza esce storica: Cairoli, Depretis dal 1881 al 1887, Crispi, Giolitti. Test nuovi in
`politica.test.ts` (7).

**Errore trovato**: un posto ministeriale vuoto assegnato a `undefined` faceva divergere la partita dal salvataggio
(ordine dei posti). Corretto in `ministers.ts` con `delete`.

**Non fatto**: ancoraggi elettorali e tendenze strutturali (punto 12), partiti nazionali legati alle loro terre
(punto 13, seconda parte), ministri fino al 1900 e parlamenti composti (punto 14).

## Esito dell'area costruzione e ricerca (ramo `bil/costruzione`, 26 novembre 2026)

Misura: `scripts/sim/costruzione.mts` (nuovo; 19 anni, seme `regnum`, solo non giocanti). Prima → dopo:

| indicatore | prima | dopo |
|---|---|---|
| province con opere, Russia / Spagna / Paesi Bassi / Giappone / Impero ottomano | 57→59 / 18→19 / 14→14 / 11→15 / 10→17 | 57→74 / 18→47 / 14→41 / 11→41 / 10→45 |
| livelli di porto a fine periodo, Francia / Italia / Giappone | 22 / 15 / 7 | 33 / 41 / 40 |
| conoscenze al 1899 (le tecniche sono 62): Germania, Francia / Russia, Italia / Spagna / Impero ottomano / Giappone | 62, 62 / 59, 59 / 53 / 23 / 23 | 61, 60 / 50, 53 / 40 / 28 / 21 |
| patti di ricerca fra non giocanti | 0 | 1-3 in 19 anni |
| tempo della simulazione di 19 anni | 3 min 01 | 2 min 35 |

| punto del verdetto 04 | com'è stato fatto |
|---|---|
| 8, IA che costruisce | per ognuna delle 40 province più popolose (pesate col peso coloniale) tutte le opere possibili, porti compresi, con valore per milione speso, un po' di rumore deterministico e le sei migliori provate nell'ordine; fortezze sul confine coi rivali, bellica se la logistica è corta, miniere dove c'è il minerale |
| 9, velocità e massa | `baseSpeed` in `research.ts`: (0,45 + industria/200) × (0,6 + 0,4 × √(entrate/30)); un paese povero va più piano, l'industria rende meno al margine |
| 10, conoscenze per paese | `KNOWN_1881_EXTRA` (USA: pezzi intercambiabili e telefono; Germania: Thomas; Giappone, Impero Qing, Impero ottomano: retrocarica e telegrafo); date di pezzi intercambiabili (1860), telefono (1877), cherosene (1865, `start` 30) |
| 13, patti dell'IA | `aiCollab`: chi avvia una ricerca la propone a un alleato o a un partner commerciale con `collabScore`, il 40% delle volte |
| 15, prestazioni | `hasRes` scorre solo le province controllate (`controlled`, ora esportata) |
| 16, dati | «Bonifica integrale» (Serpieri, 1928) → «Bonifica e colonizzazione dei terreni»; test nuovi: 4 (`ricerca` 2 + 1, `costruzione` 1) |

**Decisioni**:
- `provinceCapacity` **resta con la popolazione grezza**: è la capienza militare locale (quanti uomini si nutrono sul posto), e col peso coloniale le guerre in India e in Africa avrebbero perso i rifornimenti, cioè la parte coloniale di B4. Il peso coloniale vale dove si parla di entrate e logistica dello stato, già fatto in A2.
- Costi e tempi delle opere **non si toccano** adesso: dipendono dalle casse gonfiate (area economia). Rifarli prima significa rifarli dopo.

**Non fatto**: punti 11 (tecniche 1895-1912 e linea navale; lavoro grosso, fase D col mare), 12 (allineamento dei livelli seminati, per il resto di A2) e 14 (medicina tropicale nel coloniale, area coloniale).
Traguardi coloniali invariati dopo le modifiche (Tunisi luglio 1881, Samori 1887; Congo e Sudan ancora «mai» nel seme `regnum`).

## Esito dell'area coloniale, prima parte: il regolamento (ramo `bil/coloniale`, 7 dicembre 2026)

| punto | com'è stato fatto |
|---|---|
| 5 (verdetto 00), regolamento su Congo e coste 1884-86 | `InterestSeed.settle` e `weeklySettlements` in `colonial.ts`: alla data (± 30 giorni per seme) le terre **senza padrone** dell'interesse passano all'attore, con evento («Conferenza di Berlino…»). Dati: `bel-congo` (26 febbraio 1885) e `fra-congo` (primavera 1885). Solo in modalità storica e mai per il giocatore. L'unica causa di rinvio è una guerra europea dell'attore, registrata una volta sola. I regni locali non si muovono (principio 1) |
| soglia di completamento | per gli interessi con `settle` basta il 60% delle province (prima 80%): il resto sono regni locali, da prendere con trattato o campagna |

**Perché serviva**: il Belgio non poteva arrivare in Congo, perché le spedizioni di terra hanno un percorso massimo di 80 giorni e non esistono trasporti navali; con 6 di urgenza e 6.000 milioni in cassa il Congo restava «mai». Il regolamento è l'ancora che decide l'azione senza dipendere dal mare.

**Misura** (`traguardi.mts`, 4 semi): Congo compiuto in 4 semi su 4 (novembre 1884, febbraio 1885 ×3; prima: 1 su 4, nel 1898). Tunisi, Tel el-Kebir, Ancón e Samori invariati (Tunisi luglio-dicembre 1881 o aprile 1881, Samori 1887-1898); 10-15 guerre coloniali per seme, 0 paci senza condizioni in due semi, 1-3 negli altri.
Test nuovo in `colonie.test.ts` (rinvio per guerra europea, una sola volta, regni locali intatti).

**Sudan (non fatto)**: l'ancora `gbr-sudan` ha urgenza 6 ma non parte: la Gran Bretagna non ha truppe a tre passi dal confine mahdista. Contare le basi dei vassalli fa dichiarare la guerra, ma nel 1900 e senza avanzare. Serve la logistica della campagna (passo 4, fronte per coppia e trasporti): lavoro da Opus.

## Esito di H1, ministri fino al 1900 (ramo `dati/politica`, 7 dicembre 2026, parziale)

| paese | esito |
|---|---|
| Italia | **fatto**: 5 ministri con fonte (Canevaro, San Marzano, Carcano per il governo Pelloux I; Mirri e Carmine per il Pelloux II). Nel 1899 ogni portafoglio ha almeno un candidato (test in `politica.test.ts`) |
| Germania, Austria-Ungheria, Impero ottomano, Russia, Spagna | **fatto** (ramo `dati/politica-2`): Goßler, Thielmann, Posadowsky (GER); Gołuchowski, Krieghammer, Thun (AUH); Tevfik, Memduh, Reşad (TUR); Vitte, Goremykin, Muravyov (RUS); Villaverde, Silvela (SPA). Guerra e Esteri in Francia, Gran Bretagna, Russia e Spagna nel 1899: Galliffet, Lansdowne, Muravyov, Silvela. Effetti lasciati vuoti: nessun fatto di gioco stimato senza verifica |
| posti vuoti nel 1899 | **nessuno** nelle grandi potenze in scope (test «nel 1899 ogni grande potenza ha un ministro per ogni portafoglio»). Da verificare: la data di nomina di Tevfik (Statesman's Year-Book 1899 dice 1895, un elenco di Wikipedia dà Turhan Pascià fino al 1899); la data di nomina di Reşad (anni approssimati) |

Regola: nessun nome senza una fonte citata nello scrivere. Il tesoro non è un portafoglio a sé nel catalogo: va nelle finanze.

## Esito di H2 e H3 (rami `dati/politica` e `dati/politica-2`)

| passo | esito |
|---|---|
| H2, Germania | **fatto** (commit `5d6cd7c`): Helldorff 1876-1892 e Manteuffel 1892-1911 (conservatori), Windthorst 1874-1891 (Zentrum), Bennigsen 1880-1897 (inizio approssimato), Bebel 1892-1913, Richter 1893-1906. Test: nel 1899 Manteuffel, Bebel e Richter sono attivi, Windthorst no |
| H2, resto dei leader | **fatto** (ramo `dati/politica-2`): date con fonte per Justh, Carlos di Borbone, Castelar, Frère-Orban, Janson, Kuyper, Schaepman, Posse, De Geer, Estrup, Deligiannis, Trikoupis, Brătianu, Catargiu, Pašić, Karavelov, Tsankov, Stoilov, Riyad Pascià, Ballestrem, Bassermann, Badeni, Redmond, Cavallotti. Il Deligiorgis del catalogo risulta morto nel 1879 e ha un successore. Il test `politica.test.ts` controlla che nel 1899 ogni partito dei paesi in scope abbia un capo attivo, salvo due lacune storiche (sotto) |
| H2, lacune | restano solo due, storiche: i conservatori olandesi e il partito greenback non esistono più nel 1899. Aggiunti i successori: Sacchi, Vitte, Groß, Ahmed Rıza, Boström, Khaznadar e Bouattour (Tunisi) |
| H2, misura | `governi.mts`: rispetto al codice di partenza cambia solo il Belgio, da 5 a 6 governi (nuovo capo liberale Janson). Il limite del blocco per il Belgio è 4-5: **fuori banda**, accettato il 27 dicembre perché Janson ha una fonte. Germania: 2 governi e 32 crisi, uguale al codice di partenza (anomalia già presente, non toccata) |
| H3, Svezia | **fatto**: al posto del Venstre norvegese ci sono i «Liberali» del Riksdag con Adolf Hedin. Nel 1881 non c'era un partito liberale organizzato: il nome e la quota (10) sono una semplificazione. Boström è ora nel Lantmanna (infobox di Wikipedia); Posse guida il governo solo fino al 1883 |
| H3, Cisleitania | **fatto**: al posto degli indipendentisti magiari ci sono i «Nazionalisti tedeschi» (Schönerer, poi Steinwender). La quota (12) è quella di prima, non storica |
| H3, misura `governi.mts` (semi `regnum` e `b`) | Svezia da 2 a 3 governi (`regnum`), 2 invariato (`b`); Tunisia da 1 a 2; gli altri conteggi invariati |
| H4, nomi delle province | **da fare**: proposta in `docs/dati/nomi-province.csv`, nessuna modifica alla mappa |

Dati ricontrollati il 27 dicembre 2026:

- Tunisi: «Mustafa ibn Ismail» è corretto al 1° gennaio 1881 (primo ministro dal 1878 al 12 settembre 1881). Mancavano solo gli anni e i successori.
- Paesi Bassi: il nome è Jan Heemskerk, non Johan.
- Belgio: resta Paul Janson. I governi sono 6, uno sopra la banda 4-5 del blocco.
- Svezia: Arvid Posse è primo ministro solo dal 1880 al 1883 (morto nel 1901): prima il gioco lo teneva capo fino alla morte. Corretto. Il Lantmanna nel 1899 è guidato da Boström.
- Paesi Bassi: i conservatori restano senza capo nel 1899 (Jan Heemskerk morto nel 1897, nessun successore trovato).

## Esito di politica, seconda parte: voto e nazionalità (ramo `bil/politica-voto`, 28 dicembre 2026)

| punto del verdetto 05 | com'è stato fatto |
|---|---|
| 12, ancoraggi | `anchor` in `politics1881.ts`: il primo voto del 1881 (Germania, Francia, Spagna) e del 1882 (Italia) va per il 70% verso il risultato storico (`ANCHOR_WEIGHT`), anche per la nazione del giocatore. Paesi Bassi e Belgio non ne hanno |
| 12, tendenze | i partiti `socialista` crescono con industria e anni (fino a +20 sul bersaglio). Oggi l'unico è la SPD |
| 13, partiti nazionali | `peoples` sul partito (Home Rule: irlandesi; minoranze tedesche: polacchi, alsaziani, danesi): il consenso segue gli abitanti di quel popolo ancora governati, più censura, tasse alte, mobilitazione, stanchezza |
| 13, popolo e Stato | per l'Austria i polacchi pesano 0,5; salvataggi alla versione 5 (si ricalcola `ethnicBase`). Il bonus di stabilità per le perdite era già stato tolto |
| taratura | Francia `cabinetYears` da 2,5 a 0,9: con la maggioranza vera del 1881 i governi scendevano a 4-7 |

Misura (`governi.mts`): Francia 17 e 19 governi (semi `regnum`, `b`; 15 e 21 su `c`, `d`), prima 17 e 14. Le altre nazioni
restano entro un'unità di prima. Guerre nel rapporto 1881-1899: 12 (prima 10), le due in più sono campagne francesi nel Sudan occidentale.

**Non fatto:** i partiti nazionali in Austria (l'anello di ferro resta un blocco solo) e la tensione per singola regione.

## Esito dell'area economia (ramo `bil/economia`, 28 dicembre 2026)

I punti 6-11 del verdetto 03 sono un solo lavoro coordinato, quindi un solo commit di motore: presi uno alla volta lasciano bilanci assurdi.

| punto del verdetto 03 | com'è stato fatto |
|---|---|
| 6, spese e gettito | unità dichiarata: milioni di franchi oro. `finance1881.ts`: entrate, esercito, flotta, tasso di 27 Stati, con le fonti; `TARATURA` (generata da `scripts/sim/tara-bilanci.mts`) porta il modello su quei numeri. Per gli altri il gettito si stima da `finance`, e l'esercito di pace costa al più il 30% delle entrate. Spese civili in proporzione alle entrate ordinarie, +0,6% l'anno (`WAGNER`). Voce «Flotta» e politica navale (economia, ordinaria, programma: +3 punti di forza l'anno; `navalOf`) |
| 7, fasce dell'IA | `aiFinances`: una decisione al trimestre. In attivo: flotta, opere, imposte basse; in disavanzo il cammino inverso. Il debito si ammortizza (1,3% l'anno) invece di sparire. `peaceArmy`: l'esercito cresce fino all'1,5% l'anno e chi l'ha perduto lo ricostruisce; `aiDemobilize`: dopo la guerra si congeda |
| 8, opere | rendono fra il 5 e il 20% l'anno del costo, manutenzione tolta (prima 130-186%): `WORKS_YIELD`, `WORKS_INDUSTRY`, `EXTRA_LOT` |
| 9, credito | `credit.ts`: tasso per paese con un premio vicino al tetto; tetto = 10 + 0,08 × `finance` anni di entrate (sostituisce `DEBT_CAP_YEARS`); insolvenza con taglio del 45% e controllo dei creditori per almeno dieci anni (niente prestiti né imposte basse, stabilità −4). Porta in moratoria fino al 20 dicembre 1881 (Muharrem); Tunisi ed Egitto già sotto controllo |
| 10, popolazione | `population.ts`: crescita 1870-1913 per territorio (Maddison, tabella B-11), funzione della data: nessuno stato nuovo |
| 11, indennità e sussidi | indennità: subito al più otto settimane di entrate, il resto a rate fino a un quinto delle entrate (1-10 anni); sussidi al più dieci settimane di entrate di chi li dà |
| altro | una guerra contro soli Stati minori rincara l'esercito del 15%, non del 60%; il consenso risente solo di un disavanzo oltre il 5%; debito austro-ungarico da 15.000 a 9.750 (censimento USA 1880). Salvataggi versione 6 |

**Misure** (`bilanci.mts`, seme `regnum`; `main` → ramo):

| indicatore | prima | dopo |
|---|---|---|
| casse del mondo a fine 1899 | 314.179 M | 6075 M |
| debito del mondo a fine 1899 (da 112-120.000) | 26.504 M | 110.706 M |
| entrate del mondo, 1881 → 1899 | +93% | +35% |
| risparmio nel 1899: Regno Unito, Germania, Italia, Stati Uniti | 50, 45, 49, 56% | 9, 7, 9, 4% |
| debito britannico nel 1899 (storia: circa 16.000) | 0 | 19.000 |
| Stati con oltre due anni di entrate in cassa | 62 | 3, tutti minuscoli |
| insolvenze | 0 | 15, fra cui la Porta nel 1881 e il Portogallo nel 1896 (storia: 1892) |

Traguardi coloniali su 4 semi invariati; guerre coloniali 11-22 per seme (prima 10-15). Governi del Regno Unito: 13, 5, 8, 8 sui semi
`regnum`, `b`, `c`, `d`: il primo è **sopra la banda** 4-10. Belgio 5, 6, 6, 9; Francia 20, 19, 17, 14; Italia 8, 12, 12, 9.

**Da ricontrollare**: le entrate segnate `[~]` in `finance1881.ts` (Francia, Germania, Russia, Austria-Ungheria, Italia e quasi tutti i
minori) sono ordini di grandezza senza una fonte riscontrata; difesa e debiti delle grandi potenze sono documentati.

**Non fatto**: sussidi dell'IA agli alleati (ultima fascia del punto 7); il debito degli Stati Uniti non scende come nella storia (10.700 →
circa 5000 nel 1893); la Germania non avvia da sola il programma navale del 1898. L'esercito belga continua a morire di fame in Congo
(succedeva già in `main`): è la campagna coloniale, corte 00, passo 4. **Ora si possono rifare costi e tempi delle opere** (corte 04).

## Esito dei costi e tempi delle opere (ramo `bil/opere`, 28 dicembre 2026)

| cosa | prima | dopo |
|---|---|---|
| costo per livello n (M) | ferrovia 5n, porto 7n, fortezza 9n, campi 4n, tessile 7n, chimica 9n, siderurgia 12n, bellica 10n, miniera 6n | 15n, 15n, 20n, 6n, 9n, 11n, 14n, 18n, 10n |
| durata del livello 1 | 8-15 settimane | 26-78 settimane (ferrovia 39, porto 65, fortezza 78) |
| cantieri insieme | 1 + uno ogni 10 M a settimana, massimo 6 | 2 + uno ogni 6 M, massimo 16 |
| chi incassa poco | prezzo pieno | sotto 10 M a settimana paga in proporzione, non meno del 30% (`priceOf`) |
| IA | pesi tarati sui costi vecchi | pesi di ferrovie, porti, forti, industria bellica e miniere adeguati; chi è ricco riempie i cantieri, gli altri metà |
| fedeltà comprata nel vassallo | 0,5 punti per milione | 0,25 (i costi sono circa il doppio), sempre al più 20 |

Riferimenti: piano Freycinet 1879 (circa 3 miliardi per 8.800 km di ferrovie, 340.000 franchi al km); forti della Mosa 1888-1892.
I costi per livello sono una scelta di gioco ancorata a questi ordini di grandezza, non dati riscontrati opera per opera.

**Misure** (`opere.mts`, nuovo, e `bilanci.mts`, seme `regnum`; `main` → ramo):

| indicatore | prima | dopo |
|---|---|---|
| livelli di ferrovia, 1881 → 1899 (dieci paesi europei, 1880-1900: da 151.973 a 257.743 km, +70%; Modern History Sourcebook, Fordham) | +46% | +57% |
| livelli di bonifiche / industria tessile / chimica | 7→508 / 61→431 / 14→279 | 7→132 / 61→200 / 14→96 |
| industria nel 1899: Russia, Italia, Austria-Ungheria | 65, 68, 82 | circa 50, 53, 66 |
| spesa in opere delle grandi potenze, quota delle entrate | 2-5% | 2-5% |
| entrate del mondo nel 1899 | 28.241 M | 27.136 M |
| Stati con oltre due anni di entrate in cassa | 3 | 5 |

Traguardi coloniali invariati sui semi `regnum` e `a`. La spesa in opere resta bassa rispetto alla storia (la Francia di Freycinet
arrivò oltre il 10% delle entrate): per alzarla va cambiato come l'IA divide l'avanzo, non il prezzo.

## Esito dell'area coloniale, seconda parte: le campagne (ramo `bil/coloniale-2`, 28 dicembre 2026)

La guerra coloniale dell'IA è ora una campagna (`src/engine/campaign.ts`, `War.campaign`; corte 00, principio 5 e passo 4).

| cosa | com'è stato fatto |
|---|---|
| corpo di spedizione | il doppio dei difensori, fra 15.000 e 60.000 uomini, coi rinforzi al più 90.000; il resto dell'esercito non si muove. Parte da una base accanto al nemico, nostra o di un soggetto che combatte con noi, anche per mare |
| un fronte solo | segue il signore soltanto il soggetto entro tre passi dal teatro (l'Egitto, non i principi indiani) |
| rifornimenti | le terre e i porti dei soggetti che combattono con noi sono retrovia (`supply.ts`) |
| fine | vittoria con la capitale e un settimo dell'obiettivo, o sei decimi dell'obiettivo: concede tutto (protettorato, annessione o cessione). A tempo scaduto (un anno e mezzo, tre per un'ancora), o con troppe perdite, si firma per ciò che si è occupato; chi non ha preso nulla si ritira |
| Samori | prima del 1886 solo trattati limitati; il Sudan francese non è compiuto finché il Uassulu è indipendente (`until`) |
| Stati europei | mai campagne contro di loro (principio 7): Londra ne apriva due contro il Portogallo, con oltre 280.000 caduti |
| difensore | arruola fino a un quinto oltre l'esercito di pace (54.000 mahdisti; a Omdurman erano circa 52.000) |

**Misure** (`traguardi.mts`, semi `regnum`, `a`, `b`, `c`; prima → dopo):

| indicatore | prima | dopo |
|---|---|---|
| Sudan (storia: 1896-1898) | mai | dicembre 1896, agosto 1897, ottobre 1896, gennaio 1897 |
| Samori soggetto | 1886-1898 | luglio 1892, gennaio 1886, marzo 1888, gennaio 1886 |
| Congo | 1884-1885 | febbraio-ottobre 1885 |
| paci senza condizioni | 0-3 per seme | 0; un ritiro in un seme su quattro |
| guerre coloniali | 11-22 per seme | 6-9 |
| anni di fila senza eventi coloniali (massimo) | 3,7 | 2,6 |
| turno medio nel rapporto (stessa macchina) | 123 ms | 93 ms |
| governi del Regno Unito, seme `regnum` | 13 | 10 (banda 4-10) |

**Limiti**: vale per le guerre dell'IA; quelle dichiarate dal giocatore restano com'erano. La riconquista dura da cinque a undici mesi
invece di due anni e mezzo, perché la ferrovia nel deserto non va costruita. Il Regno Unito annette tutto lo Stato mahdista, Darfur
compreso (nella storia nel 1916). L'esercito britannico scende da 130.000 a 99.000 uomini nel 1899 e il risparmio sale al 18%: da
guardare. Stagioni secche, resistenza nei protettorati e interfaccia «Agenda e fronti» restano alla fase D.

## Esito dei resti di guerra: i rifornimenti (ramo `bil/rifornimenti`, 29 dicembre 2026)

Corte 01, punto 9, seconda parte: il rifornimento conta i chilometri e il terreno, non i salti fra province.

| cosa | com'è stato fatto |
|---|---|
| distanza | `GameMap.spread` dai depositi (capitale, arsenali, fortezze, nodi ferroviari, porti): deserto e montagna pesano il doppio, le piste una volta e mezza, le ferrovie di casa dividono per 5-13. A 1.500 km di carro non arriva nulla |
| terre occupate | retrovia, ma i chilometri pesano una volta e mezza e le ferrovie non servono, finché dura l'occupazione. Non c'è un conto alla rovescia di settimane: lo stato della partita non cambia forma |
| mare | una costa vale solo se una rotta la unisce a casa (Irkutsk, sul Bajkal, faceva da porto); con una marina media si sbarcano viveri e si reimbarcano truppe anche senza porto |
| patria | collegati ai depositi non si scende sotto 0,65: i rinforzi arrivano |
| soggetti | chi combatte accanto al signore mangia dai suoi magazzini (gli egiziani morivano di fame a Suakin) |
| campagne | la linea si allunga col tempo (da 1,5 a 3 volte); il corpo punta sulla capitale; un nemico sfinito che ha perso un settimo dell'obiettivo cede tutto |
| IA | non attacca dove il rifornimento è sotto 0,4 (0,3 in campagna), salvo per liberare; una potenza annette solo terre di nessuno dei suoi obiettivi |

**Misure** (`guerre.mts`, nuovo, semi `regnum` e `b`; `traguardi.mts`, 4 semi; `main` → ramo):

| indicatore | prima | dopo |
|---|---|---|
| Vladivostok, Murzuk, Khartum (Egitto) | 1,00 / 0,96 / 0,89 | circa 0,65 |
| rifornimento medio in terra nemica, per guerra | 0,50-0,96, quasi sempre oltre 0,75 | 0,39-0,85 |
| riconquista del Sudan | 5-11 mesi, finita fra ottobre 1896 e agosto 1897 | 13-15 mesi (due semi misurati), finita fra aprile e settembre 1897 (4 semi su 4) |
| Guerra del Pacifico | gennaio 1882, senza condizioni | ottobre 1881, il Perù cede Tarapacá e Arica |
| Samori, Congo | 1886-1892, 1885 | 1887-1890, gennaio 1885 - marzo 1886 |
| turno medio nel rapporto | 117 ms | 109 ms |

**Da guardare**: la Guerra del Pacifico finisce tre mesi prima di `main` (storia: ottobre 1883), perché il Perù si sfinisce; servono armate
e un fronte (fase D). Le perdite britanniche nel Sudan variano molto (da 4.300 a 31.800). L'esercito britannico scende a 83.000 uomini nel
1899 (130.000 nel 1881). Il blocco navale dei rifornimenti resta alla fase D, col mare. I pesi sono scelte di gioco, non dati riscontrati.

**La fase C è finita.** Restano aperti i punti rimandati alla fase D.
