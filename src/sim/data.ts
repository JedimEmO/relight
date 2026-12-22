import type { CivilKind, FactionId, FitId, ModuleId, PowerId, RawId, ShipKind, SpecId, Stock, Use, Vec, WareId, WarshipKind } from './types';

export const WARES: Record<WareId, { name: string; base: number; volume: number; tier: 1 | 2 | 3; about: string }> = {
  ore: { name: 'Ore', base: 10, volume: 1, tier: 1, about: 'Smelted into alloy.' },
  ice: { name: 'Ice', base: 9, volume: 1, tier: 1, about: 'Becomes fuel and food.' },
  silicon: { name: 'Silicon', base: 13, volume: 1, tier: 1, about: 'Becomes circuits, and lenses.' },
  gas: { name: 'Gas', base: 11, volume: 1, tier: 1, about: 'Skimmed off a few worlds. Becomes polymers, and goes into medicine.' },
  crystal: { name: 'Crystal', base: 26, volume: 1, tier: 1, about: 'Rare, and richest in the dark. Ground into lenses and set in shield emitters.' },
  alloy: { name: 'Alloy', base: 34, volume: 1, tier: 2, about: 'Builds stations, hulls, machines and arms.' },
  fuel: { name: 'Fuel', base: 30, volume: 1, tier: 2, about: 'Burned by everything that runs.' },
  food: { name: 'Food', base: 27, volume: 1, tier: 2, about: 'Eaten in habitats. The best of it becomes something finer.' },
  polymers: { name: 'Polymers', base: 44, volume: 1, tier: 2, about: 'Goes into engines and luxuries.' },
  circuits: { name: 'Circuits', base: 72, volume: 1, tier: 2, about: 'Goes into homes, hull plate and everything clever.' },
  lenses: { name: 'Lenses', base: 90, volume: 1, tier: 2, about: 'Goes into shield emitters and medicine, and lets observatories see further.' },
  medicine: { name: 'Medicine', base: 115, volume: 1, tier: 3, about: 'Habitats that have it grow faster and pay a little more.' },
  luxuries: { name: 'Luxuries', base: 110, volume: 1, tier: 3, about: 'Habitats that have them pay far more tax.' },
  machinery: { name: 'Machinery', base: 160, volume: 2, tier: 3, about: 'Spares for every station, which then runs a tenth faster. Builds modules and ships.' },
  engines: { name: 'Engines', base: 190, volume: 2, tier: 3, about: 'Every ship has some.' },
  emitters: { name: 'Shield emitters', base: 230, volume: 2, tier: 3, about: 'Keeps a hull, or a bastion, in one piece for longer.' },
  hulls: { name: 'Hull plate', base: 150, volume: 2, tier: 3, about: 'Builds every ship, and mends warships.' },
  arms: { name: 'Arms', base: 150, volume: 2, tier: 3, about: 'Loaded into warships, then fired.' },
};
export const WARE_IDS = Object.keys(WARES) as WareId[];
export const RAWS: RawId[] = ['ore', 'ice', 'silicon', 'gas', 'crystal'];
/** The module that digs each raw good. */
export const DIG: Record<RawId, ModuleId> = { ore: 'mine', ice: 'harvester', silicon: 'quarry', gas: 'skimmer', crystal: 'lode' };
export const USES: Use[] = ['people', 'industry', 'building', 'war'];

export const FACTIONS: Record<FactionId, { name: string; short: string; color: string; about: string }> = {
  compact: { name: 'Meridian Compact', short: 'Compact', color: '#ff7350', about: 'Foundry worlds and long memories. Rich in ore, always short of circuits.' },
  wrights: { name: 'The Tidewrights', short: 'Tidewrights', color: '#3fd9b8', about: 'Sailors from drowned cities. Fuel to spare, and hardly any ore.' },
  orchid: { name: 'The Orchid Throne', short: 'Orchids', color: '#ee6fd0', about: 'An old court with new machines. Superb circuits, empty granaries.' },
  choir: { name: 'The Low Choir', short: 'Choir', color: '#6d94ff', about: 'Farmers who sing to their reactors. Well fed, and cold: they have little fuel.' },
  free: { name: 'Free traders', short: 'Free traders', color: '#b4a8d4', about: 'Whoever was here before the flags.' },
  player: { name: 'Your company', short: 'You', color: '#ffdf94', about: '' },
  rival: { name: 'Palehand & Daughters', short: 'Palehands', color: '#f1f4ff', about: 'A company much like yours. Older money, better stationery.' },
  pirate: { name: 'Pirates', short: 'Pirates', color: '#ff2f62', about: 'They take cargo, never ships. A ship can be robbed twice.' },
  swarm: { name: 'The Swarm', short: 'Swarm', color: '#c2f03c', about: 'Machines that outlived their makers. They do not trade.' },
};
export const POWERS: PowerId[] = ['compact', 'wrights', 'orchid', 'choir'];
/** Everyone who can hold a system, in the order the chronicle keeps them. */
export const SIDES: FactionId[] = ['player', 'free', 'choir', 'compact', 'wrights', 'orchid', 'swarm'];
/** How readily each goes to war, and with how few ships. */
export const TEMPER: Record<PowerId, number> = { compact: 1.15, wrights: 0.95, orchid: 1.05, choir: 0.8 };

export interface ModuleDef {
  name: string;
  about: string;
  /** Seconds per cycle. */
  cycle: number;
  input: Partial<Stock>;
  output: Partial<Stock>;
  /** Used up as well if there is any, for something better than the recipe promises. */
  extra?: Partial<Stock>;
  use: Use;
  /** Credits for the player to add one. */
  cost: number;
  alloy: number;
  /** Machinery to build it, for the ones with moving parts. */
  machinery?: number;
  needs?: RawId;
  buildable: boolean;
}

export const MODULES: Record<ModuleId, ModuleDef> = {
  mine: { name: 'Ore mine', about: 'Digs ore out of the belt.', cycle: 10, input: {}, output: { ore: 5 }, use: 'industry', cost: 3500, alloy: 20, needs: 'ore', buildable: true },
  harvester: { name: 'Ice harvester', about: 'Cuts ice from the drift.', cycle: 10, input: {}, output: { ice: 5 }, use: 'industry', cost: 3500, alloy: 20, needs: 'ice', buildable: true },
  quarry: { name: 'Silicon quarry', about: 'Crushes silicate rock.', cycle: 10, input: {}, output: { silicon: 4 }, use: 'industry', cost: 4000, alloy: 20, needs: 'silicon', buildable: true },
  skimmer: { name: 'Gas skimmer', about: 'Dips into the upper air of a big world.', cycle: 10, input: {}, output: { gas: 5 }, use: 'industry', cost: 4000, alloy: 25, needs: 'gas', buildable: true },
  lode: { name: 'Crystal lode', about: 'Cuts crystal out by hand, nearly.', cycle: 10, input: {}, output: { crystal: 2 }, use: 'industry', cost: 7000, alloy: 40, needs: 'crystal', buildable: true },
  smelter: { name: 'Smelter', about: '2 ore make 1 alloy.', cycle: 10, input: { ore: 5 }, output: { alloy: 2.5 }, use: 'industry', cost: 5000, alloy: 30, buildable: true },
  refinery: { name: 'Fuel refinery', about: '2 ice make 1 fuel.', cycle: 10, input: { ice: 5 }, output: { fuel: 2.5 }, use: 'industry', cost: 5000, alloy: 30, buildable: true },
  farm: { name: 'Farm', about: 'Ice and a little fuel make food.', cycle: 15, input: { ice: 4, fuel: 0.5 }, output: { food: 5 }, use: 'industry', cost: 5500, alloy: 30, buildable: true },
  polymer: { name: 'Polymer plant', about: 'Gas and fuel make polymers.', cycle: 12, input: { gas: 4, fuel: 1 }, output: { polymers: 2.5 }, use: 'industry', cost: 7500, alloy: 35, buildable: true },
  fab: { name: 'Circuit fab', about: 'Silicon and fuel make circuits.', cycle: 15, input: { silicon: 4, fuel: 1 }, output: { circuits: 2 }, use: 'industry', cost: 9000, alloy: 40, buildable: true },
  lens: { name: 'Lens works', about: 'Crystal and silicon make lenses.', cycle: 15, input: { crystal: 2, silicon: 1 }, output: { lenses: 1.2 }, use: 'industry', cost: 11000, alloy: 45, buildable: true },
  foundry: { name: 'Arms foundry', about: 'Alloy and fuel make arms.', cycle: 12, input: { alloy: 2, fuel: 1 }, output: { arms: 1 }, use: 'industry', cost: 12000, alloy: 60, machinery: 4, buildable: true },
  platers: { name: 'Hull works', about: 'Alloy and circuits make hull plate.', cycle: 15, input: { alloy: 2, circuits: 0.75 }, output: { hulls: 1 }, use: 'industry', cost: 14000, alloy: 60, machinery: 4, buildable: true },
  machine: { name: 'Machine shop', about: 'Alloy and circuits make machinery.', cycle: 15, input: { alloy: 2, circuits: 0.5 }, output: { machinery: 1 }, use: 'industry', cost: 13000, alloy: 60, buildable: true },
  engine: { name: 'Engine works', about: 'Alloy, polymers and circuits make engines.', cycle: 25, input: { alloy: 1.5, polymers: 1, circuits: 0.5 }, output: { engines: 1 }, use: 'industry', cost: 17000, alloy: 70, machinery: 6, buildable: true },
  emitter: { name: 'Emitter lab', about: 'Lenses, circuits and crystal make shield emitters.', cycle: 30, input: { lenses: 1, circuits: 1, crystal: 0.5 }, output: { emitters: 1 }, use: 'industry', cost: 20000, alloy: 70, machinery: 8, buildable: true },
  clinic: { name: 'Dispensary', about: 'Food, gas and lenses make medicine.', cycle: 14, input: { food: 0.6, gas: 1, lenses: 0.25 }, output: { medicine: 1 }, use: 'industry', cost: 12000, alloy: 50, machinery: 3, buildable: true },
  atelier: { name: 'Atelier', about: 'Food and polymers make luxuries.', cycle: 12, input: { food: 0.6, polymers: 1 }, output: { luxuries: 1 }, use: 'industry', cost: 11000, alloy: 50, machinery: 3, buildable: true },
  habitat: { name: 'Habitat', about: 'People pay tax while they have food, fuel and circuits. Luxuries and medicine make more of them.', cycle: 20, input: { food: 3.4, fuel: 1, circuits: 0.6 }, output: {}, extra: { luxuries: 0.25, medicine: 0.2 }, use: 'people', cost: 15000, alloy: 80, buildable: true },
  shipyard: { name: 'Shipyard', about: 'Turns hull plate, arms and fuel into warships.', cycle: 120, input: { hulls: 9, arms: 6, fuel: 12, engines: 2 }, output: {}, extra: { emitters: 1.5 }, use: 'war', cost: 0, alloy: 0, buildable: false },
  civilyard: { name: 'Shipyard', about: 'Builds freighters and everything else that carries. Yours, or for sale.', cycle: 45, input: {}, output: {}, use: 'building', cost: 22000, alloy: 120, machinery: 10, buildable: true },
  depot: { name: 'Depot', about: 'Triples storage for everything handled here.', cycle: 0, input: {}, output: {}, use: 'industry', cost: 4000, alloy: 30, buildable: true },
  observatory: { name: 'Observatory', about: 'Watches the old sky. Earns insight, and half as much again with lenses.', cycle: 60, input: { circuits: 1 }, output: {}, extra: { lenses: 0.4 }, use: 'people', cost: 9000, alloy: 40, buildable: true },
  laboratory: { name: 'Laboratory', about: 'Turns circuits and lenses into insight, three times what an observatory earns.', cycle: 60, input: { circuits: 5, lenses: 2.5 }, output: {}, use: 'people', cost: 24000, alloy: 80, machinery: 8, buildable: true },
  exchange: { name: 'Trading floor', about: 'Takes 4% of every sale anybody else makes in its system.', cycle: 60, input: { circuits: 0.5 }, output: {}, use: 'people', cost: 15000, alloy: 60, buildable: true },
  academy: { name: 'Academy', about: 'Pilots who work here and commanders posted to this system learn a little every minute.', cycle: 60, input: { food: 2, circuits: 0.5 }, output: {}, use: 'people', cost: 16000, alloy: 70, machinery: 4, buildable: true },
  bastion: { name: 'Bastion', about: 'Guns that hold a system without a fleet. Uses arms, and hits harder behind shield emitters.', cycle: 60, input: { arms: 0.5 }, output: {}, extra: { emitters: 0.15 }, use: 'war', cost: 10000, alloy: 80, buildable: true },
  drydock: { name: 'Drydock', about: 'Builds your own warships from delivered goods.', cycle: 90, input: {}, output: {}, use: 'war', cost: 12000, alloy: 80, machinery: 6, buildable: true },
  nest: { name: 'Nest', about: 'It grows.', cycle: 0, input: {}, output: {}, use: 'war', cost: 0, alloy: 0, buildable: false },
};

/** What each improvement does for a module's speed. */
export const MARK_SPEED = [1, 1.25, 1.5];
export const MOST_MARKS = MARK_SPEED.length - 1;

export const SPECS: Record<SpecId, { name: string; about: string }> = {
  deep: { name: 'Deep shafts', about: 'Digs 35% more.' },
  sift: { name: 'Sifted spoil', about: 'Turns up something else as well.' },
  quick: { name: 'Double shift', about: 'Runs 35% faster.' },
  thrifty: { name: 'Closed loop', about: 'Uses 30% less for the same result.' },
  terraces: { name: 'Terraces', about: 'Room for 60% more people.' },
  arcade: { name: 'Arcade', about: 'Pays 60% more tax.' },
  long: { name: 'Long mirror', about: 'Earns 60% more insight.' },
  salon: { name: 'Open evenings', about: 'Every power thinks a little better of you with each passing minute.' },
  showroom: { name: 'Showroom', about: 'Others pay 25% more for the ships you build them.' },
  plated: { name: 'Armoury', about: 'Every warship leaves with a quarter more hull.' },
  guns: { name: 'Long guns', about: 'Hits half as hard again.' },
  walls: { name: 'Thick walls', about: 'The system takes half as long again to fall.' },
  vault: { name: 'Deep store', about: 'Holds twice as much again.' },
  berths: { name: 'Crew quarters', about: 'Room for two more workers.' },
};
const DUG: ModuleId[] = ['mine', 'harvester', 'quarry', 'skimmer', 'lode'];
/** What sifting turns up in one cycle. */
export const SIDE: Partial<Record<ModuleId, Partial<Stock>>> = {
  mine: { silicon: 1.4 }, harvester: { gas: 1.6 }, quarry: { crystal: 0.4 }, skimmer: { fuel: 0.6 }, lode: { silicon: 1.8 },
};
/** The two ways each module can go. */
export const specsFor = (id: ModuleId): [SpecId, SpecId] =>
  DUG.includes(id) ? ['deep', 'sift'] : ({
    habitat: ['terraces', 'arcade'], observatory: ['long', 'salon'], civilyard: ['quick', 'showroom'], drydock: ['quick', 'plated'], bastion: ['guns', 'walls'], depot: ['vault', 'berths'],
  } as Partial<Record<ModuleId, [SpecId, SpecId]>>)[id] ?? ['quick', 'thrifty'];

/** What a station can grow into. `level` is what its manager has to have reached first. */
export const SIZES: { name: string; slots: number; level: number; credits: number; goods: Partial<Stock> }[] = [
  { name: 'Platform', slots: 4, level: 0, credits: 0, goods: {} },
  { name: 'Wharf', slots: 5, level: 1, credits: 8000, goods: { alloy: 120, machinery: 6 } },
  { name: 'Hub', slots: 6, level: 2, credits: 25000, goods: { alloy: 250, machinery: 15, circuits: 40 } },
  { name: 'Citadel', slots: 8, level: 4, credits: 70000, goods: { alloy: 500, machinery: 40, circuits: 100, hulls: 40 } },
];

export const WARSHIP_COST: Record<WarshipKind, { goods: Partial<Stock>; credits: number }> = {
  cutter: { goods: { hulls: 4, arms: 3, fuel: 6, engines: 2 }, credits: 900 },
  frigate: { goods: { hulls: 9, arms: 6, fuel: 12, engines: 2 }, credits: 1500 },
  lancer: { goods: { hulls: 9, arms: 10, fuel: 12, engines: 2, lenses: 3 }, credits: 2600 },
  destroyer: { goods: { hulls: 20, arms: 14, fuel: 20, engines: 5, emitters: 4 }, credits: 4500 },
  tender: { goods: { hulls: 12, arms: 2, fuel: 20, engines: 3, machinery: 6 }, credits: 3000 },
  cruiser: { goods: { hulls: 52, arms: 36, fuel: 45, engines: 12, emitters: 11 }, credits: 14000 },
};
export const WARSHIP_IDS = Object.keys(WARSHIP_COST) as WarshipKind[];
/** Seconds on the slip. */
export const WARSHIP_SECONDS: Record<WarshipKind, number> = { cutter: 45, frigate: 75, lancer: 90, destroyer: 130, tender: 90, cruiser: 280 };

/** What each class is for. */
export const CLASS: Partial<Record<ShipKind, { about: string; weight: number; big?: boolean }>> = {
  cutter: { about: 'Quick and cheap. Tears up lancers, corsairs and drones, and barely scratches big ships.', weight: 0.6 },
  frigate: { about: 'Good at everything, best at nothing.', weight: 1 },
  lancer: { about: 'One great gun with a long reach. Made for destroyers, cruisers and broodships.', weight: 1.4 },
  destroyer: { about: 'Breaks cutters and frigates. Fears lancers.', weight: 3, big: true },
  tender: { about: 'Hardly a gun aboard. Mends the ships around it, even in a fight.', weight: 1.2 },
  cruiser: { about: 'A fleet in one hull, and as slow as one.', weight: 8, big: true },
  corsair: { about: '', weight: 0.9 },
  drone: { about: '', weight: 0.5 },
  brood: { about: '', weight: 3.5, big: true },
};
/** How much harder one class hits another. Whatever is missing counts as one. */
export const VERSUS: Partial<Record<ShipKind, Partial<Record<ShipKind, number>>>> = {
  cutter: { lancer: 1.8, corsair: 1.5, drone: 1.5, tender: 1.3, destroyer: 0.5, cruiser: 0.45, brood: 0.5 },
  destroyer: { cutter: 1.5, frigate: 1.35, drone: 1.25, corsair: 1.3 },
  lancer: { destroyer: 2.2, cruiser: 2.2, brood: 2.4, cutter: 0.5, drone: 0.6, corsair: 0.6 },
  brood: { cutter: 1.2, frigate: 1.2 },
};
export const versus = (a: ShipKind, b: ShipKind) => VERSUS[a]?.[b] ?? 1;
/** Hull a tender mends every second. */
export const TENDS = 5;

/** Spare parts every working module gets through in a minute. */
const WEAR = 0.06;
/** Optional goods, in a fixed order: `StationModule.had` keeps one bit for each. */
export const EXTRAS = ['machinery', 'luxuries', 'medicine', 'lenses', 'emitters'] as const satisfies WareId[];
export const had = (m: { had?: number }, ware: (typeof EXTRAS)[number]) => ((m.had ?? 0) & (1 << EXTRAS.indexOf(ware))) !== 0;
for (const [id, def] of Object.entries(MODULES)) if (def.cycle && id !== 'machine') def.extra = { machinery: (WEAR * def.cycle) / 60, ...def.extra };

/** What a hull takes. `fee` is the yard's own work, and `price` what an outside yard starts from. */
export const CIVIL: Record<CivilKind, { goods: Partial<Stock>; seconds: number; fee: number; price: number; about: string; only?: WareId[] }> = {
  courier: { goods: { hulls: 2, engines: 2, machinery: 1 }, seconds: 35, fee: 500, price: 2400, about: 'Small and very quick. Best with dear goods.' },
  freighter: { goods: { hulls: 3, engines: 1, machinery: 1 }, seconds: 45, fee: 500, price: 1900, about: 'Does everything, none of it badly.' },
  tanker: { goods: { hulls: 6, engines: 2, machinery: 2 }, seconds: 75, fee: 900, price: 5200, about: 'Carries ice, gas and fuel, and a great deal of it.', only: ['ice', 'gas', 'fuel'] },
  hauler: { goods: { hulls: 8, engines: 3, machinery: 3 }, seconds: 90, fee: 1200, price: 6500, about: 'Slower than a freighter, with room for more.' },
  bulker: { goods: { hulls: 14, engines: 4, machinery: 5 }, seconds: 130, fee: 2000, price: 11000, about: 'Raw goods and alloy by the mountain. It takes its time.', only: ['ore', 'ice', 'silicon', 'gas', 'crystal', 'alloy'] },
};
export const CIVIL_IDS = Object.keys(CIVIL) as CivilKind[];
/** What a yard that sells to anyone will build. The rest takes a yard of your own. */
export const COMMON: CivilKind[] = ['freighter', 'hauler'];
export const FITS: Record<FitId, { name: string; about: string; goods: Partial<Stock> }> = {
  tuned: { name: 'Second engine', about: '25% faster', goods: { engines: 1, fuel: 5 } },
  racks: { name: 'Loading racks', about: '25% more room', goods: { machinery: 2, alloy: 10 } },
  shielded: { name: 'Shields', about: 'twice the hull, and pirates mostly fail to board', goods: { emitters: 1 } },
};
export const FIT_IDS = Object.keys(FITS) as FitId[];

export const SHIP_STATS: Record<ShipKind, { name: string; speed: number; hold: number; hp: number; dps: number; range: number }> = {
  freighter: { name: 'Freighter', speed: 12, hold: 40, hp: 60, dps: 0, range: 0 },
  hauler: { name: 'Hauler', speed: 9.5, hold: 100, hp: 110, dps: 0, range: 0 },
  courier: { name: 'Courier', speed: 21, hold: 24, hp: 45, dps: 0, range: 0 },
  tanker: { name: 'Tanker', speed: 10.5, hold: 150, hp: 90, dps: 0, range: 0 },
  bulker: { name: 'Bulk hauler', speed: 7.5, hold: 260, hp: 180, dps: 0, range: 0 },
  cutter: { name: 'Cutter', speed: 17, hold: 0, hp: 65, dps: 4.6, range: 20 },
  frigate: { name: 'Frigate', speed: 12, hold: 0, hp: 100, dps: 6, range: 26 },
  lancer: { name: 'Lancer', speed: 10, hold: 0, hp: 85, dps: 9, range: 44 },
  destroyer: { name: 'Destroyer', speed: 9, hold: 0, hp: 330, dps: 16, range: 34 },
  tender: { name: 'Tender', speed: 11, hold: 0, hp: 170, dps: 1, range: 24 },
  cruiser: { name: 'Cruiser', speed: 7.5, hold: 0, hp: 900, dps: 42, range: 38 },
  corsair: { name: 'Corsair', speed: 14, hold: 40, hp: 90, dps: 5, range: 20 },
  drone: { name: 'Drone', speed: 13, hold: 0, hp: 55, dps: 4, range: 20 },
  brood: { name: 'Broodship', speed: 7, hold: 0, hp: 480, dps: 17, range: 28 },
};
export const isWarship = (k: ShipKind) => SHIP_STATS[k].dps > 0;
/** A sound hull, shields and all. */
export const hullOf = (s: { kind: ShipKind; fit?: FitId }) => SHIP_STATS[s.kind].hp * (s.fit === 'shielded' ? (isWarship(s.kind) ? 1.25 : 2) : 1);
export const carries = (k: ShipKind, ware: WareId) => CIVIL[k as CivilKind]?.only?.includes(ware) ?? true;

export const SECTOR_RADIUS = 100;
/** Where stations may stand, relative to the sector centre. */
export const SLOTS: Vec[] = [
  { x: -46, y: -30 }, { x: 44, y: -34 }, { x: 52, y: 26 }, { x: -50, y: 30 }, { x: 2, y: 56 }, { x: 0, y: -62 },
];

export const TUNING = {
  startCredits: 200,
  jumpSeconds: 3,
  dockSeconds: 3,
  repairSeconds: 60,
  /** Share of a wrecked freighter's price the salvage crew charges. */
  salvageFee: 0.08,
  pilotCost: 1500,
  stationCost: 6000,
  stationAlloy: 30,
  /** nth purchase costs `base * n ^ this`. */
  growth: 0.5,
  fleetCap: 9,
  captureSeconds: 80,
  /** Arms a warship uses per minute in service, and how much more in battle. */
  armsUpkeep: 0.35,
  fuelUpkeep: 0.6,
  battleArms: 5,
  /** Hull plate to mend a frigate's worth of damage. */
  mendHulls: 2,
  hostileAt: -30,
  trustedAt: 15,
  friendAt: 60,
  pilotLevels: [0, 6, 18, 40, 80, 150],
  gate: { fuel: 240, alloy: 240, circuits: 60 } as Partial<Stock>,
  outerGate: { fuel: 400, alloy: 400, circuits: 140, arms: 60 } as Partial<Stock>,
  gateCredits: 15000,
  outerGateCredits: 40000,
  crown: [
    { alloy: 600, fuel: 400 },
    { alloy: 800, circuits: 400, machinery: 80, fuel: 600 },
    { hulls: 400, circuits: 400, lenses: 150, emitters: 60, fuel: 1000 },
  ] as Partial<Stock>[],
  crownCredits: 60000,
  /** What a great work takes, whichever it is. */
  workCredits: 150000,
  workGoods: { alloy: 1000, circuits: 400, hulls: 200, machinery: 100 } as Partial<Stock>,
  /** Cargoes that make a name for a raider. */
  toll: 120,
  dominion: 12,
  dominionCities: 2,
  concordMinutes: 15,
  /** Share of every sale around it that a trading floor keeps. */
  floorCut: 0.04,
  /** Share of the galaxy's output that makes a monopoly. */
  exchange: 0.5,
  /** Credits a minute, times the square of how many stations there are to run. */
  overhead: 6,
  habitatTax: 260,
  /** Credits a minute for each player warship. */
  navyPay: { cutter: 7, frigate: 12, lancer: 18, destroyer: 35, tender: 15, cruiser: 90 } as Record<WarshipKind, number>,
};

export const PILOT_NAMES = ['Ansa Korr', 'Dov Teller', 'Imre Vance', 'Sefa Loun', 'Pell Okoro', 'Marit Hsu', 'Jonah Reck', 'Tamsin Ild', 'Bao Ferreira', 'Kit Osei', 'Runa Dahl', 'Emeka Strand', 'Lio Marsh', 'Vesna Hart', 'Oren Pike', 'Suri Blom', 'Hale Odum', 'Nadia Quill', 'Teo Marchetti', 'Wren Abara', 'Idris Kell', 'Noor Vasquez', 'Petra Lund', 'Cass Adeyemi', 'Juno Hartley', 'Milo Tran', 'Greta Solis', 'Femi Rourke', 'Alba Winter', 'Tove Nakamura', 'Rafi Stone', 'Ilse Moran'];
export const SHIP_NAMES = ['Patient Margin', 'Second Breakfast', 'Lesser Evil', 'Warm Regards', 'Net Thirty', 'Honest Mistake', 'Fair Wind', 'Paper Moon', 'Loose Change', 'Kind Stranger', 'Small Hours', 'Good Neighbour', 'Slow Applause', 'Plan B', 'Heavy Weather', 'Borrowed Time', 'Mostly Harmless Cargo', 'Even Keel', 'Late Fee', 'Quiet Sunday', 'Second Opinion', 'Spare Key', 'Civil Twilight', 'No Refunds', 'Local Celebrity', 'Fresh Paint', 'Minor Detail', 'Early Bird', 'Common Sense', 'Soft Landing', 'Unlikely Story', 'Good Intentions', 'Tuesday', 'Open Question', 'Rough Estimate', 'Last Biscuit', 'Hearsay', 'Slight Detour', 'House Blend', 'Plain Sailing'];
export const WARSHIP_NAMES = ['Last Word', 'Firm Handshake', 'Collections', 'No Further Questions', 'Final Notice', 'Strongly Worded', 'Due Process', 'Closing Argument', 'Reasonable Force', 'Open Door', 'Terms Apply', 'House Rules'];
export const STATION_NAMES = ['First Light', 'Candlewick', 'Tallow House', 'Wickfield', 'Sconce', 'Tinderbox', 'Beacon Row', 'Afterglow', 'Kindling', 'Lampblack', 'Matchlock', 'Hearthside', 'Glowworm', 'Taper', 'Snuffer’s End', 'Brightwork'];
