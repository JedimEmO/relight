import { berthsOf, workersOf } from './crew';
import { CIVIL, COMMON, FACTIONS, FITS, PILOT_NAMES, POWERS, SHIP_NAMES, SHIP_STATS, TUNING, WARES, WARSHIP_COST, WARSHIP_NAMES, WARSHIP_SECONDS, isWarship } from './data';
import { bidPrice, hostileTo, isPower, overrun, shiftStanding, trustedBy } from './economy';
import { report } from './events';
import { mayBuild, vacancies, wingById } from './fleets';
import { random } from './rng';
import { STARS, TAUGHT_SHIP, has, lore, spared } from './stars';
import type { CivilKind, FactionId, FitId, Order, Pilot, PilotOrder, Signal, Station, StationModule, Stock, Task, WareId, WarshipKind, World } from './types';
import { makeShip } from './world';

/**
 * Every ship is built somewhere, out of goods somebody carried there.
 * Drydocks build warships, shipyards build the rest, and both work through one queue at their station.
 * Powers' own warships are the exception: they come straight out of a naval yard's recipe.
 */

const entries = (s: Partial<Stock>) => Object.entries(s) as [WareId, number][];
const isCivil = (o: Order): o is Order & { kind: CivilKind } => !isWarship(o.kind);

export function goodsFor(kind: CivilKind | WarshipKind, fit?: FitId): Partial<Stock> {
  const goods = { ...(isWarship(kind) ? WARSHIP_COST[kind as WarshipKind].goods : CIVIL[kind as CivilKind].goods) };
  // A big hull takes two of whatever a small one takes one of.
  const size = kind === 'hauler' || kind === 'tanker' ? 2 : kind === 'bulker' ? 3 : 1;
  if (fit) for (const [k, n] of entries(FITS[fit].goods)) goods[k] = (goods[k] ?? 0) + n * size;
  return goods;
}

/** The first order this module is for. */
export const nextFor = (s: Station, m: StationModule): Order | undefined => s.queue.find((o) => isCivil(o) === (m.id === 'civilyard'));
export const secondsFor = (o: Order) => (isCivil(o) ? CIVIL[o.kind].seconds : WARSHIP_SECONDS[o.kind as WarshipKind]);

export const hasYard = (s: Station) => s.modules.some((m) => m.id === 'civilyard');
const working = (w: World, s: Station) => hasYard(s) && !overrun(w, s);
/** Orders of one side that are not ships yet. */
export const pending = (w: World, who: FactionId): Order[] => w.stations.flatMap((s) => [...s.queue, ...s.modules.flatMap((m) => (m.building ? [m.building] : []))]).filter((o) => o.for === who);

/* ---------- prices ---------- */

const priceOf = (goods: Partial<Stock>, at: (k: WareId, n: number) => number) => entries(goods).reduce((n, [k, q]) => n + q * at(k, q), 0);
/** What the goods for an order cost this yard today, against list price. War makes ships dear. */
const pinch = (s: Station, goods: Partial<Stock>) => Math.min(1.7, Math.max(0.85, priceOf(goods, (k, n) => bidPrice(s, k, n)) / priceOf(goods, (k) => WARES[k].base)));
/** What anyone else pays the player for a ship. */
export const salePrice = (w: World, kind: CivilKind, s?: Station) =>
  Math.round(((priceOf(CIVIL[kind].goods, (k) => WARES[k].base) * 1.45 + CIVIL[kind].fee) * (s?.modules.some((m) => m.spec === 'showroom') ? 1.25 : 1) * (s?.owner === 'player' ? 1 + lore(w, 'shipsale') : 1)) / 50) * 50;

/** What the player pays to have a ship built there. At home that is wages only: the goods have to be brought. */
export function orderPrice(w: World, s: Station, kind: CivilKind, ahead = 0): number {
  const owned = ahead + w.ships.filter((x) => x.owner === 'player' && !isWarship(x.kind)).length + pending(w, 'player').filter(isCivil).length;
  const more = Math.max(1, owned) ** TUNING.growth;
  if (s.owner === 'player') return Math.round((CIVIL[kind].fee * more * Math.max(0, 1 - lore(w, 'fee'))) / 50) * 50;
  return Math.round((CIVIL[kind].price * more * pinch(s, CIVIL[kind].goods) * (w.origin === 'steward' ? 1.25 : 1) * spared(w, 'shipprice')) / 50) * 50;
}

/** What still has to arrive before the slip can start on everything in the queue. */
export function missing(s: Station): Partial<Stock> {
  const need: Partial<Stock> = {};
  for (const o of s.queue) for (const [k, n] of entries(goodsFor(o.kind, o.fit))) need[k] = (need[k] ?? 0) + n;
  return Object.fromEntries(entries(need).map(([k, n]) => [k, Math.ceil(n - s.stock[k])] as const).filter(([, n]) => n > 0));
}
/** How long a yard would keep somebody waiting, roughly, in seconds. */
const wait = (s: Station) => s.queue.length * 60 + entries(missing(s)).reduce((n, [, q]) => n + q * 12, 0) + (s.modules.some((m) => m.building) ? 30 : 0);

/* ---------- the player's orders ---------- */

/** Yards the player can order from, quickest first. */
export const yardsFor = (w: World): Station[] =>
  w.stations.filter((s) => working(w, s) && w.sectors[s.sector]!.discovered && (s.owner === 'player' || (!has(w, 'homebuilt') && ( s.owner === 'free' || (isPower(s.owner) && trustedBy(w, s.owner) && !hostileTo(w, s.owner))))))
    .sort((a, b) => wait(a) - wait(b));
export const MOST_ORDERS = 6;

export function mayOrder(w: World, s: Station, kind: CivilKind, fit?: FitId): string | null {
  if (!working(w, s)) return 'This yard is not working.';
  if (s.owner !== 'player' && has(w, 'homebuilt')) return 'You only fly what you built yourself.';
  if (s.owner !== 'player' && (fit || !COMMON.includes(kind))) return 'Only a shipyard of your own builds these.';
  const star = TAUGHT_SHIP[kind];
  if (star && !has(w, star)) return `Learn ${STARS[star]!.name.toLowerCase()} first.`;
  if (fit && !has(w, fit)) return `Learn ${STARS[fit]!.name.toLowerCase()} first.`;
  return s.queue.filter((o) => o.for === 'player').length >= MOST_ORDERS ? 'The yard has enough of your orders for now.' : null;
}

/** What the next pilot asks for. Every one after that asks a little more. */
export function pilotCost(w: World, ahead = 0): number {
  const n = w.ships.filter((s) => s.owner === 'player' && s.pilot).length + pending(w, 'player').filter((o) => isCivil(o) && o.task).length + 1 + ahead;
  return Math.round((TUNING.pilotCost * (w.origin === 'captain' ? 0.5 : 1) * spared(w, 'pilotfee') * n ** TUNING.growth) / 50) * 50;
}
export function newPilot(w: World, order: PilotOrder = 'free'): Pilot {
  const used = new Set(w.ships.map((s) => s.pilot?.name));
  const level = Math.min(TUNING.pilotLevels.length, 1 + lore(w, 'veteran'));
  return { name: PILOT_NAMES.find((n) => !used.has(n)) ?? `Pilot ${w.nextId++}`, level, xp: TUNING.pilotLevels[level - 1]!, order };
}

export interface Quote { yard: Station; price: number; pilot: number }
/** Who would build what, and for how much. A big order is spread over the yards that are done soonest. */
export function quote(w: World, kind: CivilKind, fit: FitId | undefined, n: number, task?: Task, yard?: number): Quote[] | string {
  const yards = yard === undefined ? yardsFor(w) : w.stations.filter((s) => s.id === yard);
  if (!yards.length) return 'No yard can build it right now.';
  const extra = new Map<number, number>();
  const out: Quote[] = [];
  let no: string | null = null;
  for (let i = 0; i < n; i++) {
    const open = yards.filter((s) => {
      const why = mayOrder(w, s, kind, fit) ?? (s.queue.filter((o) => o.for === 'player').length + (extra.get(s.id) ?? 0) >= MOST_ORDERS ? 'The yards have enough of your orders for now.' : null);
      no = why ?? no;
      return !why;
    });
    if (!open.length) return no ?? 'No yard can build it right now.';
    const s = open.reduce((a, b) => (wait(b) + (extra.get(b.id) ?? 0) * 100 < wait(a) + (extra.get(a.id) ?? 0) * 100 ? b : a));
    extra.set(s.id, (extra.get(s.id) ?? 0) + 1);
    out.push({ yard: s, price: orderPrice(w, s, kind, i), pilot: task ? pilotCost(w, i) : 0 });
  }
  return out;
}
export const totalOf = (q: Quote[]) => q.reduce((n, x) => n + x.price + x.pilot, 0);

/** Orders freighters or the like. With a task, each comes with a pilot who starts on it at once. */
export function orderShips(w: World, kind: CivilKind, n = 1, { fit, task, yard }: { fit?: FitId; task?: Task; yard?: number } = {}): string | null {
  const plan = quote(w, kind, fit, n, task, yard);
  if (typeof plan === 'string') return plan;
  const total = totalOf(plan);
  if (w.credits < total) return `Needs ${Math.ceil(total - w.credits).toLocaleString('en')} more credits.`;
  for (const { yard: s, price, pilot } of plan) {
    w.credits -= price + pilot;
    if (isPower(s.owner)) w.powers[s.owner].treasury += price;
    s.queue.push({ id: w.nextId++, kind, ...(fit ? { fit } : {}), for: 'player', paid: price + pilot, ...(task ? { task: { ...task } } : {}) });
  }
  return null;
}

/** Workers a station has or has coming. */
export const bound = (w: World, s: Station) => workersOf(w, s).length + pending(w, 'player').filter((o) => o.task?.post === s.id).length;

/** Drydocks of the player's, the least busy first. */
export const docksOf = (w: World): Station[] => w.stations.filter((s) => s.owner === 'player' && !overrun(w, s) && s.modules.some((m) => m.id === 'drydock')).sort((a, b) => busy(a) - busy(b));
const busy = (s: Station) => (s.queue.filter((o) => isWarship(o.kind)).length + 1) / s.modules.filter((m) => m.id === 'drydock').length;
const MOST_WARSHIPS = 6;
export const warshipPrice = (w: World, kind: WarshipKind) => Math.round((WARSHIP_COST[kind].credits * spared(w, 'navyprice')) / 50) * 50;
/** Orders warships for a wing, wherever they will be done soonest. */
export function orderWarships(w: World, kind: WarshipKind, n = 1, wing?: number, dock?: number): string | null {
  const no = mayBuild(w, kind);
  if (no) return no;
  const price = warshipPrice(w, kind) * n;
  const docks = dock === undefined ? docksOf(w) : docksOf(w).filter((s) => s.id === dock);
  if (!docks.length) return 'Needs a drydock.';
  const space = docks.reduce((k, s) => k + Math.max(0, MOST_WARSHIPS - s.queue.filter((o) => isWarship(o.kind)).length), 0);
  if (space < n) return 'The slips are full.';
  if (w.credits < price) return `Needs ${Math.ceil(price - w.credits).toLocaleString('en')} more credits.`;
  for (let i = 0; i < n; i++) {
    const s = docks.sort((a, b) => busy(a) - busy(b)).find((x) => x.queue.filter((o) => isWarship(o.kind)).length < MOST_WARSHIPS)!;
    w.credits -= warshipPrice(w, kind);
    s.queue.push({ id: w.nextId++, kind, for: 'player', paid: warshipPrice(w, kind), ...(wing === undefined ? {} : { task: { wing } }) });
  }
  return null;
}

/** Every few seconds: managers and commanders order whatever they are short of. They never spend the last of the money. */
export function stepStanding(w: World): void {
  for (const s of w.stations) {
    if (s.owner !== 'player' || !s.manager) continue;
    const { kind, n } = s.roster ?? w.house.workers;
    if (bound(w, s) >= Math.min(n, berthsOf(w, s))) continue;
    const plan = quote(w, kind, undefined, 1, { post: s.id });
    if (typeof plan !== 'string' && w.credits > totalOf(plan) * 1.5) orderShips(w, kind, 1, { task: { post: s.id } });
  }
  for (const wing of w.navy.wings) {
    if (!wing.refill) continue;
    const coming = pending(w, 'player').filter((o) => o.task?.wing === wing.id).map((o) => o.kind as WarshipKind);
    // A few at a time, so one wing does not hold every slip.
    if (coming.length >= 3) continue;
    const next = vacancies(w, wing, coming).sort((a, b) => WARSHIP_COST[a].credits - WARSHIP_COST[b].credits)[0];
    if (next && w.credits > warshipPrice(w, next) * 2) orderWarships(w, next, 1, wing.id);
  }
}

/** Takes back an order nobody has started on. */
export function cancelOrder(w: World, stationId: number, orderId: number): void {
  const s = w.stations.find((x) => x.id === stationId);
  const o = s?.queue.find((x) => x.id === orderId && x.for === 'player');
  if (!s || !o) return;
  s.queue.splice(s.queue.indexOf(o), 1);
  w.credits += o.paid;
  if (isPower(s.owner)) w.powers[s.owner].treasury -= o.paid;
}

/** The yard has changed hands. Whoever paid gets their money back. */
export function voidOrders(w: World, s: Station): void {
  for (const o of [...s.queue, ...s.modules.flatMap((m) => (m.building ? [m.building] : []))]) if (o.for === 'player') w.credits += o.paid;
  s.queue = [];
  for (const m of s.modules) if (m.building) {
    delete m.building;
    m.progress = 0;
  }
}

/* ---------- everybody else's ---------- */

/** What each side keeps flying, in the order it wants them. */
const WANTED: CivilKind[] = ['freighter', 'hauler', 'freighter', 'hauler', 'tanker', 'hauler', 'freighter', 'bulker'];
export const fleetOf = (n: number): CivilKind[] => Array.from({ length: n }, (_, i) => WANTED[i % WANTED.length]!);

/** Puts an order where it will be done soonest. Theirs comes first, then whoever sells. */
export function commission(w: World, who: FactionId, kind: CivilKind): Station | null {
  const yards = w.stations.filter((s) => working(w, s) && s.queue.length < 6 && (s.owner === who || s.owner === 'free' || (s.owner === 'player' && s.open && !(isPower(who) && hostileTo(w, who)))));
  // Their own yard, unless it would keep them waiting. A yard of the player's comes first for anyone who trusts it.
  const bias = (s: Station) => (s.owner === 'player' ? (!isPower(who) || trustedBy(w, who) ? -20 : 40) : s.owner === who ? 0 : 40);
  const s = yards.sort((a, b) => wait(a) + bias(a) - wait(b) - bias(b))[0];
  if (!s) return null;
  s.queue.push({ id: w.nextId++, kind, for: who, paid: s.owner === who ? 0 : salePrice(w, kind, s) });
  return s;
}

/** Freighters wear out, and get shot. Once a minute, somebody notices. */
export function stepYards(w: World, targets: Record<string, number>): void {
  for (const owner of [...POWERS, 'free'] as const) {
    const flying = w.ships.filter((s) => s.owner === owner && !isWarship(s.kind));
    const coming = pending(w, owner).filter(isCivil);
    const target = targets[owner]!;
    if (flying.length >= target && random(w) < 0.08) {
      const old = flying.filter((s) => s.phase === 'idle' && !s.cargo).sort((a, b) => a.id - b.id)[0];
      if (old) w.ships.splice(w.ships.indexOf(old), 1);
    }
    if (flying.length + coming.length >= target || random(w) > 0.6) continue;
    const have = [...flying, ...coming].map((s) => s.kind);
    const kind = fleetOf(target).find((k) => { const i = have.indexOf(k); if (i >= 0) have.splice(i, 1); return i < 0; }) ?? 'freighter';
    commission(w, owner, kind);
  }
}

/** A hull leaves the slip. */
export function launch(w: World, s: Station, o: Order, signals: Signal[]): void {
  const used = new Set(w.ships.map((k) => k.name));
  const names = isCivil(o) ? SHIP_NAMES : WARSHIP_NAMES;
  const name = o.for === 'player' ? (names.find((n) => !used.has(n)) ?? `Hull ${w.nextId}`) : '';
  const plated = !isCivil(o) && s.modules.some((m) => m.id === 'drydock' && m.spec === 'plated');
  const ship = makeShip(w, o.kind, o.for, s, name, o.fit ?? (plated ? 'shielded' : undefined));
  const what = SHIP_STATS[o.kind].name.toLowerCase();
  if (o.for === 'player') {
    if (o.task && isCivil(o)) {
      ship.pilot = newPilot(w, o.task.order ?? 'free');
      const boss = w.stations.find((k) => k.id === o.task!.post && k.owner === 'player' && k.manager);
      if (boss && workersOf(w, boss).length < berthsOf(w, boss)) ship.post = boss.id;
    } else if (o.task && wingById(w, o.task.wing)) ship.wing = o.task.wing;
    signals.push({ type: 'built', station: s.id });
    report(w, signals, 'build', `${ship.name} has left the ${isCivil(o) ? 'slip' : 'drydock'} at ${s.name}.`, s.sector);
    return;
  }
  if (o.for === s.owner) return;
  if (isPower(o.for)) w.powers[o.for].treasury -= o.paid;
  else if (o.for === 'rival') w.rival.credits -= o.paid;
  if (isPower(s.owner)) w.powers[s.owner].treasury += o.paid;
  if (s.owner !== 'player') return;
  w.credits += o.paid;
  w.stats.revenue += o.paid;
  w.till.ships += o.paid;
  w.stats.sold++;
  if (isPower(o.for)) shiftStanding(w, o.for, 0.4);
  signals.push({ type: 'income', x: s.x, y: s.y, amount: o.paid, ship: ship.id });
  report(w, signals, 'trade', `${s.name} built a ${what} for ${o.for === 'rival' ? 'Palehand' : o.for === 'free' ? 'a free trader' : `the ${FACTIONS[o.for].short}`}. They paid ${o.paid.toLocaleString('en')}.`, s.sector);
}
