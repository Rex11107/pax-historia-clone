// Impostazioni: una tenda che entra da destra sopra qualunque scheda (corte 11, capo 8). Sezioni che si aprono una alla volta,
// ogni scelta si salva da sola.

import type { WorldMode } from '../engine/chancery';
import { formatDate } from '../engine/world';
import type { GameState } from '../engine/types';
import { Game } from '../game';
import { chatJSON, usage, usageText } from '../llm/client';
import { deleteSave, listSaves, loadGame, saveSettings, type Settings } from '../storage/storage';
import { APP_VERSION, installUpdate, isNative, isNewer, latestRelease, type Release } from '../update';
import { $, fmtK, h } from './dom';
import { setTextSize, TEXT_SIZES } from './layout';

export type Section = 'partite' | 'regole' | 'schermo' | 'modello' | 'aggiornamenti';

export interface SettingsHost {
  readonly game: Game;
  readonly settings: Settings;
  /** apre una partita da uno stato salvato; gli errori arrivano al giocatore */
  open(state: GameState): void;
  toast(m: string): void;
  rerender(): void;
  dialog(title: string, content: (string | Node)[], confirm: string, onConfirm: () => void): void;
}

export class SettingsView {
  isOpen = false;
  private section: Section | null = 'partite';
  private update: { checking: boolean; latest: Release | null; error: string } = { checking: false, latest: null, error: '' };

  constructor(private host: SettingsHost) {}

  bind() {
    $('#settings-btn').addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
    $('#drawer-close').addEventListener('click', () => this.close());
    $('#scrim').addEventListener('click', () => this.close());
    // si chiude anche spingendola fuori col dito
    let x0 = 0, y0 = 0;
    const d = $('#drawer');
    d.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    d.addEventListener('touchend', (e) => { const t = e.changedTouches[0]; if (t.clientX - x0 > 70 && Math.abs(t.clientY - y0) < 50) this.close(); }, { passive: true });
  }

  open(section?: Section) {
    if (section) this.section = section;
    this.isOpen = true;
    this.render();
    $('#drawer').classList.add('open'); $('#scrim').classList.add('open');
    $('#drawer').inert = false;
    $('#drawer-close').focus({ preventScroll: true });
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    $('#drawer').classList.remove('open'); $('#scrim').classList.remove('open');
    $('#drawer').inert = true;
    this.host.rerender();
  }

  private render() {
    const names: [Section, string, string, () => Node][] = [
      ['partite', 'Partite', 'salva, carica, nuova partita', () => this.games()],
      ['regole', 'Regole della partita', this.rulesLine(), () => this.rules()],
      ['schermo', 'Schermo', 'testo, animazioni', () => this.screen()],
      ['modello', 'Modello AI', this.host.settings.keyNotice ? 'la chiave va inserita di nuovo' : this.host.game.hasKey ? this.host.settings.model : 'manca la chiave API', () => this.model()],
      ['aggiornamenti', 'Aggiornamenti', `versione ${APP_VERSION}`, () => this.updates()],
    ];
    $('#drawer-body').replaceChildren(...names.map(([id, title, line, body]) => {
      const on = this.section === id;
      return h('section', { class: `fold${on ? ' on' : ''}` },
        h('button', { class: 'fold-head', 'aria-expanded': String(on), onclick: () => { this.section = on ? null : id; this.render(); } },
          h('span', { class: 'gt' }, h('b', null, title), h('small', null, line)), h('span', { class: 'gc', 'aria-hidden': 'true' }, '›')),
        on ? h('div', { class: 'fold-body' }, body()) : null);
    }));
  }

  private async persist() {
    this.host.game.config = this.host.settings;
    try { await saveSettings(this.host.settings); }
    catch (e) { this.host.toast(`La chiave API non è stata salvata: ${(e as Error).message}. Vale fino alla chiusura dell'app.`); }
  }

  private seg<T extends string>(cur: T, opts: readonly (readonly [T, string])[], set: (v: T) => void): Node {
    return h('div', { class: 'seg' }, ...opts.map(([v, l]) => h('button', { class: cur === v ? 'on' : '', 'aria-pressed': String(cur === v), onclick: () => { set(v); void this.persist(); this.render(); } }, l)));
  }

  // --- sezioni ---
  private games(): Node {
    const saves = h('ul', { class: 'list plain' });
    void listSaves().then((all) => saves.replaceChildren(...all.map((m) => h('li', null,
      h('div', { class: 'row' }, h('b', null, m.label), h('span', { class: 'sub' }, m.slot === 'auto' ? 'automatico' : formatDate(m.day))),
      h('div', { class: 'buttons' },
        h('button', { onclick: async () => { const state = await loadGame(m.slot); if (state) { this.close(); this.host.open(state); } else this.host.toast('Salvataggio illeggibile.'); } }, 'Carica'),
        m.slot !== 'auto' ? h('button', { class: 'quiet', onclick: async () => { await deleteSave(m.slot); this.render(); } }, 'Elimina') : null)))));
    return h('div', null,
      h('div', { class: 'buttons' },
        h('button', { class: 'primary', onclick: async () => { await this.host.game.save(`slot-${Date.now()}`); this.host.toast('Partita salvata.'); this.render(); } }, 'Salva la partita'),
        h('button', { class: 'danger', onclick: () => this.host.dialog('Iniziare una nuova partita?', ['La partita attuale resta nel salvataggio automatico finché non giochi un turno della nuova.'], 'Nuova partita', () => location.reload()) }, 'Nuova partita')),
      saves,
      h('div', { class: 'buttons' }, h('button', { onclick: () => this.exportSave() }, 'Esporta (copia)'), h('button', { onclick: () => this.importSave() }, 'Importa')));
  }

  private rulesLine(): string {
    const st = this.host.settings;
    return `mondo ${{ storica: 'storico', plausibile: 'plausibile', libera: 'libero' }[st.worldMode ?? 'storica']}, pace ${{ engine: 'del motore', own: 'mia nelle mie guerre', all: 'mia ovunque' }[st.peaceMode ?? 'engine']}`;
  }

  private rules(): Node {
    const st = this.host.settings, world = st.worldMode ?? 'storica', peace = st.peaceMode ?? 'engine', col = st.colonialMode ?? 'storico';
    const opt = (o: Partial<NonNullable<GameState['options']>>) => { Object.assign(st, o); this.host.game.state.options = { ...(this.host.game.state.options ?? {}), ...o }; };
    return h('div', null,
      h('h4', null, 'Andamento del mondo'),
      this.seg<WorldMode>(world, [['storica', 'Storico'], ['plausibile', 'Plausibile'], ['libera', 'Libero']], (v) => opt({ worldMode: v })),
      h('p', { class: 'sub' }, { storica: 'Trattati, crisi e fatti politici dell\'epoca arrivano alla loro data e finiscono come nella storia, finché le tue mosse non cambiano le condizioni.', plausibile: 'La stessa agenda, ma date ed esiti scivolano, e nascono crisi e alleanze nuove. Una guerra fra grandi potenze è rara, non impossibile.', libera: 'Nessuna agenda: alleanze, crisi e guerre nascono solo da interessi e giudizi.' }[world]),
      h('h4', null, 'Chi detta la pace'),
      this.seg(peace, [['engine', 'Il motore'], ['own', 'Io, nelle mie guerre'], ['all', 'Io, in tutte']] as const, (v) => opt({ peaceMode: v })),
      h('p', { class: 'sub' }, { engine: 'Il motore decide se le condizioni sono accettabili (punteggio di guerra) e detta le paci fra le altre nazioni.', own: 'Nelle tue guerre imponi le condizioni anche oltre il punteggio; le paci altrui le detta il motore.', all: 'Imponi le tue condizioni e detti anche le paci fra le altre nazioni (in Diplomazia; dopo due settimane decide il motore).' }[peace]),
      h('h4', null, 'Colonie'),
      this.seg(col, [['storico', 'Storico guidato'], ['libero', 'Libero']] as const, (v) => opt({ colonialMode: v })),
      h('p', { class: 'sub' }, col === 'storico' ? 'Gli interessi coloniali hanno date e prerequisiti leggeri; le altre potenze li perseguono soprattutto nella loro epoca.' : 'Niente date né prerequisiti: ogni interesse dei primi due stadi è aperto da subito (il terzo resta legato alla decisione politica).'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.antiGore ?? true, onchange: (e: Event) => { opt({ antiGore: (e.target as HTMLInputElement).checked }); void this.persist(); } }), ' Niente confini assurdi (exclavi, corridoi, terre irraggiungibili)'));
  }

  private screen(): Node {
    const st = this.host.settings;
    return h('div', null,
      h('h4', null, 'Dimensione del testo'),
      this.seg(st.textSize ?? 'normale', TEXT_SIZES, (v) => { st.textSize = v; setTextSize(v); }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.animate, onchange: (e: Event) => { st.animate = (e.target as HTMLInputElement).checked; void this.persist(); } }), ' Mostra le truppe in marcia a fine settimana'),
      h('p', { class: 'sub' }, 'La disposizione dei pannelli si adatta da sola a telefono, tablet e computer.'));
  }

  private model(): Node {
    const st = this.host.settings;
    const save = () => { delete st.keyNotice; void this.persist(); };
    const field = (label: string, key: 'apiKey' | 'baseUrl' | 'model' | 'diplomacyModel', type = 'text', help = '') => h('label', { class: 'field' }, label,
      h('input', { type, value: st[key] ?? '', autocomplete: 'off', spellcheck: false, oninput: (e: Event) => { (st as unknown as Record<string, string>)[key] = (e.target as HTMLInputElement).value.trim(); }, onchange: save }),
      help ? h('small', null, help) : null);
    const num = (label: string, key: 'priceIn' | 'priceCached' | 'priceOut' | 'tokenCap', help = '') => h('label', { class: 'field' }, label,
      h('input', { type: 'text', inputmode: 'decimal', value: st[key] ? String(st[key]).replace('.', ',') : '', autocomplete: 'off', oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value.replace(',', '.')); if (v > 0) st[key] = key === 'tokenCap' ? Math.round(v) : v; else delete st[key]; }, onchange: save }),
      help ? h('small', null, help) : null);
    return h('div', null,
      st.keyNotice ? h('p', { class: 'notice' }, st.keyNotice) : null,
      h('p', { class: 'sub' }, 'La chiave resta solo su questo dispositivo, cifrata, e viene inviata solo al provider indicato. Senza chiave si gioca lo stesso: mancano le lettere e i dispacci narrati.'),
      field('Chiave API', 'apiKey', 'password', 'Per DeepSeek: platform.deepseek.com → API keys.'),
      h('div', { class: 'buttons' }, h('button', { onclick: () => this.testKey() }, 'Prova la connessione')),
      h('details', null, h('summary', null, 'Provider e modelli'),
        field('Indirizzo del provider', 'baseUrl', 'url', 'Qualsiasi servizio compatibile OpenAI (DeepSeek, OpenRouter…).'),
        field('Modello', 'model', 'text', 'Predefinito: deepseek-v4-flash.'),
        field('Modello per la diplomazia (facoltativo)', 'diplomacyModel', 'text', 'Es. deepseek-v4-pro per negoziati più ricchi. Vuoto = stesso modello.')),
      h('details', null, h('summary', null, 'Spesa e tetto'),
        h('p', { class: 'sub' }, 'I prezzi per milione di token stanno sul sito del provider: scritti qui, il gioco stima quanto costa ogni settimana.'),
        num('Prezzo in ingresso', 'priceIn'), num('Prezzo in ingresso dalla cache (facoltativo)', 'priceCached'), num('Prezzo in uscita', 'priceOut'),
        num('Tetto di token per settimana di gioco', 'tokenCap', 'Vuoto o 0: nessun tetto. Oltre il tetto il dispaccio lo scrive il motore, gratis.')),
      h('p', { class: 'sub' }, usage.calls ? `Uso da quando l'app è aperta: ${usageText(st, usage)}; ${fmtK(usage.cachedTokens)} token dalla cache.` : 'Nessuna chiamata al modello da quando l\'app è aperta.'));
  }

  private updates(): Node {
    const u = this.update, newer = u.latest && isNewer(u.latest);
    const status = u.checking ? 'Controllo in corso…' : u.error ? `Controllo non riuscito: ${u.error}` : !u.latest ? ''
      : newer ? `Disponibile la versione ${u.latest.version}.` : APP_VERSION === 'dev' ? `Ultima versione pubblicata: ${u.latest.version}.` : 'Hai già l\'ultima versione.';
    return h('div', null,
      h('p', { class: 'sub' }, `Versione installata: ${APP_VERSION}.${status ? ` ${status}` : ''}`),
      newer && isNative() ? h('p', { class: 'sub' }, 'Si apre il download del nuovo APK: al termine tocca la notifica e conferma l\'installazione. La partita resta salvata.') : null,
      h('div', { class: 'buttons' },
        h('button', { disabled: u.checking, onclick: () => this.checkUpdate() }, 'Controlla aggiornamenti'),
        newer ? h('button', { class: 'primary', onclick: () => installUpdate(async () => { const g = this.host.game; if (g && !g.busy) await g.save('auto'); }).catch((e) => this.host.toast(`Salvataggio non riuscito, aggiornamento sospeso: ${(e as Error).message}`)) }, isNative() ? `Scarica e installa ${u.latest!.version}` : 'Ricarica') : null));
  }

  private async checkUpdate() {
    this.update = { checking: true, latest: null, error: '' };
    this.render();
    try { this.update = { checking: false, latest: await latestRelease(), error: '' }; } catch (e) { this.update = { checking: false, latest: null, error: (e as Error).message }; }
    this.render();
  }

  private async testKey() {
    const st = this.host.settings;
    await this.persist();
    try {
      this.host.toast('Prova in corso…');
      const r = await chatJSON(st, [{ role: 'system', content: 'Rispondi solo con un oggetto JSON.' }, { role: 'user', content: 'Rispondi con {"ok": true}.' }], { maxTokens: 50, temperature: 0 });
      this.host.toast(r.ok ? `Connessione riuscita (${st.model}).` : `Il provider risponde, ma in modo inatteso: ${JSON.stringify(r).slice(0, 80)}`);
    } catch (e) { this.host.toast((e as Error).message); }
  }

  private async exportSave() {
    const text = JSON.stringify(this.host.game.state);
    try { await navigator.clipboard.writeText(text); this.host.toast(`Salvataggio copiato negli appunti (${Math.round(text.length / 1024)} KB).`); }
    catch { this.host.dialog('Copia il salvataggio', [h('textarea', { rows: 6, readonly: true }, text)], 'Chiudi', () => {}); }
  }

  private importSave() {
    const ta = h('textarea', { rows: 6, placeholder: 'Incolla qui il salvataggio esportato' }) as HTMLTextAreaElement;
    this.host.dialog('Importa una partita', [ta], 'Importa', () => {
      // la validità la decide migrate: i suoi errori sono già scritti per il giocatore
      let state: GameState;
      try { state = JSON.parse(ta.value) as GameState; } catch { this.host.toast('Il testo incollato non è un salvataggio valido.'); return; }
      this.close();
      this.host.open(state);
    });
  }
}
