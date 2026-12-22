import type { Span } from './sim/books';
import { step } from './sim/step';
import { recall, store } from './sim/save';
import { Wardrobe, type Look } from './foundation';
import { portrait, remember } from './ui/endings';
import { ORIGIN_IDS } from './sim/origins';
import type { SectorId, Signal, VictoryId, WareId, World } from './sim/types';
import { createWorld } from './sim/world';

export type Selection =
  | { kind: 'ship'; id: number }
  | { kind: 'station'; id: number }
  | { kind: 'sector'; id: SectorId }
  | { kind: 'gate'; link: string; at: SectorId }
  | null;

/** What the book beside the economy panel is open at. */
export type Page = { kind: 'ware'; id: WareId } | { kind: 'system'; id: SectorId; ware?: WareId } | { kind: 'company' };

export type PanelId = 'company' | 'economy' | 'research' | 'powers' | 'navy' | 'endings' | 'finery';

/**
 * A stretch of time to run through in one go: hours the player was gone, or a jump they asked for.
 * `asking` waits for them to choose between catching up and carrying on, and `gone` is the whole absence.
 */
export interface Away { why: 'gone' | 'jump'; asking: boolean; gone: number; total: number; done: number; from: { credits: number; revenue: number; goodsCost: number; trips: number }; news: string[]; captures: Partial<Record<SectorId, number>>; finished: boolean }

export const MAX_AWAY = 24 * 3600;
/** Gaps shorter than this are caught up without asking. */
const AWAY_MIN = 120;
/** What the time controls offer. Nothing stands still at 0. */
export const SPEEDS = [0, 1, 2, 5, 20, 60];
/** From this speed on there is no sound and no fuss, as there would be too much of both. */
const HUSH = 20;
/** Below this width there is no room for the books and a card at once. */
const TIGHT = 1240;

type Listener = (signals: Signal[], quiet: boolean) => void;

/** Owns the world and real time. Everything on screen reads from here. */
export class Game {
  world: World;
  selection: Selection = null;
  /** What the pointer is over on the map. */
  hover: Selection = null;
  panel: PanelId | null = window.innerWidth > 720 ? 'company' : null;
  /** Goods whose prices are spread over the map. */
  ware: WareId | null = null;
  page: Page | null = null;
  /** How far back its charts go. */
  span: Span = 'hour';
  storyOpen = false;
  /** Leaning back: the camera picks its own shots and the panels are gone. */
  watching: { title: string; text: () => string } | null = null;
  /** The control the current goal wants pressed. */
  beckon: string | undefined;
  /** An ending just reached, until its card is closed. */
  won: VictoryId | null = null;
  /** Route shown on the map while a deal is hovered: from, to station ids. */
  preview: { ship: number; from: number; to: number } | null = null;
  away: Away | null = null;
  speed = Number(new URLSearchParams(location.search).get('speed')) || 1;
  /** The form for jumping ahead. */
  timeOpen = false;
  /** What a pause was at before, for the way back. */
  private pace = 1;
  /** The star the research chart is asked about. */
  star: string | null = null;
  /** The wing on top in the war room, and the system it is looking at. */
  wing: number | null = null;
  target: SectorId | null = null;
  /** The table of every ship or station, beside the company panel. */
  roll: 'ships' | 'stations' | null = null;
  /** What we have to wear, in this game and in all of them. */
  readonly wardrobe = new Wardrobe();
  /** The alcove we are looking at in the hall where finished games are kept, if we are there. */
  hall: number | null = null;
  /** Lamps the last ending brought by itself. */
  merit = 0;
  /** 0..1 between the last tick and the next. */
  phase = 0;
  /** Things that happened because of a button, shown with the next tick. */
  readonly pending: Signal[] = [];
  private clock = 0;
  private last = Date.now();
  private saved = 0;
  private onTick: Listener[] = [];
  private onChange: (() => void)[] = [];

  constructor() {
    const save = recall();
    const params = new URLSearchParams(location.search);
    // A new game waits until the player has said who they are. Tools say it in the address.
    this.world = save?.world ?? createWorld(Number(params.get('seed')) || Date.now() % 2147483647, ORIGIN_IDS.find((id) => id === params.get('origin')) ?? null);
    if (save) this.leave((Date.now() - save.savedAt) / 1000);
    const keep = () => this.save();
    window.addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', () => document.hidden && keep());
  }

  /** Research and the fleet each have a chart of their own, over the map. */
  get covered(): boolean { return (this.panel === 'research' || this.panel === 'navy') && !!this.world.origin && !this.away && !this.won && !this.watching; }

  /** What is on show now. Trying things on ends with the panel. */
  look(): Look {
    if (this.panel !== 'finery') this.wardrobe.trying = null;
    return this.wardrobe.look(this.world);
  }

  /** Opens the research chart at one star. */
  showStar(id: string): void {
    this.panel = 'research';
    this.selection = this.page = this.ware = null;
    this.star = id;
    this.changed();
  }
  setSpeed(n: number): void {
    if (n) this.pace = n;
    this.speed = n;
    this.changed();
  }
  /** Stops the clock, or lets it run on as fast as before. */
  pause(): void { this.setSpeed(this.speed ? 0 : this.pace); }

  tick(fn: Listener): void { this.onTick.push(fn); }
  watch(fn: () => void): void { this.onChange.push(fn); }
  changed(): void { for (const fn of this.onChange) fn(); }

  open(panel: PanelId | null): void {
    this.panel = this.panel === panel ? null : panel;
    if (this.panel !== 'economy') this.ware = this.page = null;
    this.roll = this.wardrobe.trying = null;
    // The charts take the whole window, so nothing on the map can stay picked.
    if (this.covered) this.selection = null;
    // A phone has room for one sheet.
    if (this.panel && window.innerWidth <= 720) this.selection = null;
    this.changed();
  }

  /** Opens the books at a page, or closes them. */
  read(page: Page | null): void {
    this.page = page;
    this.ware = page?.kind === 'ware' ? page.id : null;
    if (page) this.panel = 'economy';
    if (page && window.innerWidth <= TIGHT) this.selection = null;
    this.changed();
  }

  select(s: Selection): void {
    if (s && window.innerWidth <= TIGHT) this.page = this.ware = null;
    if (s && window.innerWidth <= TIGHT) this.roll = null;
    if (s && this.covered) this.panel = null;
    this.selection = s;
    this.preview = null;
    this.changed();
  }

  save(): void {
    // Mid-catch-up the world is behind the clock; saving would lose the rest.
    // A hidden tab gets no frames, so a save says how far the world got, not what time it is.
    if (this.world.origin && (!this.away || this.away.finished)) store(this.world, this.last);
  }

  private leave(gap: number): void {
    const total = Math.min(MAX_AWAY, Math.floor(gap));
    if (total < 1) return;
    if (total < AWAY_MIN) {
      this.run(total, true);
      return;
    }
    this.pass('gone', gap);
  }

  private pass(why: Away['why'], seconds: number): void {
    const { credits, stats } = this.world;
    this.away = {
      why, asking: why === 'gone', gone: seconds, total: Math.min(MAX_AWAY, Math.floor(seconds)), done: 0, news: [], captures: {}, finished: false,
      from: { credits, revenue: stats.revenue, goodsCost: stats.goodsCost, trips: stats.trips },
    };
  }

  /** Lives through the time the player was gone. */
  catchUp(): void {
    if (this.away) this.away.asking = false;
    this.changed();
  }

  /** Carries on from where the player left, as if no time had passed. */
  skip(): void {
    this.away = null;
    this.clock = 0;
    // From here on the old hours are gone; a reload must not offer them again.
    this.save();
    this.changed();
  }

  /** Runs the world ahead of the clock. */
  jump(seconds: number): void {
    if (this.away || !this.world.origin || !(seconds >= 1)) return;
    this.pass('jump', seconds);
    this.changed();
  }

  /** Ends a catch-up or a jump where it has got to. */
  halt(): void {
    if (!this.away || this.away.asking || this.away.finished) return;
    this.away.total = this.away.done;
    this.finish();
  }

  private finish(): void {
    this.away!.finished = true;
    this.save();
    this.changed();
  }

  private run(ticks: number, quiet: boolean): void {
    const signals: Signal[] = this.pending.splice(0);
    for (let i = 0; i < ticks; i++) step(this.world, signals);
    if (this.away && !this.away.finished) {
      const { sectors } = this.world;
      for (const s of signals) {
        if (s.type === 'capture') this.away.captures[s.sector] = (this.away.captures[s.sector] ?? 0) + 1;
        // Battles are summed up by who holds what; only charted space makes the news.
        else if (s.type === 'event' && s.event.kind !== 'war' && !/ is short of | has its /.test(s.event.text) && (!s.event.sector || sectors[s.event.sector]!.discovered)) {
          const { kind, text } = s.event;
          // A pilot who learned three routes only needs the last one mentioned.
          const who = text.split(' now flies')[0]!;
          if (kind === 'pilot') this.away.news = this.away.news.filter((t) => !t.startsWith(who));
          this.away.news.push(text);
        }
      }
    }
    for (const s of signals) if (s.type === 'victory') {
      this.won = s.id;
      this.panel = this.roll = null;
      const before = this.wardrobe.lamps;
      remember(portrait(this.world, s.id));
      this.wardrobe.refresh();
      this.merit = this.wardrobe.lamps - before;
    }
    const { selection: s, world: w } = this;
    const gone = (s?.kind === 'ship' && !w.ships.some((x) => x.id === s.id)) || (s?.kind === 'station' && !w.stations.some((x) => x.id === s.id));
    if (gone) this.selection = this.preview = null;
    for (const fn of this.onTick) fn(signals, quiet);
    this.changed();
  }

  /** Called once a frame. */
  frame(): void {
    const now = Date.now();
    // A clock set back is no reason to stand still.
    const gap = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    if (!this.world.origin) return;
    if (this.away && !this.away.finished) {
      if (this.away.asking) {
        // The question stays open for as long as it takes, and the time counts.
        this.away.gone += gap;
        this.away.total = Math.min(MAX_AWAY, Math.floor(this.away.gone));
        this.phase = 1;
        if (gap > 1) this.changed();
        return;
      }
      // Time that passes while catching up counts as well. A jump is as long as it was asked to be.
      if (gap <= AWAY_MIN) this.clock += this.speed ? gap : 0;
      else if (this.away.why === 'gone') {
        this.away.gone += gap;
        this.away.total = Math.min(MAX_AWAY, this.away.total + Math.floor(gap));
      }
      // Fly through the missed hours in a few seconds, on the real map.
      const batch = Math.min(this.away.total - this.away.done, Math.max(4, Math.ceil(this.away.total / 330)));
      this.phase = 1;
      // A big company takes longer to work through; the map should still move meanwhile.
      const until = performance.now() + 30;
      for (let left = batch; left > 0 && performance.now() < until; left -= 8) {
        const n = Math.min(8, left);
        this.away.done += n;
        this.run(n, true);
      }
      if (this.away.done >= this.away.total) this.finish();
      return;
    }
    // A paused game has nothing to catch up on.
    if (gap > AWAY_MIN && this.speed) {
      this.leave(gap);
      return;
    }
    // Only frames that were really shown run fast. A tab that was hidden for a minute missed a minute.
    this.clock += this.speed > 1 && gap > 2 ? gap : gap * this.speed;
    const due = Math.floor(this.clock);
    if (due > 0) {
      this.clock -= due;
      this.run(due, due > 30 || this.speed >= HUSH);
      if (now - this.saved > 15000) {
        this.saved = now;
        this.save();
      }
    }
    this.phase = this.clock;
  }
}
