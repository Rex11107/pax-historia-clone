// L'agenda diplomatica dell'epoca (blocco D2): trattati con la loro data, crisi fra Stati, fatti politici.
// Fonti: testi e date dei trattati in «Digithèque MJP», Università di Perpignano (mjp.univ-perp.fr/traites/1881empereurs.htm:
// Tre Imperatori, Triplice, Austria-Romania, Austria-Serbia); J. A. R. Marriott, «Europe and Beyond 1870-1920», tavola
// cronologica (rinnovi della Triplice 1887, 1891, 1902, 1912; Penjdeh); «League of the Three Emperors», Wikipedia (1881,
// rinnovo 1884, fine 1887); «Franco-Russian Alliance» e «Anglo-Japanese Alliance», Wikipedia; «Anglo-Russian Entente 1907»,
// history.blog.gov.uk; Lega balcanica in rastko.rs/istorija/diplomatija/fba_e.html (13 marzo e 29 maggio 1912). Crisi: «Carolines Question», Wikipedia;
// «Moroccan Crises», worldhistory.org; cronologia nippo-russa del JACAR; Balcani 1912, «1914-1918 Online» (8 ottobre il Montenegro,
// 17 gli altri). Le altre date sono di storia generale [m: dalla memoria, da ricontrollare]. Le soglie e gli
// effetti in punti sono scelte di gioco, non dati.

import type { Tag } from '../engine/types';

type Day = [number, number, number];

/** Un trattato che la storia ha visto firmare. Il motore lo propone alla sua data; le parti accettano se le condizioni reggono. */
export interface PactSeed {
  id: string;
  date: Day;
  type: 'alliance' | 'non_aggression';
  a: Tag;
  b: Tag;
  years: number;
  /** contro chi scatta l'alleanza (casus foederis); [] = mai da sola; senza il campo: contro chiunque attacchi */
  against?: Tag[];
  name: string;
  /** solo se all'Italia manca Tunisi: la Triplice nacque da quella delusione */
  unlessTunis?: true;
}
const pact = (id: string, date: Day, type: PactSeed['type'], a: Tag, b: Tag, years: number, name: string, extra: Partial<PactSeed> = {}): PactSeed => ({ id, date, type, a, b, years, name, ...extra });

export const PACTS: PactSeed[] = [
  // neutralità benevola se uno dei tre è in guerra con un quarto: per il motore, non aggressione. Rinnovata nel 1884, finita nel 1887
  pact('tre-imperatori', [1881, 6, 18], 'non_aggression', 'AUH', 'RUS', 6, 'Lega dei tre imperatori'),
  pact('austria-serbia', [1881, 6, 28], 'non_aggression', 'AUH', 'SER', 14, 'trattato segreto austro-serbo'),
  pact('triplice-ger', [1882, 5, 20], 'alliance', 'GER', 'ITA', 5, 'Triplice alleanza', { against: ['FRA'], unlessTunis: true }),
  pact('triplice-auh', [1882, 5, 20], 'alliance', 'AUH', 'ITA', 5, 'Triplice alleanza', { against: ['FRA'], unlessTunis: true }),
  pact('romania-auh', [1883, 10, 30], 'alliance', 'AUH', 'ROM', 5, 'alleanza austro-rumena', { against: ['RUS'] }),
  pact('romania-ger', [1883, 10, 30], 'alliance', 'GER', 'ROM', 5, 'alleanza austro-rumena', { against: ['RUS'] }),
  pact('mediterraneo-ita', [1887, 2, 12], 'non_aggression', 'GBR', 'ITA', 5, 'intese mediterranee'),
  pact('mediterraneo-auh', [1887, 3, 24], 'non_aggression', 'GBR', 'AUH', 5, 'intese mediterranee'),
  pact('controassicurazione', [1887, 6, 18], 'non_aggression', 'GER', 'RUS', 3, 'trattato di controassicurazione'),
  pact('franco-russa', [1894, 1, 4], 'alliance', 'FRA', 'RUS', 5, 'alleanza franco-russa', { against: ['GER', 'AUH', 'ITA'] }),
  pact('balcani', [1897, 5, 5], 'non_aggression', 'AUH', 'RUS', 10, 'accordo austro-russo sui Balcani'), // [m]
  // l'alleato entra solo contro due nemici insieme: mai da sola
  pact('anglo-giapponese', [1902, 1, 30], 'alliance', 'GBR', 'JAP', 5, 'alleanza anglo-giapponese', { against: [] }),
  pact('franco-italiana', [1902, 11, 1], 'non_aggression', 'FRA', 'ITA', 10, 'accordo Prinetti-Barrère'), // [m]
  pact('intesa', [1904, 4, 8], 'non_aggression', 'FRA', 'GBR', 10, 'Intesa cordiale'),
  pact('russo-giapponese', [1907, 7, 30], 'non_aggression', 'JAP', 'RUS', 10, 'convenzione russo-giapponese'), // [m]
  pact('anglo-russa', [1907, 8, 31], 'non_aggression', 'GBR', 'RUS', 10, 'convenzione anglo-russa'),
  pact('balcanica-ser', [1912, 3, 13], 'alliance', 'BUL', 'SER', 5, 'Lega balcanica', { against: ['TUR', 'AUH'] }),
  pact('balcanica-gre', [1912, 5, 29], 'alliance', 'BUL', 'GRE', 5, 'Lega balcanica', { against: ['TUR'] }),
];

/** Come finì: guerra, cede chi è sfidato (`b`), si ritira chi sfida (`a`), conferenza o arbitrato. */
export type CrisisEnd = 'guerra' | 'cede' | 'ritira' | 'conferenza';
export interface CrisisSeed {
  id: string;
  date: Day;
  a: Tag;
  b: Tag;
  title: string;
  text: string;
  end: CrisisEnd;
  mediator?: Tag;
  /** provincia (nome della mappa) che la parte sfidata deve ancora possedere perché la crisi abbia senso */
  holds?: string;
  /** chi entra in guerra insieme allo sfidante */
  with?: Tag[];
}
const crisis = (id: string, date: Day, a: Tag, b: Tag, title: string, text: string, end: CrisisEnd, extra: Partial<CrisisSeed> = {}): CrisisSeed => ({ id, date, a, b, title, text, end, ...extra });

// Le crisi coloniali con una guerra o un protettorato (Tunisi, Egitto, Tonchino, Libia, Boeri) le muove già colonial.ts. Verificate
// sulle fonti: Caroline, Corea, Manciuria, Tangeri, Agadir, Balcani 1912. Le altre date [m]
export const CRISES: CrisisSeed[] = [
  crisis('penjdeh', [1885, 3, 30], 'RUS', 'GBR', 'L\'incidente di Penjdeh', 'I russi hanno battuto gli afghani a Penjdeh: Londra chiama le riserve e vota crediti di guerra.', 'conferenza'),
  crisis('caroline', [1885, 8, 25], 'GER', 'SPA', 'La questione delle Caroline', 'Una cannoniera tedesca ha alzato la bandiera a Yap, che Madrid considera sua: la folla assalta la legazione.', 'conferenza'),
  crisis('rumelia', [1885, 11, 14], 'SER', 'BUL', 'L\'unione della Rumelia', 'La Bulgaria si è unita alla Rumelia orientale: re Milan chiede un compenso con le armi.', 'guerra'),
  crisis('schnaebele', [1887, 4, 20], 'GER', 'FRA', 'L\'affare Schnaebelé', 'Un commissario francese è arrestato sul confine di Lorena; il generale Boulanger vuole la mobilitazione.', 'ritira'),
  crisis('siam', [1893, 7, 20], 'FRA', 'SIA', 'L\'ultimatum di Bangkok', 'Le cannoniere francesi hanno forzato il Menam: Parigi vuole la riva sinistra del Mekong.', 'cede'),
  crisis('corea', [1894, 7, 25], 'JAP', 'CHI', 'La questione coreana', 'Truppe cinesi e giapponesi sono sbarcate in Corea; Tokyo chiede che Pechino rinunci alla sovranità.', 'guerra'),
  crisis('venezuela', [1895, 12, 17], 'USA', 'GBR', 'Il confine del Venezuela', 'Il presidente Cleveland rivendica la dottrina Monroe sul confine con la Guiana britannica.', 'conferenza'),
  crisis('candia', [1897, 4, 17], 'GRE', 'TUR', 'La rivolta di Candia', 'Volontari greci sono sbarcati a Creta e passano il confine della Tessaglia.', 'guerra'),
  crisis('cuba', [1898, 4, 21], 'USA', 'SPA', 'La questione cubana', 'Dopo l\'esplosione del «Maine» Washington intima alla Spagna di lasciare Cuba.', 'guerra', { holds: 'L\'Avana (centro) I' }),
  crisis('fascioda', [1898, 9, 18], 'GBR', 'FRA', 'Fascioda', 'Kitchener e Marchand si guardano sull\'Alto Nilo: Londra pretende il ritiro francese.', 'cede'),
  crisis('manciuria', [1904, 2, 6], 'JAP', 'RUS', 'Manciuria e Corea', 'Pietroburgo non risponde alle proposte giapponesi sulla Corea: Tokyo rompe le relazioni.', 'guerra'),
  crisis('tangeri', [1905, 3, 31], 'GER', 'FRA', 'La crisi di Tangeri', 'Guglielmo II sbarca a Tangeri e chiede una conferenza sul Marocco.', 'conferenza', { mediator: 'USA' }),
  crisis('bosnia', [1908, 10, 6], 'AUH', 'SER', 'L\'annessione della Bosnia', 'Vienna annette la Bosnia occupata dal 1878: Belgrado chiede compensi e guarda a Pietroburgo.', 'cede'),
  crisis('agadir', [1911, 7, 1], 'GER', 'FRA', 'Il colpo di Agadir', 'La cannoniera «Panther» getta l\'ancora ad Agadir: Berlino vuole un compenso per il Marocco.', 'conferenza'),
  crisis('balcani-1912', [1912, 10, 8], 'BUL', 'TUR', 'La Macedonia', 'Gli Stati balcanici chiedono riforme in Macedonia e mobilitano.', 'guerra', { with: ['SER', 'GRE', 'MNE'] }),
];

/** Fatti politici che non dipendono dal giocatore: stabilità e giudizi fra governi. I casi già in `POLITICAL_EVENTS` non si ripetono. [m] */
export interface EpochEvent { id: string; date: Day; nation: Tag; text: string; stability?: number; opinion?: [Tag, Tag, number][]; other?: [Tag, number][] }
const ev = (id: string, date: Day, nation: Tag, text: string, stability = 0, opinion?: EpochEvent['opinion'], other?: EpochEvent['other']): EpochEvent => ({ id, date, nation, text, ...(stability ? { stability } : {}), ...(opinion ? { opinion } : {}), ...(other ? { other } : {}) });

export const EPOCH_EVENTS: EpochEvent[] = [
  ev('garfield', [1881, 7, 2], 'USA', 'Il presidente Garfield è ferito a morte in una stazione di Washington.', -3),
  ev('union-generale', [1882, 1, 28], 'FRA', 'Fallisce l\'Union Générale: crolla la Borsa di Parigi e trascina quella di Lione.', -3),
  ev('phoenix-park', [1882, 5, 6], 'GBR', 'Il segretario per l\'Irlanda e il suo vice sono pugnalati a Phoenix Park, a Dublino.', -2),
  ev('scioperi-belgi', [1886, 3, 18], 'BEL', 'Da Liegi a Charleroi gli scioperi diventano sommossa: le vetrerie bruciano.', -5),
  ev('haymarket', [1886, 5, 4], 'USA', 'Una bomba in Haymarket Square, a Chicago, durante gli scioperi per le otto ore.', -2),
  ev('tre-imperatori', [1888, 6, 15], 'GER', 'Muore Federico III dopo novantanove giorni di regno: sale al trono Guglielmo II.', -2),
  ev('boulanger', [1889, 1, 27], 'FRA', 'Il generale Boulanger trionfa a Parigi: la folla lo invita a marciare sull\'Eliseo.', -4),
  ev('mayerling', [1889, 1, 30], 'AUH', 'L\'arciduca Rodolfo, erede al trono, è trovato morto a Mayerling.', -2),
  ev('brasile', [1889, 11, 15], 'BRA', 'Un colpo di Stato militare depone Pietro II: il Brasile è repubblica.', -8),
  ev('bismarck', [1890, 3, 18], 'GER', 'Bismarck si dimette: la politica estera passa a mani nuove, e Pietroburgo resta senza trattato.', -3, [['RUS', 'GER', -12], ['GER', 'RUS', -8]]),
  ev('baring', [1890, 11, 15], 'ARG', 'La Banca Baring è salvata dalla Banca d\'Inghilterra: l\'Argentina non paga più i suoi debiti.', -8, undefined, [['GBR', -2]]),
  ev('kronstadt', [1891, 7, 23], 'RUS', 'Una squadra francese è accolta a Kronstadt: lo zar ascolta la Marsigliese a capo scoperto.', 0, [['RUS', 'FRA', 18], ['FRA', 'RUS', 18]]),
  ev('carestia', [1891, 11, 1], 'RUS', 'La carestia svuota i villaggi del Volga.', -5),
  ev('aigues-mortes', [1893, 8, 17], 'FRA', 'Ad Aigues-Mortes una folla uccide operai italiani delle saline.', 0, [['ITA', 'FRA', -12]]),
  ev('carnot', [1894, 6, 24], 'FRA', 'Il presidente Carnot è pugnalato a Lione dall\'anarchico italiano Caserio.', -3, [['FRA', 'ITA', -5]]),
  ev('kruger', [1896, 1, 3], 'GER', 'Guglielmo II si congratula con il presidente Kruger per avere respinto la scorreria di Jameson.', 0, [['GBR', 'GER', -14]]),
  ev('jaccuse', [1898, 1, 13], 'FRA', 'Émile Zola accusa lo Stato maggiore: l\'affare Dreyfus spacca il paese.', -5),
  ev('bava-beccaris', [1898, 5, 8], 'ITA', 'A Milano il generale Bava Beccaris spara sulla folla che chiede pane.', -8),
  ev('elisabetta', [1898, 9, 10], 'AUH', 'L\'imperatrice Elisabetta è uccisa a Ginevra da un anarchico italiano.', -2, [['AUH', 'ITA', -4]]),
  ev('monza', [1900, 7, 29], 'ITA', 'Umberto I è ucciso a Monza dall\'anarchico Bresci.', -5),
  ev('vittoria', [1901, 1, 22], 'GBR', 'Muore la regina Vittoria dopo sessantatré anni di regno.', -1),
  ev('mckinley', [1901, 9, 6], 'USA', 'Il presidente McKinley è colpito all\'esposizione di Buffalo; gli succede Theodore Roosevelt.', -3),
  ev('belgrado', [1903, 6, 11], 'SER', 'Gli ufficiali uccidono re Alessandro Obrenović: tornano i Karađorđević, amici della Russia.', -8, [['SER', 'AUH', -18], ['AUH', 'SER', -15], ['SER', 'RUS', 12], ['GBR', 'SER', -20]]),
  ev('domenica-di-sangue', [1905, 1, 22], 'RUS', 'A Pietroburgo la truppa spara sulla folla davanti al Palazzo d\'Inverno: comincia la rivoluzione.', -15),
  ev('regicidio', [1908, 2, 1], 'POR', 'Re Carlo e l\'erede sono uccisi a Lisbona.', -10),
  ev('giovani-turchi', [1908, 7, 24], 'TUR', 'La rivolta dei Giovani Turchi costringe il sultano a ripristinare la costituzione.', 4),
  ev('portogallo', [1910, 10, 5], 'POR', 'Lisbona proclama la repubblica.', -6),
  ev('messico', [1910, 11, 20], 'MEX', 'Madero chiama il Messico alle armi contro Porfirio Díaz.', -20),
  ev('wuchang', [1911, 10, 10], 'CHI', 'La guarnigione di Wuchang si ammutina: le province lasciano i Qing.', -25),
];
