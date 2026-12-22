import { SIDES } from '../sim/data';
import type { FactionId, OriginId, VictoryId, World } from '../sim/types';

export const ENDINGS: Record<VictoryId, [title: string, text: string]> = {
  crown: ['Relight', 'Three rings turn around Hollow Star, and every gate on the map burns a little brighter. Whoever started building this can stop waiting.'],
  concord: ['Concord', 'Four flags, one table, and nobody has fired a shot in fifteen minutes. Someone has asked if you would consider staying on.'],
  dominion: ['Dominion', 'You started with next to nothing and a loan of trust. A dozen systems fly your colours now, and the maps are being redrawn.'],
  dawn: ['Dawn', 'The last nest went out like a coal in the rain. For the first time in nine hundred years there is a light in every window.'],
  toll: ['The Toll', 'A hundred and twenty cargoes, two broken courts, and a haven that keeps a chair for you. Everybody pays, and nobody asks what for.'],
  exchange: ['The Exchange', 'Half of everything made out here is made by you. The powers still have fleets, but they send you the invoices.'],
};

/** `map` is who held what when it ended: position, and a place in `SIDES`, or -1 for nobody. Older games have none. */
export interface Finished { ending: VictoryId; origin: OriginId; seconds: number; statue?: number; map?: { at: [x: number, y: number, side: number][]; lanes: [a: number, b: number][] } }
const KEY = 'relight.past';

/** Endings reached in any game on this machine. */
export function past(): Finished[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Finished[];
    return Array.isArray(list) ? list.filter((p) => p.ending in ENDINGS) : [];
  } catch {
    return [];
  }
}
export function remember(f: Finished): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...past(), f].slice(-60)));
  } catch {
    // No storage, no memory. The game itself does not mind.
  }
}

export function portrait(w: World, ending: VictoryId): Finished {
  const ids = Object.keys(w.galaxy.sectors);
  return {
    ending, origin: w.origin!, seconds: w.tick, statue: w.finery.statue.paid,
    map: {
      at: ids.map((id) => {
        const { x, y } = w.galaxy.sectors[id]!.at;
        return [Math.round(x), Math.round(y), (SIDES as readonly (FactionId | null)[]).indexOf(w.sectors[id]!.owner)];
      }),
      lanes: w.galaxy.links.map((l) => [ids.indexOf(l.a), ids.indexOf(l.b)]),
    },
  };
}
