import { POWERS } from './data';
import { warsOf } from './economy';
import { neighbours, sectorIds } from './nav';
import type { OriginId, PowerId, QuirkId, World } from './types';
import { HOME, gateway } from './stars';
import { freeSlot, makeShip, makeStation } from './world';

/** Who you were before this. Each opens the game somewhere else, and changes one rule for good. */
export const ORIGINS: Record<OriginId, { name: string; about: string; start: string; rule: string; leads: string }> = {
  captain: { name: 'The Captain', about: 'You own one freighter, outright, and you know what everything costs.', start: 'One freighter and 200 credits', rule: 'Pilots cost half as much', leads: 'A quick start in trade' },
  privateer: { name: 'The Privateer', about: 'You fought in somebody’s war until they stopped paying. You kept the ships.', start: 'A freighter and two frigates. Every power is wary of you', rule: 'Prizes pay a third more, and crews cost half', leads: 'Raids, bounties and conquest' },
  heir: { name: 'The Heir', about: 'You are ninth in line for a throne, and have been asked to do something useful elsewhere.', start: 'One power trusts you from the first day. Its enemy does not', rule: 'Supply deals pay half as much again', leads: 'Treaties and favours' },
  keeper: { name: 'The Keeper', about: 'You looked after the dead gate at Lantern Rest for twenty years. Last week it hummed.', start: '20 insight, and every road out of Lantern Rest charted', rule: 'Gates cost a third less, and charting teaches twice as much', leads: 'Research and the old light' },
  steward: { name: 'The Steward', about: 'Six thousand people left a burning world behind you. Now they want to know where they live.', start: 'A settlement of your own, on the edge of the map', rule: 'People arrive 40% faster, but ships cost a quarter more', leads: 'Few systems, and great cities' },
};
export const ORIGIN_IDS = Object.keys(ORIGINS) as OriginId[];

/** What this galaxy is like. Two of these hold in every game. */
export const QUIRKS: Record<QuirkId, { name: string; about: string }> = {
  pirates: { name: 'A pirate year', about: 'Nearly twice the corsairs, and they start early.' },
  winter: { name: 'A long winter', about: 'Farms give less, and food pays well.' },
  seams: { name: 'Rich seams', about: 'Every field holds a third more.' },
  early: { name: 'Something is restless', about: 'The Swarm wakes in half the time.' },
  truce: { name: 'A tired peace', about: 'Nobody is at war. For now.' },
  grudge: { name: 'Old scores', about: 'Two wars on the first day, and more to come.' },
  ruins: { name: 'Bright ruins', about: 'Charting and ruins teach half as much again.' },
  crowded: { name: 'Palehand got here first', about: 'Your rival starts with four ships and money in the bank.' },
};

/** Sets up a new game for the origin the player chose. */
export function begin(w: World, origin: OriginId): void {
  w.origin = origin;
  w.tech = [gateway(HOME[origin])];
  const port = w.stations.find((s) => s.name === 'Lantern Exchange')!;
  if (origin === 'privateer') {
    makeShip(w, 'frigate', 'player', port, 'Last Word');
    makeShip(w, 'frigate', 'player', port, 'Collections');
    for (const p of POWERS) w.powers[p].standing = -8;
  } else if (origin === 'heir') {
    const house: PowerId = POWERS[w.seed % 4]!;
    const foes = warsOf(w, house);
    w.powers[house].standing = 40;
    for (const p of foes.length ? foes : [POWERS[(w.seed + 1) % 4]!]) w.powers[p].standing = -20;
    // Family will tell you where home is.
    for (const id of sectorIds(w.galaxy)) if (w.sectors[id]!.owner === house) w.sectors[id]!.discovered = true;
  } else if (origin === 'keeper') {
    w.insight = 20;
    for (const id of neighbours(w.galaxy, 'lantern', w.lit)) w.sectors[id]!.discovered = true;
  } else if (origin === 'steward') {
    const at = w.seed % 2 ? 'north' : 'south';
    for (const id of at === 'north' ? ['north'] : ['west', 'south']) w.sectors[id]!.discovered = true;
    makeStation(w, 'First Roof', 'player', at, freeSlot(w, at)!, ['habitat']);
    const home = w.stations[w.stations.length - 1]!;
    Object.assign(home.stock, { food: home.cap.food * 0.25, fuel: home.cap.fuel * 0.25, circuits: home.cap.circuits * 0.25 });
    Object.assign(w.sectors[at]!, { owner: 'player', since: w.tick });
    w.colonies[at] = { people: 6.5, fed: 1, joy: 0, health: 0, focus: null, governor: null };
  }
}
