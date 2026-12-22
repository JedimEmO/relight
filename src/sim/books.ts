import { WARES, WARE_IDS } from './data';
import { askPrice, bidPrice, buys, emptyStock, isSite, overrun, sells } from './economy';
import type { Books, Mark, Run, SectorId, Station, Tally, Till, Use, WareId, World } from './types';

/**
 * The books: what the whole economy did, minute by minute.
 * During a minute things are counted in `w.flows`, `w.tally` and `w.till`; at its end they become one row each.
 * A row is a plain list of numbers, because a save holds thousands of them.
 */

/** What each number in a row means. Prices come last: a zero there means nobody named one. */
export const GOODS = { made: 0, people: 1, industry: 2, building: 3, war: 4, short: 5, stock: 6, cap: 7, ask: 8, bid: 9 } as const;
export const PLACE = { made: 0, used: 1, short: 2, came: 3, left: 4, stock: 5, cap: 6, ask: 7, bid: 8 } as const;
export const MONEY = { sales: 0, taxes: 1, bonuses: 2, ships: 3, other: 4, goods: 5, offices: 6, crews: 7, fees: 8, invested: 9, balance: 10 } as const;

const HOUR = 60;
const SHIFT = 60;
/** Minutes in one row of `shift`. */
const COARSE = 6;
const WHOLE = 96;
const MARKS = 40;

const emptyRun = (): Run => ({ hour: [], shift: [], whole: [] });
export const emptyTill = (w: Pick<World, 'credits' | 'stats'>): Till => ({
  sales: 0, taxes: 0, bonuses: 0, ships: 0, goods: 0, offices: 0, crews: 0, by: emptyStock(),
  from: { credits: w.credits, revenue: w.stats.revenue, goodsCost: w.stats.goodsCost },
});
export const emptyBooks = (): Books => ({
  minutes: 0, every: 3, goods: Object.fromEntries(WARE_IDS.map((k) => [k, emptyRun()])) as Record<WareId, Run>,
  places: {}, money: emptyRun(), earned: emptyRun(), marks: [],
});

/* ---------- counting ---------- */

export function tallyOf(w: World, id: SectorId): Tally {
  return (w.tally[id] ??= { made: emptyStock(), used: emptyStock(), short: emptyStock(), came: emptyStock(), left: emptyStock() });
}

/** Books goods used up at a place. */
export function spend(w: World, at: SectorId, use: Use, ware: WareId, n: number): void {
  w.flows[use][ware] += n;
  tallyOf(w, at).used[ware] += n;
}

/** Writes down something the charts may need to explain a jump. */
export function mark(w: World, kind: Mark['kind'], text: string): void {
  w.books.marks.push({ tick: w.tick, kind, text });
  if (w.books.marks.length > MARKS) w.books.marks.shift();
}

/* ---------- writing it down ---------- */

const round = (n: number) => Math.round(n * 10) / 10;

/** One row that stands for several. A price nobody named does not drag the average down. */
function mean(rows: number[][], prices: number): number[] {
  return rows[0]!.map((_, c) => {
    let [sum, n] = [0, 0];
    for (const r of rows) if (c < prices || r[c]! > 0) {
      sum += r[c]!;
      n++;
    }
    return n ? round(sum / n) : 0;
  });
}

function write(books: Books, run: Run, row: number[], prices = Infinity): void {
  const { minutes, every } = books;
  run.hour.push(row.map(round));
  if (minutes % COARSE === 0) {
    run.shift.push(mean(run.hour.slice(-COARSE), prices));
    if (run.shift.length > SHIFT) run.shift.shift();
  }
  if (minutes % every === 0) run.whole.push(mean(every <= HOUR ? run.hour.slice(-every) : run.shift.slice(-every / COARSE), prices));
  if (run.hour.length > HOUR) run.hour.shift();
}

/** Folds rows two by two, newest first, so that a run that began late stays in step with the rest. */
function fold(run: Run, prices = Infinity): void {
  const out: number[][] = [];
  for (let i = run.whole.length; i > 0; i -= 2) out.unshift(mean(run.whole.slice(Math.max(0, i - 2), i), prices));
  run.whole = out;
}

/** The middle of what these stations ask and pay for a good. */
function quotes(stations: Station[], ware: WareId): [ask: number, bid: number] {
  let [ask, asks, bid, bids] = [0, 0, 0, 0];
  for (const s of stations) {
    if (sells(s, ware)) {
      ask += askPrice(s, ware, 1);
      asks++;
    } else if (buys(s, ware)) {
      bid += bidPrice(s, ware, 1);
      bids++;
    }
  }
  return [asks && ask / asks, bids && bid / bids];
}

const total = (stations: Station[], of: 'stock' | 'cap', ware: WareId) => stations.reduce((n, s) => n + s[of][ware], 0);

/** Closes the minute. */
export function keepBooks(w: World): void {
  const { books, flows: f, till: t } = w;
  books.minutes++;
  const open = w.stations.filter((s) => !isSite(s) && s.owner !== 'pirate' && s.owner !== 'swarm' && !overrun(w, s));
  const rooms = new Map<SectorId, Station[]>();
  for (const s of open) rooms.set(s.sector, [...(rooms.get(s.sector) ?? []), s]);

  for (const k of WARE_IDS) {
    write(books, books.goods[k], [f.made[k], f.people[k], f.industry[k], f.building[k], f.war[k], f.short[k], total(open, 'stock', k), total(open, 'cap', k), ...quotes(open, k)], GOODS.ask);
  }
  for (const id of Object.keys(w.sectors)) {
    const here = rooms.get(id) ?? [];
    const n = w.tally[id];
    for (const k of WARE_IDS) {
      const key = `${id}:${k}`;
      // A page is opened the first time a system has anything to do with a good.
      if (!books.places[key] && !here.some((s) => s.cap[k] > 0) && !(n && (n.used[k] || n.came[k]))) continue;
      write(books, (books.places[key] ??= emptyRun()), [n?.made[k] ?? 0, n?.used[k] ?? 0, n?.short[k] ?? 0, n?.came[k] ?? 0, n?.left[k] ?? 0, total(here, 'stock', k), total(here, 'cap', k), ...quotes(here, k)], PLACE.ask);
    }
  }

  const revenue = w.stats.revenue - t.from.revenue;
  const costs = w.stats.goodsCost - t.from.goodsCost;
  // Whatever the purse lost beyond that went into ships, stations and the like. A gift makes it negative.
  const rest = t.from.credits + revenue - costs - t.crews - w.credits;
  write(books, books.money, [
    t.sales, t.taxes, t.bonuses, t.ships, revenue - t.sales - t.taxes - t.bonuses - t.ships + Math.max(0, -rest),
    t.goods, t.offices, t.crews, costs - t.goods - t.offices, Math.max(0, rest), w.credits,
  ]);
  write(books, books.earned, WARE_IDS.map((k) => t.by[k]));

  if (books.minutes / books.every >= WHOLE) {
    books.every *= 2;
    for (const run of Object.values(books.goods)) fold(run, GOODS.ask);
    for (const run of Object.values(books.places)) fold(run, PLACE.ask);
    fold(books.money);
    fold(books.earned);
  }
  w.tally = {};
  w.till = emptyTill(w);
}

/* ---------- reading ---------- */

export type Span = keyof Run;
/** Minutes in one row. */
export const grain = (b: Books, span: Span) => (span === 'hour' ? 1 : span === 'shift' ? COARSE : b.every);

/** The average of the last few minutes, for figures that should not flicker. */
export function lately(run: Run | undefined, column: number, minutes = 10): number {
  const rows = run?.hour.slice(-minutes) ?? [];
  let [sum, n] = [0, 0];
  for (const r of rows) {
    sum += r[column]!;
    n++;
  }
  return n ? sum / n : 0;
}

/** Last price named, going back as far as an hour. */
export function quote(run: Run | undefined, column: number): number {
  for (let i = (run?.hour.length ?? 0) - 1; i >= 0; i--) if (run!.hour[i]![column]! > 0) return run!.hour[i]![column]!;
  return 0;
}

/** What a system's goods are worth a minute, at list prices. */
export const worthOf = (w: World, id: SectorId, column: number, minutes = 10) =>
  WARE_IDS.reduce((n, k) => n + lately(w.books.places[`${id}:${k}`], column, minutes) * WARES[k].base, 0);
