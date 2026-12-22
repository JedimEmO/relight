import { blankFinery } from './finery';
import { emptyBooks, emptyTill } from './books';
import { POWERS, SHIP_NAMES, SLOTS, TUNING, WARE_IDS, hullOf, isWarship } from './data';
import { emptyFlows, emptyStock, refresh, sells } from './economy';
import { newWing } from './fleets';
import { drawGalaxy } from './galaxy';
import { begin } from './origins';
import { newRuler } from './rulers';
import { between, random } from './rng';
import { fleetOf, hasYard } from './yards';
import type { FactionId, FitId, Fleet, ModuleId, OriginId, Power, PowerId, QuirkId, RawId, Relation, Ruler, Sector, SectorId, Ship, Station, World } from './types';

export const SAVE_VERSION = 6;
export const HAULERS: Record<PowerId | 'free', number> = { compact: 7, wrights: 7, orchid: 7, choir: 7, free: 9 };

export function makeStation(w: World, name: string, owner: FactionId, sector: SectorId, slot: number, modules: ModuleId[]): Station {
  const { at } = w.galaxy.sectors[sector]!;
  const offset = SLOTS[slot] ?? { x: 0, y: 0 };
  const station: Station = {
    id: w.nextId++, name, owner, sector, slot,
    x: at.x + offset.x, y: at.y + offset.y,
    modules: modules.map((id) => ({ id, progress: 0, running: false })),
    stock: emptyStock(), cap: emptyStock(), outgoing: emptyStock(), incoming: emptyStock(),
    project: null, queue: [],
  };
  refresh(w, station);
  w.stations.push(station);
  return station;
}

export function makeShip(w: World, kind: Ship['kind'], owner: FactionId, at: Station, name = '', fit?: FitId): Ship {
  const ship: Ship = {
    id: w.nextId++, kind, ...(fit ? { fit } : {}), name, owner, sector: at.sector, x: at.x, y: at.y,
    hp: hullOf({ kind, fit }), phase: isWarship(kind) ? 'fleet' : 'idle',
    path: [], timer: 0, jump: null, cargo: null, job: null, pilot: null, target: null, earned: 0, trips: 0,
  };
  if (owner === 'player' && isWarship(kind)) ship.wing = w.navy.wings[0]!.id;
  w.ships.push(ship);
  return ship;
}

export function freeSlot(w: World, sector: SectorId): number | null {
  const used = new Set(w.stations.filter((s) => s.sector === sector).map((s) => s.slot));
  for (let i = 0; i < SLOTS.length; i++) if (!used.has(i)) return i;
  return null;
}

const fleet = (restUntil: number, threshold: number): Fleet => ({ mode: 'muster', objective: null, threshold, restUntil, supply: 1 });

export const yardOf = (w: World, p: PowerId) => w.stations.find((s) => s.owner === p && s.modules.some((m) => m.id === 'shipyard'));

const QUIRK_IDS: QuirkId[] = ['pirates', 'winter', 'seams', 'early', 'truce', 'grudge', 'ruins', 'crowded'];
/** Two for every galaxy, from the seed alone. A truce and old scores rule each other out. */
export function quirksOf(seed: number): QuirkId[] {
  const n = QUIRK_IDS.length;
  const mix = Math.imul(seed ^ (seed >>> 13), 0x5bd1e995) >>> 0;
  const a = QUIRK_IDS[mix % n]!;
  const rest = QUIRK_IDS.filter((q) => q !== a && !(a === 'truce' && q === 'grudge') && !(a === 'grudge' && q === 'truce'));
  return [a, rest[(mix >>> 8) % rest.length]!];
}

/** `quirks` can be passed in to try a particular galaxy. */
export function createWorld(seed: number, origin: OriginId | null = 'captain', quirks: QuirkId[] = quirksOf(seed)): World {
  const { galaxy, owners, stations, capitals } = drawGalaxy(seed);
  const sectors: Record<SectorId, Sector> = {};
  for (const id of Object.keys(galaxy.sectors)) {
    sectors[id] = { id, owner: owners[id] ?? null, claim: 0, claimant: null, discovered: id === 'lantern', lastFight: -9999, since: 0 };
  }
  const powers = Object.fromEntries(POWERS.map((id, i) => [id, {
    id, treasury: 12000, standing: 0, feud: false, strain: 0, favours: 0, ruler: null as unknown as Ruler, fleet: fleet(200 + i * 90, 5 + (i % 2)),
  } satisfies Power])) as Record<PowerId, Power>;
  // The two who share a road through the outer systems have been at it for years.
  const corner = (p: PowerId) => capitals[p].slice(0, 2);
  const across: Record<string, string> = { nw: 'sw', sw: 'nw', ne: 'se', se: 'ne' };
  const foe = POWERS.find((p) => corner(p) === across[corner('compact')])!;
  const relations: Relation[] = [];
  for (const [i, a] of POWERS.entries()) {
    for (const b of POWERS.slice(i + 1)) {
      const war = !quirks.includes('truce') && ((a === 'compact' && b === foe) || (quirks.includes('grudge') && a !== 'compact' && b !== foe && a !== foe));
      relations.push({ a, b, war, heat: war ? 100 : quirks.includes('truce') ? 5 : corner(a) === across[corner(b)] ? 55 : 10 + ((seed >>> i) % 25), since: 0 });
    }
  }
  const w: World = {
    version: SAVE_VERSION, seed, rng: seed | 0, tick: 0, nextId: 1, galaxy, lit: [],
    credits: TUNING.startCredits, insight: 0, tech: [], refined: {}, plan: [], sectors, stations: [], ships: [], powers, relations,
    hive: { fleet: fleet(0, 5), wakeAt: (quirks.includes('early') ? 1.75 : 3.5) * 3600, awake: false, grown: 0, pact: false },
    finery: blankFinery(), seized: [], league: 0, sold: {}, house: { workers: { kind: 'freighter', n: 0 }, hire: false, lessons: false },
    colonies: {}, works: {}, court: [], hands: [], rival: { credits: quirks.includes('crowded') ? 12000 : 1500, bought: false },
    navy: { supply: 1, wings: [] }, battles: [], blockades: [], quirks, origin, treaties: [],
    pirates: { loot: 0, prowl: null, terms: 'none', returnAt: quirks.includes('pirates') ? 1200 : 3000, siege: 0 },
    contracts: [], story: null, told: [], crown: 0, peaceSince: null, victory: [], events: [],
    stats: { revenue: 0, goodsCost: 0, trips: 0, delivered: emptyStock(), captures: 0, contracts: 0, sold: 0, shipsLost: 0, kills: 0, prizes: 0, dictated: 0 },
    chronicle: { every: 2, rows: [] }, history: [], flows: emptyFlows(), ledger: [], tally: {}, books: emptyBooks(),
    till: emptyTill({ credits: TUNING.startCredits, stats: { revenue: 0, goodsCost: 0 } as World['stats'] }),
  };
  newWing(w, 'lantern');
  for (const s of stations) {
    const station = makeStation(w, s.name, s.owner, s.sector, freeSlot(w, s.sector)!, s.modules);
    for (const ware of WARE_IDS) {
      if (station.cap[ware]) station.stock[ware] = station.cap[ware] * (sells(station, ware) ? between(w, 0.6, 0.85) : between(w, 0.1, 0.4));
    }
    // Nobody opens a yard with bare shelves.
    if (hasYard(station)) for (const ware of ['hulls', 'engines', 'machinery'] as const) station.stock[ware] = station.cap[ware] * 0.7;
    // Everything is half way through something, apart from yards, which start with an order.
    for (const m of station.modules) {
      const at = random(w);
      if (m.id !== 'civilyard') m.progress = at;
    }
  }
  for (const owner of [...POWERS, 'free'] as const) {
    const bases = w.stations.filter((s) => s.owner === owner);
    fleetOf(HAULERS[owner]).forEach((kind, i) => makeShip(w, kind, owner, bases[i % bases.length]!));
    if (owner !== 'free') for (let i = 0; i < 4; i++) makeShip(w, 'frigate', owner, yardOf(w, owner)!);
  }
  for (const nest of w.stations.filter((s) => s.owner === 'swarm')) for (let i = 0; i < 3; i++) makeShip(w, 'drone', 'swarm', nest);
  const rivalBase = w.stations.find((s) => s.sector === 'east' && s.owner === 'free')!;
  for (let i = 0; i < (quirks.includes('crowded') ? 4 : 1); i++) makeShip(w, 'freighter', 'rival', rivalBase);
  if (quirks.includes('seams')) for (const def of Object.values(galaxy.sectors)) for (const k of Object.keys(def.fields) as RawId[]) def.fields[k] = Math.round(def.fields[k]! * 13.3) / 10;
  for (const s of w.stations) refresh(w, s);
  for (const p of POWERS) w.powers[p].ruler = newRuler(w, p);
  makeShip(w, 'freighter', 'player', w.stations.find((s) => s.name === 'Lantern Exchange')!, SHIP_NAMES[0]);
  if (origin) begin(w, origin);
  return w;
}
