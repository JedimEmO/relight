import { pieceById, piecesOf, type Piece, type Slot } from './sim/finery';
import { ORIGIN_IDS } from './sim/origins';
import type { World } from './sim/types';
import { past, type Finished } from './ui/endings';

/** What outlives a game: lamps given, what they were spent on, and what we like to wear. */
interface Foundation { given: number; kept: string[]; wear: Partial<Record<Slot, string>>; hidden: string[]; shuffle: boolean }

const KEY = 'relight.foundation';
/** Lamps for the first time an ending is reached, and for the first time an origin gets to one. */
export const MERIT = { ending: 10, origin: 5 };

const blank = (): Foundation => ({ given: 0, kept: [], wear: {}, hidden: [], shuffle: false });

function recall(): Foundation {
  try {
    const f = { ...blank(), ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Foundation>) };
    return Number.isFinite(f.given) && Array.isArray(f.kept) && Array.isArray(f.hidden) ? f : blank();
  } catch {
    return blank();
  }
}

export const merits = (all: Pick<Finished, 'ending' | 'origin'>[]) =>
  new Set(all.map((p) => p.ending)).size * MERIT.ending + new Set(all.map((p) => p.origin).filter((o) => ORIGIN_IDS.includes(o))).size * MERIT.origin;

/** Which pieces are on, for whoever draws and plays them. */
export type Look = Record<Exclude<Slot, 'worlds'>, string> & { worlds: Set<string> };

/** The wardrobe. What a piece needs to be worn is that we have it, from this game or from the foundation. */
export class Wardrobe {
  private f = recall();
  private past = past();
  /** Something put on to see how it looks. Never saved. */
  trying: string | null = null;

  /** Reads the finished games again, after one more. */
  refresh(): void { this.past = past(); }

  get lamps(): number {
    return this.f.given + merits(this.past) - this.f.kept.reduce((n, id) => n + (pieceById(id)?.lamps ?? 0), 0);
  }
  get finished(): Finished[] { return this.past; }
  get shuffle(): boolean { return this.f.shuffle; }

  /** For every game to come. */
  kept(p: Piece): boolean {
    return p.ending ? this.past.some((g) => g.ending === p.ending) : (!p.cost && !p.lamps) || this.f.kept.includes(p.id);
  }
  has(w: World, p: Piece): boolean { return this.kept(p) || w.finery.own.includes(p.id); }

  /** What is worn in a slot that takes one thing. */
  worn(w: World, slot: Slot): string {
    const id = this.f.wear[slot];
    const p = id ? pieceById(id) : undefined;
    return p && p.slot === slot && this.has(w, p) ? p.id : piecesOf(slot)[0]!.id;
  }
  shows(w: World, p: Piece): boolean {
    return p.slot === 'worlds' ? this.has(w, p) && !this.f.hidden.includes(p.id) : this.worn(w, p.slot) === p.id;
  }

  wear(p: Piece, on = true): void {
    if (p.slot === 'worlds') this.f.hidden = on ? this.f.hidden.filter((id) => id !== p.id) : [...new Set([...this.f.hidden, p.id])];
    else this.f.wear[p.slot] = p.id;
    if (p.slot === 'music') this.f.shuffle = false;
    this.trying = null;
    this.save();
  }
  setShuffle(on: boolean): void {
    this.f.shuffle = on;
    this.save();
  }

  /** Buys a piece for every game, with lamps. */
  keep(p: Piece): boolean {
    if (!p.lamps || this.f.kept.includes(p.id) || this.lamps < p.lamps) return false;
    this.f.kept.push(p.id);
    this.save();
    return true;
  }
  endow(lamps: number): void {
    this.f.given += lamps;
    this.save();
  }

  look(w: World): Look {
    const tried = this.trying ? pieceById(this.trying) : undefined;
    const of = (slot: Slot) => (tried?.slot === slot ? tried.id : this.worn(w, slot));
    const worlds = new Set(piecesOf('worlds').filter((p) => p === tried || this.shows(w, p)).map((p) => p.id));
    return { colours: of('colours'), hull: of('hull'), wake: of('wake'), gates: of('gates'), sky: of('sky'), music: of('music'), worlds };
  }
  /** The pieces a shuffle goes through. */
  tunes(w: World): string[] { return piecesOf('music').filter((p) => this.has(w, p)).map((p) => p.id); }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.f));
    } catch {
      // Nothing outlives the tab then.
    }
  }
}
