import type { FactionId, Galaxy, Link, ModuleId, PowerId, RawId, Region, SectorDef, SectorId } from './types';
import { POWERS } from './data';

/*
 * The shape of the map is a hand-drawn template: a dark heart, a free crossroads
 * round it, four powers in the corners and the dark outside. The seed decides
 * who sits where, what is in the ground, and every name.
 */

interface Spot { key: string; x: number; y: number; region: Region }

const CORNERS = ['nw', 'ne', 'se', 'sw'] as const;
type Corner = (typeof CORNERS)[number];
const SIGN: Record<Corner, [number, number]> = { nw: [-1, -1], ne: [1, -1], se: [1, 1], sw: [-1, 1] };

const SPOTS: Spot[] = [
  { key: 'lantern', x: 0, y: -130, region: 'free' },
  { key: 'hollow', x: 0, y: 185, region: 'heart' },
  { key: 'west', x: -370, y: 0, region: 'free' },
  { key: 'east', x: 370, y: 10, region: 'free' },
  { key: 'north', x: 0, y: -440, region: 'open' },
  { key: 'south', x: 0, y: 500, region: 'open' },
  { key: 'far-north', x: 20, y: -750, region: 'open' },
  { key: 'far-south', x: -20, y: 810, region: 'open' },
  { key: 'dark-n1', x: -310, y: -960, region: 'dark' },
  { key: 'dark-n2', x: 330, y: -990, region: 'dark' },
  { key: 'dark-s1', x: 310, y: 1030, region: 'dark' },
  { key: 'dark-s2', x: -340, y: 1050, region: 'dark' },
  { key: 'dark-w', x: -1290, y: 30, region: 'dark' },
  { key: 'dark-e', x: 1290, y: 10, region: 'dark' },
];
for (const c of CORNERS) {
  const [sx, sy] = SIGN[c];
  const low = sy > 0 ? 50 : 0;
  SPOTS.push(
    { key: `${c}-capital`, x: sx * 990, y: sy * (560 + low), region: 'power' },
    { key: `${c}-inner`, x: sx * 640, y: sy * (640 + low), region: 'power' },
    { key: `${c}-outer`, x: sx * 850, y: sy * (215 + low), region: 'power' },
    { key: `${c}-border`, x: sx * 480, y: sy * (330 + low), region: 'power' },
  );
}

const ROADS: [string, string, dormant?: boolean][] = [
  ['lantern', 'hollow', true],
  ['lantern', 'west'], ['lantern', 'east'], ['lantern', 'north'],
  ['west', 'south'], ['east', 'south'],
  ['north', 'far-north'], ['south', 'far-south'],
  ['west', 'nw-border'], ['west', 'sw-border'], ['east', 'ne-border'], ['east', 'se-border'],
  ['north', 'nw-border'], ['north', 'ne-border'], ['south', 'sw-border'], ['south', 'se-border'],
  ['far-north', 'nw-inner'], ['far-north', 'ne-inner'], ['far-south', 'sw-inner'], ['far-south', 'se-inner'],
  ['nw-outer', 'sw-outer'], ['ne-outer', 'se-outer'],
  ['far-north', 'dark-n1', true], ['dark-n1', 'dark-n2'],
  ['far-south', 'dark-s1', true], ['dark-s1', 'dark-s2'],
  ['nw-outer', 'dark-w', true], ['se-outer', 'dark-e', true],
];
for (const c of CORNERS) {
  ROADS.push([`${c}-border`, `${c}-inner`], [`${c}-border`, `${c}-outer`], [`${c}-inner`, `${c}-capital`], [`${c}-outer`, `${c}-capital`]);
}

/* ---------- what each power brings ---------- */

type Place = 'capital' | 'inner' | 'outer' | 'border';
export interface StationSeed { name: string; owner: FactionId; sector: SectorId; modules: ModuleId[] }

interface Realm {
  systems: Record<Place, { name: string; about: string; planet: string; fields: Partial<Record<RawId, number>> }>;
  stations: [name: string, at: Place, modules: ModuleId[]][];
}

const REALMS: Record<PowerId, Realm> = {
  compact: {
    systems: {
      capital: { name: 'Emberhold', about: 'Seat of the Compact, built over a cracked and burning world.', planet: 'ember', fields: { ore: 1 } },
      inner: { name: 'Slagfield', about: 'Compact mining country. Plenty of ore and very little else.', planet: 'slag', fields: { ore: 1.3 } },
      outer: { name: 'Ashgate', about: 'Barracks, kilns, and a flag you can see from orbit.', planet: 'dune', fields: { ice: 1 } },
      border: { name: 'Marrow Gap', about: 'The best ice near Emberhold, and everyone knows it.', planet: 'barren', fields: { ice: 1.4, ore: 0.8 } },
    },
    stations: [
      ['Cinder Throne', 'capital', ['habitat', 'shipyard']], ['Anvil Row', 'capital', ['foundry', 'foundry']], ['The Platery', 'capital', ['platers', 'habitat', 'civilyard']],
      ['Deep Cut', 'inner', ['mine', 'mine']], ['Redwork', 'inner', ['smelter', 'smelter', 'smelter']], ['Cogwright', 'inner', ['smelter', 'machine']],
      ['Kiln Nine', 'outer', ['refinery', 'refinery']], ['Ration Post', 'outer', ['farm', 'habitat']], ['Drift Six', 'outer', ['harvester', 'harvester']],
      ['Marrow Ice', 'border', ['harvester', 'harvester', 'harvester', 'farm']], ['Old Seam', 'border', ['mine']],
    ],
  },
  wrights: {
    systems: {
      capital: { name: 'Highwater', about: 'Home ocean of the Tidewrights and their drowned cities.', planet: 'ocean', fields: { ice: 1, gas: 1.1 } },
      inner: { name: 'Palefrost', about: 'Tidewright ice country. Every hauler leaves here full.', planet: 'frost', fields: { ice: 1.4 } },
      outer: { name: 'Sound of Glass', about: 'Beaches of raw silicon under a sky that never quite clears.', planet: 'shallows', fields: { silicon: 1.1 } },
      border: { name: 'The Shallows', about: 'What little ore the Tidewrights have, and a long argument about it.', planet: 'shallows', fields: { ore: 1.1, ice: 1 } },
    },
    stations: [
      ['The Moorings', 'capital', ['habitat', 'shipyard', 'civilyard']], ['Harpoon Yard', 'capital', ['foundry', 'platers', 'engine']], ['Kelp Terrace', 'capital', ['farm', 'farm', 'habitat', 'clinic']], ['Bladderwrack', 'capital', ['skimmer', 'polymer']],
      ['Long Winter', 'inner', ['harvester', 'harvester', 'harvester', 'harvester']], ['Stillpoint', 'inner', ['refinery', 'refinery', 'refinery']],
      ['Glasshouse', 'outer', ['fab', 'fab']], ['Tideline', 'outer', ['quarry', 'habitat']],
      ['Reef Diggings', 'border', ['mine']], ['Brine Works', 'border', ['smelter', 'smelter']],
    ],
  },
  orchid: {
    systems: {
      capital: { name: 'Velour', about: 'Palaces in the canopy, and a court that has never lost an argument.', planet: 'jungle', fields: { silicon: 1 } },
      inner: { name: 'Thousand Mirrors', about: 'Fabs the size of cities, polished daily by hand.', planet: 'crystal', fields: { silicon: 1.4, crystal: 1 } },
      outer: { name: 'Petal', about: 'A pretty moon with an ugly mine under it.', planet: 'barren', fields: { ore: 1.1 } },
      border: { name: 'Hush', about: 'Nobody raises their voice here. It carries.', planet: 'toxic', fields: { ice: 1.2, silicon: 1 } },
    },
    stations: [
      ['The Long Gallery', 'capital', ['habitat', 'shipyard']], ['Needlework', 'capital', ['foundry', 'platers', 'emitter']], ['Perfumed Court', 'capital', ['habitat', 'atelier', 'civilyard', 'depot']],
      ['Mirror Hall', 'inner', ['fab', 'fab', 'fab']], ['Sandglass', 'inner', ['quarry', 'quarry']], ['Prism Walk', 'inner', ['lode', 'lode', 'lens', 'lens']],
      ['Under Petal', 'outer', ['mine', 'mine']], ['Gilt Forge', 'outer', ['smelter', 'smelter']], ['Lamplighters', 'outer', ['refinery', 'habitat']],
      ['Cold Tea', 'border', ['harvester', 'refinery']], ['Hush Drift', 'border', ['harvester', 'quarry']],
    ],
  },
  choir: {
    systems: {
      capital: { name: 'Vesper', about: 'Terraced fields under a slow blue giant. The singing is constant.', planet: 'bluegiant', fields: { ice: 1, gas: 1.3 } },
      inner: { name: 'Matins', about: 'Where the Choir keeps its granaries, and its doubts.', planet: 'jungle', fields: { ice: 1.4 } },
      outer: { name: 'Undertone', about: 'Mines worked in four-part harmony.', planet: 'slag', fields: { ore: 1.2 } },
      border: { name: 'Requiem', about: 'Named long before the war. It has only become more apt.', planet: 'dune', fields: { silicon: 1.1, ore: 0.9 } },
    },
    stations: [
      ['Chapter House', 'capital', ['habitat', 'shipyard']], ['Bellfoundry', 'capital', ['platers', 'foundry', 'civilyard']], ['Evensong', 'capital', ['farm', 'habitat', 'clinic']], ['The Censer', 'capital', ['skimmer', 'polymer', 'atelier', 'engine']],
      ['The Granary', 'inner', ['farm', 'farm', 'farm', 'farm']], ['First Frost', 'inner', ['harvester', 'harvester', 'harvester', 'harvester']],
      ['Low Seam', 'outer', ['mine', 'mine']], ['Hammer Psalm', 'outer', ['smelter', 'smelter', 'habitat']],
      ['Pitch Pipe', 'border', ['quarry', 'fab']], ['Votive', 'border', ['refinery']],
    ],
  },
};

const OPEN_NAMES: [string, string][] = [
  ['Cold Harbour', 'A good anchorage nobody ever agreed to share.'],
  ['Tern', 'Surveyed twice, claimed never. The paperwork is legendary.'],
  ['Idle Hands', 'Abandoned diggings, still perfectly good.'],
  ['Farrow', 'Quiet, well stocked, and on the way to somewhere worse.'],
  ['Cassia’s Folly', 'Cassia was right about the ore and wrong about the rent.'],
  ['Midwinter', 'Three flags have flown here. All of them froze.'],
];
const DARK_NAMES: [string, string][] = [
  ['Nadir', 'The charts stop here. The hulls do not.'],
  ['Unlit', 'Stations with the doors open and the tables set.'],
  ['Threnody', 'A distress call has been repeating for nine hundred years.'],
  ['Pale Engine', 'Something here is still running. Nobody can find what.'],
  ['Last Survey', 'The marker buoys are ours. We never sent any.'],
  ['Black Orchard', 'Hulks in rows, evenly spaced, like planting.'],
  ['Quietus', 'No signals at all, not even noise.'],
];

/* ---------- drawing it ---------- */

function mulberry(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: readonly T[], roll: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export interface Opening {
  galaxy: Galaxy;
  owners: Record<SectorId, FactionId | null>;
  stations: StationSeed[];
  capitals: Record<PowerId, SectorId>;
}

export function drawGalaxy(seed: number): Opening {
  const roll = mulberry(seed ^ 0x51ed270b);
  const seats = shuffled(CORNERS, roll);
  const open = shuffled(OPEN_NAMES, roll);
  const dark = shuffled(DARK_NAMES, roll);
  const openPlanets = shuffled(['barren', 'dune', 'frost', 'jungle', 'toxic', 'slag'], roll);
  const darkPlanets = shuffled(['toxic', 'barren', 'crystal', 'ember', 'frost', 'bluegiant'], roll);
  const sectors: Record<SectorId, SectorDef> = {};
  const owners: Record<SectorId, FactionId | null> = {};
  const stations: StationSeed[] = [];
  const capitals = {} as Record<PowerId, SectorId>;
  const jitter = () => (roll() - 0.5) * 60;
  const fields = (from: RawId[], count: number, low: number, high: number) => Object.fromEntries(
    shuffled<RawId>(from, roll).slice(0, count).map((r) => [r, Math.round((low + roll() * (high - low)) * 10) / 10]),
  );

  for (const spot of SPOTS) {
    const still = spot.key === 'lantern' || spot.key === 'hollow';
    const def: SectorDef = {
      id: spot.key, name: '', about: '', region: spot.region, core: false, fields: {}, planet: 'barren', shade: roll(), ruins: spot.region === 'dark',
      at: { x: Math.round(spot.x + (still ? 0 : jitter())), y: Math.round(spot.y + (still ? 0 : jitter())) },
    };
    owners[def.id] = null;
    const [corner, place] = spot.key.split('-') as [Corner, Place];
    if (spot.region === 'power') {
      const power = POWERS[seats.indexOf(corner)]!;
      Object.assign(def, REALMS[power].systems[place]);
      // A copy: a galaxy with rich seams changes its fields, and the next one must not inherit that.
      def.fields = { ...def.fields };
      def.core = place === 'capital';
      owners[def.id] = power;
      if (place === 'capital') capitals[power] = def.id;
      for (const [name, at, modules] of REALMS[power].stations) if (at === place) stations.push({ name, owner: power, sector: def.id, modules });
    } else if (spot.region === 'open') {
      [def.name, def.about] = open.pop()!;
      def.planet = openPlanets.pop()!;
      def.fields = fields(['ore', 'ice', 'silicon', 'gas'], 2, 1, 1.5);
    } else if (spot.region === 'dark') {
      [def.name, def.about] = dark.pop()!;
      def.planet = darkPlanets.pop()!;
      // What the dark is for: crystal is thin everywhere else.
      def.fields = { ...fields(['ore', 'ice', 'silicon', 'gas'], 1, 1.7, 2.4), ...fields(['crystal'], 1, 1.6, 2.4) };
    }
    sectors[def.id] = def;
  }

  const name = (id: SectorId, text: string, about: string, planet: string, f: SectorDef['fields']) => Object.assign(sectors[id]!, { name: text, about, planet, fields: f });
  name('lantern', 'Lantern Rest', 'A free port at the crossroads, in the shadow of a dead gate.', 'giant', { ore: 0.8, ice: 0.8, gas: 0.8 });
  name('hollow', 'Hollow Star', 'Something was built around this sun, then left. Nobody owns it.', 'hollow', { ore: 2.2, ice: 2.2, silicon: 2.2, crystal: 1.4 });
  name('west', 'Tollgate', 'Whoever sits here gets paid twice.', 'dune', { silicon: 0.9 });
  name('east', 'Merrow Market', 'Everything is for sale, and some of it is even theirs.', 'ocean', { ice: 0.9, gas: 0.9 });
  sectors.lantern!.core = true;
  for (const id of ['lantern', 'west', 'east']) owners[id] = 'free';
  stations.push(
    { name: 'Lantern Exchange', owner: 'free', sector: 'lantern', modules: ['habitat', 'habitat', 'foundry', 'depot'] },
    { name: 'Tinker’s Forge', owner: 'free', sector: 'lantern', modules: ['smelter', 'platers', 'machine', 'civilyard'] },
    { name: 'Pocket Mine', owner: 'free', sector: 'lantern', modules: ['mine', 'harvester', 'farm'] },
    { name: 'The Tollhouse', owner: 'free', sector: 'west', modules: ['habitat', 'fab', 'engine', 'depot'] },
    { name: 'Gravel Pit', owner: 'free', sector: 'west', modules: ['quarry'] },
    { name: 'Merrow Stalls', owner: 'free', sector: 'east', modules: ['habitat', 'farm', 'atelier', 'depot'] },
    { name: 'Lee Shore', owner: 'free', sector: 'east', modules: ['harvester', 'refinery', 'skimmer', 'polymer'] },
    { name: 'Nest', owner: 'swarm', sector: 'dark-n2', modules: ['nest'] },
    { name: 'Nest', owner: 'swarm', sector: 'dark-s2', modules: ['nest'] },
  );
  owners['dark-n2'] = 'swarm';
  owners['dark-s2'] = 'swarm';

  const links: Link[] = ROADS.map(([a, b, dormant]) => ({ id: `${a}|${b}`, a, b, dormant: !!dormant }));
  return { galaxy: { sectors, links }, owners, stations, capitals };
}
