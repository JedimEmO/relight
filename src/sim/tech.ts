import { boon } from './colonies';
import { bossOf, knows } from './crew';
import { MODULES, SHIP_STATS, SIZES, TUNING, WARES, isWarship } from './data';
import { isPower } from './economy';
import { treaty } from './rulers';
import { has, lore, sideOf, spared } from './stars';
import type { FactionId, ModuleId, Ship, Station, WareId, World } from './types';

/** What everything the player has learned comes to. The stars themselves are in `stars.ts`. */

export { has, lore, sideOf, spared };

/** Ships under orders of a manager, against ships that go where they like. Two keystones pull in opposite directions. */
function habit(w: World, s: Ship): { hold: number; fly: number } {
  const posted = s.post !== undefined;
  if (has(w, 'tramps')) return posted ? { hold: 0.75, fly: 1 } : { hold: 1.4, fly: 1.15 };
  if (has(w, 'timetable')) return posted ? { hold: 1.4, fly: 1.15 } : { hold: 0.75, fly: 1 };
  return { hold: 1, fly: 1 };
}
export const holdOf = (w: World, s: Ship) =>
  Math.round(SHIP_STATS[s.kind].hold * (s.owner === 'player' ? (1 + lore(w, 'hold', `hold.${s.kind}`)) * habit(w, s).hold : 1) * (s.fit === 'racks' ? 1.25 : 1) * (s.post !== undefined && knows(bossOf(w, s), 'stevedore') ? 1.2 : 1));
export function speedOf(w: World, s: Ship): number {
  const { speed } = SHIP_STATS[s.kind];
  if (s.owner !== 'player') return speed * (s.fit === 'tuned' ? 1.25 : 1);
  if (isWarship(s.kind)) {
    const wing = w.navy.wings.find((x) => x.id === s.wing);
    return speed * (1 + lore(w, 'fly.war', `fly.${s.kind}`)) * (wing?.commander.drills.includes('forced') ? 1.2 : 1);
  }
  return speed * (1 + lore(w, 'fly', `fly.${s.kind}`)) * habit(w, s).fly * (s.fit === 'tuned' ? 1.25 : 1) * (s.post !== undefined && knows(bossOf(w, s), 'swift') ? 1.15 : 1);
}
/** What a ship of the player's gets for a sale, next to the price on the board. */
export const salesOf = (w: World, s: Ship, ware: WareId, to: FactionId | null = null) =>
  (1 + lore(w, 'sale', `sale.${ware}`) + (WARES[ware].tier === 1 ? lore(w, 'sale.raw') : 0)) * (s.post !== undefined && knows(bossOf(w, s), 'haggler') ? 1.1 : 1) * (isPower(to) && has(w, 'blackflag') ? 0.8 : 1);
/** How far a delivery moves a power's opinion. */
export const goodwill = (w: World) => Math.max(0.2, 1 + lore(w, 'goodwill'));

/** Seconds a ship spends in a gate, and at a berth. */
export const jumpTime = (w: World, f: FactionId) => (f === 'player' ? Math.max(1, Math.round(TUNING.jumpSeconds * spared(w, 'jump'))) : TUNING.jumpSeconds);
export const dockTime = (w: World, f: FactionId) => (f === 'player' ? Math.max(1, Math.round(TUNING.dockSeconds * spared(w, 'dock'))) : TUNING.dockSeconds);

const sizeOf = (s: Station) => s.size ?? 0;
export const slotsOf = (w: World, s: Station) => SIZES[sizeOf(s)]!.slots + lore(w, 'slots') + (sizeOf(s) >= 2 && has(w, 'cathedral') ? 2 : 0);
export const buildDiscount = (w: World) => spared(w, 'build');

/** Which family of modules one belongs to, for stars that speak of all of them. */
export function groupOf(id: ModuleId): 'dig' | 'refined' | 'finished' | 'other' {
  if (MODULES[id].needs) return 'dig';
  const made = Object.keys(MODULES[id].output)[0] as WareId | undefined;
  return !made ? 'other' : WARES[made].tier === 3 ? 'finished' : 'refined';
}

/** How fast a station works. Systems we hold run better than ones we lease in. */
export function workRate(w: World, s: Station): number {
  if (s.owner !== 'player') return 1;
  const { owner } = w.sectors[s.sector]!;
  const ground = owner === 'player' ? 1.15 + boon(w, s.sector, 'works') : isPower(owner) ? (treaty(w, owner, 'ports') ? 1.15 : 1) + lore(w, 'lease') : 1;
  return (1 + lore(w, 'run')) * ground * (sizeOf(s) >= 2 && has(w, 'cathedral') ? 1.3 : 1);
}
