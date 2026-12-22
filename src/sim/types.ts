/** Everything in here is plain JSON: a world is saved by stringifying it. */

export type RawId = 'ore' | 'ice' | 'silicon' | 'gas' | 'crystal';
export type WareId = RawId | 'alloy' | 'fuel' | 'food' | 'polymers' | 'circuits' | 'lenses'
  | 'medicine' | 'luxuries' | 'machinery' | 'engines' | 'emitters' | 'hulls' | 'arms';
export type PowerId = 'compact' | 'wrights' | 'orchid' | 'choir';
export type FactionId = PowerId | 'free' | 'player' | 'rival' | 'pirate' | 'swarm';
export type SectorId = string;
export type ModuleId =
  | 'mine' | 'harvester' | 'quarry' | 'skimmer' | 'lode' | 'smelter' | 'refinery' | 'farm' | 'polymer' | 'fab' | 'lens'
  | 'foundry' | 'platers' | 'machine' | 'engine' | 'emitter' | 'clinic' | 'atelier'
  | 'habitat' | 'shipyard' | 'civilyard' | 'depot' | 'observatory' | 'laboratory' | 'exchange' | 'academy' | 'bastion' | 'drydock' | 'nest';

export type Stock = Record<WareId, number>;
export interface Vec { x: number; y: number }

/* ---------- the map, generated once per game ---------- */

export type Region = 'heart' | 'free' | 'open' | 'power' | 'dark';

export interface SectorDef {
  id: SectorId;
  name: string;
  about: string;
  at: Vec;
  region: Region;
  /** Never changes hands. */
  core: boolean;
  /** Fields worth mining, and how rich they are. */
  fields: Partial<Record<RawId, number>>;
  planet: string;
  /** Varies planets that share a look. 0..1. */
  shade: number;
  /** Something old is here for whoever charts it. */
  ruins: boolean;
}

export interface Link { id: string; a: SectorId; b: SectorId; dormant: boolean }
export interface Galaxy { sectors: Record<SectorId, SectorDef>; links: Link[] }

/* ---------- things in it ---------- */

export interface Sector {
  id: SectorId;
  owner: FactionId | null;
  /** Capture progress of `claimant` over `owner`, 0..1. */
  claim: number;
  claimant: FactionId | null;
  discovered: boolean;
  /** Tick of the last shot fired here. */
  lastFight: number;
  /** Tick it last changed hands. */
  since: number;
}

export interface StationModule {
  id: ModuleId;
  /** 0..1 through the current production cycle. */
  progress: number;
  running: boolean;
  /** What this module really yields next to its recipe: a rich field gives more. Missing means one. */
  rich?: number;
  /** Which extras the running cycle got, one bit for each in the order of `EXTRAS`. */
  had?: number;
  /** The ship on this slip. */
  building?: Order;
  /** Times it has been improved. The second time it also picks something to be good at. */
  mark?: number;
  spec?: SpecId;
  /** How fast it runs and how much it uses, next to its recipe. Worked out by `refresh`. Missing means one. */
  speed?: number;
  thrift?: number;
}

/** What a module can turn into, once. */
export type SpecId = 'deep' | 'sift' | 'quick' | 'thrifty' | 'terraces' | 'arcade' | 'long' | 'salon' | 'showroom' | 'plated' | 'guns' | 'walls' | 'vault' | 'berths';

/* ---------- who runs a station ---------- */

export type FieldId = 'foreman' | 'harbour' | 'bursar';
export type PerkId = 'brisk' | 'sparing' | 'digger' | 'refiner' | 'maker' | 'tinkerer'
  | 'stevedore' | 'swift' | 'dispatcher' | 'mentor' | 'roster' | 'stores' | 'haggler'
  | 'landlord' | 'kindly' | 'curious' | 'warden' | 'host' | 'solo' | 'builder';
/** `offers` is their whole career, two choices to a level, known from the day they apply. */
export interface Manager { name: string; field: FieldId; xp: number; level: number; offers: [PerkId, PerkId][]; perks: PerkId[] }
/** What a manager has the station's ships do first. */
export type PolicyId = 'even' | 'stock' | 'sell' | 'family';

/** Goods still to be delivered before a thing exists. */
export interface Project {
  kind: 'station' | 'module' | 'upgrade' | 'expand' | 'gate' | 'crown' | 'work';
  focus?: FocusId;
  module?: ModuleId;
  /** Which module is being improved, and into what. */
  at?: number;
  spec?: SpecId;
  link?: string;
  need: Partial<Stock>;
  got: Partial<Stock>;
}

export type WarshipKind = 'cutter' | 'frigate' | 'lancer' | 'destroyer' | 'tender' | 'cruiser';
export type CivilKind = 'courier' | 'freighter' | 'tanker' | 'hauler' | 'bulker';
/** The one thing a yard can do to a hull before it leaves. */
export type FitId = 'tuned' | 'racks' | 'shielded';
/** A ship somebody wants. `paid` is what changed hands for it, and goes back if the yard is lost. */
export interface Order { id: number; kind: WarshipKind | CivilKind; fit?: FitId; for: FactionId; paid: number; task?: Task }
/** What a ship of the player's does as soon as it is built. A freighter with a task comes with a pilot. */
export interface Task { post?: number; order?: PilotOrder; wing?: number }

export interface Station {
  id: number;
  name: string;
  owner: FactionId;
  sector: SectorId;
  slot: number;
  x: number;
  y: number;
  modules: StationModule[];
  stock: Stock;
  cap: Stock;
  /** Goods promised to ships on their way to collect. */
  outgoing: Stock;
  /** Goods on their way here. */
  incoming: Stock;
  project: Project | null;
  /** Ships ordered here and not yet begun, oldest first. Yards and drydocks each take their own kind. */
  queue: Order[];
  /** A yard of the player's that builds for anyone who asks. */
  open?: boolean;
  /** Times it has been expanded. */
  size?: number;
  manager?: Manager;
  policy?: PolicyId;
  /** How many workers the manager keeps here, and of what kind. They order the missing ones themselves. */
  roster?: { kind: CivilKind; n: number };
  /** What this station adds to its asking prices. Worked out by `refresh`. Missing means one. */
  markup?: number;
}

export type PathNode =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'jump'; to: SectorId };

export interface Job { ware: WareId; qty: number; from: number; to: number }

/** `sell:<power>` sells only to that power. */
export type PilotOrder = 'free' | 'contracts' | 'supply' | 'build' | `sell:${PowerId}`;

export interface Pilot { name: string; level: number; xp: number; order: PilotOrder }

export type ShipPhase = 'idle' | 'toSource' | 'loading' | 'toDest' | 'unloading' | 'scouting' | 'repair' | 'fleet';
export type ShipKind = CivilKind | WarshipKind | 'corsair' | 'drone' | 'brood';

export interface Ship {
  id: number;
  kind: ShipKind;
  fit?: FitId;
  name: string;
  owner: FactionId;
  sector: SectorId;
  x: number;
  y: number;
  hp: number;
  phase: ShipPhase;
  path: PathNode[];
  /** Seconds left of loading, repair or the current jump. */
  timer: number;
  jump: { from: SectorId; to: SectorId } | null;
  /** `cost` is still owed for the goods: they are settled when they sell. */
  cargo: { ware: WareId; qty: number; cost: number } | null;
  job: Job | null;
  pilot: Pilot | null;
  /** Ship id being shot at, for tracers. */
  target: number | null;
  /** The station of the player's this ship works for. Its manager picks the jobs. */
  post?: number;
  /** The player's warships: which wing they fly in. */
  wing?: number;
  /** Searches in a row that found nothing. A pilot with no work asks less and less often. */
  misses?: number;
  earned: number;
  trips: number;
}

/* ---------- politics ---------- */

export interface Fleet {
  mode: 'muster' | 'attack' | 'defend';
  objective: SectorId | null;
  threshold: number;
  /** Tick before which the fleet will not attack again. */
  restUntil: number;
  /** 0..1, how well armed the fleet is. An empty magazine halves its guns. */
  supply: number;
}

export interface Power {
  id: PowerId;
  treasury: number;
  /** What the player means to them, -100..100. */
  standing: number;
  /** Open war with the player. */
  feud: boolean;
  /** 0..100 and over: how much of a war with the player they have had enough of. */
  strain: number;
  ruler: Ruler;
  /** Things they owe the player. */
  favours: number;
  fleet: Fleet;
}

export type TemperId = 'proud' | 'greedy' | 'weary' | 'curious' | 'fierce';
/** What a ruler is after. `got` only counts for wants that fill up over time. */
export interface Want { kind: 'goods' | 'humble' | 'quiet' | 'hunt' | 'claim' | 'dark' | 'gate'; need: number; got: number; ware?: WareId; foe?: PowerId; sector?: SectorId }
export interface Ruler { name: string; temper: TemperId; want: Want; /** Tick at which somebody else takes over. */ until: number }

export type TreatyId = 'supply' | 'ports' | 'embargo' | 'defence';
export interface Treaty { power: PowerId; kind: TreatyId; since: number; got: number; need: number; due: number; ware?: WareId; foe?: PowerId; missed?: number }

export interface Relation {
  a: PowerId;
  b: PowerId;
  war: boolean;
  /** At peace, tension rising to 100. At war, will to fight falling to 0. */
  heat: number;
  since: number;
}

export interface Contract {
  id: number;
  station: number;
  ware: WareId;
  need: number;
  got: number;
  /** Delivered by the rival, who is after the same bonus. */
  theirs: number;
  reward: number;
  insight: number;
  expires: number;
}

export type EventKind = 'war' | 'trade' | 'build' | 'pilot' | 'danger' | 'gate' | 'explore' | 'peace' | 'swarm' | 'rival';
export interface GameEvent { id: number; tick: number; kind: EventKind; text: string; sector?: SectorId }

/** Where goods went, for the economy screen. */
export type Use = 'people' | 'industry' | 'war' | 'building';
/** `short` is what stood still for want of it: demand nobody met. */
export type Flows = { made: Stock; short: Stock } & Record<Use, Stock>;

/** One set of figures at three grains: the last hour, the last six, and the whole game. Oldest row first. */
export interface Run { hour: number[][]; shift: number[][]; whole: number[][] }
/** Goods through one system this minute. */
export type Tally = Record<'made' | 'used' | 'short' | 'came' | 'left', Stock>;
/** The player's money this minute, by what it was for. `by` is what each good brought in, less what it cost. */
export interface Till { sales: number; taxes: number; bonuses: number; ships: number; goods: number; offices: number; crews: number; by: Stock; from: { credits: number; revenue: number; goodsCost: number } }
export interface Mark { tick: number; kind: 'war' | 'peace' | 'swarm'; text: string }
export interface Books {
  /** Minutes written down so far, and how many of them one row of `whole` covers. */
  minutes: number;
  every: number;
  goods: Record<WareId, Run>;
  /** Keyed `system:good`. */
  places: Record<string, Run>;
  money: Run;
  earned: Run;
  marks: Mark[];
}

export interface Stats {
  revenue: number;
  goodsCost: number;
  trips: number;
  delivered: Stock;
  captures: number;
  contracts: number;
  /** Ships the player's yards have built for others. */
  sold: number;
  shipsLost: number;
  kills: number;
  /** Cargoes the player's wings have taken. */
  prizes: number;
  /** Peaces signed on the player's terms. */
  dictated: number;
}

/* ---------- the player's fleet ---------- */

export type WingOrder = 'guard' | 'defend' | 'escort' | 'raid' | 'blockade' | 'campaign';
/** How long ships of a wing stay in a fight. */
export type StanceId = 'careful' | 'steady' | 'bitter';
export type DrillId = 'broadside' | 'screen' | 'forced' | 'plunder' | 'quarter' | 'storm' | 'pack' | 'anvil' | 'marksman' | 'surgeon' | 'lamplighter' | 'homeguard';
export type KnackId = 'bold' | 'careful' | 'thrifty' | 'hunter';
/** What every station does unless told otherwise: ships to keep, whether to hire a manager, and who picks what they learn. */
export interface House { workers: { kind: CivilKind; n: number }; hire: boolean; lessons: boolean }
/** `offers` is two choices to a level, known from the first day. */
export interface Commander { name: string; knack: KnackId; xp: number; offers: [DrillId, DrillId][]; drills: DrillId[] }
export interface Wing {
  id: number;
  name: string;
  /** Where the player sent it, and where it is needed right now. They differ only for escorts. */
  at: SectorId;
  post: SectorId;
  order: WingOrder;
  commander: Commander;
  /** Tick before which it will not board another ship. */
  restUntil: number;
  prizes: number;
  stance: StanceId;
  /** What the wing should consist of. */
  roll: Partial<Record<WarshipKind, number>>;
  /** Drydocks replace whatever is missing from the roll, as long as there is money. */
  refill: boolean;
  /** Who a campaign is against, and whether the wing is gathering for the next step or on its way. */
  foe?: PowerId | 'swarm';
  phase?: 'gather' | 'advance';
}

/** A fight the player's warships were in. `ours` and `theirs` count hulls that went in and that were lost. */
export interface Battle {
  id: number;
  sector: SectorId;
  foe: FactionId;
  from: number;
  /** Tick of the last shot. */
  last: number;
  over: boolean;
  won?: boolean;
  wings: string[];
  ours: { sent: Partial<Record<ShipKind, number>>; lost: Partial<Record<ShipKind, number>> };
  theirs: { sent: Partial<Record<ShipKind, number>>; lost: Partial<Record<ShipKind, number>> };
  /** Ids of everyone seen so far, while it lasts. */
  seen: number[];
}

/** Things that are true of one galaxy and not of the next. */
export type QuirkId = 'pirates' | 'winter' | 'seams' | 'early' | 'truce' | 'grudge' | 'ruins' | 'crowded';

export type VictoryId = 'crown' | 'concord' | 'dominion' | 'dawn' | 'exchange' | 'toll';

export type OriginId = 'captain' | 'privateer' | 'heir' | 'keeper' | 'steward';

/* ---------- people ---------- */

export type FocusId = 'market' | 'works' | 'archive' | 'yards' | 'stronghold';
export type TraitId = 'beloved' | 'frugal' | 'driven' | 'learned' | 'veteran' | 'shipwright' | 'vain' | 'gruff' | 'idle' | 'trusting';
export interface Governor { name: string; gift: TraitId; flaw: TraitId }
export interface Colony {
  /** Thousands. */
  people: number;
  /** 0..1: how well the habitats have been running lately. */
  fed: number;
  /** Share of its habitats that have luxuries, and medicine. 0..1. */
  joy: number;
  health: number;
  focus: FocusId | null;
  governor: Governor | null;
}

export interface World {
  version: number;
  seed: number;
  rng: number;
  tick: number;
  nextId: number;
  galaxy: Galaxy;
  /** Dormant links that burn again. */
  lit: string[];
  credits: number;
  insight: number;
  tech: string[];
  /** Times the last star of each constellation has been lit. */
  refined: Record<string, number>;
  /** Stars to light next, in order. A fork that has been decided reads `id:0` or `id:1`. */
  plan: string[];
  sectors: Record<SectorId, Sector>;
  stations: Station[];
  ships: Ship[];
  powers: Record<PowerId, Power>;
  relations: Relation[];
  /** Rules for every station at once. */
  house: House;
  /** Which goods the player's ships have sold at each station, a bit for every good. */
  sold: Record<number, number>;
  /** Systems the player took from the powers by force, and how the powers feel about that: calm, uneasy, or in league. */
  seized: SectorId[];
  league: 0 | 1 | 2;
  /** `pact`: the four powers have stopped shooting each other to shoot at this instead. */
  hive: { fleet: Fleet; wakeAt: number; awake: boolean; grown: number; pact: boolean };
  /** Systems the player holds or held. A lost one is remembered, and waits. */
  colonies: Record<SectorId, Colony>;
  /** Great works that stand, and where. One of each kind in the galaxy. */
  works: Partial<Record<FocusId, SectorId>>;
  /** People who would like to govern something. */
  court: Governor[];
  /** People who would like to run a station. */
  hands: Manager[];
  /** The other company. */
  rival: { credits: number; bought: boolean };
  /** The player's warships. There is always at least one wing. */
  navy: { supply: number; wings: Wing[] };
  /** The latest fights, oldest first. */
  battles: Battle[];
  /** Enemy systems no trade gets into or out of. */
  blockades: SectorId[];
  /** `loot` is what the haven holds, in credits. */
  pirates: { loot: number; prowl: SectorId | null; terms: 'none' | 'paid' | 'kin'; returnAt: number; siege: number };
  quirks: QuirkId[];
  /** Null until the player has said who they are. Time waits for that. */
  origin: OriginId | null;
  treaties: Treaty[];
  contracts: Contract[];
  story: { id: string; sector: SectorId | null } | null;
  told: string[];
  crown: number;
  peaceSince: number | null;
  victory: VictoryId[];
  events: GameEvent[];
  stats: Stats;
  /** Cumulative trading profit at the end of each recent minute, newest last. */
  history: number[];
  /** Systems held by each of `SIDES`, one row every `every` minutes, oldest first. */
  chronicle: { every: number; rows: number[][] };
  flows: Flows;
  /** Per-minute flows, newest last. */
  ledger: Flows[];
  tally: Record<SectorId, Tally>;
  till: Till;
  books: Books;
  finery: Finery;
}

/** What the player has spent on show. Nothing in the simulation depends on it. */
export interface Finery {
  own: string[];
  /** `share` is the part of each minute's profit that goes to it. `of` is empty until the first credit. */
  statue: { of: string; paid: number; share: number };
  /** Credits given to the foundation out of this game. */
  given: number;
}

/** One-tick happenings the renderer and audio react to. Never saved. */
export type Signal =
  | { type: 'explosion'; x: number; y: number; owner: FactionId; big: boolean }
  | { type: 'income'; x: number; y: number; amount: number; ship: number }
  | { type: 'boarded'; x: number; y: number; by: 'pirate' | 'player' }
  | { type: 'capture'; sector: SectorId; by: FactionId; from: FactionId | null }
  | { type: 'discover'; sector: SectorId }
  | { type: 'built'; station: number }
  | { type: 'claim'; sector: SectorId }
  | { type: 'ignite'; link: string; by: FactionId }
  | { type: 'contract'; id: number }
  | { type: 'crown'; stage: number }
  | { type: 'work'; sector: SectorId }
  | { type: 'statue'; stage: number }
  | { type: 'grown'; sector: SectorId; rank: number }
  | { type: 'victory'; id: VictoryId }
  | { type: 'event'; event: GameEvent };
