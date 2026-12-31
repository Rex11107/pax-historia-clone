// Dispacci → Agenda e fronti: le decisioni in attesa, i fronti delle nostre guerre, le intenzioni delle altre potenze.

import { agendaOf, byText, frontsOf, frontText, rivalsOf, type Mood, type Place } from '../engine/agenda';
import type { Tag } from '../engine/types';
import { nationName, the, type World } from '../engine/world';
import { placeName } from '../scenario/nomiProvince';
import { fmtK, h } from './dom';

interface Host {
  readonly world: World;
  go(place: Place): void;
  talk(tag: Tag): void;
  show(ids: number[], at: number): void;
}

const MOOD: Record<Mood, string> = { amichevoli: 'mood-good', tranquilli: '', freddi: 'mood-cold', ostili: 'mood-bad', 'in guerra': 'mood-bad' };

export class AgendaView {
  constructor(private host: Host) {}

  view(): Node {
    const w = this.host.world, me = w.state.player;
    const items = agendaOf(w, me), wars = frontsOf(w, me);
    return h('div', null,
      h('h3', null, 'Da decidere'),
      items.length ? h('ul', { class: 'list' }, ...items.map((x) => h('li', { class: `agenda ${x.level.replace(' ', '-')}`, onclick: () => this.host.go(x.place) },
        h('div', null, x.text),
        h('div', { class: 'sub' }, `${x.level}${x.by !== undefined ? ` · ${byText(w, x.by)}` : ''}`)))) : h('p', { class: 'muted' }, 'Niente aspetta una nostra decisione.'),
      wars.length ? h('h3', null, 'Fronti') : null,
      ...wars.map((v) => h('div', { class: 'card' },
        h('div', { class: 'row' }, h('b', null, v.war.name), h('span', { class: `num ${v.score < 0 ? 'neg' : v.score > 0 ? 'pos' : ''}` }, v.score ? `${v.score > 0 ? '+' : '−'}${Math.abs(v.score)}` : 'pari')),
        h('p', { class: 'sub' }, `Contro ${v.enemies.map((t) => the(w, t)).join(', ')}${v.friends.length ? `; con noi ${v.friends.slice(0, 6).map((t) => the(w, t)).join(', ')}${v.friends.length > 6 ? ' e altri' : ''}` : ''}.`),
        v.fronts.length ? h('ul', { class: 'list' }, ...v.fronts.slice(0, 6).map((f) => h('li', { onclick: () => this.host.show(f.provinces, f.at) },
          h('div', { class: 'row' }, h('b', null, placeName(w.map.provinces[f.at])), h('span', { class: 'num' }, `${fmtK(f.ours)} – ${fmtK(f.theirs)}`)),
          h('div', { class: 'sub' }, `${f.battle ? 'Si combatte. ' : ''}${frontText(f)}${f.ours ? ` · viveri ${Math.round(f.supply * 100)}%` : ''} · ${f.provinces.length} province`)))) : h('p', { class: 'muted' }, 'Nessun contatto per terra: la guerra si fa per mare o non ancora.'),
        v.fronts.length > 6 ? h('p', { class: 'sub' }, `E altri ${v.fronts.length - 6} fronti minori.`) : null)),
      h('h3', null, 'Rapporti con le altre potenze'),
      h('ul', { class: 'list' }, ...rivalsOf(w, me).map((r) => h('li', { onclick: () => this.host.talk(r.tag) },
        h('div', { class: 'row' }, h('span', null, h('i', { class: 'swatch', style: `background:${w.profiles[r.tag].color}` }), h('b', null, nationName(w, r.tag))), h('span', { class: MOOD[r.mood] }, r.mood)),
        r.notes.length ? h('div', { class: 'sub' }, `${r.notes.join('; ')}.`) : null))),
      h('p', { class: 'muted' }, 'Voci e segnali raccolti dagli ambasciatori: dicono che cosa una potenza prepara, non quando si muoverà.'));
  }
}
