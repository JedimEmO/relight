import { knows, reachOf } from './crew';
import { CIVIL, FITS, MARK_SPEED, MODULES, POWERS, SIDE, TUNING, WARES, WARE_IDS, WARSHIP_COST, WARSHIP_IDS, carries } from './data';
import { chartOf, legsFrom, legTime, sectorIds, travelTime, type Chart, type Place } from './nav';
import { embargoed } from './rulers';
import { dockTime, goodwill, groupOf, has, holdOf, jumpTime, lore, salesOf, speedOf, spared } from './tech';
import { goodsFor } from './yards';
import type { FactionId, Flows, PowerId, Relation, Ship, Station, StationModule, Stock, WareId, World } from './types';

export const emptyStock = (): Stock => ({
  ore: 0, ice: 0, silicon: 0, gas: 0, crystal: 0, alloy: 0, fuel: 0, food: 0, polymers: 0, circuits: 0, lenses: 0,
  medicine: 0, luxuries: 0, machinery: 0, engines: 0, emitters: 0, hulls: 0, arms: 0,
});
export const emptyFlows = (): Flows => ({ made: emptyStock(), short: emptyStock(), people: emptyStock(), industry: emptyStock(), war: emptyStock(), building: emptyStock() });

export const isPower = (f: FactionId | null): f is PowerId => POWERS.includes(f as PowerId);

/* ---------- who may deal with whom ---------- */

export const relationOf = (w: World, a: PowerId, b: PowerId): Relation =>
  w.relations.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))!;
export const atWar = (w: World, a: PowerId, b: PowerId) => a !== b && relationOf(w, a, b).war;
export const warsOf = (w: World, p: PowerId): PowerId[] => POWERS.filter((q) => atWar(w, p, q));

export const hostileTo = (w: World, p: FactionId | null) => p === 'swarm' || (isPower(p) && (w.powers[p].feud || (w.powers[p].standing <= TUNING.hostileAt && !has(w, 'neutral'))));
export const trustedBy = (w: World, p: FactionId | null) => !isPower(p) || w.powers[p].standing >= TUNING.trustedAt;

/** Whether two sides shoot on sight. */
export function hostile(w: World, a: FactionId, b: FactionId): boolean {
  if (a === b) return false;
  if (a === 'swarm' || b === 'swarm') return !((a === 'player' || b === 'player') && has(w, 'darkpact'));
  if (a === 'pirate' || b === 'pirate') {
    const other = a === 'pirate' ? b : a;
    return other === 'player' ? w.pirates.terms === 'none' : other !== 'rival';
  }
  if (a === 'free' || b === 'free' || a === 'rival' || b === 'rival') return false;
  if (a === 'player') return hostileTo(w, b);
  if (b === 'player') return hostileTo(w, a);
  return atWar(w, a, b);
}

/** Overrun stations stand dark until someone clears the system. */
export const overrun = (w: World, s: Station) => w.sectors[s.sector]!.owner === 'swarm';
/** Nothing gets past the player's ships. */
export const blockaded = (w: World, s: Station) => isPower(s.owner) && w.blockades.includes(s.sector);
/** Gates and the Crown are sites, not businesses. */
export const isSite = (s: Station) => s.slot < 0;

/** Whether a ship of `owner` may trade at the station. */
export function mayTrade(w: World, owner: FactionId, s: Station): boolean {
  if (s.owner === 'swarm' || s.owner === 'pirate' || overrun(w, s) || blockaded(w, s)) return false;
  if (s.owner === owner) return true;
  if (isSite(s)) return false;
  if (owner === 'player' && embargoed(w, s.owner)) return false;
  return !hostile(w, owner, s.owner) || (owner === 'player' && isPower(s.owner) && has(w, 'smuggling'));
}

/** Freighters keep out of space held by someone who would shoot them. */
export function chartFor(w: World, owner: FactionId): Chart {
  const avoid = sectorIds(w.galaxy).filter((id) => {
    const s = w.sectors[id]!;
    if (owner === 'player' && !s.discovered) return true;
    return s.owner !== null && s.owner !== owner && hostile(w, owner, s.owner) && !(owner === 'player' && isPower(s.owner) && has(w, 'smuggling'));
  });
  return chartOf(w.galaxy, w.lit, avoid);
}
export const openChart = (w: World): Chart => chartOf(w.galaxy, w.lit);

/* ---------- shelves ---------- */

const STORE_MINUTES = 7;
const entries = (s: Partial<Stock>) => Object.entries(s) as [WareId, number][];

/** What the manager adds to a module's yield. */
function craft(s: Station, m: StationModule): number {
  const { needs, output } = MODULES[m.id];
  if (needs) return knows(s, 'digger') ? 1.2 : 1;
  const [made] = entries(output);
  return made && knows(s, WARES[made[0]].tier === 3 ? 'maker' : 'refiner') ? 1.15 : 1;
}
/** Only what differs from the recipe is written down. */
function set(m: StationModule, key: 'rich' | 'speed' | 'thrift', n: number): void {
  if (n === 1) delete m[key];
  else m[key] = n;
}

/** Works out again what a station yields and has room for. Call it whenever its modules, its owner or what the owner knows changes. */
export function refresh(w: World, s: Station): void {
  const own = s.owner === 'player';
  for (const m of s.modules) {
    const { needs } = MODULES[m.id];
    const rich = (needs ? (w.galaxy.sectors[s.sector]!.fields[needs] ?? 0.5) * 1 : 1) * (own ? 1 + lore(w, `yield.${m.id}`, `yield.${groupOf(m.id)}`) : 1) * (m.id === 'farm' && w.quirks.includes('winter') ? 0.85 : 1)
      * (m.spec === 'deep' ? 1.35 : 1) * craft(s, m);
    set(m, 'rich', rich);
    set(m, 'speed', MARK_SPEED[m.mark ?? 0]! * (m.spec === 'quick' ? 1.35 : 1) * (knows(s, 'brisk') ? 1.12 : 1) * (own ? 1 + lore(w, `run.${m.id}`, `run.${groupOf(m.id)}`) : 1));
    set(m, 'thrift', (m.spec === 'thrifty' ? 0.7 : 1) * (knows(s, 'sparing') ? 0.88 : 1) * (own ? spared(w, 'save', `save.${m.id}`) : 1));
  }
  const markup = 1 + (knows(s, 'host') ? 0.08 : 0) + (own ? lore(w, 'host') : 0);
  if (markup > 1) s.markup = markup;
  else delete s.markup;
  flowCache.delete(s);
  refreshCapacity(s, own ? 1 + lore(w, 'store') : 1, own && has(w, 'cruisers') ? 1.2 : 1);
}

/** Storage follows from what a station handles, so a new module makes room for its goods. */
function refreshCapacity(s: Station, shelves: number, slips: number): void {
  const cap = emptyStock();
  let depot = 1;
  for (const m of s.modules) {
    const def = MODULES[m.id];
    if (m.id === 'depot') depot = 3 + (m.mark ?? 0) + (m.spec === 'vault' ? 3 : 0);
    if (m.id === 'drydock') for (const k of WARE_IDS) cap[k] = Math.max(cap[k], Math.max(...WARSHIP_IDS.map((x) => (WARSHIP_COST[x].goods[k] ?? 0) * (x === 'cruiser' ? slips : 3))));
    if (m.id === 'civilyard') {
      for (const [w, n] of entries(CIVIL.bulker.goods)) cap[w] += n * 2;
      for (const fit of Object.values(FITS)) for (const [w, n] of entries(fit.goods)) cap[w] += n * 6;
    }
    // Spares and comforts go in a cupboard, not in a warehouse.
    for (const [w, n] of entries(def.extra ?? {})) cap[w] += Math.max(w === 'machinery' ? 12 : 20, (n * 1200) / def.cycle);
    const speed = m.speed ?? 1;
    for (const flow of [def.input, def.output, ...(m.spec === 'sift' ? [SIDE[m.id]!] : [])]) {
      for (const [w, amount] of entries(flow)) {
        cap[w] += Math.max(WARES[w].tier === 3 ? 40 : w === 'circuits' ? 40 : 60, (amount * speed * 60 * STORE_MINUTES) / def.cycle);
      }
    }
  }
  for (const w of WARE_IDS) cap[w] = Math.round(cap[w] * depot * shelves * (knows(s, 'stores') ? 1.5 : 1));
  s.cap = cap;
}

/** Dropped by `refresh`. `uses` is what the station itself gets through, whatever it also makes. */
const flowCache = new WeakMap<Station, { flow: Stock; uses: Stock; buys: WareId[]; sells: WareId[] }>();
/** A yard that sells to anyone keeps goods for a hauler or two on the shelf. Units a minute, for how hard it asks. */
const STANDING: [WareId, number][] = [['hulls', 1.2], ['engines', 0.45], ['machinery', 0.4]];

function flowsOf(s: Station) {
  let c = flowCache.get(s);
  if (!c) {
    const flow = emptyStock();
    const uses = emptyStock();
    for (const m of s.modules) {
      const def = MODULES[m.id];
      if (!def.cycle) continue;
      const turns = ((m.speed ?? 1) * 60) / def.cycle;
      for (const [k, n] of entries(def.output)) flow[k] += n * (m.rich ?? 1) * turns;
      if (m.spec === 'sift') for (const [k, n] of entries(SIDE[m.id]!)) flow[k] += n * turns;
      for (const [k, n] of [...entries(def.input), ...entries(def.extra ?? {})]) uses[k] += n * (m.thrift ?? 1) * turns;
      if (m.id === 'civilyard' && s.owner !== 'player') for (const [k, n] of STANDING) uses[k] += n;
    }
    for (const k of WARE_IDS) {
      flow[k] -= uses[k];
      // As good as even counts as even.
      if (Math.abs(flow[k]) < 0.005) flow[k] = 0;
    }
    flowCache.set(s, (c = { flow, uses, buys: WARE_IDS.filter((w) => flow[w] < 0), sells: WARE_IDS.filter((w) => flow[w] > 0) }));
  }
  return c;
}
/** Units per minute the station makes (positive) or uses (negative) at full tilt. */
export const netFlow = (s: Station, w: WareId) => flowsOf(s).flow[w];
/** Goods the ordered warships still call for. */
export const queueNeed = (s: Station, w: WareId) => s.queue.reduce((n, o) => n + (goodsFor(o.kind, o.fit)[w] ?? 0), 0);

// A refinery with people living on it still sells fuel: what counts is the balance.
export const sells = (s: Station, w: WareId) => netFlow(s, w) > 0;
export const buys = (s: Station, w: WareId) => netFlow(s, w) < 0;

export function projectGap(s: Station, w: WareId): number {
  if (!s.project) return 0;
  return Math.max(0, (s.project.need[w] ?? 0) - (s.project.got[w] ?? 0));
}

/** Units the station would still accept, after what is already on its way. */
export function room(s: Station, w: WareId): number {
  const shelf = buys(s, w) ? Math.max(0, s.cap[w] - s.stock[w]) : s.queue.length ? Math.max(0, queueNeed(s, w) - s.stock[w]) : 0;
  return Math.max(0, Math.floor(shelf + projectGap(s, w) - s.incoming[w]));
}

/** What a station has to sell. It keeps a minute's worth back for its own modules. */
export const available = (s: Station, w: WareId) =>
  sells(s, w) ? Math.max(0, Math.floor(s.stock[w] - s.outgoing[w] - flowsOf(s).uses[w] - (s.queue.length ? queueNeed(s, w) : 0))) : 0;

const fill = (s: Station, w: WareId, delta: number) =>
  s.cap[w] > 0 ? Math.min(1, Math.max(0, (s.stock[w] + delta) / s.cap[w])) : 0;
export const fillOf = (s: Station, w: WareId) => fill(s, w, 0);

/** Average price per unit the station asks for `qty`. Full shelves are cheap. */
export function askPrice(s: Station, w: WareId, qty: number): number {
  return WARES[w].base * (1.15 - 0.6 * fill(s, w, -s.outgoing[w] - qty / 2)) * (s.markup ?? 1);
}

/** Average price per unit the station pays for `qty`. Empty shelves pay well. */
export function bidPrice(s: Station, w: WareId, qty: number): number {
  if (!buys(s, w)) return WARES[w].base * 1.15;
  return WARES[w].base * (1.75 - 1.0 * fill(s, w, s.incoming[w] + qty / 2));
}

/** What a side can spend on one delivery. Free traders settle among themselves. */
export const purse = (w: World, f: FactionId) =>
  f === 'player' ? w.credits * 0.5 : isPower(f) ? Math.max(0, w.powers[f].treasury) * 0.5 : f === 'rival' ? Math.max(0, w.rival.credits) * 0.5 : Infinity;

/* ---------- deals ---------- */

/** How many times over a pilot told to put contracts first counts one. */
const KEEN = 12;
/** And how many times over a manager counts what they were told to put first. */
const FIRST = 10;
const BY_VALUE = [...WARE_IDS].sort((a, b) => WARES[b].base / WARES[b].volume - WARES[a].base / WARES[a].volume);

export interface Deal {
  ware: WareId;
  qty: number;
  from: Station;
  to: Station;
  /** Credits that will actually change hands. */
  cost: number;
  income: number;
  profit: number;
  /** This load's share of a contract's bonus, paid once the order is full. */
  bonus: number;
  seconds: number;
  score: number;
}

export function maxHops(w: World, ship: Ship): number {
  return ship.pilot ? 1 + ship.pilot.level + lore(w, 'reach') : 9;
}

/** Everything worth doing for a ship, best first. */
export function findDeals(w: World, ship: Ship, limit: number): Deal[] {
  const { galaxy: g } = w;
  const mine = ship.owner === 'player';
  const power = isPower(ship.owner);
  const chart = chartFor(w, ship.owner);
  // A ship with a post does what its manager says, and one end of every trip is home.
  const home = mine && ship.post !== undefined ? w.stations.find((s) => s.id === ship.post) : undefined;
  const policy = home?.policy ?? 'even';
  const order = home ? 'free' : (ship.pilot?.order ?? 'free');
  const client = order.startsWith('sell:') ? order.slice(5) : null;
  const ours = order === 'supply' || order === 'build';
  /** Selling what we make always pays better than building, so whoever hauls for us has to care about the building. */
  const sites = (s: Station, k: WareId) => (ours && s.owner === ship.owner && (projectGap(s, k) > 0 || (order === 'build' && s.queue.length > 0)) ? (order === 'build' ? KEEN : 2) : 1);
  // Free traders live on the long roads: some goods are made in one corner and wanted in the opposite one.
  const range = home ? reachOf(home) + lore(w, 'reach') : mine ? maxHops(w, ship) : ship.owner === 'free' ? 5 : 3;
  const speed = speedOf(w, ship);
  const [docking, jump] = [dockTime(w, ship.owner), jumpTime(w, ship.owner)];
  const deals: Deal[] = [];
  /** The score to beat when only the best deal is wanted. */
  let best = -Infinity;
  // Every station is asked once what it deals in, not once for each ware.
  const sellers: Partial<Record<WareId, { s: Station; approach: number }[]>> = {};
  /** `space` is what fits, `least` the smallest load worth bringing, `top` the most one unit could be worth. */
  const takers: Partial<Record<WareId, { s: Station; space: number; least: number; top: number; bonus: number }[]>> = {};
  const holds = {} as Stock;
  for (const k of WARE_IDS) holds[k] = carries(ship.kind, k) ? Math.floor(holdOf(w, ship) / WARES[k].volume) : 0;
  const signed = mine || ship.owner === 'rival' ? w.contracts : [];
  for (const s of w.stations) {
    // Powers haul between their own stations. What they lack has to be brought to them.
    if (power ? s.owner !== ship.owner || overrun(w, s) || blockaded(w, s) : !mayTrade(w, ship.owner, s)) continue;
    const approach = travelTime(g, ship, s, speed, chart, jump) + docking;
    if (approach === Infinity) continue;
    const { buys, sells } = flowsOf(s);
    if (!ship.cargo) for (const k of sells) if (available(s, k) >= 1 && (!home || s === home || room(home, k) > 0)) (sellers[k] ??= []).push({ s, approach });
    // A building site or a drydock also wants things it does not use up itself.
    for (const k of s.project || s.queue.length ? WARE_IDS : buys) {
      const space = room(s, k);
      if (space <= 0) continue;
      const hold = holds[k];
      if (!hold) continue;
      if (home && !ship.cargo && s !== home && available(home, k) < 1) continue;
      // Pilots wait for a load worth flying. A captain picking by hand may take scraps.
      const urgent = mine && (projectGap(s, k) > 0 || s.queue.length > 0);
      const least = ship.cargo || urgent ? 1 : home ? Math.min(hold * 0.45, Math.max(1, s.cap[k] * 0.3)) : ship.pilot ? hold * 0.45 : mine ? Math.min(5, hold) : hold * 0.25;
      if (space < least) continue;
      const contract = signed.find((c) => c.ware === k && c.station === s.id);
      const bonus = mine ? salesOf(w, ship, k, s.owner) : 1;
      const top = power ? Infinity : (bidPrice(s, k, 0) * bonus + (ours ? WARES[k].base * 0.6 : home ? WARES[k].base * 0.3 : 0) + (contract ? contract.reward / contract.need : 0)) * (contract && order === 'contracts' ? KEEN : policy !== 'even' ? FIRST : sites(s, k));
      (takers[k] ??= []).push({ s, space, least, top, bonus });
    }
  }

  // Dear goods first: a good deal found early rules out most of the rest unseen.
  for (const ware of limit === 1 ? BY_VALUE : WARE_IDS) {
    if (ship.cargo && ship.cargo.ware !== ware) continue;
    const { volume, base } = WARES[ware];
    const hold = holds[ware];
    const buyers = takers[ware];
    if (!buyers) continue;
    const contracts = signed.filter((c) => c.ware === ware);
    // Best payers first, so that the first one who cannot beat what is already found ends the row.
    if (!power) buyers.sort((a, b) => b.top - a.top);
    const smallest = buyers.reduce((n, b) => Math.min(n, b.least), Infinity);
    const single = limit === 1 && !ship.cargo;
    // A loaded ship only needs somewhere to sell.
    const sources = ship.cargo ? [null] : (sellers[ware] ?? []);

    for (const src of sources) {
      const from = src?.s ?? null;
      const start: Place = from ?? ship;
      const approach = src ? src.approach : 0;
      const ownFrom = from !== null && from.owner === ship.owner;
      const stock = from ? available(from, ware) : 0;
      if (from && stock < smallest) continue;
      const load = Math.max(Math.min(hold, stock), mine ? hold / 2 : 0);
      const ask0 = from ? askPrice(from, ware, 0) : 0;
      /** The score no buyer paying `top` can pass, however near it is. */
      const most = (top: number) => (single && from ? (power ? Math.sqrt(base) * volume : Math.max(0, top - ask0)) * load : Infinity);
      const soonest = Math.max(0, best) * (approach + docking);
      if (most(buyers[0]!.top) <= soonest) continue;
      const legs = legsFrom(g, chart, start.sector);
      for (const { s: to, space, least, top, bonus } of buyers) {
        if (to === from) continue;
        const cap = most(top);
        if (cap <= Math.max(0, best) * (approach + docking)) break;
        const ownTo = to.owner === ship.owner;
        if (mine && order !== 'free' && order !== 'contracts' && !ship.cargo) {
          if (ours ? !(ownTo || ownFrom) : to.owner !== client) continue;
        }
        if (home && !ship.cargo && from !== home && to !== home) continue;
        if (from && stock < least) continue;
        const leg = legs.get(to.sector);
        if (!leg || (!ship.cargo && leg.route.length > range)) continue;
        const seconds = approach + legTime(leg, start, to, speed, jump) + docking;
        if (cap <= Math.max(0, best) * seconds) continue;

        let qty = Math.min(ship.cargo ? ship.cargo.qty : Math.min(hold, stock), space);
        // Goods to resell come on consignment. Goods to keep are paid up front.
        if (from && ownTo && mine && !ownFrom) qty = Math.min(qty, Math.floor(w.credits / askPrice(from, ware, qty)));
        else if (from && ownTo && power && !ownFrom) qty = Math.min(qty, Math.floor(purse(w, ship.owner) / askPrice(from, ware, qty)));
        // Whoever is buying has to be able to pay.
        if (!ownTo) qty = Math.min(qty, Math.floor(purse(w, to.owner) / bidPrice(to, ware, qty)));
        if (!(qty >= least)) continue;

        const ask = from ? askPrice(from, ware, qty) : 0;
        const bid = bidPrice(to, ware, qty) * (ownTo ? 1 : bonus);
        const cost = from ? (ownFrom ? 0 : ask * qty) : (ship.cargo!.cost * qty) / ship.cargo!.qty;
        const income = ownTo ? 0 : bid * qty;
        // A contract pays at the end, so every load counts towards its share. Too late is no use to anyone.
        const contract = ownTo ? undefined : contracts.find((c) => c.station === to.id && w.tick + seconds < c.expires);
        const share = contract ? (contract.reward * qty) / contract.need : 0;
        let score: number;
        if (mine) {
          // Moving our own goods is judged at market prices, not at zero.
          let worth = (bid - ask) * qty + share;
          if (contract && order === 'contracts') worth *= KEEN;
          if (home) {
            worth += base * qty * 0.3;
            if (policy === (to === home ? 'stock' : ownTo ? 'family' : 'sell')) worth *= FIRST;
          }
          else if (ours) worth = (worth + base * qty * 0.6) * (ownTo ? sites(to, ware) : 1);
          else if (ownTo) worth *= 0.8;
          // The last crate of an order is worth the trip, or a site waits for ever at 999 of 1,000.
          if (qty < hold / 2 && ((ownTo && least === 1 && !ship.cargo && qty >= space) || (contract && qty >= contract.need - contract.got))) worth *= hold / 2 / qty;
          // A captain choosing by hand sees what lands in the bank, best first.
          score = (ship.pilot || ownTo ? worth : income - cost + share) / seconds;
        } else if (power) {
          const need = 1 - fill(to, ware, to.incoming[ware]);
          const spare = from ? fill(from, ware, -from.outgoing[ware]) : 1;
          score = (need * (0.4 + spare * 0.6) * Math.sqrt(base) * qty * volume) / seconds;
          if (!ownTo) score *= 0.3;
          if (!ownFrom) score *= 0.6;
        } else {
          // The rival chases bonuses too, a little less keenly than a good pilot would.
          score = ((bid - ask) * qty + share * 0.25) / seconds;
        }
        if (score <= 0 && !ship.cargo) continue;
        if (limit === 1) {
          if (score <= best) continue;
          best = score;
          deals.length = 0;
        }
        deals.push({ ware, qty, from: from ?? to, to, cost, income, profit: income - cost, bonus: share, seconds, score });
      }
    }
  }
  deals.sort((a, b) => b.score - a.score);
  return deals.slice(0, limit);
}

export function shiftStanding(w: World, p: PowerId, by: number): void {
  w.powers[p].standing = Math.max(-100, Math.min(100, w.powers[p].standing + by));
}

/** Books a delivery's effect on how the powers see the player. */
export function creditDelivery(w: World, to: Station, ware: WareId, value: number): void {
  if (!isPower(to.owner)) return;
  // Goodwill gets harder to win the more of it there is.
  const gain = (value / 2600) * goodwill(w) * Math.min(1, 1.1 - w.powers[to.owner].standing / 100);
  if (ware === 'arms' || ware === 'hulls' || ware === 'emitters') {
    shiftStanding(w, to.owner, gain * 1.4);
    // Everyone they are fighting reads the manifest too.
    for (const foe of warsOf(w, to.owner)) shiftStanding(w, foe, (-value / 1800) * 1.1);
  } else {
    shiftStanding(w, to.owner, gain);
  }
}

