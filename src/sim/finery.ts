import { report } from './events';
import type { Finery, Signal, VictoryId, World } from './types';

/**
 * Everything money buys that changes nothing.
 * No other part of the simulation reads any of this, so a company in full dress trades and fights like one without.
 */
export type Slot = 'colours' | 'hull' | 'wake' | 'gates' | 'sky' | 'music' | 'worlds';

/**
 * `cost` is the price in credits, for this game only. `lamps` is what the foundation pays to keep it for every game.
 * Without either it comes with the game, or with the ending it is named for.
 */
export interface Piece { id: string; slot: Slot; name: string; about: string; cost?: number; lamps?: number; ending?: VictoryId }

export const SLOTS: Record<Slot, { name: string; about: string }> = {
  colours: { name: 'Company colours', about: 'On our lights, our stations and our borders.' },
  hull: { name: 'Paint', about: 'How much of a ship the colours cover.' },
  wake: { name: 'Wakes', about: 'What our ships leave behind them.' },
  gates: { name: 'Gate light', about: 'What burns in the rings, everywhere.' },
  sky: { name: 'Skies', about: 'What the galaxy is lying in.' },
  music: { name: 'Music', about: 'What plays.' },
  worlds: { name: 'Around our worlds', about: 'As many at once as we like.' },
};

/** The first of a slot is what a company starts with. */
export const PIECES: Piece[] = [
  { id: 'lamp', slot: 'colours', name: 'Lamp gold', about: 'The colour we started in.' },
  { id: 'honey', slot: 'colours', name: 'Honey', about: 'Deeper, and a little sweeter.', cost: 25_000, lamps: 3 },
  { id: 'bronze', slot: 'colours', name: 'Old bronze', about: 'As if we had always been here.', cost: 25_000, lamps: 3 },
  { id: 'fathom', slot: 'colours', name: 'Fathom blue', about: 'For a company that keeps its head cool.', cost: 40_000, lamps: 4 },
  { id: 'dusk', slot: 'colours', name: 'Dusk violet', about: 'Hard to photograph. People try.', cost: 40_000, lamps: 4 },
  { id: 'fern', slot: 'colours', name: 'Fern', about: 'Nobody else out here is green, and they should be sorry.', cost: 40_000, lamps: 4 },

  { id: 'bare', slot: 'hull', name: 'Bare plate', about: 'A tint, where the primer shows.' },
  { id: 'coat', slot: 'hull', name: 'Full coat', about: 'Bow to stern in our colours.', cost: 30_000, lamps: 3 },
  { id: 'night', slot: 'hull', name: 'Night coat', about: 'Black hulls, bright windows.', cost: 90_000, lamps: 5 },
  { id: 'pearl', slot: 'hull', name: 'Mother of pearl', about: 'Changes as she turns.', cost: 240_000, lamps: 8 },
  { id: 'gilt', slot: 'hull', name: 'Gilt', about: 'Leaf on every plate. The yard asked twice.', ending: 'exchange' },
  { id: 'parade', slot: 'hull', name: 'Parade white', about: 'Impossible to keep clean, which is the point.', ending: 'dominion' },

  { id: 'plain', slot: 'wake', name: 'Plain', about: 'Hot gas, in our colour.' },
  { id: 'comet', slot: 'wake', name: 'Comet', about: 'White at the head, and long.', cost: 40_000, lamps: 4 },
  { id: 'beads', slot: 'wake', name: 'Signal lamps', about: 'A string of beads.', cost: 60_000, lamps: 5 },
  { id: 'ember', slot: 'wake', name: 'Ember', about: 'Gold that cools to red.', cost: 90_000, lamps: 6 },
  { id: 'aurora', slot: 'wake', name: 'Northern', about: 'Green to violet, and never still.', cost: 180_000, lamps: 8 },
  { id: 'flags', slot: 'wake', name: 'Four flags', about: 'One stripe for each of the powers.', ending: 'concord' },
  { id: 'blood', slot: 'wake', name: 'Red ink', about: 'Seen from a long way off, as intended.', ending: 'toll' },

  { id: 'violet', slot: 'gates', name: 'Violet', about: 'The way they were found.' },
  { id: 'deep', slot: 'gates', name: 'Deep water', about: 'A cold green, with something moving in it.', cost: 120_000, lamps: 6 },
  { id: 'rose', slot: 'gates', name: 'Rose glass', about: 'Like a window in a church.', cost: 120_000, lamps: 6 },
  { id: 'crownlight', slot: 'gates', name: 'Crownlight', about: 'The gold that came through when Hollow Star caught.', ending: 'crown' },

  { id: 'dusklands', slot: 'sky', name: 'The long dusk', about: 'Violet, with the powers in the corners.' },
  { id: 'tide', slot: 'sky', name: 'High tide', about: 'Green and blue, and a great many stars.', lamps: 8 },
  { id: 'forge', slot: 'sky', name: 'Forge', about: 'Rust and coal, lit from below.', lamps: 8 },
  { id: 'ink', slot: 'sky', name: 'Ink', about: 'Hardly any gas at all. Only stars.', lamps: 8 },
  { id: 'morning', slot: 'sky', name: 'First morning', about: 'Peach at the edges, for the first time in nine hundred years.', ending: 'dawn' },

  { id: 'home', slot: 'music', name: 'Home port', about: 'The one we know.' },
  { id: 'lamplight', slot: 'music', name: 'Lamplight', about: 'A slow waltz, for towns with their windows lit.', lamps: 10 },
  { id: 'market', slot: 'music', name: 'Open market', about: 'Bright and busy. Good for counting money to.', lamps: 10 },
  { id: 'far', slot: 'music', name: 'The far side', about: 'Low and wide, for where the gates are dead.', lamps: 10 },
  { id: 'ledger', slot: 'music', name: 'Red ledger', about: 'Drums under a figure that does not let go.', lamps: 10 },
  { id: 'relight', slot: 'music', name: 'Relight', about: 'What they played at Hollow Star.', ending: 'crown' },

  { id: 'lights', slot: 'worlds', name: 'Aurora', about: 'Curtains of light over every world we hold.', cost: 150_000, lamps: 8 },
  { id: 'lanterns', slot: 'worlds', name: 'Paper lanterns', about: 'People let them go over our stations in the evening. It is always evening somewhere.', cost: 100_000, lamps: 6 },
  { id: 'gardens', slot: 'worlds', name: 'Ring gardens', about: 'An orchard bent all the way round our capital.', cost: 350_000, lamps: 10 },
  { id: 'yachts', slot: 'worlds', name: 'The regatta', about: 'Small expensive boats, circling the capital, going nowhere.', cost: 250_000, lamps: 8 },
  { id: 'fireworks', slot: 'worlds', name: 'Fireworks', about: 'At every peace, every ending, and whenever we ask.', cost: 60_000, lamps: 4 },
];
export const pieceById = (id: string) => PIECES.find((p) => p.id === id);
export const piecesOf = (slot: Slot) => PIECES.filter((p) => p.slot === slot);

export const blankFinery = (): Finery => ({ own: [], statue: { of: '', paid: 0, share: 0 }, given: 0 });

const short = (w: World, cost: number) => (w.credits < cost ? `Needs ${Math.ceil(cost - w.credits).toLocaleString('en')} more credits.` : null);

export function buyPiece(w: World, id: string): string | null {
  const piece = pieceById(id);
  if (!piece?.cost) return 'That is not for sale here.';
  if (w.finery.own.includes(id)) return 'We have that.';
  const no = short(w, piece.cost);
  if (no) return no;
  w.credits -= piece.cost;
  w.finery.own.push(id);
  return null;
}

/* ---------- the statue ---------- */

/** What stands there once so much has been spent on it. */
export const STAGES: [at: number, name: string][] = [
  [50_000, 'A plinth, with her name on it'],
  [200_000, 'The hull, in bronze'],
  [600_000, 'Gilding, and lamps that never go out'],
  [2_000_000, 'A gallery for visitors, all the way round'],
  [6_000_000, 'A beam that can be seen from every system'],
];
export const SHARES = [0, 0.1, 0.25, 0.5, 1];

export const stageOf = (paid: number) => STAGES.filter(([at]) => paid >= at).length;
/** In metres. It never stops growing, only slows down. */
export const heightOf = (paid: number) => (paid < STAGES[0]![0] ? 0 : Math.round(60 * (paid / STAGES[0]![0]) ** 0.4));

function raise(w: World, amount: number, signals: Signal[]): void {
  const { statue } = w.finery;
  // The ship it is of may be long gone. The name is kept.
  statue.of ||= w.ships.find((s) => s.owner === 'player')?.name ?? 'Our first ship';
  const was = stageOf(statue.paid);
  w.credits -= amount;
  statue.paid += amount;
  const now = stageOf(statue.paid);
  if (now === was) return;
  report(w, signals, 'build', `The statue of ${statue.of} at Lantern Rest: ${STAGES[now - 1]![1].replace(/^./, (c) => c.toLowerCase())}.`, 'lantern');
  signals.push({ type: 'statue', stage: now });
}

export function giveToStatue(w: World, amount: number, signals: Signal[]): string | null {
  if (!(amount >= 1)) return 'Nothing to give.';
  const no = short(w, amount);
  if (no) return no;
  raise(w, Math.floor(amount), signals);
  return null;
}

export function setShare(w: World, share: number): void {
  if (SHARES.includes(share)) w.finery.statue.share = share;
}

/** Once a minute, after the books are closed: part of what the minute earned goes to the statue. */
export function stepFinery(w: World, signals: Signal[]): void {
  const { share } = w.finery.statue;
  if (!share) return;
  const [before, now] = w.history.slice(-2);
  const part = Math.min(w.credits, Math.floor(((now ?? 0) - (before ?? 0)) * share));
  if (part >= 1) raise(w, part, signals);
}

/* ---------- the foundation ---------- */

/** One game's fortune is worth less and less, so that a new game is worth more than a long one. */
export const lampsFor = (given: number) => Math.floor(Math.sqrt(given / 10_000));

/** Gives credits away for good, once this game has seen an ending. Returns what it came to in lamps. */
export function endow(w: World, amount: number): number {
  if (!w.victory.length || !(amount >= 1) || amount > w.credits) return 0;
  const was = lampsFor(w.finery.given);
  w.credits -= Math.floor(amount);
  w.finery.given += Math.floor(amount);
  return lampsFor(w.finery.given) - was;
}
