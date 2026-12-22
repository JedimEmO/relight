import { spend, tallyOf } from './books';
import { bossOf, knows, learn } from './crew';
import { CIVIL, FACTIONS, SHIP_STATS, TUNING, WARES, hullOf, isWarship, WARE_IDS } from './data';
import {
  askPrice, bidPrice, chartFor, creditDelivery, emptyStock, findDeals, isPower, mayTrade, openChart, projectGap, purse, refresh, room, type Deal,
} from './economy';
import { report } from './events';
import { defOf, gateAt, hops, nameOf, neighbours, pathTo, sectorIds, type Chart, type Place } from './nav';
import { pick, random } from './rng';
import { oblige } from './rulers';
import { dockTime, has, jumpTime, lore, salesOf, speedOf } from './tech';
import type { CivilKind, FactionId, SectorId, Ship, Signal, Station, WareId, World } from './types';

export const stationById = (w: World, id: number) => w.stations.find((s) => s.id === id);

/** A berth outside the modules, different for each ship so they do not stack. */
function berth(s: Station, ship: Ship): Place {
  const a = ship.id * 2.399;
  const out = s.modules.length > 4 ? 21 : 16;
  return { sector: s.sector, x: s.x + Math.cos(a) * out, y: s.y + Math.sin(a) * out };
}

export function flyTo(w: World, ship: Ship, to: Place, chart: Chart = chartFor(w, ship.owner)): void {
  const from = ship.jump ? { sector: ship.jump.to, ...gateAt(w.galaxy, ship.jump.to, ship.jump.from) } : ship;
  ship.path = pathTo(w.galaxy, from, to, chart);
}

/** Moves along the path for a second. True once the path is used up. */
export function advance(w: World, ship: Ship): boolean {
  if (ship.jump) {
    if (--ship.timer > 0) return false;
    const { from, to } = ship.jump;
    ship.sector = to;
    ({ x: ship.x, y: ship.y } = gateAt(w.galaxy, to, from));
    ship.jump = null;
    return false;
  }
  let left = speedOf(w, ship);
  while (left > 0) {
    const node = ship.path[0];
    if (!node) return true;
    if (node.kind === 'jump') {
      ship.path.shift();
      ship.jump = { from: ship.sector, to: node.to };
      ship.timer = jumpTime(w, ship.owner);
      return false;
    }
    const dx = node.x - ship.x;
    const dy = node.y - ship.y;
    const d = Math.hypot(dx, dy);
    if (d <= left) {
      ship.x = node.x;
      ship.y = node.y;
      left -= d;
      ship.path.shift();
    } else {
      ship.x += (dx / d) * left;
      ship.y += (dy / d) * left;
      left = 0;
    }
  }
  return ship.path.length === 0;
}

export function startDeal(w: World, ship: Ship, deal: Deal): void {
  const { ware, qty, from, to } = deal;
  ship.job = { ware, qty, from: from.id, to: to.id };
  to.incoming[ware] += qty;
  if (ship.cargo) {
    ship.phase = 'toDest';
    flyTo(w, ship, berth(to, ship));
  } else {
    from.outgoing[ware] += qty;
    ship.phase = 'toSource';
    flyTo(w, ship, berth(from, ship));
  }
}

/** Drops the current job and everything promised for it. Cargo stays aboard. */
export function dropJob(w: World, ship: Ship): void {
  const job = ship.job;
  if (job) {
    const to = stationById(w, job.to);
    if (to) to.incoming[job.ware] = Math.max(0, to.incoming[job.ware] - job.qty);
    if (!ship.cargo) {
      const from = stationById(w, job.from);
      if (from) from.outgoing[job.ware] = Math.max(0, from.outgoing[job.ware] - job.qty);
    }
  }
  ship.job = null;
  ship.path = [];
  ship.phase = 'idle';
  ship.timer = 0;
}

/** Moves money for goods bought or sold by anyone but the player. */
function settle(w: World, f: FactionId, amount: number): void {
  if (isPower(f)) w.powers[f].treasury += amount;
  else if (f === 'rival') w.rival.credits += amount;
}

/** The player's money for goods, booked by what the goods were. */
function earned(w: World, ware: WareId, n: number): void {
  w.till.sales += n;
  w.till.by[ware] += n;
}
function paid(w: World, ware: WareId, n: number): void {
  w.till.goods += n;
  w.till.by[ware] -= n;
}

function load(w: World, ship: Ship): void {
  const job = ship.job!;
  const from = stationById(w, job.from);
  const to = stationById(w, job.to);
  if (!from || !to || !mayTrade(w, ship.owner, from) || !mayTrade(w, ship.owner, to)) return dropJob(w, ship);
  from.outgoing[job.ware] = Math.max(0, from.outgoing[job.ware] - job.qty);
  let qty = Math.min(job.qty, Math.floor(from.stock[job.ware]));
  const price = askPrice(from, job.ware, qty);
  const bought = ship.owner === 'player' && from.owner !== 'player';
  // Goods for the player's own station are paid now; goods to resell when they sell.
  const upFront = bought && to.owner === 'player';
  if (upFront) qty = Math.min(qty, Math.floor(w.credits / price));
  to.incoming[job.ware] = Math.max(0, to.incoming[job.ware] - job.qty);
  if (qty < 1) {
    ship.job = null;
    ship.phase = 'idle';
    return;
  }
  to.incoming[job.ware] += qty;
  job.qty = qty;
  from.stock[job.ware] -= qty;
  if (upFront) {
    w.credits -= price * qty;
    w.stats.goodsCost += price * qty;
    paid(w, job.ware, price * qty);
  } else if (from.owner === 'player' && ship.owner !== 'player') {
    w.credits += price * qty;
    w.stats.revenue += price * qty;
    earned(w, job.ware, price * qty);
  }
  if (from.owner !== ship.owner) {
    settle(w, from.owner, price * qty);
    settle(w, ship.owner, -price * qty);
  }
  if (from.sector !== to.sector) tallyOf(w, from.sector).left[job.ware] += qty;
  ship.cargo = { ware: job.ware, qty, cost: bought && !upFront ? price * qty : 0 };
  ship.phase = 'toDest';
  flyTo(w, ship, berth(to, ship));
}

function unload(w: World, ship: Ship, signals: Signal[]): void {
  const job = ship.job!;
  const to = stationById(w, job.to);
  const cargo = ship.cargo!;
  if (!to || !mayTrade(w, ship.owner, to)) return dropJob(w, ship);
  to.incoming[job.ware] = Math.max(0, to.incoming[job.ware] - job.qty);
  let qty = Math.min(cargo.qty, room(to, job.ware));
  const own = to.owner === ship.owner;
  const price = bidPrice(to, job.ware, qty) * (ship.owner === 'player' && !own ? salesOf(w, ship, job.ware, to.owner) : 1);
  const buys = to.owner === 'player' && !own;
  if (!own) qty = Math.min(qty, Math.floor((purse(w, to.owner) * 2) / price));
  if (qty > 0) {
    const toProject = Math.min(qty, projectGap(to, job.ware));
    if (toProject > 0) {
      to.project!.got[job.ware] = (to.project!.got[job.ware] ?? 0) + toProject;
      spend(w, to.sector, 'building', job.ware, toProject);
    }
    // A load with nowhere better to go is sold on from where it is, and still came from elsewhere.
    if (job.from === job.to || stationById(w, job.from)?.sector !== to.sector) tallyOf(w, to.sector).came[job.ware] += qty;
    to.stock[job.ware] += qty - toProject;
    cargo.qty -= qty;
    if (buys) {
      w.credits -= price * qty;
      w.stats.goodsCost += price * qty;
      paid(w, job.ware, price * qty);
    }
    if (!own) {
      settle(w, to.owner, -price * qty);
      settle(w, ship.owner, price * qty);
    }
    if (!own) commission(w, to, price * qty);
    if (ship.owner === 'rival' && !own) outbid(w, to, job.ware, qty, signals);
    if (ship.owner === 'player') {
      const income = to.owner === 'player' ? 0 : price * qty;
      const owed = Math.min((cargo.cost * qty) / (cargo.qty + qty), w.credits + income);
      cargo.cost -= owed;
      w.credits += income - owed;
      w.stats.revenue += income;
      w.stats.goodsCost += owed;
      earned(w, job.ware, income);
      paid(w, job.ware, owed);
      w.stats.trips++;
      if (income) firstSale(w, to, job.ware);
      w.stats.delivered[job.ware] += qty;
      ship.earned += income - owed;
      ship.trips++;
      if (income) creditDelivery(w, to, job.ware, income);
      oblige(w, to.owner, job.ware, qty);
      fulfil(w, to, job.ware, qty, signals);
      signals.push({ type: 'income', x: to.x, y: to.y, amount: income - owed, ship: ship.id });
      const boss = bossOf(w, ship);
      if (boss) learn(w, boss, job.ware, qty);
      train(w, ship, signals);
    }
  }
  // Faction crews write off what will not fit; the player's stays aboard to resell.
  if (cargo.qty < 1 || ship.owner !== 'player') ship.cargo = null;
  ship.job = null;
  ship.phase = 'idle';
  ship.timer = 0;
}

/** A trading floor of the player's takes its cut of what changes hands around it. */
function commission(w: World, at: Station, value: number): void {
  if (at.owner === 'player') return;
  const floor = w.stations.find((s) => s.sector === at.sector && s.owner === 'player' && s.modules.some((m) => m.id === 'exchange' && m.running));
  if (!floor) return;
  const cut = value * TUNING.floorCut * (1 + lore(w, 'floor'));
  w.credits += cut;
  w.stats.revenue += cut;
  w.till.taxes += cut;
}

export function train(w: World, ship: Ship, signals: Signal[], n = 1): void {
  const pilot = ship.pilot;
  if (!pilot) return;
  pilot.xp += n * (1 + lore(w, 'school')) * (ship.post !== undefined && knows(bossOf(w, ship), 'mentor') ? 2 : 1);
  const next = TUNING.pilotLevels[pilot.level];
  if (next !== undefined && pilot.xp >= next) {
    pilot.level++;
    report(w, signals, 'pilot', `${pilot.name} now flies up to ${1 + pilot.level} jumps for a deal.`);
  }
}

/** A lost hull. Factions build another; the player's freighters are towed home for a fee. */
export function wreck(w: World, ship: Ship, signals: Signal[]): void {
  signals.push({ type: 'explosion', x: ship.x, y: ship.y, owner: ship.owner, big: SHIP_STATS[ship.kind].hp > 200 });
  dropJob(w, ship);
  const owed = ship.cargo?.cost ?? 0;
  ship.cargo = null;
  if (ship.owner !== 'player' || isWarship(ship.kind)) {
    w.ships.splice(w.ships.indexOf(ship), 1);
    if (ship.owner === 'player') {
      w.stats.shipsLost++;
      report(w, signals, 'danger', `${ship.name} was lost with all hands in ${nameOf(w, ship.sector)}.`, ship.sector);
    }
    return;
  }
  const port = w.stations.find((s) => s.sector === 'lantern' && s.owner === 'free')!;
  const where = nameOf(w, ship.sector);
  const fee = has(w, 'insurance') ? 0 : Math.min(w.credits, CIVIL[ship.kind as CivilKind].price * TUNING.salvageFee + owed);
  w.credits -= fee;
  ship.sector = port.sector;
  ({ x: ship.x, y: ship.y } = berth(port, ship));
  ship.jump = null;
  ship.phase = 'repair';
  // Afloat again at once: a hull at zero counts as gone and would never leave the dock.
  ship.hp = hullOf(ship);
  ship.timer = TUNING.repairSeconds;
  report(w, signals, 'danger', `${ship.name} was shot up in ${where}. ${fee ? `Towing and the lost cargo cost ${Math.round(fee)} cr.` : 'The insurance pays.'}`, port.sector);
}

/** The first time one of the player's ships sells a good somewhere, somebody writes down how it went. */
export const FIRST_SALE = 1;
function firstSale(w: World, s: Station, ware: WareId): void {
  const [seen, bit] = [w.sold[s.id] ?? 0, 1 << WARE_IDS.indexOf(ware)];
  if (seen & bit) return;
  w.sold[s.id] = seen | bit;
  w.insight += FIRST_SALE;
}

export function discover(w: World, ship: Ship, signals: Signal[]): void {
  const sector = w.sectors[ship.sector]!;
  if (sector.discovered) return;
  sector.discovered = true;
  const def = w.galaxy.sectors[sector.id]!;
  const insight = Math.round((def.region === 'dark' || def.region === 'heart' ? 6 : 3) * (w.origin === 'keeper' ? 2 : 1) * (w.quirks.includes('ruins') ? 1.5 : 1) * (1 + lore(w, 'chart')));
  w.insight += insight;
  signals.push({ type: 'discover', sector: sector.id });
  const owner = sector.owner === null ? 'Nobody holds it.' : sector.owner === 'free' ? 'Held by free traders.' : `Held by the ${FACTIONS[sector.owner].short}.`;
  report(w, signals, 'explore', `${ship.name} charted ${def.name}. ${owner} ${insight} insight gained.`, sector.id);
  if (!has(w, 'farsight')) return;
  const beside = neighbours(w.galaxy, sector.id, w.lit).find((id) => !w.sectors[id]!.discovered);
  if (!beside) return;
  w.sectors[beside]!.discovered = true;
  w.insight += insight;
  signals.push({ type: 'discover', sector: beside });
  report(w, signals, 'explore', `From there you can see as far as ${nameOf(w, beside)}.`, beside);
}

/** Counts a delivery towards the contract it answers, if there is one. */
function fulfil(w: World, to: Station, ware: string, qty: number, signals: Signal[]): void {
  const c = w.contracts.find((k) => k.station === to.id && k.ware === ware);
  if (!c) return;
  c.got += qty;
  if (c.got < c.need) return;
  w.contracts.splice(w.contracts.indexOf(c), 1);
  w.credits += c.reward;
  w.stats.revenue += c.reward;
  w.till.bonuses += c.reward;
  w.insight += c.insight;
  w.stats.contracts++;
  if (isPower(to.owner)) w.powers[to.owner].standing = Math.min(100, w.powers[to.owner].standing + 4);
  signals.push({ type: 'contract', id: c.id });
  report(w, signals, 'trade', `${to.name} has its ${WARES[c.ware].name.toLowerCase()}. They paid a bonus of ${c.reward.toLocaleString('en')} cr and ${c.insight} insight.`, to.sector);
}

/** The same contract, filled by the other company. */
function outbid(w: World, to: Station, ware: string, qty: number, signals: Signal[]): void {
  const c = w.contracts.find((k) => k.station === to.id && k.ware === ware);
  if (!c) return;
  c.theirs += qty;
  if (c.theirs < c.need) return;
  w.contracts.splice(w.contracts.indexOf(c), 1);
  w.rival.credits += c.reward;
  report(w, signals, 'rival', `Palehand & Daughters filled the ${WARES[c.ware].name.toLowerCase()} order at ${to.name}${c.got ? ' before you did' : ''}.`, to.sector);
}

const mayStay = (w: World, ship: Ship) => !chartFor(w, ship.owner).avoid.has(ship.sector);

function retreat(w: World, ship: Ship): void {
  const port = w.stations.find((s) => s.owner === ship.owner && mayTrade(w, ship.owner, s)) ?? w.stations.find((s) => s.sector === 'lantern')!;
  ship.phase = 'scouting';
  flyTo(w, ship, berth(port, ship), openChart(w));
}

/** A pilot with nothing to trade goes to see what is next door, so a small map never leaves one stuck. */
function wander(w: World, ship: Ship): void {
  if (ship.cargo || ship.post !== undefined || ['supply', 'build'].includes(ship.pilot!.order) || random(w) > 0.3) return;
  const chart = openChart(w);
  let best: { id: SectorId; far: number } | null = null;
  for (const id of sectorIds(w.galaxy)) {
    const { region } = defOf(w, id);
    if (w.sectors[id]!.discovered || region === 'dark' || region === 'heart') continue;
    const far = hops(w.galaxy, ship.sector, id, chart)?.length ?? 99;
    if (far <= 1 + ship.pilot!.level && (!best || far < best.far)) best = { id, far };
  }
  if (!best) return;
  ship.phase = 'scouting';
  const { at } = defOf(w, best.id);
  flyTo(w, ship, { sector: best.id, x: at.x, y: at.y + 20 }, chart);
}

export function stepTrader(w: World, ship: Ship, signals: Signal[]): void {
  switch (ship.phase) {
    case 'idle': {
      if (ship.owner === 'player' && !ship.pilot) return;
      // Stagger the search: it is the most expensive thing a ship does.
      if (--ship.timer > 0) return;
      // The rival's captains are good, not perfect: they take one of the better deals.
      const deals = findDeals(w, ship, ship.owner === 'rival' ? 6 : 1);
      const deal = deals.length > 1 ? pick(w, deals) : deals[0];
      if (deal) {
        ship.misses = 0;
        startDeal(w, ship, deal);
      } else {
        ship.misses = Math.min(6, (ship.misses ?? 0) + 1);
        ship.timer = 4 + ship.misses * 5 + (ship.id % 5);
        // Caught behind a front that moved: head for the nearest friendly port.
        const here = w.sectors[ship.sector]!.owner;
        if (ship.cargo && ship.owner !== 'player') ship.cargo = null;
        if (here && here !== ship.owner && !mayStay(w, ship)) retreat(w, ship);
        else if (ship.owner === 'player') wander(w, ship);
      }
      return;
    }
    case 'toSource':
    case 'toDest':
      if (advance(w, ship)) {
        // The way there can close while the ship is loading. Then it has arrived nowhere.
        const goal = ship.job && stationById(w, ship.phase === 'toSource' ? ship.job.from : ship.job.to);
        if (goal?.sector !== ship.sector) {
          dropJob(w, ship);
          break;
        }
        ship.timer = dockTime(w, ship.owner);
        ship.phase = ship.phase === 'toSource' ? 'loading' : 'unloading';
      }
      break;
    case 'loading':
      if (--ship.timer <= 0) load(w, ship);
      break;
    case 'unloading':
      if (--ship.timer <= 0) unload(w, ship, signals);
      break;
    case 'scouting':
      if (advance(w, ship)) ship.phase = 'idle';
      break;
    case 'repair':
      if (--ship.timer <= 0) {
        ship.phase = 'idle';
        ship.hp = hullOf(ship);
      }
      break;
    case 'fleet':
      break;
  }
  if (ship.owner === 'player' && !ship.jump) discover(w, ship, signals);
}

/** Rebuilds every promise from the jobs in flight. Used when loading a save. */
export function rebuildReservations(w: World): void {
  for (const s of w.stations) {
    s.outgoing = emptyStock();
    s.incoming = emptyStock();
    refresh(w, s);
  }
  for (const ship of w.ships) {
    if (!ship.job) continue;
    const { ware, qty, from, to } = ship.job;
    const dest = stationById(w, to);
    if (dest) dest.incoming[ware] += qty;
    if (!ship.cargo) {
      const source = stationById(w, from);
      if (source) source.outgoing[ware] += qty;
    }
  }
}

export const holdUsed = (ship: Ship) => (ship.cargo ? ship.cargo.qty * WARES[ship.cargo.ware].volume : 0);

/** Takes up to `qty` from a shelf and books what it went to. */
export function draw(w: World, s: Station, ware: WareId, qty: number): number {
  const got = Math.min(qty, s.stock[ware]);
  s.stock[ware] -= got;
  spend(w, s.sector, 'war', ware, got);
  return got;
}
