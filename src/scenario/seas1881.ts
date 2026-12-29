// I mari con un nome: le regioni in cui stanno le squadre navali (blocco D1).
//
// Ogni mare nasce da un punto [lon, lat]; le zone di mare della mappa vanno al punto più vicino per rotta, non in linea
// d'aria, così un istmo divide due mari anche se sono vicini. `cap` = divisioni che una nazione può tenervi in missione:
// un mare chiuso ne regge meno di un oceano, e la mappa non si riempie di pedine.

export interface SeaDef { id: string; name: string; at: [number, number]; cap: number }

const s = (id: string, name: string, lon: number, lat: number, cap: number): SeaDef => ({ id, name, at: [lon, lat], cap });

export const SEAS: SeaDef[] = [
  s('nord', 'Mare del Nord', 3, 56, 16),
  s('baltico', 'Mar Baltico', 19, 57.5, 12),
  s('manica', 'La Manica', -2, 50, 12),
  s('approcci', 'Mari d\'Irlanda', -11, 51, 12),
  s('norvegia', 'Mar di Norvegia', 5, 66, 12),
  s('barents', 'Mar di Barents', 38, 72, 8),
  s('biscaglia', 'Golfo di Biscaglia', -5, 45.5, 12),
  s('iberico', 'Acque di Gibilterra e del Portogallo', -11, 38, 12),
  s('med_ovest', 'Mediterraneo occidentale', 5, 40, 12),
  s('tirreno', 'Mar Tirreno', 12, 40, 12),
  s('adriatico', 'Mare Adriatico', 16, 42.8, 8),
  s('ionio', 'Mar Ionio', 18, 36, 12),
  s('egeo', 'Mar Egeo', 25, 38.5, 8),
  s('levante', 'Mare di Levante', 30, 34, 12),
  s('nero', 'Mar Nero', 34, 43.5, 8),
  s('rosso', 'Mar Rosso', 38, 20, 8),
  s('arabico', 'Mare Arabico', 62, 15, 12),
  s('persico', 'Golfo Persico', 51, 27, 8),
  s('bengala', 'Golfo del Bengala', 88, 14, 12),
  s('indiano_ovest', 'Oceano Indiano occidentale', 60, -10, 16),
  s('mozambico', 'Canale del Mozambico', 41, -17, 8),
  s('capo', 'Mare del Capo', 20, -37, 12),
  s('indiano_sud', 'Oceano Indiano meridionale', 85, -28, 16),
  s('guinea', 'Golfo di Guinea', 3, 1, 12),
  s('senegal', 'Atlantico del Capo Verde', -21, 16, 12),
  s('atl_nord', 'Atlantico settentrionale', -35, 48, 16),
  s('atl_centro', 'Atlantico centrale', -42, 28, 16),
  s('atl_sud', 'Atlantico meridionale', -12, -25, 16),
  s('terranova', 'Mare di Terranova', -56, 45, 12),
  s('usa_est', 'Costa atlantica degli Stati Uniti', -71, 36, 12),
  s('messico', 'Golfo del Messico', -90, 25, 12),
  s('caraibi', 'Mar dei Caraibi', -74, 15, 12),
  s('brasile', 'Mare del Brasile', -34, -12, 12),
  s('plata', 'Mare del Plata', -52, -37, 12),
  s('horn', 'Mare di Capo Horn', -67, -56, 8),
  s('peru', 'Mare del Cile e del Perù', -76, -22, 12),
  s('panama', 'Golfo di Panama', -85, 3, 12),
  s('california', 'Mare della California', -122, 33, 12),
  s('alaska', 'Golfo d\'Alasca', -145, 55, 8),
  s('hawaii', 'Pacifico settentrionale', -160, 25, 16),
  s('polinesia', 'Pacifico meridionale', -150, -20, 16),
  s('coralli', 'Mar dei Coralli', 157, -15, 12),
  s('tasmania', 'Mare di Tasmania', 160, -38, 12),
  s('australia', 'Mare dell\'Australia occidentale', 114, -30, 12),
  s('giava', 'Mari delle Indie Orientali', 113, -6, 12),
  s('cina_sud', 'Mar Cinese Meridionale', 113, 14, 12),
  s('cina_est', 'Mar Cinese Orientale', 124, 29, 12),
  s('giallo', 'Mar Giallo', 122, 37, 8),
  s('giappone', 'Mar del Giappone', 135, 40, 12),
  s('nippon', 'Costa pacifica del Giappone', 144, 37, 12),
  s('filippine', 'Mare delle Filippine', 135, 15, 16),
  s('ochotsk', 'Mari di Ochotsk e di Bering', 160, 55, 12),
];
