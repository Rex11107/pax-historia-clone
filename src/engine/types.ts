// Tipi condivisi del motore. Lo stato di gioco è un oggetto JSON puro:
// si salva, si confronta e si passa all'AI senza conversioni.

export type Tag = string;
export type Terrain = 'plain' | 'hills' | 'mountain' | 'forest' | 'desert' | 'marsh';

/** Dati statici della mappa (generati da scripts/map/build-map.mjs). */
export interface MapData {
  /** numero di province del rettangolo europeo (le prime); le altre sono le terre aggiunte dopo */
  euCount?: number;
  version: number;
  scenario: string;
  arcs: number[][];
  arcSides: [number, number][];
  provinces: ProvinceData[];
  straits: [number, number, number][];
  /** confini che corrono lungo un fiume: [a, b, nome] */
  rivers?: [number, number, string][];
  /** canali navigabili (Suez): linee con la stessa codifica degli archi */
  canals?: { name: string; pts: number[] }[];
  /** piste carovaniere attraverso il deserto: collegano due province transitabili, più lente di una strada */
  routes?: { a: number; b: number; name: string; km: number; pts: number[] }[];
  /** zone di mare per le rotte navali (scripts/map/mari.mjs) */
  sea?: SeaData;
}

/** Grafo del mare: zone con un punto di riferimento, adiacenze in km, canali con data d'apertura, coste. */
export interface SeaData {
  /** punto di riferimento di ogni zona, [lon, lat] */
  zones: [number, number][];
  /** adiacenze piatte: a, b, km, a, b, km… (stretti compresi) */
  adj: number[];
  /** canali: zone collegate, lunghezza, giorno d'apertura dal 1° gennaio 1881, punto del canale [lon, lat] */
  canals: { name: string; a: number; b: number; km: number; opens: number; at: [number, number] }[];
  /** per provincia costiera: [provincia, zona, km, zona, km…] */
  coast: number[][];
}

export interface ProvinceData {
  id: number;
  name: string;
  /** '' = terra di nessuno (deserto, oasi non ancora conquistate) */
  owner: Tag;
  modern: string;
  area: number;
  pop: number;
  terrain: Terrain;
  coast: boolean;
  lonlat: [number, number];
  /** centro proiettato, km */
  c: [number, number];
  arcs: number[][] | number[][][];
  n: number[];
  /** troppo piccola per la geometria: disegnata come simbolo (microstati, Gibilterra…) */
  tiny?: boolean;
  /** deserto: le truppe non lo attraversano; appartiene a chi controlla tutte le terre transitabili attorno */
  impassable?: boolean;
  /** regione che contiene la provincia (Sahara, Deserto Libico…) */
  region?: string;
  /** oasi: transitabile, raggiunta dalle piste carovaniere */
  oasis?: boolean;
  /** suddivisione moderna prevalente (ISO 3166-2), per etnie e rivendicazioni */
  iso?: string;
  /** unità amministrativa d'epoca prevalente (Kronland, governatorato, Regierungsbezirk…) */
  hreg?: string;
  /** area linguistica separata dalla mappa (de, pl, hu, it, ca, sco…) */
  lang?: string;
  /** regione storica */
  hist?: string;
}

/** Profilo statico di una nazione (dati di scenario, non ricalcolati). Scala 0-100. */
export interface NationProfile {
  tag: Tag;
  name: string;
  /** nome breve con articolo per i testi: [articolo, nome] es. ["l'", 'Italia'] */
  short: [string, string];
  adjective: string;
  color: string;
  government: string;
  leader: string;
  capital: [number, number]; // lon, lat
  major: boolean;
  industry: number;
  militaryQuality: number;
  cohesion: number;
  finance: number;
  naval: number;
  rail: number;
  doctrine: 'offensive' | 'defensive' | 'mobile' | 'colonial';
  armyPeace: number; // uomini in armi all'inizio
  debt: number; // milioni
  temperament: string;
  goals: string[];
  redLines: string[];
  rivals: Tag[];
  friends: Tag[];
  /** quota della ricchezza che finisce nelle entrate dello Stato (scenario/finance1881.ts; senza dati si stima da `finance`) */
  fiscal?: number;
  /** quota della popolazione che lo Stato riesce davvero a mobilitare (default 1): la Cina Qing ne leva poca */
  levy?: number;
  /** costo di un soldato rispetto alla base (volontari britannici e americani cari, coscritti russi a buon mercato) */
  armyCost?: number;
  /** spese civili sulle entrate ordinarie */
  civil?: number;
  /** costo annuo della flotta nel 1881, in milioni */
  navyCost?: number;
  /** tasso medio pagato sul debito */
  rate?: number;
  /** microstato: non giocabile, senza esercito */
  micro?: boolean;
  /** nazione senza Stato nel 1881: nasce solo se una pace libera questo popolo */
  releasable?: string;
  /** nasce in partita da un evento (Stato mahdista, emirato di Harar): non si sceglie all'inizio */
  spawned?: boolean;
}

export type UnitType = 'infantry' | 'cavalry' | 'artillery';

export interface Movement {
  path: number[]; // province ancora da raggiungere, la prima è la tappa corrente
  progress: number; // giorni già percorsi sulla tappa corrente
  legDays: number; // durata della tappa corrente
  /** tratto per mare (sbarco): da un porto proprio a una costa, fuori dai collegamenti di terra */
  sea?: { from: number; to: number; days: number; pts?: number[]; via?: string[]; /** mari attraversati */ seas?: string[] };
}

export type Condition =
  | { type: 'always' }
  | { type: 'day_gte'; value: number } // giorni trascorsi dall'attivazione dell'ordine
  | { type: 'supply_gte'; value: number }
  | { type: 'strength_gte'; value: number } // frazione 0-1 dell'organico
  | { type: 'unit_at'; unit: string; province: number }
  | { type: 'controlled_by'; province: number; nation: Tag }
  | { type: 'no_enemy_at'; province: number };

export type OrderType = 'move' | 'attack' | 'hold' | 'entrench';

export interface Order {
  type: OrderType;
  target?: number;
  precondition?: Condition;
  until?: Condition;
  label?: string;
  // stato di esecuzione
  status?: 'pending' | 'active';
  activatedDay?: number;
}

export interface Unit {
  id: string;
  nation: Tag;
  name: string;
  type: UnitType;
  strength: number;
  maxStrength: number;
  /** piede di pace, quando la mobilitazione ha portato l'unità sul piede di guerra (`maxStrength`) */
  base?: number;
  morale: number; // 0-1
  supply: number; // 0-1
  experience: number; // 0-1
  entrench: number; // 0-1
  location: number;
  /** provincia da cui è arrivata (per lo svantaggio di attraversare un fiume) */
  from?: number;
  move: Movement | null;
  orders: Order[];
  inBattle: boolean;
  /** giorni di riorganizzazione dopo una ritirata */
  recovering: number;
  /** occupazione in corso (corte 01, capo 3): la provincia nemica passa di mano dopo una sosta, la fortezza dopo
   *  un assedio. Giorni passati fermi nella provincia senza nemici */
  siege?: { p: number; days: number };
}

export type TreatyType = 'alliance' | 'non_aggression' | 'trade' | 'military_access' | 'guarantee';

export interface Treaty {
  id: string;
  type: TreatyType;
  a: Tag;
  b: Tag;
  startDay: number;
  endDay: number | null;
  violated?: boolean;
  /** casus foederis di un'alleanza: scatta solo se attacca uno di questi ([] = mai da sola; assente = chiunque) */
  against?: Tag[];
}

export interface Battle {
  province: number;
  startDay: number;
  losses: Record<Tag, number>;
  sides: [Tag[], Tag[]]; // [attaccanti, difensori]
  /** forza di ogni unità quando è entrata in questa battaglia: una leva appena arruolata non si ritira al primo colpo */
  start?: Record<string, number>;
}

export interface War {
  id: string;
  name: string;
  attackers: Tag[];
  defenders: Tag[];
  startDay: number;
  casualties: Record<Tag, number>;
  /** province già occupate fra le due parti quando la guerra è cominciata: non contano nel punteggio */
  pre?: number[];
  /** condizioni di pace offerte al giocatore che sta perdendo: giorno dell'offerta (corte 07, capo 2) */
  offer?: { since: number };
  /** ancora storica (corte 00, principio 3): fino a questo giorno chi perde resiste e rifiuta di cedere; la pace
   *  arriva prima solo se una delle due parti è sfinita (la Guerra del Pacifico fino ad Ancón, ottobre 1883) */
  resistance?: number;
  /** guerra coloniale: obiettivo, corpo di spedizione e limiti (corte 00, principio 5) */
  campaign?: import('./campaign').Campaign;
}

export interface Policies {
  tax: 'low' | 'normal' | 'high';
  mobilization: 'peace' | 'partial' | 'full';
  infrastructure: 'none' | 'normal' | 'heavy';
  press: 'free' | 'guided' | 'censored';
  navy: 'reduced' | 'normal' | 'program';
  /** quanto si istruisce la riserva (levy.ts) */
  reserve: 'none' | 'normal' | 'large';
}

export interface NationState {
  tag: Tag;
  treasury: number; // milioni
  debt: number;
  manpower: number;
  /** riserva istruita: congedati richiamabili con la mobilitazione (levy.ts) */
  trained?: number;
  stability: number; // 0-100
  warExhaustion: number; // 0-100
  rail: number; // 0-100, cresce con gli investimenti
  /** opinione di questa nazione verso le altre, -100..100 (asimmetrica) */
  opinion: Record<Tag, number>;
  policies: Policies;
  capital: number;
  alive: boolean;
  /** perdite nel turno in corso (per la stanchezza di guerra) */
  turnLosses: number;
  /** ultimo bilancio settimanale, per l'interfaccia */
  lastBudget?: Budget;
  /** movimenti di cassa fuori bilancio della settimana in corso (ledger.ts), per voce, in milioni */
  extra?: Record<string, number>;
  /** quelli della settimana appena chiusa */
  lastExtra?: Record<string, number>;
}

export interface Budget {
  income: number;
  /** entrate dalle risorse delle province controllate (già comprese in income) */
  resources?: number;
  /** saldo dei contratti commerciali: incassi meno pagamenti (non compreso in income) */
  trade?: number;
  /** tributi: incassati dai soggetti (+) o versati al signore (−), non compresi in income */
  tribute?: number;
  /** guerra al commercio per mare: bottino (+), danni di blocco e corsa (−), non compresi in income */
  sea?: number;
  /** indennità di guerra a rate: incassate (+) o pagate (−) */
  reparations?: number;
  /** saldo dell'amministrazione delle colonie (concessioni e commercio meno investimenti), non compreso in income */
  colonies?: number;
  /** entrate delle opere (campi, industrie, porti), già comprese in income */
  works?: number;
  upkeep: number;
  /** esercizio della flotta e costruzioni navali */
  fleet?: number;
  administration: number;
  /** spese civili (scuole, giustizia, sanità) */
  civil?: number;
  /** manutenzione delle opere */
  maintenance?: number;
  /** spesa per la ricerca */
  research?: number;
  interest: number;
  infrastructure: number;
  net: number;
  manpowerGain: number;
}

export interface GameEvent {
  day: number;
  type: string;
  text: string;
  nations: Tag[];
  province?: number;
  data?: Record<string, unknown>;
}

export interface Situation {
  id: string;
  title: string;
  summary: string;
  startDay: number;
  nations: Tag[];
}

export interface ChatMessage {
  role: 'player' | 'nation';
  text: string;
  day: number;
  intent?: string;
}

export interface GameState {
  /** forma dello stato (`SAVE_VERSION` in migrate.ts): i salvataggi vecchi si portano avanti con `migrate` */
  version: number;
  /** impronta della mappa con cui la partita è nata (`mapKey` in migrate.ts) */
  mapKey?: string;
  seed: string;
  scenario: string;
  player: Tag;
  day: number; // giorni dal 1° gennaio 1881
  turn: number;
  owner: Tag[]; // proprietario di diritto per provincia
  controller: Tag[]; // chi controlla di fatto (occupazione)
  nations: Record<Tag, NationState>;
  units: Unit[];
  battles: Record<string, Battle>;
  wars: War[];
  treaties: Treaty[];
  /** contratti commerciali sulle risorse (assente nei salvataggi vecchi) */
  trades?: import('./trade').TradeContract[];
  /** politica interna per nazione (assente nei salvataggi vecchi: si crea dai dati d'epoca) */
  politics?: Record<Tag, import('./politics').PoliticsState>;
  /** ministri in carica (solo nazioni con personaggi storici) */
  cabinets?: Record<Tag, import('./ministers').CabinetState>;
  /** livelli delle opere per provincia (ferrovie, porti, fortezze, industrie…) */
  buildings?: Partial<Record<import('./construction').BuildingId, number>>[];
  /** punti industriali del 1881 per nazione (base dell'industria effettiva) */
  industryBase?: Record<Tag, number>;
  /** cantieri aperti */
  projects?: import('./construction').Project[];
  /** stati soggetti (tributari, vassalli, protettorati) */
  subjects?: import('./vassals').Subject[];
  /** ricerca: conoscenze e progetti in corso */
  research?: import('./research').ResearchState;
  /** quota di popolazione estranea per Stato nel 1881 (riferimento per la stabilità) */
  ethnicBase?: Record<Tag, number>;
  /** rivendicazioni nate in partita: province perse in una pace */
  lostClaims?: import('./claims').LostClaim[];
  /** indennità a rate */
  reparations?: { payer: Tag; receiver: Tag; perWeek: number; weeksLeft: number }[];
  /** confini smilitarizzati da una pace: niente fortezze fino alla scadenza */
  demilitarized?: { nation: Tag; provinces: number[]; until: number }[];
  /** opzioni della partita (dalle impostazioni) */
  options?: { peaceMode?: import('./peace').PeaceMode; antiGore?: boolean; colonialMode?: import('./colonial').ColonialMode; worldMode?: import('./chancery').WorldMode };
  /** diplomazia del motore: agenda, proposte al giocatore, crisi (assente nei salvataggi vecchi) */
  chancery?: import('./chancery').ChanceryState;
  /** interessi coloniali, decisioni, colonie e crisi egiziana (assente nei salvataggi vecchi) */
  colonial?: import('./colonial').ColonialState;
  /** sussidi dell'ultimo anno, con la stima che hanno comprato (corte 06, giurato 3.1) */
  /** Stati sotto il controllo dei creditori, o in trattativa (`moratorium`: giorno del concordato) */
  credit?: Record<Tag, { since: number; rate: number; moratorium?: number }>;
  subsidies?: { giver: Tag; receiver: Tag; day: number; opinion: number }[];
  /** guerre fra nazioni non giocanti in attesa che il giocatore detti la pace (modalità "tutte") */
  pendingPeace?: { war: string; since: number }[];
  situations: Situation[];
  events: GameEvent[]; // ultimi eventi (potati)
  memory: { turn: number; text: string }[];
  chronicle: string;
  dispatches: { turn: number; day: number; text: string; notes?: string }[];
  chats: Record<Tag, ChatMessage[]>;
  nextId: number;
  /** le marine (navy.ts): squadre, cantieri, fondo delle costruzioni */
  navies?: Record<Tag, import('./navy').NavyState>;
  /** mari chiusi a ogni belligerante perché li domina il nemico (naval-war.ts), rifatti ogni settimana */
  seaBlocks?: Record<Tag, string[]>;
  /** blocco, corsa e bottino della settimana (sea-trade.ts) */
  seaTrade?: Record<Tag, import('./sea-trade').SeaTrade>;
}

export interface TurnReport {
  turn: number;
  fromDay: number;
  toDay: number;
  events: GameEvent[];
  /** posizioni giornaliere per l'animazione: frames[d][unitId] = [x, y] */
  frames: Record<string, [number, number]>[];
  orderErrors: string[];
}
