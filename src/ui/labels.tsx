import { render } from 'preact';
import type { Sound } from '../audio/sound';
import type { Game, Selection } from '../game';
import type { Stage } from '../render/stage';
import { scoutable, shipById } from '../sim/commands';
import { FACTIONS, WARES } from '../sim/data';
import { askPrice, available, bidPrice, chartFor, isSite, mayTrade, room } from '../sim/economy';
import { defOf, gateAt, nameOf, pathTo, sectorIds } from '../sim/nav';
import { stationById } from '../sim/ships';
import type { SectorId } from '../sim/types';
import { hueOf, num, visit } from './bits';
import { rankName } from './colony';
import { WareIcon } from './icons';
import { Lettering } from './lettering';

interface SectorPin { el: HTMLButtonElement; note: HTMLElement; known: boolean | null; width: number }

/** Text and markers pinned to the map. Written straight to the DOM: it moves every frame. */
export class Labels {
  /** Whatever label the pointer is on, so the map can ring it too. */
  hover: Selection = null;
  private root = document.createElement('div');
  private sectors = new Map<SectorId, SectorPin>();
  private stations = new Map<number, HTMLButtonElement>();
  private gates: { link: string; from: SectorId; to: SectorId; el: HTMLButtonElement }[] = [];
  private reticle = document.createElement('div');
  private focus = document.createElement('div');
  private route = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  /** Your ships, marked once they are too small to tell apart. */
  private marks = new Map<number, HTMLElement>();
  /** Contracts, over the stations that are paying. */
  private asks = new Map<number, HTMLButtonElement>();
  private frame = 0;
  private notes = new Map<SectorId, string>();
  private edge: SectorId[] = [];
  private thieves = new Set<SectorId>();

  constructor(private game: Game, private stage: Stage, private sound: Sound, parent: HTMLElement) {
    this.root.className = 'labels';
    this.reticle.className = 'reticle';
    this.focus.className = 'reticle soft';
    this.route.classList.add('route');
    this.route.append(this.line);
    this.root.append(this.route, this.focus, this.reticle);
    const { galaxy } = game.world;
    for (const id of sectorIds(galaxy)) {
      const el = this.button('pin sector-pin', { kind: 'sector', id });
      const name = document.createElement('span');
      const note = document.createElement('small');
      el.append(name, note);
      this.sectors.set(id, { el, note, known: null, width: 0 });
    }
    for (const l of galaxy.links) {
      if (!l.dormant) continue;
      for (const [from, to] of [[l.a, l.b], [l.b, l.a]] as const) {
        const el = this.button('pin station-pin gate-pin', { kind: 'gate', link: l.id, at: from });
        el.textContent = 'Dead gate';
        this.gates.push({ link: l.id, from, to, el });
      }
    }
    parent.append(this.root);
  }

  private button(className: string, target: NonNullable<Selection>): HTMLButtonElement {
    const el = document.createElement('button');
    el.className = className;
    el.addEventListener('click', () => {
      this.sound.wake();
      this.sound.click();
      this.visit(target);
    });
    el.addEventListener('pointerenter', () => (this.hover = target));
    el.addEventListener('pointerleave', () => (this.hover = null));
    this.root.append(el);
    return el;
  }

  visit(s: Selection): void {
    visit({ game: this.game, stage: this.stage }, s);
  }

  /** A sum that floats up from where it was earned. */
  float(x: number, z: number, amount: number): void {
    const at = this.stage.project(x, z, 9);
    if (!at || Math.abs(amount) < 1 || this.stage.rig.distance > 1900) return;
    const el = document.createElement('div');
    el.className = amount < 0 ? 'float loss' : 'float';
    el.textContent = `${amount < 0 ? '−' : '+'}${Math.abs(Math.round(amount)).toLocaleString('en')}`;
    el.style.left = `${at.x}px`;
    el.style.top = `${at.y}px`;
    el.addEventListener('animationend', () => el.remove());
    this.root.append(el);
  }

  /** The small line under a system's name. Worked out a few times a second at most. */
  private note(id: SectorId): string {
    const w = this.game.world;
    const s = w.sectors[id]!;
    if (!s.discovered) return 'Send a ship';
    const { ware } = this.game;
    if (ware) {
      let [ask, bid] = [Infinity, 0];
      for (const x of w.stations) {
        if (x.sector !== id || isSite(x) || !mayTrade(w, 'player', x)) continue;
        if (available(x, ware) >= 5) ask = Math.min(ask, askPrice(x, ware, 10));
        if (room(x, ware) >= 5) bid = Math.max(bid, bidPrice(x, ware, 10));
      }
      return [ask < Infinity && `sells at ${Math.round(ask)}`, bid > 0 && `pays ${Math.round(bid)}`].filter(Boolean).join(', ');
    }
    if (s.claim > 0.01 && s.claimant) return `${s.claimant === 'player' ? 'You are' : FACTIONS[s.claimant].short} taking it, ${Math.round(s.claim * 100)}%`;
    if (w.tick - s.lastFight < 20) return 'Fighting';
    if (this.thieves.has(id)) return 'Pirates about';
    return s.owner === 'player' ? rankName(w, id) : '';
  }

  update(): void {
    const { game, stage } = this;
    const w = game.world;
    const { distance } = stage.rig;
    if (this.frame++ % 15 === 0) {
      this.edge = scoutable(w);
      this.thieves = new Set(w.pirates.terms === 'none' ? w.ships.filter((x) => x.owner === 'pirate' && !x.jump).map((x) => x.sector) : []);
      for (const id of this.sectors.keys()) this.notes.set(id, w.sectors[id]!.discovered || this.edge.includes(id) ? this.note(id) : '');
    }
    const top = innerWidth < 720 ? 150 : 96;
    const placed: { el: HTMLElement; x: number; y: number; reach: number; pushed: number }[] = [];
    for (const [id, pin] of this.sectors) {
      const s = w.sectors[id]!;
      const { at } = defOf(w, id);
      const shown = s.discovered || this.edge.includes(id);
      // Clear of the border line, further out the more of the map is in view.
      const p = shown ? stage.project(at.x, at.y - (s.discovered ? (id === 'hollow' ? 146 : 106) + Math.min(34, distance / 60) : 0)) : null;
      // Never over the purse.
      const show = p !== null && !(p.x < 330 && Math.max(p.y, top) < 160) && p.x > -160 && p.x < innerWidth + 160 && p.y > -240 && p.y < innerHeight + 60;
      pin.el.style.display = show ? '' : 'none';
      if (!show) continue;
      if (pin.known !== s.discovered) {
        pin.known = s.discovered;
        pin.el.classList.toggle('uncharted', !s.discovered);
        render(<Lettering text={s.discovered ? nameOf(w, id) : 'Uncharted'} size={s.discovered ? 15 : 12} />, pin.el.firstElementChild as HTMLElement);
        pin.width = pin.el.offsetWidth;
      }
      // Rides the top edge instead of sliding under the header.
      const middle = stage.project(at.x, at.y);
      const inView = middle && middle.x > 0 && middle.x < innerWidth && middle.y > 0;
      const y = inView ? Math.max(p.y, top) : p.y;
      const k = Math.max(0.6, Math.min(1.12, 1150 / distance));
      pin.el.style.transform = `translate(${p.x}px, ${y}px) translate(-50%, -50%) scale(${k})`;
      placed.push({ el: pin.el, x: p.x, y, reach: (pin.width * k) / 2, pushed: y - p.y });
      pin.note.style.fontSize = `${12 / Math.max(k, 0.6)}px`;
      pin.el.style.color = hueOf(s.discovered ? s.owner : null);
      pin.el.classList.toggle('on', game.selection?.kind === 'sector' && game.selection.id === id);
      pin.el.classList.toggle('beckon', !s.discovered && game.beckon === 'uncharted');
      pin.el.classList.toggle('lit', game.hover?.kind === 'sector' && game.hover.id === id);
      const note = this.notes.get(id) ?? '';
      if (pin.note.textContent !== note) pin.note.textContent = note;
    }

    // Names held at the top edge give way to the ones that belong there.
    placed.sort((a, b) => a.pushed - b.pushed);
    placed.forEach((a, i) => {
      const covered = placed.slice(0, i).some((b) => b.el.style.visibility !== 'hidden' && Math.abs(a.y - b.y) < 24 && Math.abs(a.x - b.x) < a.reach + b.reach);
      a.el.style.visibility = covered && a.pushed > 0 ? 'hidden' : '';
    });

    const close = distance < 560;
    const seen = new Set<number>();
    for (const s of w.stations) {
      if (isSite(s) || !close || !w.sectors[s.sector]!.discovered) continue;
      const p = stage.project(s.x, s.y, -4);
      if (!p || p.x < -50 || p.y < -50 || p.x > innerWidth + 50 || p.y > innerHeight + 50) continue;
      seen.add(s.id);
      let el = this.stations.get(s.id);
      if (!el) this.stations.set(s.id, (el = this.button('pin station-pin', { kind: 'station', id: s.id })));
      const text = s.project?.kind === 'station' ? `${s.name}, under construction` : s.name;
      if (el.textContent !== text) el.textContent = text;
      el.style.color = `color-mix(in oklab, ${FACTIONS[s.owner].color} 55%, white)`;
      el.style.transform = `translate(${p.x}px, ${p.y + 7600 / distance + 4}px) translate(-50%, 0)`;
      el.style.opacity = String(Math.min(1, (560 - distance) / 120));
    }
    for (const [id, el] of this.stations) {
      if (seen.has(id)) continue;
      el.remove();
      this.stations.delete(id);
      if (this.hover?.kind === 'station' && this.hover.id === id) this.hover = null;
    }

    for (const g of this.gates) {
      const at = gateAt(w.galaxy, g.from, g.to);
      const show = !w.lit.includes(g.link) && w.sectors[g.from]!.discovered && distance < 1100;
      const p = show ? stage.project(at.x, at.y, -18) : null;
      g.el.style.display = p ? '' : 'none';
      if (p) g.el.style.transform = `translate(${p.x}px, ${p.y + 8}px) translate(-50%, 0)`;
    }

    this.ask(distance);
    this.flag(distance);
    this.mark(this.reticle, game.selection);
    this.mark(this.focus, game.hover ?? this.hover);
    this.trace();
  }

  private ask(distance: number): void {
    const w = this.game.world;
    const kept = new Set<number>();
    const stacked = new Map<SectorId, number>();
    for (const c of w.contracts) {
      const s = distance < 2200 && !this.game.ware ? stationById(w, c.station) : undefined;
      const p = s && this.stage.project(s.x, s.y, 6);
      if (!s || !p || p.x < 0 || p.y < 60 || (p.x < 330 && p.y < 190) || p.x > innerWidth || p.y > innerHeight) continue;
      // From afar the stations of one system are a few pixels apart.
      const n = distance > 700 ? stacked.get(s.sector) ?? 0 : 0;
      stacked.set(s.sector, n + 1);
      kept.add(c.id);
      let el = this.asks.get(c.id);
      if (!el) {
        el = this.button('pin ask', { kind: 'station', id: s.id });
        el.title = `${s.name} pays a bonus for ${WARES[c.ware].name.toLowerCase()}`;
        render(<><WareIcon ware={c.ware} size={14} />+{num(c.reward)}</>, el);
        this.asks.set(c.id, el);
      }
      el.style.transform = `translate(${p.x}px, ${p.y - 9000 / distance - 8 - n * 26}px) translate(-50%, -100%)`;
    }
    for (const [id, el] of this.asks) {
      if (kept.has(id)) continue;
      el.remove();
      this.asks.delete(id);
      this.hover = null;
    }
  }

  private flag(distance: number): void {
    const ours = new Set<number>();
    if (distance > 480) {
      for (const v of this.stage.fleet.views.values()) {
        const p = v.owner === 'player' ? this.stage.project(v.x, v.z, v.y) : null;
        if (!p) continue;
        ours.add(v.id);
        let el = this.marks.get(v.id);
        if (!el) {
          el = document.createElement('div');
          el.className = v.kind === 'frigate' || v.kind === 'destroyer' ? 'flag war' : 'flag';
          this.root.append(el);
          this.marks.set(v.id, el);
        }
        el.style.transform = `translate(${p.x}px, ${p.y - 13}px)`;
      }
    }
    for (const [id, el] of this.marks) if (!ours.has(id)) { el.remove(); this.marks.delete(id); }
  }

  /** Puts a ring round a ship, station or gate. Systems are ringed on the map itself. */
  private mark(ring: HTMLElement, s: Selection): void {
    const { stage } = this;
    const w = this.game.world;
    let p: { x: number; y: number } | null = null;
    let r = 18;
    if (s?.kind === 'ship') {
      const v = stage.fleet.views.get(s.id);
      if (v) p = stage.project(v.x, v.z, v.y);
    } else if (s?.kind === 'station') {
      const at = stationById(w, s.id);
      if (at) p = stage.project(at.x, at.y);
      r = Math.max(20, 12500 / stage.rig.distance);
    } else if (s?.kind === 'gate') {
      const g = this.gates.find((k) => k.link === s.link && k.from === s.at)!;
      const at = gateAt(w.galaxy, g.from, g.to);
      p = stage.project(at.x, at.y, 3);
      r = Math.max(20, 37000 / stage.rig.distance);
    }
    ring.style.display = p ? '' : 'none';
    if (p) {
      ring.style.transform = `translate(${p.x}px, ${p.y}px)`;
      ring.style.setProperty('--r', `${r}px`);
    }
  }

  /** The route of the hovered deal, or of the selected ship. */
  private trace(): void {
    const { game, stage } = this;
    const w = game.world;
    const points: { x: number; y: number }[] = [];
    const push = (x: number, y: number) => {
      const p = stage.project(x, y);
      if (p) points.push(p);
    };
    const selected = game.selection ?? game.hover;
    if (game.preview) {
      const chart = chartFor(w, 'player');
      const ship = shipById(w, game.preview.ship);
      const from = stationById(w, game.preview.from);
      const to = stationById(w, game.preview.to);
      if (ship && from && to) {
        push(ship.x, ship.y);
        const first = ship.cargo || from === to ? [] : pathTo(w.galaxy, ship, from, chart);
        for (const n of [...first, ...pathTo(w.galaxy, first.length ? from : ship, to, chart)]) if (n.kind === 'move') push(n.x, n.y);
      }
    } else if (selected?.kind === 'ship') {
      const ship = shipById(w, selected.id);
      const v = ship && stage.fleet.views.get(ship.id);
      if (ship && v && ship.path.length) {
        push(v.x, v.z);
        for (const n of ship.path) if (n.kind === 'move') push(n.x, n.y);
      }
    }
    this.route.style.display = points.length > 1 ? '' : 'none';
    if (points.length > 1) this.line.setAttribute('d', `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`);
  }
}
