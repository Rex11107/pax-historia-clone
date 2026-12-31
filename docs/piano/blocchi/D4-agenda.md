# D4 — Agenda e fronti

Quarto punto della fase D (corti 00 e 10). Ramo `ui/agenda`. Fatto senza aspettare l'approvazione della scheda, su richiesta del
giocatore del 31 dicembre 2026. L'interruttore storica / plausibile / libera è arrivato col D2 (Impostazioni → Andamento del mondo);
quello coloniale resta a parte.

- **Dove**: Dispacci → «Agenda e fronti» (`src/ui/agenda-view.ts`). Le regole di lettura stanno in `src/engine/agenda.ts`, che non cambia
  mai lo stato (lo controlla un test).
- **Da decidere**: ultimatum, proposte, paci offerte, crisi di governo, decisioni coloniali, laboratori fermi, arsenali fermi, unità
  senza ordini o senza viveri, casse in esaurimento, trattati in scadenza. In ordine d'urgenza; un tocco porta alla schermata giusta.
- **Fronti**: per ogni guerra, i gruppi di province a contatto con uomini delle due parti e viveri dei nostri; un tocco li mostra sulla mappa.
- **Rapporti con le altre potenze**: in fasce (amichevoli, tranquilli, freddi, ostili, in guerra), con i segni di quello che preparano:
  mira coloniale, flotta, riserva, mobilitazione, alleati. Mai la data né la probabilità.
- **Segni sulle schede**: un punto rosso su Dispacci e Diplomazia quando qualcosa aspetta una risposta.
- **Intestazione**: in guerra la data non si accavalla più ai numeri; «in guerra» sta sotto il nome della nazione.
