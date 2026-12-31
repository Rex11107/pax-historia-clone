// Diplomazia senza modello linguistico (blocco D2): proposte arrivate, crisi in corso, note ufficiali, ultimatum.
// Mostra e chiama soltanto: le regole stanno in engine/chancery.ts ed engine/crises.ts.

import { answerOffer, casusText, chancery, engineAnswer, sendNote, type Offer } from '../engine/chancery';
import { chooseCrisis, claimable, crisisIndemnity, crisisRatio, demandText, intervene, interveneRefusal, sendUltimatum, ultimatumRefusal, type Crisis, type CrisisChoice, type Demand } from '../engine/crises';
import type { Proposal } from '../engine/diplomacy';
import type { Tag } from '../engine/types';
import { al, atWar, formatDate, nationName, the, type World } from '../engine/world';
import { placeName } from '../scenario/nomiProvince';
import { h } from './dom';

export interface DiplomacyHost {
  readonly world: World;
  toast(m: string): void;
  changed(): void;
  rerender(): void;
  dialog(title: string, content: (string | Node)[], confirm: string, onConfirm: () => void): void;
}

const CHOICE: Record<CrisisChoice, string> = { cedere: 'Cedere', resistere: 'Resistere', mediazione: 'Chiedere una mediazione', guerra: 'Dichiarare guerra', ritirarsi: 'Ritirarsi' };
const weeks = (d: number) => { const n = Math.max(1, Math.ceil(d / 7)); return n === 1 ? 'una settimana' : `${n} settimane`; };

export class DiplomacyView {
  constructor(private host: DiplomacyHost) {}

  /** Quante cose aspettano una risposta: per il segno sulla scheda e l'agenda. */
  static waiting(w: World): number {
    const c = w.state.chancery, me = w.state.player;
    if (!c) return 0;
    return c.offers.length + c.crises.filter((x) => !x.choice && (x.b === me || (x.a === me && x.stage === 'rifiuto'))).length;
  }

  /** Proposte e crisi, in cima alla scheda Diplomazia. */
  desk(): Node | null {
    const w = this.host.world, c = chancery(w);
    if (!c.offers.length && !c.crises.length) return null;
    return h('div', null,
      c.offers.length ? h('h3', null, 'Proposte sul tavolo') : null, ...c.offers.map((o) => this.offer(o)),
      c.crises.length ? h('h3', null, 'Crisi fra Stati') : null, ...c.crises.map((x) => this.crisis(x)));
  }

  private act(err: string | null, ok: string) { this.host.toast(err ?? ok); this.host.changed(); }

  private offer(o: Offer): Node {
    const w = this.host.world;
    const what = o.type === 'alliance' ? `un'alleanza difensiva di ${o.years} anni${casusText(w, o)}` : `un patto di non aggressione di ${o.years} anni`;
    return h('div', { class: 'card confirm' },
      h('p', null, h('b', null, nationName(w, o.from)), o.renewal ? ' propone di rinnovare ' : ' propone ', what, o.name ? `: ${o.name}` : '', '.'),
      h('p', { class: 'sub' }, `Aspetta una risposta entro ${weeks(o.until - w.state.day)}. Rifiutare o tacere raffredda i rapporti.`),
      h('div', { class: 'buttons' },
        h('button', { class: 'primary', onclick: () => this.act(answerOffer(w, o.id, true), 'Trattato firmato.') }, 'Firma'),
        h('button', { onclick: () => this.act(answerOffer(w, o.id, false), 'Proposta respinta.') }, 'Rifiuta')));
  }

  private crisis(x: Crisis): Node {
    const w = this.host.world, me = w.state.player;
    const r = crisisRatio(w, x);
    const force = r > 1.5 ? `nettamente più forte ${the(w, x.a)}` : r > 1.1 ? `un po' più forte ${the(w, x.a)}` : r > 0.9 ? 'forze pari' : r > 0.65 ? `un po' più forte ${the(w, x.b)}` : `nettamente più forte ${the(w, x.b)}`;
    const mine: CrisisChoice[] = x.b === me ? ['resistere', 'mediazione', 'cedere'] : x.a === me && x.stage === 'rifiuto' ? ['mediazione', 'ritirarsi', 'guerra'] : [];
    const third = !mine.length && x.a !== me && !interveneRefusal(w, x);
    const side = (how: 'mediare' | 'a' | 'b', label: string) => h('button', { onclick: () => this.act(intervene(w, x.id, how), how === 'mediare' ? 'Ci siamo offerti come mediatori.' : 'Abbiamo preso posizione.') }, label);
    const names = (l: Tag[]) => l.map((t) => the(w, t)).join(', ');
    return h('div', { class: mine.length ? 'card confirm' : 'card' },
      h('div', { class: 'row' }, h('b', null, x.title), h('span', { class: 'sub' }, `fino al ${formatDate(x.deadline)}`)),
      h('p', null, x.text),
      h('p', { class: 'sub' }, `${nationName(w, x.a)} contro ${nationName(w, x.b)}: chiede ${demandText(w, x)}. In campo: ${force}.`,
        x.backA.length ? ` Con lo sfidante: ${names(x.backA)}.` : '', x.backB.length ? ` Con lo sfidato: ${names(x.backB)}.` : '', x.mediator ? ` Media ${the(w, x.mediator)}.` : ''),
      x.a === me && x.stage === 'ultimatum' ? h('p', { class: 'sub' }, 'Aspettiamo la loro risposta.') : null,
      mine.length ? h('div', { class: 'seg' }, ...mine.map((c) => h('button', { class: x.choice === c ? 'on' : '', onclick: () => { const go = () => this.act(chooseCrisis(w, x.id, c), `Decisione presa: ${CHOICE[c].toLowerCase()}. Vale alla scadenza, e fino ad allora si può cambiare.`); if (c === 'guerra') this.host.dialog(`Guerra ${al(w, x.b)}?`, ['Alla scadenza la guerra comincerà da sola, con gli alleati di tutti e due.'], 'Sì, guerra', go); else go(); } }, CHOICE[c]))) : null,
      mine.length ? h('p', { class: 'sub' }, x.b === me ? 'Senza una scelta resistiamo: chi ci sfida potrà recedere o passare alle armi.' : 'Senza una scelta ci ritiriamo.') : null,
      third ? h('div', { class: 'buttons' }, side('mediare', 'Offrire mediazione'), side('a', `Con ${the(w, x.a)}`), side('b', `Con ${the(w, x.b)}`)) : null);
  }

  /** Nella pagina di una nazione: nota ufficiale con risposta immediata, e ultimatum. */
  notes(tag: Tag, draft: () => Proposal | null): Node | null {
    const w = this.host.world, me = w.state.player;
    const err = ultimatumRefusal(w, me, tag);
    return h('div', { class: 'buttons' },
      h('button', { onclick: () => {
        const p = draft();
        if (!p) { this.host.toast('Scegli prima una proposta formale dall\'elenco qui sopra.'); return; }
        const a = sendNote(w, tag, p);
        this.host.toast(a.ok ? 'Accettato: l\'accordo è firmato.' : `Rifiutato: ${a.reason}.`);
        this.host.changed();
      } }, 'Nota ufficiale'),
      atWar(w.state, me, tag) ? null : h('button', { class: 'danger', onclick: () => { if (err) this.host.toast(`Nessun ultimatum: ${err}.`); else this.ultimatum(tag); } }, 'Ultimatum'));
  }

  /** Previsione della risposta, mentre si sceglie la proposta. */
  forecast(tag: Tag, p: Proposal | null): string {
    if (!p) return 'La nota ufficiale ha una risposta immediata, senza modello AI.';
    const a = engineAnswer(this.host.world, this.host.world.state.player, tag, p);
    return a.ok ? `Risposta prevista: sì${a.need || a.score ? ` (${a.reason})` : ''}.` : `Risposta prevista: no (${a.reason}).`;
  }

  private ultimatum(tag: Tag) {
    const w = this.host.world, me = w.state.player;
    const land = claimable(w, me, tag).slice(0, 12), money = crisisIndemnity(w, tag);
    const opts: [string, Demand][] = [['Scuse e soddisfazione pubblica', { type: 'scuse' }], [`Un'indennità di ${money} milioni`, { type: 'indennita', amount: money }],
      ...land.map((p): [string, Demand] => [`La cessione di ${placeName(w.map.provinces[p])}`, { type: 'provincia', province: p }])];
    const sel = h('select', null, ...opts.map(([l], i) => h('option', { value: String(i) }, l))) as HTMLSelectElement;
    this.host.dialog(`Ultimatum ${al(w, tag)}`, [
      h('label', { class: 'field' }, 'Che cosa chiediamo', sel),
      `Avranno tre settimane. Se rifiutano dovremo scegliere fra guerra, mediazione e ritirata: ritirarsi costa stabilità. Le altre potenze ci giudicheranno un po' peggio, e un nuovo ultimatum sarà possibile solo fra sei mesi.`,
    ], 'Consegna l\'ultimatum', () => this.act(sendUltimatum(w, tag, opts[Number(sel.value)][1]), 'Ultimatum consegnato.'));
  }
}
