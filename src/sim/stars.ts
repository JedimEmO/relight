import { MODULES, SHIP_STATS, WARES } from './data';
import type { ModuleId, OriginId, PowerId, ShipKind, WareId, World } from './types';

/**
 * Everything there is to learn: 240 stars in eight constellations round a ring.
 * A star can be lit when one next to it is. Forks and keystones are choices for good.
 *
 * Rows are written ring by ring, from the inside out and from left to right, so neighbours on the page are
 * neighbours in the sky. An effect is `what amount`, in per cent unless `FLAT` says otherwise.
 * Text before a `|` is for things no number can say, and starts with a star.
 */

export type HouseId = 'trade' | 'industry' | 'people' | 'light' | 'courts' | 'shadows' | 'war' | 'yards';
type Plain = [id: string, name: string, does: string];
type Fork = [id: string, a: string, doesA: string, b: string, doesB: string];
type Row = Plain | Fork;

export const HOUSES: Record<HouseId, { name: string; about: string; hue: string; endless: { name: string; does: string }; rings: Row[][] }> = {
  trade: {
    name: 'The Scales', about: 'Ships, prices and other people’s money', hue: '#ffd27a', endless: { name: 'Sharper margins', does: 'sale 2' },
    rings: [
      [['holds', 'Packed holds', 'hold 25']],
      [['drives', 'Tuned drives', 'fly 20'], ['brokers', 'Brokers', 'sale 8'], ['handshakes', 'Handshakes', 'pilotfee 25; contract 10']],
      [['parcels', 'Small parcels', 'hold.courier 30; fly.courier 10'], ['roads', 'Long haul', 'reach 1', 'Short hops', 'fly 8; dock 15'], ['print', 'Fine print', 'contract 25'], ['tonne', 'By the tonne', 'sale.raw 12'], ['shelves', 'Deep shelves', 'store 25']],
      [['bottles', 'Full bottles', 'hold.tanker 25'], ['first', 'Freight first', 'hold 12', 'Post first', 'contract 40'], ['ledgers', 'Shared ledgers', 'reach 1; school 100'], ['exchange', 'The trading floor', '*You can build trading floors, which take a cut of everything delivered in their system.'], ['shops', 'Fine goods', 'sale.luxuries 25; sale.medicine 25', 'Dry goods', 'sale.food 20; sale.fuel 20'], ['parts', 'Parts dealers', 'sale.circuits 12; sale.polymers 12'], ['seats', 'Good seats', 'lore 1']],
      [['cranes', 'Crane crews', 'dock 35'], ['insurance', 'Insurance', '*Towing is free, and nobody asks you to pay for cargo that was lost.'], ['retainers', 'Retainers', 'school 50; pilotfee 20', 'Old hands', 'veteran 1'], ['buyout', 'A hostile offer', '*You can buy out Palehand & Daughters.'], ['orders', 'Works orders', 'sale.machinery 15; sale.engines 15'], ['bell', 'A second bell', 'floor 40']],
      [['roof', 'Stacked to the roof', 'hold.hauler 20; hold.bulker 20'], ['account', 'Own account', 'sale 6', 'Open books', 'contract 30; lore 1'], ['manners', 'Better manners', 'sale 5'], ['sparks', 'Glass and sparks', 'sale.emitters 20; sale.lenses 20'], ['oneledger', 'One ledger fewer', 'overhead 12']],
      [['tramps', 'No fixed address', '*Ships without a post carry 40% more and fly 15% faster. Ships that work for a station carry 25% less.'], ['timetable', 'The timetable', '*Ships that work for a station carry 40% more and fly 15% faster. All the others carry 25% less.']],
    ],
  },
  industry: {
    name: 'The Anvil', about: 'Digging, making and somewhere to do it', hue: '#ff9a5a', endless: { name: 'Finer tolerances', does: 'run 3' },
    rings: [
      [['lean', 'Lean lines', 'run 20']],
      [['pumps', 'Better pumps', 'yield.mine 15; yield.harvester 15'], ['machine', 'Machine shops', '*You can build machine shops.'], ['prefab', 'Prefab decks', 'build 25']],
      [['lode', 'Crystal lodes', '*You can build crystal lodes.'], ['floors', 'Hot floors', 'run.smelter 25; run.refinery 25', 'Cold floors', 'save.smelter 20; save.refinery 20'], ['polymer', 'Polymers', '*You can build polymer plants.'], ['spares', 'Spares everywhere', 'oil 8'], ['hub', 'Hubs', '*Your wharves can grow into hubs, with room for six modules.']],
      [['drills', 'Deep drills', 'yield.dig 30'], ['cream', 'Skim the rich', 'yield.skimmer 30; yield.lode 30', 'Take it all', 'yield.quarry 25; yield.harvester 25'], ['lens', 'Lens works', '*You can build lens works.'], ['clean', 'Clean rooms', 'run.fab 20; yield.fab 10'], ['green', 'Greenhouses', 'yield.farm 30', 'Night farms', 'run.farm 20; save.farm 25'], ['specs', 'Specialities', '*A module can be improved a second time, and gets good at something.'], ['annex', 'Annexes', 'slots 1']],
      [['seams', 'Double seams', 'run.mine 20; run.quarry 20'], ['engine', 'Engine works', '*You can build engine works.'], ['casting', 'Fine casting', 'yield.refined 10', 'Quick casting', 'run.refined 15'], ['emitter', 'Emitter labs', '*You can build emitter labs.'], ['toolroom', 'The tool room', 'yield.machine 20; run.machine 10'], ['scaffold', 'Standing scaffolds', 'goods 20']],
      [['melt', 'Waste not', 'save 8'], ['line', 'Assembly line', 'run.finished 15', 'Masterwork', 'yield.finished 12'], ['automata', 'Patient machines', 'run.engine 15; run.emitter 15'], ['citadel', 'Citadels', '*Your hubs can grow into citadels, with room for eight modules.'], ['annex2', 'Annexes to annexes', 'slots 1']],
      [['cathedral', 'One great house', '*Hubs and citadels run 30% faster and hold two modules more. Every station after your fourth counts twice in your running costs.'], ['cottage', 'Many small rooms', '*Running costs fall by 60%. None of your stations can grow past a wharf again.']],
    ],
  },
  people: {
    name: 'The Hearth', about: 'Homes, towns and who runs them', hue: '#ff8f9c', endless: { name: 'Kinder winters', does: 'tax 1; grow 3' },
    rings: [
      [['welcome', 'Open arms', 'grow 25']],
      [['canteens', 'Shared kitchens', 'save.habitat 15'], ['bunks', 'Better bunks', 'room 15'], ['schools', 'Evening schools', 'craft 25; school 25']],
      [['atelier', 'Ateliers', '*You can build ateliers, for luxuries.'], ['days', 'Market days', 'tax 10', 'Feast days', 'grow 30'], ['clinic', 'Dispensaries', '*You can build dispensaries, for medicine.'], ['guilds', 'Guilds', 'hire 30; wages 20'], ['discretion', 'Discretion', '*What is wrong with your governors counts for half.']],
      [['looms', 'Busy looms', 'run.atelier 20'], ['towers', 'High towers', 'room 25', 'Wide streets', 'tax 10'], ['council', 'Town councils', 'focus 25'], ['works', 'Great works', '*A city can raise something nobody else has.'], ['heads', 'Headhunters', '*People who apply to run a station have a level behind them already.', 'Apprentices', 'craft 60'], ['pills', 'Better pills', 'run.clinic 20; yield.clinic 10'], ['militia', 'Town watch', '*Every town of yours shoots at intruders, bastion or not.']],
      [['dividends', 'Dividends', 'tax 8'], ['nights', 'Theatres', 'comfort 25', 'Hospitals', 'grow 25'], ['academy', 'Academies', '*You can build academies, which teach the commanders and pilots based there.'], ['rooms', 'Crew rooms', 'berths 1'], ['solace', 'Quiet gardens', 'grow 20'], ['reading', 'Reading rooms', 'watch 15']],
      [['metro', 'Night trains', 'room 20'], ['scrip', 'Company scrip', 'tax 12', 'Company shares', 'run 6'], ['mastery', 'The masters’ table', 'craft 40; hire 20'], ['monuments', 'Stonecutters', 'monument 20'], ['pride', 'Local pride', 'focus 25']],
      [['pilgrims', 'Open doors', '*People arrive twice as fast, and pay 30% less tax.|grow 100; tax -30'], ['companytown', 'Company towns', '*People pay 40% more tax, and arrive half as fast.|tax 40; grow -50']],
    ],
  },
  light: {
    name: 'The Lamp', about: 'Gates, ruins and what they were for', hue: '#b9a4ff', endless: { name: 'Longer nights', does: 'watch 1; lab 1' },
    rings: [
      [['sky', 'The old sky', 'watch 12; chart 25']],
      [['notes', 'A keeper’s notes', 'chart 50'], ['gatecraft', 'Gatecraft', 'gate 33'], ['glass', 'Better glass', 'watch 15']],
      [['laboratory', 'Laboratories', '*You can build laboratories, which turn circuits and lenses into insight.'], ['nightwork', 'Long nights', 'watch 15', 'Field work', 'chart 40; lore 1'], ['echoes', 'Echoes', 'lore 1'], ['farsight', 'Far sight', '*Whoever charts a system charts one more beside it.'], ['quiet', 'Quiet running', 'evade 50']],
      [['assay', 'Assay office', 'lab 20'], ['eyes', 'Many eyes', 'watch 15', 'One great question', 'lab 20'], ['songs', 'Gate songs', 'jump 33'], ['ember', 'Ember lamps', 'gate 20'], ['speech', 'Speak softly', 'evade 15', 'Speak first', 'goodwill 20'], ['facets', 'Facets', 'yield.lode 20; sale.crystal 15'], ['relics', 'The ground remembers', 'land 1']],
      [['swarmlore', 'Swarm lore', 'guns.swarm 25'], ['crown', 'The Crown', '*You understand what was being built around Hollow Star, and how to finish it.'], ['maps', 'Old maps', 'jump 20', 'New maps', 'reach 1'], ['lamps', 'Lamps against the dark', 'walls 20'], ['mirror', 'The long mirror', 'watch 15'], ['hush', 'Hush', '*The Swarm grows a quarter slower.']],
      [['ringhands', 'Ring hands', 'monument 25'], ['calling', 'The scholar', 'lab 15; watch 15', 'The builder', 'monument 15; run 4'], ['archive', 'The long archive', 'land 1'], ['kindled', 'Kindled', '*Systems the Swarm has darkened relight themselves three times as often.'], ['distil', 'Distillation', 'save.laboratory 30']],
      [['vigil', 'The vigil', '*Observatories and laboratories earn 40% more. Every sale pays 8% less.|watch 40; lab 40; sale -8'], ['darkpact', 'An understanding', '*You and the Swarm leave each other alone, so you can never take a system from it. Every power likes you a little less with each passing minute.']],
    ],
  },
  courts: {
    name: 'The Table', about: 'Four powers, and what they owe you', hue: '#7fd0b8', endless: { name: 'Older friends', does: 'goodwill 5' },
    rings: [
      [['envoys', 'Standing envoys', 'goodwill 50; gift 50']],
      [['clerks', 'Treaty clerks', 'supply 30'], ['wrapping', 'The right gift', 'gift 30'], ['stir', 'A word in the right ear', '*Your envoys can stir a quarrel up as well as calm it down.']],
      [['embargo', 'Embargoes', '*You can sign embargoes.'], ['words', 'Soft words', 'goodwill 25', 'Plain words', 'gift 25; contract 10'], ['defence', 'Defence pacts', '*You can sign defence pacts.'], ['owed', 'Long memories', 'favours 2'], ['papers', 'Travel papers', 'papers 8']],
      [['forge', 'Compact steel', 'yield.smelter 25; run.platers 15'], ['between', 'Go-between', 'envoy 50', 'Matchmaker', 'supply 40'], ['rigging', 'Tidewright rigging', 'fly 10; hold.tanker 20'], ['harbour', 'Harbour rights', 'lease 15'], ['circuitry', 'Orchid circuitry', 'yield.fab 25; sale.luxuries 15'], ['front', 'Called in', 'favour 40', 'Listened in', 'lore 1; goodwill 10'], ['harvest', 'Choir harvests', 'yield.farm 25; grow 15']],
      [['etiquette', 'Etiquette', 'goodwill 20'], ['compactguns', 'Compact gunnery', 'guns.destroyer 20'], ['tidecharts', 'Tidewright charts', 'jump 20; reach 1'], ['trades', 'Arbiter', 'calm 40', 'Arms dealer', 'sale.arms 30; sale.hulls 30'], ['salons', 'Orchid salons', 'tax 8; gift 15'], ['choirwatch', 'Choir watch', 'watch 15']],
      [['seal', 'The standing seal', 'supply 30'], ['cousins', 'Cousins everywhere', 'goodwill 25', 'Debts everywhere', 'favour 40'], ['tutors', 'Exchange of tutors', 'study 10'], ['amnesty', 'Amnesty', 'settle 50'], ['summit', 'The summit', 'summit 5']],
      [['neutral', 'Armed neutrality', '*No power turns hostile to you until you declare war yourself. Deliveries and gifts win 30% less standing.|goodwill -30; gift -30'], ['kingmaker', 'Kingmaker', '*Favours are worth twice as much, and a power can owe you three more. Rulers last half as long.|favour 100; favours 3']],
    ],
  },
  shadows: {
    name: 'The Mask', about: 'Raids, prizes and not being seen', hue: '#ff6f8d', endless: { name: 'Worse company', does: 'prize 4' },
    rings: [
      [['raids', 'Raiding', '*Your wings can raid: board freighters and sell what they carry.|prize 10']],
      [['fences', 'Good fences', 'prize 25'], ['lookouts', 'Lookouts', 'evade 20'], ['posters', 'Wanted posters', 'bounty 50']],
      [['smuggling', 'Smuggling', '*Powers that are hostile to you still trade with your ships. Their fleets still shoot.'], ['hands', 'Fast hands', 'raidpace 35', 'Heavy hands', 'prize 25'], ['falsepapers', 'False papers', 'evade 20'], ['grudges', 'Grudges', 'strain 25'], ['cutters', 'Cutters', '*Drydocks can build cutters: quick, cheap, and deadly to anything small.']],
      [['dens', 'A chair at the haven', 'prize 15'], ['partners', 'Silent partners', 'overhead 10', 'Loud partners', 'prize 20; strain 10'], ['salvage', 'Salvage', 'salvage 1'], ['hunters', 'Corsair hunters', 'guns.pirate 50'], ['crewed', 'Knife crews', 'guns.cutter 25', 'Boarding crews', 'raidpace 25; prize 10'], ['siphon', 'Siphons', 'arms 20'], ['ambush', 'Ambush', 'guns.frigate 15']],
      [['tolls', 'Toll roads', 'host 6'], ['market', 'Black market', 'sale.arms 25; sale.crystal 25', 'Grey market', 'sale 5'], ['spies', 'Spies', 'strain 25'], ['ghostcrews', 'Ghost crews', 'pay 25'], ['marque', 'Letters of marque', 'soft 50'], ['hideouts', 'Hideouts', 'mend 40']],
      [['legend', 'A reputation', 'prize 25'], ['known', 'Feared', 'strain 30', 'Forgotten', 'evade 20; raidpace 15'], ['mates', 'First mates', 'command 40'], ['runners', 'Runners', 'fly.cutter 20; fly.courier 20'], ['blackmail', 'Blackmail', 'tribute 50']],
      [['blackflag', 'The black flag', '*Prizes pay 80% more, and raiders are ready again a quarter sooner. Powers pay your traders 20% less.|prize 80; raidpace 25'], ['ghosts', 'The ghost registry', '*Pirates never find your freighters. Contracts pay half.|contract -50']],
    ],
  },
  war: {
    name: 'The Spear', about: 'Wings, guns and holding what you took', hue: '#ff7350', endless: { name: 'Longer drills', does: 'guns 3' },
    rings: [
      [['drydock', 'Drydocks', '*You can build drydocks, and warships in them.']],
      [['plating', 'Layered plating', 'armour 25'], ['gunnery', 'Gunnery tables', 'guns 25'], ['bastion', 'Bastions', '*You can build bastions.']],
      [['blockades', 'Blockades', '*Wings can close a system to all trade with its owner.'], ['ranks', 'Drill', 'command 50', 'Discipline', 'pay 25'], ['foundry', 'Arms foundries', '*You can build arms foundries.'], ['destroyers', 'Destroyers', '*Drydocks can build destroyers, which break lighter ships.'], ['stockades', 'Stockades', 'walls 25; bastion 20']],
      [['lancers', 'Lancers', '*Drydocks can build lancers: thin hulls round one great gun, made for big ships.'], ['swift', 'A swift line', 'fly.war 15', 'A thick line', 'armour.frigate 15; armour.destroyer 15'], ['campaigns', 'Campaigns', '*A wing can be given a whole war: it takes one system after another by itself.'], ['logistics', 'Supply trains', 'arms 50; pay 50'], ['stand', 'First strike', 'siege 30', 'Last stand', 'walls 40'], ['wings2', 'A wider command', 'wings 2'], ['magazine', 'Deep magazines', 'run.foundry 25']],
      [['lances', 'Longer lances', 'guns.lancer 25'], ['tenders', 'Tenders', '*Drydocks can build tenders, which mend the ships around them.'], ['weight', 'Big guns', 'guns.destroyer 20; guns.cruiser 20', 'Many guns', 'guns.frigate 15; guns.cutter 15'], ['cruisers', 'Cruisers', '*Drydocks can build cruisers. One is a fleet.'], ['fieldrepair', 'Field repairs', '*Warships mend slowly wherever they are, without a dock.'], ['longguns', 'Long batteries', 'bastion 40']],
      [['veterans', 'Veterans', 'command 50'], ['quarter', 'No quarter', 'guns 10', 'Quarter given', 'strain 35; siege 15'], ['ironclad', 'Ironclad', 'armour 10'], ['siegetrain', 'Siege trains', 'siege 35'], ['wings3', 'An admiralty', 'wings 2']],
      [['wolfpacks', 'Wolf packs', '*Cutters hit 40% harder and frigates 30%, and all warships fly 10% faster. You can no longer order destroyers or cruisers.|guns.cutter 40; guns.frigate 30; fly.war 10'], ['bigships', 'The big ships', '*Destroyers and cruisers hit 35% harder and take 15% less damage. Cutters, frigates and lancers hit 25% softer.|guns.destroyer 35; guns.cruiser 35; armour.destroyer 15; armour.cruiser 15; guns.cutter -25; guns.frigate -25; guns.lancer -25']],
    ],
  },
  yards: {
    name: 'The Keel', about: 'Everything that flies, and who builds it', hue: '#7fd0ff', endless: { name: 'Smoother lines', does: 'fly 2' },
    rings: [
      [['civilyard', 'Shipyards', '*You can build shipyards.']],
      [['platers', 'Hull works', '*You can build hull works.'], ['slips', 'Long slips', 'slip 25'], ['pilots', 'A pilots’ school', 'pilotfee 20; school 20']],
      [['racks', 'Loading racks', '*Your yards can fit loading racks: 25% more room.'], ['crews', 'Own crews', 'fee 40', 'Outside work', 'shipsale 20'], ['tuned', 'Second engines', '*Your yards can fit a second engine: 25% faster.'], ['couriers', 'Couriers', '*Your yards can build couriers.'], ['terms', 'Good terms', 'shipprice 15']],
      [['plates', 'Rolled plate', 'yield.platers 15; run.platers 15'], ['frames', 'Tough hides', 'armour.cargo 35', 'Light frames', 'fly 8'], ['shielded', 'Civil shields', '*Your yards can fit shields: twice the hull, and pirates mostly fail to board.'], ['tankers', 'Tankers', '*Your yards can build tankers.'], ['gangs', 'Riveters', 'slip 30', 'Stevedores', 'dock 30'], ['bulkers', 'Bulk haulers', '*Your yards can build bulk haulers.'], ['lines', 'House lines', 'hold.freighter 20']],
      [['dockhands', 'Dockhands', 'berths 1'], ['turbines', 'Turbines', 'run.engine 20; yield.engine 10'], ['boats', 'Show boats', 'shipsale 25', 'Work horses', 'hold 8'], ['gantries', 'Gantries', 'slip 25'], ['tractors', 'Tractors', 'hold.hauler 20; fly.hauler 10'], ['polish', 'Polished hulls', 'fly 6']],
      [['navyorders', 'Navy contracts', 'navyprice 25'], ['bulkbuy', 'Flight school', 'veteran 1', 'Fleet discount', 'shipprice 15; pilotfee 20'], ['giants', 'Giants', 'hold.bulker 25; hold.tanker 25'], ['showkeel', 'A name on the keel', 'shipsale 20'], ['longpiers', 'Long piers', 'berths 1']],
      [['shopfront', 'Built for others', '*Others pay 50% more for the ships you build. Your own cost half as much again.|shipsale 50; shipprice -50; fee -50'], ['homebuilt', 'Nothing but our own', '*Your shipyards and drydocks build twice as fast, and ask no wages for your own ships. No other yard takes your orders.|slip 100; fee 100']],
    ],
  },
};
export const HOUSE_IDS = Object.keys(HOUSES) as HouseId[];

/** Stars a power only shows to people it trusts. */
export const TEACHERS: Record<string, PowerId> = {
  forge: 'compact', compactguns: 'compact', rigging: 'wrights', tidecharts: 'wrights', circuitry: 'orchid', salons: 'orchid', harvest: 'choir', choirwatch: 'choir',
};
export const TEACH_AT = 35;

/** Where each kind of person starts out: with the first star of a constellation lit. */
export const HOME: Record<OriginId, HouseId> = { captain: 'trade', privateer: 'shadows', heir: 'courts', keeper: 'light', steward: 'people' };

/** What has to be known before a module can be built. The rest anybody can. */
export const TAUGHT: Partial<Record<ModuleId, string>> = Object.fromEntries((['lode', 'polymer', 'lens', 'machine', 'engine', 'emitter', 'atelier', 'clinic', 'academy', 'laboratory', 'exchange', 'civilyard', 'platers', 'drydock', 'bastion', 'foundry'] as ModuleId[]).map((id) => [id, id]));
/** The same for ships and what can be fitted to them. */
export const TAUGHT_SHIP: Partial<Record<ShipKind, string>> = { courier: 'couriers', tanker: 'tankers', bulker: 'bulkers', cutter: 'cutters', destroyer: 'destroyers', lancer: 'lancers', tender: 'tenders', cruiser: 'cruisers' };

/* ---------- what stars do ---------- */

export type Does = [what: string, n: number][];
/** Counted in whole things, not per cent. */
const FLAT = new Set(['reach', 'lore', 'veteran', 'slots', 'berths', 'land', 'favours', 'papers', 'summit', 'salvage', 'wings']);

const many = (id: ModuleId) => ({ foundry: 'Arms foundries', platers: 'Hull works', lens: 'Lens works', engine: 'Engine works', quarry: 'Silicon quarries', laboratory: 'Laboratories', refinery: 'Fuel refineries', clinic: 'Dispensaries' } as Partial<Record<ModuleId, string>>)[id] ?? `${MODULES[id]?.name}s`;
const GROUPS: Record<string, string> = { dig: 'Everything that digs', refined: 'Everything that refines', finished: 'Everything that assembles', war: 'Warships', raw: 'Raw goods', cargo: 'Your freighters', swarm: 'the Swarm', pirate: 'pirates' };
const one = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

function say(what: string, n: number): string {
  const [verb, of] = what.split('.') as [string, string | undefined];
  const mods = of ? (GROUPS[of] ?? many(of as ModuleId)) : 'Your modules';
  // “Everything that digs” is one thing.
  const s = of && of in GROUPS && verb !== 'sale' && of !== 'war' && of !== 'cargo' ? 's' : '';
  const ships = of ? (GROUPS[of] ?? `${SHIP_STATS[of as ShipKind]?.name}s`) : 'Your freighters';
  const fleet = of ? (GROUPS[of] ?? `${SHIP_STATS[of as ShipKind]?.name}s`) : 'Your warships';
  const more = n < 0 ? 'less' : 'more';
  const p = `${Math.abs(n)}%`;
  switch (verb) {
    case 'run': return `${mods} run${s} ${p} faster.`;
    case 'yield': return `${mods} give${s} ${p} more.`;
    case 'save': return `${mods} use${s} ${p} less.`;
    case 'sale': return of ? `${of === 'raw' ? 'Raw goods sell' : `${WARES[of as WareId].name} sell${/s$/.test(WARES[of as WareId].name) ? '' : 's'}`} for ${p} more.` : `Every sale pays ${p} ${more}.`;
    case 'hold': return `${ships} carry ${p} more.`;
    case 'fly': return `${ships} fly ${p} faster.`;
    case 'guns': return of === 'swarm' || of === 'pirate' ? `Your warships hit ${GROUPS[of]} ${p} harder.` : `${fleet} hit ${p} ${n < 0 ? 'softer' : 'harder'}.`;
    case 'armour': return `${fleet} take ${p} less damage.`;
    case 'reach': return `Pilots and managers look ${one(n, 'jump')} further for a deal.`;
    case 'dock': return `Loading and unloading take ${p} less time.`;
    case 'store': return `Your shelves hold ${p} more.`;
    case 'contract': return `Contract bonuses are ${p} ${n < 0 ? 'lower' : 'higher'}.`;
    case 'lore': return `Every contract teaches ${n} insight more.`;
    case 'school': return `Pilots learn ${p} faster.`;
    case 'veteran': return 'New pilots start a level higher.';
    case 'pilotfee': return `Pilots cost ${p} less to hire.`;
    case 'floor': return `Trading floors earn ${p} more.`;
    case 'overhead': return `Running costs are ${p} lower.`;
    case 'build': return `Stations, modules and improvements cost ${p} less.`;
    case 'goods': return `Building and improving takes ${p} fewer goods.`;
    case 'oil': return `Machinery spares speed modules up by another ${p}.`;
    case 'slots': return `Every station holds ${one(n, 'module')} more.`;
    case 'berths': return `Every station has room for ${one(n, 'more worker')}.`;
    case 'grow': return `People arrive ${p} ${n < 0 ? 'slower' : 'faster'}.`;
    case 'room': return `Habitats have room for ${p} more people.`;
    case 'tax': return `People pay ${p} ${more} tax.`;
    case 'focus': return `Whatever a colony is good at counts ${p} more.`;
    case 'comfort': return `Luxuries and medicine are worth ${p} more tax.`;
    case 'craft': return `Managers learn ${p} faster.`;
    case 'hire': return `Managers cost ${p} less to hire.`;
    case 'wages': return `Managers’ wages are ${p} lower.`;
    case 'monument': return `Great works and the Crown take ${p} fewer goods.`;
    case 'watch': return `Observatories earn ${p} more insight.`;
    case 'lab': return `Laboratories earn ${p} more insight.`;
    case 'chart': return `Charting teaches ${p} more.`;
    case 'land': return 'Every system you hold earns an insight every ten minutes.';
    case 'gate': return `Waking a gate takes ${p} less of everything.`;
    case 'jump': return `Your ships jump ${p} faster.`;
    case 'evade': return `Your freighters slip away from another ${p} of attacks.`;
    case 'goodwill': return `Deliveries win ${p} ${more} standing.`;
    case 'gift': return `Gifts count for ${p} ${more}.`;
    case 'supply': return `Supply deals pay ${p} more.`;
    case 'favours': return `A power can owe you ${n} more favours.`;
    case 'favour': return `Favours are worth ${p} more.`;
    case 'papers': return `Powers lease to you ${n} standing sooner.`;
    case 'envoy': return `Envoys cost ${p} less.`;
    case 'lease': return `Your stations on leased ground run ${p} faster.`;
    case 'calm': return `Quarrels between the powers build ${p} slower.`;
    case 'study': return `Every star costs ${p} less insight.`;
    case 'settle': return `Buying peace costs ${p} less.`;
    case 'summit': return `The Concord needs ${n} fewer minutes of peace.`;
    case 'prize': return `Prizes pay ${p} more.`;
    case 'bounty': return `Bounties pay ${p} more.`;
    case 'raidpace': return `Raiders are ready again ${p} sooner.`;
    case 'strain': return `Whatever you do to an enemy wears them down ${p} faster.`;
    case 'salvage': return 'Every warship you sink leaves scrap worth selling.';
    case 'host': return `Everybody who buys at your stations pays ${p} more.`;
    case 'soft': return `Raids cost you ${p} less standing.`;
    case 'tribute': return `Tribute is ${p} higher.`;
    case 'command': return `Commanders learn ${p} faster.`;
    case 'pay': return `Crews cost ${p} less.`;
    case 'arms': return `Your fleet uses ${p} fewer arms.`;
    case 'mend': return `Warships are repaired ${p} faster.`;
    case 'siege': return `Systems fall to your wings ${p} faster.`;
    case 'walls': return `Your systems take ${p} longer to fall.`;
    case 'bastion': return `The guns on your stations hit ${p} harder.`;
    case 'wings': return `You can lead ${n} more wings.`;
    case 'slip': return `Your shipyards and drydocks build ${p} faster.`;
    case 'fee': return n < 0 ? `Your own yards ask ${p} more for your ships.` : `Your own yards ask ${p} less for your ships.`;
    case 'shipsale': return `Others pay ${p} more for the ships you build.`;
    case 'shipprice': return n < 0 ? `Ships from other yards cost you ${p} more.` : `Ships from other yards cost you ${p} less.`;
    case 'navyprice': return `Warships cost ${p} fewer credits.`;
    default: throw new Error(`No words for ${what}`);
  }
}

function read(text: string): { about: string; does: Does } {
  const [words, rest] = text.startsWith('*') ? text.slice(1).split('|') : [undefined, text];
  const does = (rest ?? '').split(';').map((t) => t.trim()).filter(Boolean).map((t) => { const [what, n] = t.split(' '); return [what!, Number(n)] as [string, number]; });
  return { about: words ?? does.map(([what, n]) => say(what, n)).join(' '), does };
}

/* ---------- the sky ---------- */

export type StarKind = 'plain' | 'new' | 'fork' | 'key' | 'endless';
export interface Side { name: string; about: string; does: Does }
export interface Star {
  id: string;
  house: HouseId;
  kind: StarKind;
  /** 1 is the inmost ring. */
  ring: number;
  name: string;
  about: string;
  does: Does;
  /** The two ways a fork can go. */
  sides?: [Side, Side];
  /** The keystone that closes when this one is taken. */
  against?: string;
  teacher?: PowerId;
  cost: number;
  x: number;
  y: number;
}

/** Insight, by ring. */
const COST = [0, 4, 6, 10, 19, 34, 56, 110];
const RADIUS = [0, 150, 290, 430, 575, 720, 860, 1010];
/** How far to either side of its middle a constellation reaches at each ring, in degrees. */
const SPREAD = [0, 0, 11, 15.5, 18.5, 18.5, 17.5, 10];

/** The same scatter every time, from nothing but a name. */
function noise(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function place(house: number, ring: number, i: number, n: number, id: string): { x: number; y: number } {
  const across = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
  const loose = ring > 1 ? 1 : 0;
  const a = ((house * 45 + across * SPREAD[ring]! + (noise(`${id}a`) - 0.5) * 3 * loose) / 180) * Math.PI - Math.PI / 2;
  const r = RADIUS[ring]! + (noise(`${id}r`) - 0.5) * 62 * loose;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

export const STARS: Record<string, Star> = {};
/** Which stars touch, both ways round. */
export const NEXT: Record<string, string[]> = {};
export const LINES: [string, string][] = [];

function join(a: string, b: string): void {
  if (a === b || NEXT[a]!.includes(b)) return;
  NEXT[a]!.push(b);
  NEXT[b]!.push(a);
  LINES.push([a, b]);
}

const rings: Record<HouseId, string[][]> = {} as Record<HouseId, string[][]>;
for (const [h, house] of HOUSE_IDS.entries()) {
  const def = HOUSES[house];
  rings[house] = def.rings.map((row, r) => {
    const ring = r + 1;
    // The last ring has a keystone on either side of the star that never ends.
    const cells: (Row | null)[] = ring === 7 ? [row[0]!, null, row[1]!] : row;
    return cells.map((cell, i) => {
      const id = cell ? cell[0] : `endless-${house}`;
      const at = place(h, ring, i, cells.length, id);
      const base = { id, house, ring, cost: COST[ring]!, ...at, ...(TEACHERS[id] ? { teacher: TEACHERS[id] } : {}) };
      if (!cell) STARS[id] = { ...base, kind: 'endless', name: def.endless.name, ...read(def.endless.does), cost: 60 };
      else if (cell.length === 5) {
        const sides = [{ name: cell[1], ...read(cell[2]) }, { name: cell[3], ...read(cell[4]) }] as [Side, Side];
        STARS[id] = { ...base, kind: 'fork', name: `${cell[1]} or ${cell[3].charAt(0).toLowerCase()}${cell[3].slice(1)}`, about: 'One of the two, for good.', does: [], sides };
      } else {
        const kind = ring === 7 ? 'key' : cell[2].startsWith('*') ? 'new' : 'plain';
        STARS[id] = { ...base, kind, name: cell[1], ...read(cell[2]), ...(kind === 'key' ? { against: row[i ? 0 : 1]![0] } : {}) };
      }
      NEXT[id] = [];
      return id;
    });
  });
}
for (const [h, house] of HOUSE_IDS.entries()) {
  const own = rings[house];
  const beside = rings[HOUSE_IDS[(h + 1) % HOUSE_IDS.length]!];
  for (let r = 1; r < own.length; r++) {
    const [inner, outer] = [own[r - 1]!, own[r]!];
    const at = (i: number, n: number) => (n > 1 ? i / (n - 1) : 0.5);
    outer.forEach((id, i) => {
      const near = [...inner.keys()].sort((a, b) => Math.abs(at(a, inner.length) - at(i, outer.length)) - Math.abs(at(b, inner.length) - at(i, outer.length)));
      join(id, inner[near[0]!]!);
      if (near.length > 1 && noise(`${id}2`) < 0.42) join(id, inner[near[1]!]!);
    });
    // Nothing on the inside may be a dead end.
    inner.forEach((id, i) => {
      if (outer.some((o) => NEXT[id]!.includes(o))) return;
      const near = [...outer.keys()].sort((a, b) => Math.abs(at(a, outer.length) - at(i, inner.length)) - Math.abs(at(b, outer.length) - at(i, inner.length)));
      join(id, outer[near[0]!]!);
    });
    if (r < 6) for (let i = 1; i < outer.length; i++) if (noise(`${outer[i]}s`) < 0.3) join(outer[i - 1]!, outer[i]!);
  }
  // Constellations touch at the inner ring, and in two places further out.
  for (const r of [0, 2, 4]) join(own[r]![own[r]!.length - 1]!, beside[r]![0]!);
}
export const STAR_IDS = Object.keys(STARS);
export const gateway = (house: HouseId): string => rings[house][0]![0]!;

/* ---------- what is known ---------- */

export const has = (w: World, id: string): boolean => w.tech.includes(id);
/** Which way a fork went: 0, 1, or null while it is open. */
export const sideOf = (w: World, id: string): 0 | 1 | null => (has(w, `${id}:0`) ? 0 : has(w, `${id}:1`) ? 1 : null);
export const timesOf = (w: World, house: HouseId): number => w.refined[house] ?? 0;

const cache = new WeakMap<string[], { stamp: number; sums: Map<string, number> }>();
function sums(w: World): Map<string, number> {
  const known = w.tech;
  // Knowledge only ever grows, so counting it is enough to notice a change.
  let more = 0;
  for (const k in w.refined) more += w.refined[k]!;
  const stamp = known.length * 1000 + more;
  const kept = cache.get(known);
  if (kept?.stamp === stamp) return kept.sums;
  const out = new Map<string, number>();
  const add = (does: Does, times = 1) => { for (const [what, n] of does) out.set(what, (out.get(what) ?? 0) + n * times); };
  for (const id of known) {
    const star = STARS[id];
    if (!star) continue;
    if (star.kind === 'fork') { const side = sideOf(w, id); if (side !== null) add(star.sides![side].does); } else add(star.does);
  }
  for (const h of HOUSE_IDS) if (timesOf(w, h)) add(STARS[`endless-${h}`]!.does, timesOf(w, h));
  cache.set(known, { stamp, sums: out });
  return out;
}
/** Everything the player knows about one thing, as a share: 0.25 for 25% more. Whole things stay whole. */
export function lore(w: World, ...what: string[]): number {
  const all = sums(w);
  let n = 0;
  for (const k of what) n += (all.get(k) ?? 0) / (FLAT.has(k) ? 1 : 100);
  return n;
}
/** What is left after a saving. Savings meet a floor, however many there are. */
export const spared = (w: World, ...what: string[]): number => Math.max(0.25, 1 - lore(w, ...what));

/* ---------- learning ---------- */

/** Every star that burns makes the next one this much dearer. One company cannot know everything. */
const CROWDED = 0.008;
export function starCost(w: World, id: string): number {
  const star = STARS[id]!;
  const lit = w.tech.reduce((n, t) => n + (t.includes(':') ? 0 : 1), 0);
  const base = star.kind === 'endless' ? 60 * (timesOf(w, star.house) + 1) ** 1.2 : star.cost;
  return Math.max(1, Math.round(base * (1 + CROWDED * Math.max(0, lit - 1)) * spared(w, 'study')));
}
const reached = (w: World, id: string) => NEXT[id]!.some((n) => has(w, n));
/** Why a star cannot be lit, apart from insight. */
export function closed(w: World, id: string): string | null {
  const star = STARS[id]!;
  if (star.kind !== 'endless' && has(w, id)) return 'Already known.';
  if (star.against && has(w, star.against)) return `You chose ${STARS[star.against]!.name}, and that was for good.`;
  if (star.teacher && w.powers[star.teacher].standing < TEACH_AT) return 'taught';
  return null;
}
export const mayLight = (w: World, id: string): boolean => closed(w, id) === null && reached(w, id);

/** The cheapest way to a star from what is known, ending with the star itself. Null if there is none. */
export function routeTo(w: World, goal: string): string[] | null {
  if (closed(w, goal)) return null;
  const far = new Map<string, number>();
  const from = new Map<string, string>();
  const open = new Set<string>();
  for (const id of w.tech) if (STARS[id]) { far.set(id, 0); open.add(id); }
  while (open.size) {
    let at = '';
    for (const id of open) if (!at || far.get(id)! < far.get(at)!) at = id;
    open.delete(at);
    if (at === goal) break;
    for (const next of NEXT[at]!) {
      if (has(w, next)) continue;
      const star = STARS[next]!;
      // Keystones and stars without end are places to go, not places to pass through.
      if (next !== goal && (star.kind === 'key' || star.kind === 'endless' || closed(w, next))) continue;
      // A fork on the way asks a question, so a way round it is worth a little.
      const n = far.get(at)! + starCost(w, next) + (star.kind === 'fork' ? 6 : 0);
      if (n >= (far.get(next) ?? Infinity)) continue;
      far.set(next, n);
      from.set(next, at);
      open.add(next);
    }
  }
  if (!from.has(goal)) return null;
  const path = [goal];
  while (from.has(path[0]!) && !has(w, from.get(path[0]!)!)) path.unshift(from.get(path[0]!)!);
  return path;
}
