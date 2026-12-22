import { WARES, isWarship } from './data';
import { hostile, isPower, openChart, shiftStanding } from './economy';
import { report } from './events';
import { train, spoils, wingOf } from './fleets';
import { defOf, hops, nameOf, sectorIds } from './nav';
import { between, pick, random } from './rng';
import { advance, dropJob, flyTo } from './ships';
import { has, lore, spared } from './stars';
import type { SectorId, Ship, Signal, Station, World } from './types';
import { freeSlot, makeShip, makeStation } from './world';

/**
 * Corsairs lie in wait where nobody keeps watch, take a cargo and run for their haven.
 * They take goods, never ships. What they bring home pays for the next hull.
 */

const HAVENS = ['The Unlisted', 'Second Ledger', 'No Fixed Address', 'Lost Property'];
/** Seconds a fleet has to hold the system before a haven gives up. */
const SIEGE = 90;
const REACH = 9;

export const corsairs = (w: World) => w.ships.filter((s) => s.owner === 'pirate');
export const havenOf = (w: World): Station | undefined => w.stations.find((s) => s.owner === 'pirate');
export const crowdCap = (w: World) => (w.quirks.includes('pirates') ? 9 : 5);
export const siegeOf = (w: World) => w.pirates.siege / SIEGE;

/** Credits a minute for being left alone. */
export const protection = (w: World) => 40 + 15 * w.ships.filter((s) => s.owner === 'player' && !isWarship(s.kind)).length;

/** Takes everything a freighter carries. Whoever owned it still owes for it. */
export function board(w: World, prey: Ship, by: 'pirate' | 'player', signals: Signal[]): { ware: NonNullable<Ship['cargo']>['ware']; qty: number } {
  const { ware, qty, cost } = prey.cargo!;
  signals.push({ type: 'boarded', x: prey.x, y: prey.y, by });
  dropJob(w, prey);
  prey.cargo = null;
  if (prey.owner === 'player') {
    const owed = has(w, 'insurance') ? 0 : Math.min(w.credits, cost);
    w.credits -= owed;
    w.stats.goodsCost += owed;
    report(w, signals, 'danger', `Pirates boarded ${prey.name} in ${nameOf(w, prey.sector)} and took ${qty} ${WARES[ware].name.toLowerCase()}.${owed >= 1 ? ` You still owe ${Math.round(owed).toLocaleString('en')} for it.` : ''}`, prey.sector);
  }
  return { ware, qty };
}

/** One raider's second: the player's wings on a raid use this too. */
function chase(ship: Ship, prey: Ship, speed: number): boolean {
  const [dx, dy] = [prey.x - ship.x, prey.y - ship.y];
  const d = Math.hypot(dx, dy) || 1;
  ship.path = [];
  if (d < REACH) return true;
  ship.x += (dx / d) * Math.min(speed, d);
  ship.y += (dy / d) * Math.min(speed, d);
  return false;
}
const nearest = (ship: Ship, list: Ship[]) => list.reduce<Ship | null>((best, s) => (!best || Math.hypot(s.x - ship.x, s.y - ship.y) < Math.hypot(best.x - ship.x, best.y - ship.y) ? s : best), null);
/** The chance that a freighter of the player's gets away. */
export const evasion = (w: World) => Math.min(0.9, lore(w, 'evade'));
const laden = (s: Ship) => s.cargo !== null && !s.jump && s.phase !== 'repair';

/** A wing on a raid goes for whoever flies the flag over the system. True while it is busy. */
export function raid(w: World, ship: Ship, traffic: Ship[] | undefined, signals: Signal[]): boolean {
  const wing = wingOf(w, ship);
  const { owner } = w.sectors[ship.sector]!;
  if (wing.order !== 'raid' || ship.sector !== wing.at || ship.jump || !isPower(owner) || w.tick < wing.restUntil) return false;
  const prey = nearest(ship, (traffic ?? []).filter((s) => s.owner === owner && laden(s)));
  if (!prey) return false;
  if (!chase(ship, prey, 13)) return true;
  const { ware, qty } = board(w, prey, 'player', signals);
  const value = WARES[ware].base * qty * (w.pirates.terms === 'kin' ? 0.9 : 0.55) * spoils(wing.commander) * (w.origin === 'privateer' ? 1.33 : 1) * (1 + lore(w, 'prize'));
  w.credits += value;
  w.stats.revenue += value;
  w.stats.prizes++;
  wing.prizes++;
  train(w, wing.commander, 1);
  wing.restUntil = w.tick + Math.round(40 * spared(w, 'raidpace'));
  const power = w.powers[owner];
  power.strain += 1.5 * (1 + lore(w, 'strain'));
  if (!power.feud) shiftStanding(w, owner, -2.5 * spared(w, 'soft'));
  // Their enemies read the news as well.
  for (const r of w.relations) if (r.war && (r.a === owner || r.b === owner)) shiftStanding(w, r.a === owner ? r.b : r.a, 0.6);
  signals.push({ type: 'income', x: ship.x, y: ship.y, amount: value, ship: ship.id });
  return true;
}

/** Moves one corsair. True if it is staying to fight instead. */
export function prowl(w: World, ship: Ship, here: Ship[], traffic: Ship[] | undefined, signals: Signal[]): boolean {
  const haven = havenOf(w);
  if (!haven || ship.jump) {
    advance(w, ship);
    return false;
  }
  const home = ship.sector === haven.sector;
  const foes = here.filter((s) => s.hp > 0 && hostile(w, 'pirate', s.owner)).length;
  const goHome = () => flyTo(w, ship, { sector: haven.sector, x: haven.x + (ship.id % 7) * 3 - 9, y: haven.y + 9 }, openChart(w));
  if (foes && (home || here.length - foes > foes)) return true;
  if (ship.cargo || foes) {
    if (!ship.path.length && !home) goHome();
    if (advance(w, ship) && home && ship.cargo) {
      w.pirates.loot += WARES[ship.cargo.ware].base * ship.cargo.qty * 0.6;
      ship.cargo = null;
      ship.timer = Math.round(between(w, 90, 240));
    }
    return false;
  }
  if (ship.timer > 0) {
    ship.timer--;
    return false;
  }
  const { prowl: ground } = w.pirates;
  if (!ground) return false;
  if (ship.sector !== ground) {
    const { at } = defOf(w, ground);
    if (!ship.path.length) flyTo(w, ship, { sector: ground, x: at.x + Math.cos(ship.id) * 55, y: at.y + Math.sin(ship.id) * 55 }, openChart(w));
    advance(w, ship);
    return false;
  }
  const prey = nearest(ship, (traffic ?? []).filter((s) => laden(s) && (s.owner !== 'player' || w.pirates.terms === 'none')));
  if (!prey || Math.hypot(prey.x - ship.x, prey.y - ship.y) > 75) {
    advance(w, ship);
    return false;
  }
  if (!chase(ship, prey, 14)) return false;
  if ((prey.owner === 'player' && (has(w, 'ghosts') || random(w) < evasion(w))) || (prey.fit === 'shielded' && random(w) < 0.75)) {
    ship.timer = 30;
    return false;
  }
  ship.cargo = { ...board(w, prey, 'pirate', signals), cost: 0 };
  goHome();
  return false;
}

/** Somewhere within reach with traffic and nobody watching. */
function ground(w: World, haven: Station): SectorId | null {
  const chart = openChart(w);
  const [busy, watched] = [new Map<SectorId, number>(), new Set<SectorId>()];
  for (const s of w.ships) {
    if (isWarship(s.kind) && s.owner !== 'pirate') watched.add(s.sector);
    else if (s.cargo) busy.set(s.sector, (busy.get(s.sector) ?? 0) + 1);
  }
  const options = sectorIds(w.galaxy).filter((id) => {
    const def = defOf(w, id);
    return !def.core && def.region !== 'dark' && w.sectors[id]!.owner !== 'swarm' && !watched.has(id) && (hops(w.galaxy, haven.sector, id, chart)?.length ?? 99) <= 3;
  });
  if (!options.length) return null;
  const most = Math.max(...options.map((id) => busy.get(id) ?? 0));
  return pick(w, options.filter((id) => (busy.get(id) ?? 0) >= most * 0.4));
}

/** Once a minute. */
export function stepPirates(w: World, signals: Signal[]): void {
  const { pirates } = w;
  const haven = havenOf(w);
  if (!haven) {
    if (w.tick < pirates.returnAt) return;
    const spots = sectorIds(w.galaxy).filter((id) => defOf(w, id).region === 'open' && w.sectors[id]!.owner !== 'player' && w.sectors[id]!.owner !== 'swarm' && freeSlot(w, id) !== null);
    if (!spots.length) return;
    const at = pick(w, spots);
    const den = makeStation(w, pick(w, HAVENS), 'pirate', at, freeSlot(w, at)!, []);
    Object.assign(pirates, { loot: 0, siege: 0, prowl: null });
    for (let i = 0; i < 2; i++) makeShip(w, 'corsair', 'pirate', den);
    report(w, signals, 'danger', 'Freighters are being boarded on the quiet routes. Somebody has set up shop out there.');
    return;
  }
  pirates.loot *= 0.99;
  const crew = corsairs(w).length;
  if (crew < Math.min(crowdCap(w), 2 + Math.floor(pirates.loot / 4000)) && random(w) < 0.3) makeShip(w, 'corsair', 'pirate', haven);
  if (!pirates.prowl || random(w) < 0.12) pirates.prowl = ground(w, haven);
  if (pirates.terms === 'paid') {
    const fee = protection(w);
    if (w.credits >= fee) {
      w.credits -= fee;
      w.stats.goodsCost += fee;
    } else {
      pirates.terms = 'none';
      report(w, signals, 'danger', `You missed a payment to ${haven.name}. They have crossed your name off the list.`, haven.sector);
    }
  }
  // Everybody knows whose friends you are.
  if (pirates.terms === 'kin') for (const p of Object.values(w.powers)) if (p.standing > 0) p.standing -= 0.1;
}

/** Every second: a haven with no corsairs over it and a fleet on the doorstep does not last. */
export function besiege(w: World, here: Map<SectorId, Ship[]>, signals: Signal[]): void {
  const { pirates } = w;
  const haven = havenOf(w);
  if (!haven || pirates.terms !== 'none') return;
  const ships = here.get(haven.sector) ?? [];
  const ours = ships.filter((s) => s.owner === 'player').length;
  if (ours >= 2 && !ships.some((s) => s.owner === 'pirate')) pirates.siege++;
  else pirates.siege = Math.max(0, pirates.siege - 1);
  if (pirates.siege < SIEGE) return;
  const found = Math.round(pirates.loot + 5000);
  w.credits += found;
  w.stats.revenue += found;
  w.insight += 15;
  for (const p of Object.values(w.powers)) if (!p.feud) shiftStanding(w, p.id, 6);
  w.stations.splice(w.stations.indexOf(haven), 1);
  for (const s of corsairs(w)) w.ships.splice(w.ships.indexOf(s), 1);
  Object.assign(pirates, { loot: 0, siege: 0, prowl: null, returnAt: w.tick + (w.quirks.includes('pirates') ? 1500 : 3000) });
  signals.push({ type: 'explosion', x: haven.x, y: haven.y, owner: 'pirate', big: true });
  report(w, signals, 'peace', `${haven.name} is finished. There were ${found.toLocaleString('en')} credits in the hold, and every power sent a note.`, haven.sector);
}
