import { SECTOR_RADIUS, TUNING } from './data';
import type { Galaxy, Link, PathNode, SectorId, Vec, World } from './types';

export interface Leg { route: SectorId[]; out: Vec | null; middle: number; into: Vec | null }

/** What a captain knows: which dead gates burn, and where not to go. Get one from `chartOf`. */
export interface Chart {
  lit: readonly string[];
  avoid: ReadonlySet<SectorId>;
  legs: Map<SectorId, Map<SectorId, Leg>>;
}

interface Cache { ids: SectorId[]; at: Map<SectorId, Link[]>; gates: Map<string, Vec>; charts: Map<string, Chart> }

/** Derived from the map alone, so it can be thrown away and rebuilt at any time. */
const caches = new WeakMap<Galaxy, Cache>();

function cacheOf(g: Galaxy): Cache {
  let c = caches.get(g);
  if (!c) {
    c = { ids: Object.keys(g.sectors), at: new Map(), gates: new Map(), charts: new Map() };
    for (const id of c.ids) c.at.set(id, g.links.filter((l) => l.a === id || l.b === id));
    caches.set(g, c);
  }
  return c;
}

export function chartOf(g: Galaxy, lit: readonly string[], avoid: readonly SectorId[] = []): Chart {
  const { charts } = cacheOf(g);
  const key = `${lit.join()}/${avoid.join()}`;
  let chart = charts.get(key);
  if (!chart) {
    // Borders move all game long; old charts are never asked for again.
    if (charts.size > 60) charts.clear();
    charts.set(key, (chart = { lit: [...lit], avoid: new Set(avoid), legs: new Map() }));
  }
  return chart;
}

export const sectorIds = (g: Galaxy): SectorId[] => cacheOf(g).ids;
export const linksAt = (g: Galaxy, id: SectorId): Link[] => cacheOf(g).at.get(id)!;
export const otherEnd = (l: Link, id: SectorId): SectorId => (l.a === id ? l.b : l.a);
export const isOpen = (l: Link, lit: readonly string[]) => !l.dormant || lit.includes(l.id);

export const neighbours = (g: Galaxy, id: SectorId, lit: readonly string[]): SectorId[] =>
  linksAt(g, id).filter((l) => isOpen(l, lit)).map((l) => otherEnd(l, id));

/** World position of the gate in `from` that leads to `to`. */
export function gateAt(g: Galaxy, from: SectorId, to: SectorId): Vec {
  const c = cacheOf(g);
  const key = `${from}>${to}`;
  let v = c.gates.get(key);
  if (!v) {
    const a = g.sectors[from]!.at;
    const b = g.sectors[to]!.at;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const r = SECTOR_RADIUS * 0.86;
    v = { x: a.x + ((b.x - a.x) / d) * r, y: a.y + ((b.y - a.y) / d) * r };
    c.gates.set(key, v);
  }
  return v;
}

export function legsFrom(g: Galaxy, chart: Chart, start: SectorId): Map<SectorId, Leg> {
  let legs = chart.legs.get(start);
  if (legs) return legs;
  legs = new Map([[start, { route: [], out: null, middle: 0, into: null }]]);
  const queue = [start];
  while (queue.length) {
    const at = queue.shift()!;
    const here = legs.get(at)!;
    for (const next of neighbours(g, at, chart.lit)) {
      // A ship already somewhere it should avoid may still leave.
      if (legs.has(next) || chart.avoid.has(next)) continue;
      const gate = gateAt(g, at, next);
      legs.set(next, {
        route: [...here.route, next],
        out: here.out ?? gate,
        middle: here.into ? here.middle + Math.hypot(gate.x - here.into.x, gate.y - here.into.y) : 0,
        into: gateAt(g, next, at),
      });
      queue.push(next);
    }
  }
  chart.legs.set(start, legs);
  return legs;
}

export const hops = (g: Galaxy, from: SectorId, to: SectorId, chart: Chart): SectorId[] | null => legsFrom(g, chart, from).get(to)?.route ?? null;

export interface Place extends Vec { sector: SectorId }

/** Seconds to fly between two places, or Infinity with no route. */
export function travelTime(g: Galaxy, from: Place, to: Place, speed: number, chart: Chart, jump = TUNING.jumpSeconds): number {
  const leg = legsFrom(g, chart, from.sector).get(to.sector);
  return leg ? legTime(leg, from, to, speed, jump) : Infinity;
}
export function legTime(leg: Leg, from: Place, to: Place, speed: number, jump = TUNING.jumpSeconds): number {
  if (!leg.out) return Math.hypot(to.x - from.x, to.y - from.y) / speed;
  const distance = Math.hypot(leg.out.x - from.x, leg.out.y - from.y) + leg.middle + Math.hypot(to.x - leg.into!.x, to.y - leg.into!.y);
  return distance / speed + leg.route.length * jump;
}

export function pathTo(g: Galaxy, from: Place, to: Place, chart: Chart): PathNode[] {
  const route = hops(g, from.sector, to.sector, chart);
  if (!route) return [];
  const nodes: PathNode[] = [];
  let sector = from.sector;
  for (const next of route) {
    nodes.push({ kind: 'move', ...gateAt(g, sector, next) }, { kind: 'jump', to: next });
    sector = next;
  }
  nodes.push({ kind: 'move', x: to.x, y: to.y });
  return nodes;
}

export const defOf = (w: World, id: SectorId) => w.galaxy.sectors[id]!;
export const nameOf = (w: World, id: SectorId) => w.galaxy.sectors[id]!.name;
