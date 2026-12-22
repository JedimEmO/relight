import { spend } from './books';
import { CIVIL, MODULES, TUNING, isWarship } from './data';
import { buys, fillOf, isSite, overrun, refresh } from './economy';
import { report } from './events';
import { defOf, nameOf, sectorIds } from './nav';
import { pick, random } from './rng';
import type { CivilKind, ModuleId, SectorId, Signal, WareId, World } from './types';
import { freeSlot, makeShip, makeStation } from './world';
import { commission, pending, salePrice } from './yards';

/** A company like the player's, on the same markets, paying the same prices. */
const NAMES = ['Palehand House', 'The Second Daughter', 'Ledger Row', 'Due Diligence', 'The Good Office', 'Compound Interest', 'Palehand Annex', 'The Quiet Partner'];
const MOST_SHIPS = 9;
const HOPES: [WareId, ModuleId][] = [['food', 'farm'], ['fuel', 'refinery'], ['circuits', 'fab'], ['alloy', 'smelter'], ['ore', 'mine'], ['ice', 'harvester'], ['silicon', 'quarry'],
  ['gas', 'skimmer'], ['crystal', 'lode'], ['polymers', 'polymer'], ['lenses', 'lens'], ['machinery', 'machine'], ['engines', 'engine'], ['emitters', 'emitter'], ['medicine', 'clinic'], ['luxuries', 'atelier'], ['hulls', 'platers']];

export const rivalShips = (w: World) => w.ships.filter((s) => s.owner === 'rival');
export const rivalStations = (w: World) => w.stations.filter((s) => s.owner === 'rival');

/** What a company would fetch: hulls, modules and cash. */
export function worth(w: World, f: 'player' | 'rival'): number {
  const ships = w.ships.reduce((n, s) => (s.owner !== f || isWarship(s.kind) ? n : n + CIVIL[s.kind as CivilKind].price + (s.pilot || f === 'rival' ? TUNING.pilotCost : 0)), 0);
  const stations = w.stations.reduce((n, s) => (s.owner !== f || isSite(s) ? n : n + TUNING.stationCost + s.modules.reduce((k, m) => k + MODULES[m.id].cost, 0)), 0);
  return ships + stations + Math.max(0, f === 'player' ? w.credits : w.rival.credits);
}

/** Nobody sells a going concern at cost. */
export const buyoutPrice = (w: World) => Math.max(60000, Math.round((worth(w, 'rival') * 1.6) / 500) * 500);

/** What the galaxy is shortest of, and the module that makes it. */
export const scarcest = (w: World): [WareId, ModuleId][] => {
  const fill = (ware: WareId) => {
    const shelves = w.stations.filter((s) => buys(s, ware) && !overrun(w, s));
    return shelves.reduce((n, s) => n + fillOf(s, ware), 0) / Math.max(1, shelves.length);
  };
  return HOPES.map((h) => [h, fill(h[0])] as const).sort((a, b) => a[1] - b[1]).map(([h]) => h);
};

function placeFor(w: World, id: ModuleId): SectorId | null {
  const { needs } = MODULES[id];
  const spots = sectorIds(w.galaxy).filter((s) => {
    const { region, fields } = defOf(w, s);
    if (region === 'dark' || region === 'heart' || w.sectors[s]!.owner === 'swarm' || (needs && !fields[needs])) return false;
    // Always leaves room for somebody else.
    return freeSlot(w, s) !== null && w.stations.filter((x) => x.sector === s && x.slot >= 0).length < 5;
  });
  return spots.length ? pick(w, spots) : null;
}

/** Once a minute: spend what was earned, the way a careful trader would. */
export function stepRival(w: World, signals: Signal[]): void {
  const { rival } = w;
  if (rival.bought) return;
  const ships = rivalShips(w);
  const stations = rivalStations(w);
  const port = w.stations.find((s) => s.sector === 'east' && s.owner === 'free') ?? w.stations.find((s) => s.owner === 'free')!;
  // Even a bankrupt trader finds one more ship somewhere.
  if (!ships.length) {
    makeShip(w, 'freighter', 'rival', port);
    return;
  }
  // Offices, dinners, daughters.
  rival.credits -= Math.max(0, rival.credits - 40000) * 0.02;
  if (random(w) > 0.25) return;
  const fleet = ships.length + pending(w, 'rival').length;
  if (fleet < Math.min(MOST_SHIPS, 2 + stations.length * 2)) {
    // One order at a time, paid for when it leaves the slip. The pilot costs more with every ship.
    const kind: CivilKind = fleet > 4 && fleet % 3 === 0 ? 'hauler' : 'freighter';
    const pilot = TUNING.pilotCost * fleet ** TUNING.growth;
    if (fleet > ships.length || rival.credits < (salePrice(w, kind) + pilot) * 1.15 || !commission(w, 'rival', kind)) return;
    rival.credits -= pilot;
    if (fleet + 1 === 4 || fleet + 1 === MOST_SHIPS) report(w, signals, 'rival', `Palehand & Daughters have ordered ship number ${fleet + 1}.`);
    return;
  }
  // Every second module houses people, so the company adds customers and not only competition.
  const rooms = stations.reduce((n, s) => n + s.modules.filter((m) => m.id === 'habitat').length, 0);
  const all = stations.reduce((n, s) => n + s.modules.length, 0);
  for (const [ware, id] of rooms * 2 < all ? [['food', 'habitat'] as [WareId, ModuleId]] : scarcest(w)) {
    const grow = stations.find((s) => s.modules.length < 3 && !overrun(w, s) && (!MODULES[id].needs || defOf(w, s.sector).fields[MODULES[id].needs]));
    const cost = MODULES[id].cost + (grow ? 0 : TUNING.stationCost * (stations.length + 1) ** TUNING.growth);
    if (rival.credits < cost * 1.3) return;
    if (grow) {
      rival.credits -= cost;
      grow.modules.push({ id, progress: 0, running: false });
      refresh(w, grow);
      spend(w, grow.sector, 'building', 'alloy', MODULES[id].alloy);
      return;
    }
    const at = stations.length < NAMES.length ? placeFor(w, id) : null;
    if (!at) continue;
    rival.credits -= cost;
    const s = makeStation(w, NAMES[stations.length]!, 'rival', at, freeSlot(w, at)!, [id]);
    spend(w, at, 'building', 'alloy', MODULES[id].alloy + TUNING.stationAlloy);
    signals.push({ type: 'built', station: s.id });
    report(w, signals, 'rival', `Palehand & Daughters opened ${s.name} in ${nameOf(w, at)}. ${id === 'habitat' ? 'People are moving in.' : `They make ${ware} there.`}`, at);
    return;
  }
}

