// Marina: squadre, ordini, arsenale e cantieri (scheda «Esercito», voce «Marina»).
import { fleetCost, navyBudget } from '../engine/economy';
import * as N from '../engine/navy';
import { knows, tech } from '../engine/research';
import { seaStatus, type SeaStatus } from '../engine/naval-war';
import { seaDef, seaName, seaNeighbors, SEAS } from '../engine/seas';
import type { Tag } from '../engine/types';
import { seaTradeOf } from '../engine/sea-trade';
import { enemiesOf, nationName, type World } from '../engine/world';
import { h } from './dom';

interface Host {
  world: World;
  toast(msg: string): void;
  changed(): void;
  rerender(): void;
  /** inquadra un mare sulla mappa */
  showSea(id: string): void;
}

const n1 = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');
const years = (weeks: number) => (weeks < 52 ? `${Math.ceil(weeks)} settimane` : `${n1(weeks / 52)} anni`);
const STATUS: Record<SeaStatus, string> = { libero: '', nostro: 'nostro', conteso: 'conteso', nemico: 'in mano al nemico' };
const EFFECT: Record<SeaStatus, string> = {
  libero: '', nostro: 'Il mare è nostro: truppe e rifornimenti passano sicuri.',
  conteso: 'Mare conteso: truppe e rifornimenti passano, ma i trasporti possono essere attaccati.',
  nemico: 'Mare in mano al nemico: niente imbarchi, sbarchi, rifornimenti e stretti. Serve una forza che superi due terzi della sua.',
};
const divs = (n: number) => (n === 1 ? '1 divisione' : `${n} divisioni`);

export class NavyView {
  squadron: string | null = null;
  /** mare aperto (toccato sulla mappa o scelto dalla lista) */
  sea: string | null = null;
  private page: 'squadre' | 'cantieri' | 'mari' = 'squadre';
  /** destinazione scelta e non ancora ordinata */
  private to = '';
  private mission: N.Mission | '' = '';
  private ship: string | null = null;
  private cls: N.ShipClass = 'corazzata';

  constructor(private host: Host) {}

  view(): Node {
    const w = this.host.world, me = w.state.player, v = N.navyOf(w, me);
    const q = v.squadrons.find((x) => x.id === this.squadron);
    if (q) return this.viewSquadron(w, me, q);
    if (this.sea) return this.viewSea(w, me, this.sea);
    const go = (p: typeof this.page, label: string) => h('button', { class: this.page === p ? 'on' : '', onclick: () => { this.page = p; this.host.rerender(); } }, label);
    return h('div', null,
      h('div', { class: 'seg subnav' }, go('squadre', 'Squadre'), go('cantieri', `Cantieri${v.yard.length ? ` (${v.yard.length})` : ''}`), go('mari', 'Mari')),
      this.page === 'squadre' ? this.viewFleet(w, me, v) : this.page === 'cantieri' ? this.viewYards(w, me, v) : this.viewSeas(w, me));
  }

  private act(err: string | null, ok: string) {
    this.host.toast(err ? `Non si può: ${err}.` : ok);
    if (!err) this.host.changed(); else this.host.rerender();
  }
  private focus(sea: string) { this.host.showSea(sea); }

  /** Il mare da mettere in evidenza sulla mappa. */
  shownSea(): string | null { return this.squadron ? this.to || null : this.sea; }
  /** Tocco su un mare: con una squadra aperta è la sua destinazione, altrimenti si apre la scheda del mare. */
  tapSea(id: string, ordering: boolean) { if (ordering) this.to = id; else { this.squadron = null; this.sea = id; } }

  private viewSea(w: World, me: Tag, id: string): Node {
    const p = N.seaPowers(w, id), base = N.bases(w, me);
    const all = Object.keys(w.state.navies ?? {}).flatMap((tag) => N.navyOf(w, tag).squadrons.filter((q) => q.sea === id).map((q) => ({ tag, q })));
    const line = (q: N.Squadron) => `${N.MISSIONS[q.mission].label} · ${divs(q.ships.length)} · forza ${Math.round(N.squadronPower(q))}${q.move ? ` · in viaggio per ${seaName(q.move.to)}` : ''}`;
    const mine = all.filter((x) => x.tag === me), others = all.filter((x) => x.tag !== me);
    const away = N.navyOf(w, me).squadrons.filter((q) => q.sea !== id && q.ships.length).map((q) => ({ q, days: N.voyage(w, me, q, id) })).filter((x) => isFinite(x.days)).sort((a, b) => a.days - b.days);
    const total = p.reduce((t, x) => t + x.power, 0);
    const near = seaNeighbors(w, id);
    return h('div', null,
      h('button', { class: 'link', onclick: () => { this.sea = null; this.page = 'mari'; this.host.rerender(); } }, '‹ Tutti i mari'),
      h('h3', null, seaName(id)),
      h('p', { class: 'sub' }, `${base.has(id) ? 'Abbiamo una base ⚓' : 'Non abbiamo basi'} · nostre divisioni in missione ${N.atSea(w, me, id)} di ${seaDef(id)!.cap}`),
      EFFECT[seaStatus(w, me, id)] ? h('p', { class: 'notice' }, EFFECT[seaStatus(w, me, id)]) : null,
      h('h3', null, 'Chi tiene il mare'),
      p.length ? h('ul', { class: 'list plain' }, ...p.slice(0, 5).map((x) => h('li', null, h('div', { class: 'row' }, h('span', null, nationName(w, x.tag)), h('span', { class: 'num' }, Math.round(x.power))), h('div', { class: 'meter' }, h('i', { style: `width:${Math.round((x.power / total) * 100)}%;background:${w.profiles[x.tag]?.color ?? '#999'}` }))))) : h('p', { class: 'muted' }, 'Nessuna squadra in missione.'),
      h('h3', null, 'Nostre squadre'),
      mine.length ? h('ul', { class: 'list' }, ...mine.map(({ q }) => h('li', { onclick: () => { this.open(q); this.host.rerender(); } }, h('b', null, q.name), h('div', { class: 'sub' }, line(q))))) : h('p', { class: 'muted' }, 'Nessuna.'),
      away.length ? h('div', null, h('h3', null, 'Manda qui'), h('ul', { class: 'list' }, ...away.map(({ q, days }) => h('li', { onclick: () => { this.open(q); this.to = id; this.host.rerender(); } }, h('div', { class: 'row' }, h('b', null, q.name), h('span', { class: 'num' }, `${days} giorni`)), h('div', { class: 'sub' }, `${seaName(q.sea)} · ${line(q)}`))))) : null,
      others.length ? h('div', null, h('h3', null, 'Squadre straniere'), h('ul', { class: 'list plain' }, ...others.map(({ tag, q }) => h('li', null, h('b', null, `${q.name} (${nationName(w, tag)})`), h('div', { class: 'sub' }, line(q)))))) : null,
      near.length ? h('p', { class: 'sub' }, 'Mari vicini: ', ...near.flatMap((x, i) => [i ? ', ' : '', h('button', { class: 'link', onclick: () => { this.sea = x; this.focus(x); this.host.rerender(); } }, seaName(x))])) : null);
  }

  private viewFleet(w: World, me: Tag, v: N.NavyState): Node {
    const cap = N.navyCap(w, me);
    return h('div', null,
      h('dl', { class: 'facts' },
        h('dt', null, 'Forza navale'), h('dd', null, `${Math.round(N.navalOf(w, me))}/100`),
        h('dt', null, 'Divisioni'), h('dd', null, `${N.divisionsOf(w, me)} di ${cap}`),
        h('dt', null, 'Costo'), h('dd', null, `${n1(fleetCost(w, me) * 52)} M l'anno`)),
      this.warTrade(w, me),
      v.squadrons.length ? h('ul', { class: 'list' }, ...v.squadrons.map((q) => h('li', { onclick: () => { this.open(q); this.focus(q.move?.to ?? q.sea); this.host.rerender(); } },
        h('div', { class: 'row' }, h('b', null, q.name), h('span', { class: 'num' }, `forza ${Math.round(N.squadronPower(q))}`)),
        h('div', { class: 'sub' }, `${q.move ? `in viaggio per ${seaName(q.move.to)}, ${Math.ceil(q.move.days)} giorni` : seaName(q.sea)} · ${N.MISSIONS[q.mission].label} · ${divs(q.ships.length)}`))))
        : h('p', { class: 'muted' }, 'Non abbiamo squadre. Una nave nuova si ordina nei cantieri.'),
      h('p', { class: 'muted' }, `Il tetto delle divisioni cresce con porti e industria. Il costo segue classe, serie e aggiornamenti di ogni nave.`));
  }

  /** Blocco e corsa: quanto ci costano, quanto costano ai nemici. */
  private warTrade(w: World, me: Tag): Node | null {
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    const line = (t: Tag) => { const x = seaTradeOf(w, t); return x && (x.blockade || x.raid) ? [x.blockade ? `porti chiusi ${pct(x.blockade)}` : '', x.raid ? `danni dei corsari ${pct(x.raid)}` : ''].filter(Boolean).join(', ') : ''; };
    const ours = line(me), prizes = seaTradeOf(w, me)?.prizes ?? 0;
    const theirs = [...enemiesOf(w.state, me)].map((t) => ({ t, l: line(t) })).filter((x) => x.l);
    if (!ours && !theirs.length && !prizes) return null;
    return h('div', { class: 'notice' },
      ours ? h('p', null, h('b', null, 'Contro di noi: '), `${ours}. In bilancio ${n1(w.state.nations[me].lastBudget?.sea ?? 0)} M a settimana.`) : null,
      ...theirs.map((x) => h('p', null, h('b', null, `${nationName(w, x.t)}: `), `${x.l}.`)),
      prizes ? h('p', null, `Bottino dei nostri corsari: ${n1(prizes)} M a settimana.`) : null);
  }

  private open(q: N.Squadron) { this.squadron = q.id; this.to = q.move?.to ?? q.sea; this.mission = q.mission; this.ship = null; }

  private viewSquadron(w: World, me: Tag, q: N.Squadron): Node {
    const base = N.bases(w, me), v = N.navyOf(w, me);
    if (!this.to || !this.mission) this.open(q);
    const to = this.to, mission = this.mission as N.Mission;
    const near = new Set(seaNeighbors(w, q.sea));
    const label = (id: string) => `${seaName(id)}${base.has(id) ? ' ⚓' : ''}`;
    const opt = (id: string) => h('option', { value: id, selected: id === to }, label(id));
    const groups: [string, string[]][] = [
      ['Qui', [q.sea]],
      ['Mari vicini', SEAS.filter((x) => near.has(x.id)).map((x) => x.id)],
      ['Con una nostra base', SEAS.filter((x) => base.has(x.id) && !near.has(x.id) && x.id !== q.sea).map((x) => x.id)],
      ['Lontani', SEAS.filter((x) => !base.has(x.id) && !near.has(x.id) && x.id !== q.sea).map((x) => x.id)],
    ];
    const err = N.orderRefusal(w, me, q.id, to, mission, base);
    const days = to === q.sea ? 0 : N.voyage(w, me, q, to);
    const same = (q.move?.to ?? q.sea) === to && q.mission === mission;
    const others = v.squadrons.filter((x) => x !== q && x.sea === q.sea && !x.move);
    return h('div', null,
      h('button', { class: 'link', onclick: () => { this.squadron = null; this.sea = null; this.page = 'squadre'; this.host.rerender(); } }, '‹ Tutte le squadre'),
      h('h3', null, q.name, ' ', h('button', { class: 'link', onclick: () => { const n = prompt('Nome della squadra', q.name); if (n) { N.renameSquadron(w, me, q.id, n); this.host.changed(); } } }, 'rinomina')),
      h('p', { class: 'sub' }, `${q.move ? `In viaggio per ${seaName(q.move.to)}: ${Math.ceil(q.move.days)} giorni` : seaName(q.sea)} · forza ${Math.round(N.squadronPower(q))} · ${n1(N.squadronKnots(q))} nodi`),
      h('div', { class: 'seg' }, ...(Object.keys(N.MISSIONS) as N.Mission[]).map((m) => h('button', { class: m === mission ? 'on' : '', onclick: () => { this.mission = m; this.host.rerender(); } }, N.MISSIONS[m].label))),
      h('p', { class: 'sub' }, N.MISSIONS[mission].desc),
      h('label', { class: 'field' }, 'Mare',
        h('select', { onchange: (e: Event) => { this.to = (e.target as HTMLSelectElement).value; this.focus(this.to); this.host.rerender(); } }, ...groups.filter(([, l]) => l.length).map(([g, l]) => h('optgroup', { label: g }, ...l.map(opt)))),
        h('small', null, `Puoi anche toccare il mare sulla mappa. ⚓ = abbiamo una base. Regge ${seaDef(to)!.cap} nostre divisioni in missione; ne avremmo ${N.atSea(w, me, to, q.id) + (mission === 'porto' ? 0 : q.ships.length)}.`)),
      h('div', { class: 'buttons' }, h('button', { class: 'primary', disabled: !!err || same, onclick: () => this.act(N.orderSquadron(w, me, q.id, to, mission), days ? `${q.name} salpa per ${seaName(to)}: ${days} giorni.` : `${q.name}: ${N.MISSIONS[mission].label.toLowerCase()}.`) }, same ? 'Ordine in corso' : days ? `Ordina (${days} giorni)` : 'Ordina')),
      err && !same ? h('p', { class: 'notice' }, `Non si può: ${err}.`) : null,
      h('h3', null, 'Navi'),
      h('ul', { class: 'list' }, ...q.ships.map((x) => this.shipRow(w, me, q, x, others))));
  }

  private shipRow(w: World, me: Tag, q: N.Squadron, x: N.Ship, others: N.Squadron[]): Node {
    const v = N.navyOf(w, me), job = v.yard.find((j) => j.refit?.ship === x.id);
    const mods = x.mods.map((m) => N.refitDef(m)!).filter((m) => !m.role).map((m) => m.name.toLowerCase());
    const head = [
      h('div', { class: 'row' }, h('b', null, N.shipName(x)), h('span', { class: 'num' }, n1(N.shipPower(x)))),
      h('div', { class: 'sub' }, `${N.SHIP_CLASSES[x.cls].label}, serie ${x.tier}${x.ready < 0.995 ? ` · pronte al ${Math.round(x.ready * 100)}%` : ''}${mods.length ? ` · ${mods.join(', ')}` : ''}${job ? ` · in arsenale: ${N.refitDef(job.refit!.mod)!.name.toLowerCase()}` : ''}`),
    ];
    const toggle = () => { this.ship = this.ship === x.id ? null : x.id; this.host.rerender(); };
    if (this.ship !== x.id) return h('li', { onclick: toggle }, ...head);
    // ogni lavoro possibile su questo scafo, con il motivo se oggi non si può
    const jobs = N.REFITS.filter((m) => m.on[x.cls]?.includes(x.tier) && !x.mods.includes(m.id));
    return h('li', null, h('div', { onclick: toggle }, ...head),
      ...jobs.map((m) => {
        const err = N.refitRefusal(w, me, x.id, m.id);
        const why = err === 'manca la ricerca' ? `serve la ricerca «${tech(m.tech)!.name}»` : err;
        return h('div', { class: 'row' },
          h('span', null, m.name, h('div', { class: 'sub' }, `${n1(N.refitPrice(x, m))} M, ${m.weeks} settimane · forza ×${m.power.toString().replace(".", ",")}, mantenimento ×${m.upkeep.toString().replace('.', ',')}${why ? ` · ${why}` : ''}`)),
          h('button', { class: 'link', disabled: !!err, onclick: () => this.act(N.refitShip(w, me, x.id, m.id), `${m.name}: lavori ordinati.`) }, 'Monta'));
      }),
      jobs.length ? null : h('p', { class: 'sub' }, 'Nessun lavoro possibile su questo scafo.'),
      h('div', { class: 'buttons' },
        q.ships.length > 1 && !q.move ? h('button', { onclick: () => this.act(N.moveShips(w, me, [x.id], null), 'Nuova squadra formata.') }, 'Nuova squadra') : null,
        ...(q.move ? [] : others.map((o) => h('button', { onclick: () => this.act(N.moveShips(w, me, [x.id], o.id), `Passa a ${o.name}.`) }, `A ${o.name}`))),
        h('button', { class: 'danger', onclick: () => { if (confirm(`Radiare ${N.shipName(x)}? Non si torna indietro.`)) this.act(N.scrapShip(w, me, x.id), 'Navi radiate.'); } }, 'Radia')));
  }

  private viewYards(w: World, me: Tag, v: N.NavyState): Node {
    const b = navyBudget(w, me);
    const c = N.SHIP_CLASSES[this.cls];
    return h('div', null,
      h('dl', { class: 'facts' },
        h('dt', null, 'Per costruire'), h('dd', null, b.yearly ? `${n1(b.yearly)} M l'anno` : 'niente: la flotta è in economia'),
        h('dt', null, 'Accantonati'), h('dd', null, `${n1(v.fund)} M`)),
      h('p', { class: 'sub' }, v.yard.length || !b.yearly ? 'Gli scali prendono il denaro nell\'ordine della coda. Più denaro: «Programma navale» in Governo, Bilancio.' : b.build ? 'Nessun lavoro: il denaro si accantona, fino a un anno.' : 'Nessun lavoro e fondo pieno: per ora le costruzioni non pesano sul bilancio.'),
      h('label', { class: 'sub' }, h('input', { type: 'checkbox', checked: !!v.auto, onchange: (e: Event) => { const on = (e.target as HTMLInputElement).checked; N.setAuto(w, me, on); this.host.changed(); } }), ' Lascia i cantieri all\'Ammiragliato (costruisce, ammoderna chi è in porto, radia le navi vecchie)'),
      h('h3', null, 'Lavori in corso'),
      v.yard.length ? h('ul', { class: 'list plain' }, ...v.yard.map((j, i) => h('li', null,
        h('div', { class: 'row' }, h('span', null, N.jobLabel(w, me, j)), h('span', null,
          i ? h('button', { class: 'link', onclick: () => { N.firstJob(w, me, j.id); this.host.changed(); } }, 'Prima') : null, ' ',
          h('button', { class: 'link', onclick: () => { N.cancelJob(w, me, j.id); this.host.toast('Lavoro annullato: rientra metà della spesa.'); this.host.changed(); } }, 'Annulla'))),
        h('div', { class: 'meter' }, h('i', { style: `width:${Math.round((j.paid / j.price) * 100)}%` })),
        h('div', { class: 'sub' }, `${n1(j.paid)} di ${n1(j.price)} M · almeno ${years((1 - j.paid / j.price) * j.weeks)}`)))) : h('p', { class: 'muted' }, 'Nessuno.'),
      h('h3', null, 'Ordina navi'),
      h('div', { class: 'seg' }, ...(Object.keys(N.SHIP_CLASSES) as N.ShipClass[]).map((k) => h('button', { class: k === this.cls ? 'on' : '', onclick: () => { this.cls = k; this.host.rerender(); } }, N.SHIP_CLASSES[k].label))),
      h('ul', { class: 'list plain' }, ...c.hulls.map((u, i) => {
        const err = N.buildRefusalShip(w, me, this.cls, i + 1);
        const abroad = N.fromAbroad(w, me, this.cls, i + 1);
        const why = abroad ? err ?? 'in un cantiere inglese, +10%' : u.tech && !knows(w, me, u.tech) ? `serve la ricerca «${tech(u.tech)!.name}» (${tech(u.tech)!.year})` : err;
        return h('li', null, h('div', { class: 'row' }, h('b', null, `${c.ships} ${u.name}`), h('button', { class: 'link', disabled: !!err, onclick: () => this.act(N.buildShip(w, me, this.cls, i + 1), `Ordinate: ${c.ships} ${u.name}.`) }, 'Ordina')),
          h('div', { class: 'sub' }, `Serie ${i + 1} · ${abroad ? n1(u.price * 1.1) : u.price} M, ${years(u.weeks)} · forza ${n1(u.power)}, mantenimento ${n1(u.upkeep)}, ${u.knots} nodi${why ? ` · ${why}` : ''}`));
      })),
      h('p', { class: 'muted' }, 'Una divisione resta della sua serie per sempre: in porto riceve gli aggiornamenti della sua epoca o cambia mestiere.'));
  }

  private viewSeas(w: World, me: Tag): Node {
    const base = N.bases(w, me);
    const rows = SEAS.map((x) => ({ x, p: N.seaPowers(w, x.id), n: N.atSea(w, me, x.id) }))
      .filter((r) => r.n || base.has(r.x.id) || r.p.some((y) => y.tag === me))
      .sort((a, b) => b.n - a.n || (a.x.name < b.x.name ? -1 : 1));
    return h('div', null,
      h('p', { class: 'sub' }, 'Sulla mappa ogni mare ha il colore di chi lo tiene, a righe se è conteso; un tocco lo apre. Qui sotto quelli dove abbiamo navi o basi. In guerra un mare dominato dal nemico è chiuso a truppe, rifornimenti e stretti.'),
      rows.length ? h('ul', { class: 'list' }, ...rows.map(({ x, p, n }) => h('li', { onclick: () => { this.sea = x.id; this.focus(x.id); this.host.rerender(); } },
        h('div', { class: 'row' }, h('b', null, `${x.name}${base.has(x.id) ? ' ⚓' : ''}`), h('span', { class: 'num' }, `${n}/${x.cap}`)),
        h('div', { class: 'sub' }, STATUS[seaStatus(w, me, x.id)] ? h('b', null, `${STATUS[seaStatus(w, me, x.id)]} · `) : null, p.length ? p.slice(0, 4).map((y) => `${nationName(w, y.tag)} ${Math.round(y.power)}`).join(' · ') : 'nessuna squadra')))) : h('p', { class: 'muted' }, 'Non abbiamo né navi né porti.'));
  }
}
