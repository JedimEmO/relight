import { mark } from './books';
import { CLASS, FACTIONS, POWERS, SHIP_STATS, TEMPER, TENDS, TUNING, hullOf, isWarship, versus } from './data';
import { boon, flee, rankAt } from './colonies';
import { evict, knows } from './crew';
import { gateTerms } from './commands';
import { hostile, hostileTo, isPower, isSite, openChart, overrun, refresh, relationOf, shiftStanding, warsOf } from './economy';
import { report } from './events';
import { STANCES, aim, bastion, closeBattles, drilled, fallen, resist, stepWings, strength, train, wingOf, witness } from './fleets';
import { besiege, evasion, prowl, raid } from './pirates';
import { defOf, hops, nameOf, neighbours, sectorIds } from './nav';
import { between, pick, random } from './rng';
import { hunted, treaty } from './rulers';
import { advance, draw, flyTo, wreck } from './ships';
import { has, lore, spared } from './stars';
import type { FactionId, Fleet, PowerId, SectorId, Ship, Signal, Station, World } from './types';
import { makeShip, yardOf } from './world';
import { voidOrders } from './yards';

type Side = PowerId | 'swarm' | 'player';

export { strength };

export const warshipsOf = (w: World, f: FactionId) => w.ships.filter((s) => s.owner === f && isWarship(s.kind));
export const heldBy = (w: World, f: FactionId): SectorId[] => sectorIds(w.galaxy).filter((id) => w.sectors[id]!.owner === f);

/** Warships by system, rebuilt each tick: every rule below asks who is where. */
type Muster = Map<SectorId, Ship[]>;
function muster(w: World): Muster {
  const m: Muster = new Map();
  for (const s of w.ships) {
    if (s.jump || s.phase === 'repair' || !isWarship(s.kind)) continue;
    const list = m.get(s.sector);
    if (list) list.push(s);
    else m.set(s.sector, [s]);
  }
  return m;
}
const foesIn = (w: World, m: Muster, id: SectorId, f: FactionId) => (m.get(id) ?? []).filter((s) => hostile(w, f, s.owner));

/** Hulls a power adds because of the player's fleet. Friends sleep well, neighbours worry, and enemies build whatever they can. */
export function alarmed(w: World, p: PowerId): number {
  const { standing } = w.powers[p];
  if (standing >= TUNING.friendAt && !hostileTo(w, p)) return 0;
  return Math.min(12, Math.floor(strength(warshipsOf(w, 'player')) / (hostileTo(w, p) ? 3 : 8)));
}
/** A long border stretches a fleet, which gives the loser a way back. */
export function fleetCap(w: World, p: PowerId): number {
  return Math.max(5, TUNING.fleetCap - Math.floor(Math.max(0, heldBy(w, p).length - 4) / 2)) + (w.hive.pact ? 4 : 0) + alarmed(w, p);
}

const capitalOf = (w: World, p: PowerId): SectorId => yardOf(w, p)!.sector;

function send(w: World, ship: Ship, to: SectorId): void {
  const { at } = defOf(w, to);
  const near = Math.hypot(ship.x - at.x, ship.y - at.y) < 60;
  if ((ship.jump ? ship.jump.to : ship.sector) === to && ship.path.length) return;
  // Once there, patrol: each ship on its own ring, half of them the other way round.
  const a = ship.id * 1.7 + (near ? w.tick * 0.012 * (ship.id % 2 ? 1 : -1) : 0);
  const r = 26 + (ship.id % 5) * 7;
  flyTo(w, ship, { sector: to, x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r }, openChart(w));
}

/** Systems a side could move on, with how far they are from its own space. */
function targets(w: World, f: Side, held: SectorId[]): { id: SectorId; from: SectorId; far: number }[] {
  const chart = openChart(w);
  const out: { id: SectorId; from: SectorId; far: number }[] = [];
  const reach = f === 'swarm' ? 1 : w.hive.pact ? 5 : 3;
  const roomToGrow = isPower(f) && held.length < 6 && w.tick > 2400;
  for (const id of sectorIds(w.galaxy)) {
    const { owner } = w.sectors[id]!;
    if (owner === f || defOf(w, id).core) continue;
    // Nobody but us is reckless enough to go into the dark.
    if (f !== 'swarm' && defOf(w, id).region === 'dark') continue;
    const open = owner === null;
    if (open ? !(f === 'swarm' || roomToGrow) : !hostile(w, f, owner)) continue;
    let best: { id: SectorId; from: SectorId; far: number } | null = null;
    for (const from of held) {
      const far = hops(w.galaxy, from, id, chart)?.length ?? 99;
      if (far <= (open ? 1 : reach) && (!best || far < best.far)) best = { id, from, far };
    }
    if (best) out.push(best);
  }
  return out;
}

function think(w: World, f: PowerId | 'swarm', fleet: Fleet, m: Muster, signals: Signal[]): void {
  const ready = warshipsOf(w, f).filter((s) => s.phase === 'fleet');
  if (!ready.length) {
    fleet.mode = 'muster';
    return;
  }
  const held = heldBy(w, f);
  const home = f === 'swarm' ? (w.stations.find((s) => s.owner === 'swarm')?.sector ?? held[0] ?? ready[0]!.sector) : capitalOf(w, f);
  // The hive nests on both sides of the dark: only hulls with a way there count for anything.
  const chart = openChart(w);
  const able = (to: SectorId) => ready.filter((s) => {
    const at = s.jump?.to ?? s.sector;
    return at === to || hops(w.galaxy, at, to, chart) !== null;
  });
  const who = f === 'swarm' ? 'The Swarm' : `The ${FACTIONS[f].short}`;

  if (fleet.mode === 'attack') {
    const goal = fleet.objective!;
    const { owner } = w.sectors[goal]!;
    const force = able(goal);
    if (owner === f || (owner !== null && !hostile(w, f, owner))) {
      fleet.mode = 'muster';
      // The Swarm digests what it has eaten, and a big meal takes longer.
      fleet.restUntil = w.tick + 300 + (f === 'swarm' ? 120 * held.length : 0);
      fleet.threshold = 5 + Math.floor(random(w) * 4);
    } else if (strength(force) < 2) {
      fleet.mode = 'muster';
      fleet.restUntil = w.tick + 300;
      if (owner) report(w, signals, f === 'swarm' ? 'swarm' : 'war', `${who} attack on ${nameOf(w, goal)} has broken.`.replace('The Swarm attack', 'The Swarm’s attack'), goal);
    } else {
      for (const s of force) send(w, s, goal);
      return;
    }
  }
  // Under a defence pact the player's systems count as home ground.
  const guarded = isPower(f) && treaty(w, f, 'defence') ? [...held, ...heldBy(w, 'player')] : held;
  const threatened = guarded.find((id) => !defOf(w, id).core && foesIn(w, m, id, f).some((s) => s.owner !== 'pirate'));
  if (threatened) {
    const force = able(threatened);
    const enough = strength(force) >= Math.max(1, strength(foesIn(w, m, threatened, f)) * 0.6);
    fleet.mode = enough ? 'defend' : 'muster';
    fleet.objective = threatened;
    for (const s of force) send(w, s, enough ? threatened : home);
    return;
  }
  fleet.mode = 'muster';
  fleet.objective = null;
  const options = targets(w, f, held);
  // Wait where the next move starts, so the border is guarded while the fleet fills up.
  options.sort((a, b) => a.far - b.far || strength(m.get(a.id) ?? []) - strength(m.get(b.id) ?? []) || (a.id < b.id ? -1 : 1));
  const hot = options.filter((o) => w.sectors[o.id]!.owner !== null);
  const next = hot[0] ?? options[0];
  const base = next?.from ?? home;
  const force = able(base);
  for (const s of force) send(w, s, base);
  if (!next || w.tick < fleet.restUntil) return;
  const cap = f === 'swarm' ? hiveCap(w) : fleetCap(w, f);
  if (force.length < Math.min(fleet.threshold, cap) || (w.sectors[next.id]!.owner === null && force.length < 5)) return;
  if (force.filter((s) => s.sector === base && !s.jump).length < force.length - 1) return;
  // Mostly the obvious target, sometimes the clever one.
  const same = (hot.length ? hot : options).filter((o) => o.from === base);
  const goal = random(w) < 0.65 ? next.id : pick(w, same).id;
  if (strength(force) < strength(foesIn(w, m, goal, f)) * 1.1) return;
  fleet.mode = 'attack';
  fleet.objective = goal;
  const { owner } = w.sectors[goal]!;
  report(w, signals, f === 'swarm' ? 'swarm' : 'war', owner === null
    ? `${who} ${f === 'swarm' ? 'is' : 'are'} moving to claim ${nameOf(w, goal)}.`
    : `${force.length} ${f === 'swarm' ? 'Swarm hulls' : `${FACTIONS[f].short} warships`} are moving on ${nameOf(w, goal)}.`, goal);
}

/* ---------- shooting ---------- */

/** Whoever holds the system pays for a corsair, and so does whoever wanted its cargo back. */
function bounty(w: World, ship: Ship, signals: Signal[]): void {
  const pay = Math.round((600 + (ship.cargo ? ship.cargo.qty * 12 : 0)) * (1 + lore(w, 'bounty')));
  w.credits += pay;
  w.stats.revenue += pay;
  w.insight += 1;
  hunted(w);
  const { owner } = w.sectors[ship.sector]!;
  if (isPower(owner)) shiftStanding(w, owner, 2);
  signals.push({ type: 'income', x: ship.x, y: ship.y, amount: pay, ship: ship.id });
}

function hurt(w: World, ship: Ship, damage: number, by: FactionId, signals: Signal[]): void {
  if (ship.hp <= 0) return;
  if (ship.owner === 'player' && !isWarship(ship.kind) && random(w) < evasion(w)) return;
  ship.hp -= damage * resist(w, ship);
  if (ship.hp > 0) return;
  if (by === 'player') {
    w.stats.kills++;
    // Every wreck is worth a look.
    if (isPower(ship.owner) && isWarship(ship.kind)) w.insight += 0.5 * (CLASS[ship.kind]?.weight ?? 0);
    if (isPower(ship.owner)) w.powers[ship.owner].strain += (isWarship(ship.kind) ? 2.5 : 1) * (1 + lore(w, 'strain'));
    if (ship.owner === 'pirate') bounty(w, ship, signals);
    if (has(w, 'salvage') && isWarship(ship.kind)) {
      const scrap = Math.round(450 * (CLASS[ship.kind]?.weight ?? 0));
      w.credits += scrap;
      w.stats.revenue += scrap;
    }
  }
  if (isWarship(ship.kind)) fallen(w, ship);
  if (isPower(ship.owner) && isPower(by) && isWarship(ship.kind)) relationOf(w, ship.owner, by).heat -= 0.6;
  // Clearing the Swarm earns thanks from whoever lives nearby.
  if (by === 'player' && ship.owner === 'swarm') w.insight += ship.kind === 'brood' ? 3 : 0.4;
  wreck(w, ship, signals);
}

function supplyOf(w: World, f: FactionId): number {
  return f === 'player' ? w.navy.supply : isPower(f) ? w.powers[f].fleet.supply : 1;
}

function fight(w: World, ship: Ship, m: Muster, prey: Map<SectorId, Ship[]>, signals: Signal[]): boolean {
  ship.target = null;
  if (ship.jump) return false;
  const { speed, dps, range } = SHIP_STATS[ship.kind];
  let foe: Ship | null = null;
  let best = Infinity;
  for (const s of m.get(ship.sector) ?? []) {
    if (s.hp <= 0 || !hostile(w, ship.owner, s.owner)) continue;
    // Everybody would rather shoot at what their guns are made for, and finish what somebody else began.
    const d = (Math.hypot(s.x - ship.x, s.y - ship.y) + 8) / versus(ship.kind, s.kind) * (0.7 + (0.3 * s.hp) / hullOf(s));
    if (d < best) [best, foe] = [d, s];
  }
  if (!foe) {
    // Freighters only when they blunder into range.
    for (const s of prey.get(ship.sector) ?? []) {
      if (s.hp <= 0 || s.jump || s.phase === 'repair' || !hostile(w, ship.owner, s.owner)) continue;
      const d = Math.hypot(s.x - ship.x, s.y - ship.y);
      if (d < range * 1.4 && d < best) [best, foe] = [d, s];
    }
  }
  if (!foe) return false;
  const dx = foe.x - ship.x;
  const dy = foe.y - ship.y;
  const d = Math.hypot(dx, dy) || 1;
  if (d > range) {
    ship.x += (dx / d) * speed * 0.8;
    ship.y += (dy / d) * speed * 0.8;
  } else {
    // Circle at range, half the fleet each way, so a brawl reads as a brawl.
    const side = ship.id % 2 ? 1 : -1;
    const close = (d - range * 0.6) * 0.15;
    const swing = CLASS[ship.kind]?.big ? 0.25 : ship.kind === 'cutter' ? 0.75 : 0.55;
    ship.x += (-dy / d) * side * speed * swing + (dx / d) * close;
    ship.y += (dx / d) * side * speed * swing + (dy / d) * close;
    ship.target = foe.id;
    w.sectors[ship.sector]!.lastFight = w.tick;
    const wing = ship.owner === 'player' ? wingOf(w, ship) : null;
    if (wing || foe.owner === 'player') witness(w, ship.sector, m.get(ship.sector)!);
    const kills = w.stats.kills;
    hurt(w, foe, dps * aim(w, ship, foe.kind, foe.owner) * (0.5 + 0.5 * supplyOf(w, ship.owner)) * between(w, 0.6, 1.4), ship.owner, signals);
    if (wing && w.stats.kills > kills) train(w, wing.commander, Math.max(1, CLASS[foe.kind]?.weight ?? 1));
  }
  ship.path = [];
  return true;
}

/** What walls and old soldiers add to how long a system of the player's holds out. */
const holdfast = (w: World, id: SectorId) => w.stations.reduce((n, s) => (s.sector !== id || s.owner !== 'player' ? n : Math.max(n, (s.modules.some((m) => m.spec === 'walls') ? 0.5 : 0) + (knows(s, 'warden') ? 0.35 : 0))), 0) + (w.sectors[id]!.owner === 'player' ? lore(w, 'walls') : 0);

function guns(w: World, m: Muster, signals: Signal[]): void {
  for (const [id, ships] of m) {
    for (const f of new Set(ships.map((s) => s.owner))) {
      const raiders = ships.filter((s) => s.owner === f && s.hp > 0);
      let fire = 0;
      let by: FactionId = 'free';
      for (const s of w.stations) {
        if (s.sector !== id || isSite(s) || s.project?.kind === 'station' || !hostile(w, f, s.owner) || overrun(w, s)) continue;
        // Free ports shoot at the Swarm and at nobody else.
        fire += (bastion(w, s) || (s.owner === 'swarm' ? 4 : 2.2)) * (knows(s, 'warden') ? 1.5 : 1) * (s.owner === 'player' ? 1 + boon(w, id, 'stronghold') : 1);
        by = s.owner;
      }
      // Towns with a watch do not wait for somebody to send ships.
      if (has(w, 'militia') && w.sectors[id]!.owner === 'player' && hostile(w, f, 'player') && rankAt(w, id) >= 2) [fire, by] = [fire + 4 * rankAt(w, id), 'player'];
      if (fire && raiders.length) hurt(w, raiders[Math.floor(random(w) * raiders.length)]!, fire, by, signals);
    }
  }
}

/* ---------- borders ---------- */

function claimant(w: World, id: SectorId, m: Muster): Side | null {
  const { owner } = w.sectors[id]!;
  const ships = m.get(id);
  if (!ships) return null;
  const sides = [...new Set(ships.filter((s) => s.hp > 0).map((s) => s.owner))] as Side[];
  if (owner && sides.includes(owner as Side)) return null;
  const able = sides.filter((f) => {
    if ((f as FactionId) === 'pirate') return false;
    if (owner && !hostile(w, f, owner)) return false;
    if (f === 'swarm') return true;
    if (f === 'player') return w.navy.wings.some((x) => (x.order === 'guard' || x.order === 'campaign' || x.order === 'defend') && x.post === id);
    return w.powers[f].fleet.objective === id;
  });
  if (!able.length || sides.some((f) => hostile(w, f, able[0]!))) return null;
  return able[0]!;
}

/** Insight in the archives of a system that is taken from a power. */
export const SPOILS = 15;

export function handOver(w: World, id: SectorId, by: Side, signals: Signal[]): void {
  const sector = w.sectors[id]!;
  const from = sector.owner;
  const name = nameOf(w, id);
  // A free port that is cleared goes back to being a free port.
  const to: FactionId = defOf(w, id).region === 'free' && by !== 'swarm' ? 'free' : by;
  Object.assign(sector, { owner: to, claim: 0, claimant: null, since: w.tick });
  w.stats.captures++;
  if (by === 'swarm') flee(w, id, signals);
  if (by !== 'swarm') {
    const nests = w.stations.filter((s) => s.sector === id && s.owner === 'swarm');
    for (const n of nests) {
      w.stations.splice(w.stations.indexOf(n), 1);
      signals.push({ type: 'explosion', x: n.x, y: n.y, owner: 'swarm', big: true });
      if (by === 'player') w.insight += 25;
      report(w, signals, 'swarm', w.stations.some((s) => s.owner === 'swarm') ? `The nest in ${name} is burning.` : `The last nest is burning. The Swarm has nowhere left to come from.`, id);
    }
    for (const s of w.stations) {
      // Gates and the Crown wait for whoever began them. Everything else goes with the system.
      if (s.sector !== id || isSite(s) || s.owner === 'pirate' || !hostile(w, by, s.owner)) continue;
      evict(w, s);
      s.owner = by;
      s.project = s.project?.kind === 'station' ? s.project : null;
      voidOrders(w, s);
      refresh(w, s);
    }
  }
  for (const f of POWERS) {
    if (f !== from) continue;
    // The beaten side regroups before it tries again.
    w.powers[f].fleet.restUntil = w.tick + 420;
    w.powers[f].fleet.mode = 'muster';
  }
  if (isPower(from) && by === 'player') {
    w.powers[from].strain += 14 * (1 + lore(w, 'strain'));
    // Their archives come with the system, and everyone who is not their enemy wonders who is next.
    w.insight += SPOILS;
    w.seized = [...w.seized.filter((x) => x !== id), id];
    for (const p of POWERS) if (p !== from && !relationOf(w, from, p).war) shiftStanding(w, p, -4);
  }
  if (isPower(from) && isPower(by)) relationOf(w, from, by).heat -= 14;
  if (from === 'swarm' && by === 'player') for (const p of POWERS) w.powers[p].standing = Math.min(100, w.powers[p].standing + 5);
  signals.push({ type: 'capture', sector: id, by: to, from });
  const kind = by === 'swarm' || from === 'swarm' ? 'swarm' : 'war';
  report(w, signals, kind, by === 'swarm' ? `${name} has gone dark. The Swarm is in it.`
    : by === 'player' ? (to === 'free' ? `${name} is free again, thanks to you.` : `${name} is yours.`)
    : to === 'free' ? `${name} is free again.`
    : from === 'player' ? `The ${FACTIONS[by].short} have taken ${name} from you.`
    : from === null ? `The ${FACTIONS[by].short} have claimed ${name}.` : `The ${FACTIONS[by].short} have taken ${name}${from ? ` from the ${FACTIONS[from].short}` : ''}.`, id);
}

function borders(w: World, m: Muster, signals: Signal[]): void {
  for (const id of sectorIds(w.galaxy)) {
    if (defOf(w, id).core) continue;
    const sector = w.sectors[id]!;
    const by = claimant(w, id, m);
    if (by && (sector.claimant === null || sector.claimant === by)) {
      const held = w.stations.some((s) => s.sector === id && bastion(w, s) > 0 && s.owner === sector.owner);
      sector.claimant = by;
      const pace = by === 'player' ? 1 + lore(w, 'siege') + (w.navy.wings.some((x) => x.post === id && drilled(x, 'storm')) ? 0.4 : 0) : 1;
      sector.claim += (((held ? 0.3 : 1) * pace) / TUNING.captureSeconds) / Math.max(0.5, 1 + boon(w, id, 'stronghold') + holdfast(w, id));
      if (sector.claim >= 1) handOver(w, id, by, signals);
    } else if (sector.claim > 0) {
      sector.claim = Math.max(0, sector.claim - 2 / TUNING.captureSeconds);
      if (sector.claim === 0) sector.claimant = null;
    }
  }
}

/* ---------- keeping fleets alive ---------- */

/** Engines and shield emitters burn out as well. A fleet without spares gets by, a little worse for it. */
function worn(w: World, yard: Station, ships: number): number {
  let lost = 0;
  for (const [ware, n] of [['engines', 0.05], ['emitters', 0.03]] as const) lost += 0.08 * (1 - draw(w, yard, ware, n * ships) / (n * ships));
  return lost;
}

/** Ships use arms every minute they exist, and far more while they are firing them. */
function resupply(w: World): void {
  const armsFor = (ships: Ship[]) => ships.reduce((n, s) => n + (CLASS[s.kind]?.weight ?? 0) * (s.target !== null ? TUNING.battleArms : 1), 0) * (TUNING.armsUpkeep / 6);
  for (const p of POWERS) {
    const need = armsFor(warshipsOf(w, p));
    const { fleet } = w.powers[p];
    const yard = yardOf(w, p)!;
    const burn = (warshipsOf(w, p).length * TUNING.fuelUpkeep) / 6;
    const got = need > 0 ? Math.min(draw(w, yard, 'arms', need) / need, 0.4 + (0.6 * draw(w, yard, 'fuel', burn)) / burn) - worn(w, yard, warshipsOf(w, p).length / 6) : 1;
    fleet.supply += (got - fleet.supply) * 0.12;
  }
  const navy = warshipsOf(w, 'player');
  if (!navy.length) return;
  const need = w.navy.wings.reduce((n, x) => n + armsFor(navy.filter((s) => wingOf(w, s) === x)) * (x.commander.knack === 'thrifty' ? 0.5 : 1) * (drilled(x, 'quarter') ? 0.7 : 1), 0) * spared(w, 'arms');
  let got = 0;
  for (const s of w.stations) if (s.owner === 'player' && got < need && !overrun(w, s)) got += draw(w, s, 'arms', need - got);
  w.navy.supply += (got / need - w.navy.supply) * 0.12;
}

function dockFor(w: World, ship: Ship): Station {
  if (isPower(ship.owner)) return yardOf(w, ship.owner)!;
  if (ship.owner === 'swarm') return w.stations.find((s) => s.owner === 'swarm') ?? w.stations[0]!;
  const chart = openChart(w);
  const docks = w.stations.filter((s) => s.owner === 'player' && !overrun(w, s) && s.modules.some((m) => m.id === 'drydock'));
  const far = (s: Station) => hops(w.galaxy, ship.sector, s.sector, chart)?.length ?? 99;
  return docks.sort((a, b) => far(a) - far(b))[0] ?? w.stations.find((s) => s.sector === 'lantern' && s.owner === 'free')!;
}

function mend(w: World, ship: Ship): void {
  ship.target = null;
  if (!advance(w, ship)) return;
  const hp = hullOf(ship);
  const dock = w.stations.find((s) => s.sector === ship.sector && s.owner === ship.owner && s.stock.hulls > 0);
  // With plate on the shelf it is quick. Without, the crew welds what it finds.
  const plate = ship.owner === 'swarm' ? 1 : dock ? draw(w, dock, 'hulls', (TUNING.mendHulls * 1.5) / 100) : 0;
  ship.hp += (plate > 0 ? 1.5 : 0.3) * (ship.owner === 'player' ? 1 + lore(w, 'mend') : 1);
  if (ship.hp >= hp) {
    ship.hp = hp;
    ship.phase = 'fleet';
  }
}

/* ---------- the Swarm ---------- */

export const hiveCap = (w: World) => (w.hive.awake ? Math.floor(Math.min(26, 10 + Math.floor((w.tick - w.hive.wakeAt) / 700)) * (has(w, 'hush') ? 0.75 : 1)) : 6);

export function wakeSwarm(w: World, signals: Signal[]): void {
  if (w.hive.awake) return;
  w.hive.awake = true;
  w.hive.wakeAt = w.tick;
  w.hive.fleet.restUntil = w.tick + 420;
  report(w, signals, 'swarm', 'Something on the far side of the dark has noticed the light.');
  mark(w, 'swarm', 'The Swarm woke up.');
}

/** The Swarm spreads thin. A dark system with no hulls over it may throw the lights back on by itself. */
function relight(w: World, signals: Signal[]): void {
  const held = heldBy(w, 'swarm');
  if (random(w) > 0.025 * (held.length - 2) * (has(w, 'kindled') ? 3 : 1)) return;
  const thin = held.filter((id) => defOf(w, id).region !== 'dark' && !w.stations.some((s) => s.sector === id && s.owner === 'swarm') && !w.ships.some((s) => s.owner === 'swarm' && s.sector === id));
  if (!thin.length) return;
  const id = pick(w, thin);
  const crew = w.stations.find((s) => s.sector === id && s.slot >= 0);
  const to = defOf(w, id).region === 'free' ? 'free' : crew && crew.owner !== 'rival' ? crew.owner : null;
  Object.assign(w.sectors[id]!, { owner: to, claim: 0, claimant: null, since: w.tick });
  signals.push({ type: 'capture', sector: id, by: to ?? 'free', from: 'swarm' });
  report(w, signals, 'swarm', crew ? `The crew of ${crew.name} have the lights back on. ${nameOf(w, id)} is ${to === 'player' ? 'yours again' : 'out of the dark'}.` : `The Swarm has let go of ${nameOf(w, id)}.`, id);
}

function stepHive(w: World, signals: Signal[]): void {
  if (w.tick % 60 === 0 && w.hive.awake) relight(w, signals);
  const nests = w.stations.filter((s) => s.owner === 'swarm');
  if (!nests.length) return;
  if (!w.hive.awake && w.tick >= w.hive.wakeAt) {
    // Nobody opened a way in, so it makes one.
    const way = w.galaxy.links.find((l) => l.dormant && !w.lit.includes(l.id) && defOf(w, l.b).region === 'dark' && neighbours(w.galaxy, l.b, w.lit).some((n) => n === nests[0]!.sector));
    if (way) {
      w.lit.push(way.id);
      // The player may have been paying for this very gate. They get the engineers' fee back.
      const site = w.stations.find((s) => s.project?.link === way.id);
      if (site) {
        w.credits += gateTerms(w, way.id).credits;
        w.stations.splice(w.stations.indexOf(site), 1);
      }
      signals.push({ type: 'ignite', link: way.id, by: 'swarm' });
      report(w, signals, 'swarm', `The dead gate in ${nameOf(w, way.a)} is burning. Nobody on this side lit it.`, way.a);
    }
    wakeSwarm(w, signals);
  }
  if (w.tick % ((w.hive.awake ? 30 : 45) + (has(w, 'hush') ? 10 : 0)) !== 0) return;
  const count = warshipsOf(w, 'swarm').length;
  if (count >= hiveCap(w)) return;
  w.hive.grown++;
  // Mostly from the nest that has somewhere to send them.
  const open = nests.filter((n) => hops(w.galaxy, n.sector, 'lantern', openChart(w)) !== null);
  const from = open.length && w.hive.grown % 4 ? open : nests;
  const nest = from[w.hive.grown % from.length]!;
  makeShip(w, w.hive.awake && w.hive.grown % 7 === 0 ? 'brood' : 'drone', 'swarm', nest);
}

/** Tenders weld whatever is worst off around them. */
function tend(w: World, m: Muster): void {
  const field = has(w, 'fieldrepair');
  for (const ships of m.values()) for (const s of ships) {
    if (s.hp <= 0) continue;
    if (field && s.owner === 'player' && s.target === null) s.hp = Math.min(hullOf(s), s.hp + 0.25);
    if (s.kind !== 'tender') continue;
    let worst: Ship | null = null;
    for (const x of ships) if (x.owner === s.owner && x.hp > 0 && x.hp < hullOf(x) && (!worst || x.hp / hullOf(x) < worst.hp / hullOf(worst))) worst = x;
    if (worst) worst.hp = Math.min(hullOf(worst), worst.hp + TENDS * (s.owner === 'player' && drilled(wingOf(w, s), 'surgeon') ? 2 : 1));
  }
}

/* ---------- one second of it ---------- */

export function stepWar(w: World, signals: Signal[]): void {
  stepHive(w, signals);
  if (w.tick % 10 === 0) resupply(w);
  const m = muster(w);
  if (w.tick % 5 === 0) stepWings(w, m, signals);
  besiege(w, m, signals);
  for (const [i, p] of POWERS.entries()) if ((w.tick + i) % 5 === 0) think(w, p, w.powers[p].fleet, m, signals);
  if (w.hive.awake && (w.tick + 4) % 5 === 0) think(w, 'swarm', w.hive.fleet, m, signals);

  const prey = new Map<SectorId, Ship[]>();
  for (const s of w.ships) {
    if (isWarship(s.kind)) continue;
    const list = prey.get(s.sector);
    if (list) list.push(s);
    else prey.set(s.sector, [s]);
  }
  // Copy: a kill removes ships from the list being walked.
  for (const ship of [...w.ships]) {
    if (!isWarship(ship.kind) || ship.hp <= 0) continue;
    if (ship.owner === 'pirate') {
      if (prowl(w, ship, m.get(ship.sector) ?? [], prey.get(ship.sector), signals)) fight(w, ship, m, prey, signals);
      continue;
    }
    if (ship.phase === 'repair') {
      mend(w, ship);
      continue;
    }
    const leaves = ship.owner === 'player' ? STANCES[wingOf(w, ship).stance].leaves : 0.22;
    if (ship.hp < hullOf(ship) * leaves && !ship.jump && ship.owner !== 'swarm') {
      ship.phase = 'repair';
      flyTo(w, ship, dockFor(w, ship), openChart(w));
      continue;
    }
    if (ship.owner === 'player' && !ship.path.length && !ship.jump) send(w, ship, wingOf(w, ship).post);
    if (fight(w, ship, m, prey, signals)) continue;
    if (ship.owner === 'player' && raid(w, ship, prey.get(ship.sector), signals)) continue;
    advance(w, ship);
  }
  guns(w, m, signals);
  tend(w, m);
  borders(w, m, signals);
  if (w.battles.length) closeBattles(w, m, signals);
}

export const temperOf = (p: PowerId) => TEMPER[p];
export { warsOf };
