import { CIVIL, COMMON, FACTIONS, FITS, POWERS, SHIP_NAMES, SHIP_STATS, TUNING, WARES, WARSHIP_COST, WARSHIP_NAMES, isWarship } from './data';
import { bidPrice, hostileTo, isPower, overrun, shiftStanding, trustedBy } from './economy';
import { report } from './events';
import { random } from './rng';
import type { CivilKind, FactionId, FitId, Order, Signal, Station, StationModule, Stock, WareId, WarshipKind, World } from './types';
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
export const secondsFor = (o: Order) => (isCivil(o) ? CIVIL[o.kind].seconds : 90);

export const hasYard = (s: Station) => s.modules.some((m) => m.id === 'civilyard');
const working = (w: World, s: Station) => hasYard(s) && !overrun(w, s);
/** Orders of one side that are not ships yet. */
export const pending = (w: World, who: FactionId): Order[] => w.stations.flatMap((s) => [...s.queue, ...s.modules.flatMap((m) => (m.building ? [m.building] : []))]).filter((o) => o.for === who);

/* ---------- prices ---------- */

const priceOf = (goods: Partial<Stock>, at: (k: WareId, n: number) => number) => entries(goods).reduce((n, [k, q]) => n + q * at(k, q), 0);
/** What the goods for an order cost this yard today, against list price. War makes ships dear. */
const pinch = (s: Station, goods: Partial<Stock>) => Math.min(1.7, Math.max(0.85, priceOf(goods, (k, n) => bidPrice(s, k, n)) / priceOf(goods, (k) => WARES[k].base)));
/** What anyone else pays the player for a ship. */
export const salePrice = (kind: CivilKind, s?: Station) =>
  Math.round(((priceOf(CIVIL[kind].goods, (k) => WARES[k].base) * 1.45 + CIVIL[kind].fee) * (s?.modules.some((m) => m.spec === 'showroom') ? 1.25 : 1)) / 50) * 50;

/** What the player pays to have a ship built there. At home that is wages only: the goods have to be brought. */
export function orderPrice(w: World, s: Station, kind: CivilKind): number {
  const owned = w.ships.filter((x) => x.owner === 'player' && !isWarship(x.kind)).length + pending(w, 'player').filter(isCivil).length;
  const more = Math.max(1, owned) ** TUNING.growth;
  if (s.owner === 'player') return Math.round((CIVIL[kind].fee * more) / 50) * 50;
  return Math.round((CIVIL[kind].price * more * pinch(s, CIVIL[kind].goods) * (w.origin === 'steward' ? 1.25 : 1)) / 50) * 50;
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
  w.stations.filter((s) => working(w, s) && w.sectors[s.sector]!.discovered && (s.owner === 'player' || s.owner === 'free' || (isPower(s.owner) && trustedBy(w, s.owner) && !hostileTo(w, s.owner))))
    .sort((a, b) => wait(a) - wait(b));
export const MOST_ORDERS = 4;

export function mayOrder(w: World, s: Station, kind: CivilKind, fit?: FitId): string | null {
  if (!working(w, s)) return 'This yard is not working.';
  if (s.owner !== 'player' && (fit || !COMMON.includes(kind))) return 'Only a shipyard of your own builds these.';
  return s.queue.filter((o) => o.for === 'player').length >= MOST_ORDERS ? 'The yard has enough of your orders for now.' : null;
}

/** Orders a freighter or the like. Without a yard named, the quickest one that builds it takes the job. */
export function orderShip(w: World, kind: CivilKind, fit?: FitId, yard?: number): string | null {
  const s = yard === undefined ? yardsFor(w).find((x) => !mayOrder(w, x, kind, fit)) : w.stations.find((x) => x.id === yard);
  if (!s) return 'No yard can build it right now.';
  const no = mayOrder(w, s, kind, fit);
  if (no) return no;
  const price = orderPrice(w, s, kind);
  if (w.credits < price) return `Needs ${Math.ceil(price - w.credits).toLocaleString('en')} more credits.`;
  w.credits -= price;
  if (isPower(s.owner)) w.powers[s.owner].treasury += price;
  s.queue.push({ id: w.nextId++, kind, ...(fit ? { fit } : {}), for: 'player', paid: price });
  return null;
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
  s.queue.push({ id: w.nextId++, kind, for: who, paid: s.owner === who ? 0 : salePrice(kind, s) });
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
