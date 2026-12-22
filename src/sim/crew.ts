import { WARES } from './data';
import { report } from './events';
import { pick, random } from './rng';
import { lore, sideOf } from './stars';
import type { FieldId, Manager, PerkId, PolicyId, Ship, Signal, Station, WareId, World } from './types';

/**
 * A manager runs one station of the player's and the ships posted there.
 * They learn from the value of what the station makes and what its ships carry,
 * and with every level the player picks one of two things for them to be good at.
 */

export const FIELDS: Record<FieldId, { name: string; about: string }> = {
  foreman: { name: 'Foreman', about: 'Knows machines, and the people who shout at them.' },
  harbour: { name: 'Harbour master', about: 'Knows ships, crews and timetables.' },
  bursar: { name: 'Bursar', about: 'Knows money, tenants and who to write to.' },
};
const FIELD_IDS = Object.keys(FIELDS) as FieldId[];

export const PERKS: Record<PerkId, { name: string; field: FieldId; about: string }> = {
  brisk: { name: 'Quick floor', field: 'foreman', about: 'Everything here runs 12% faster.' },
  sparing: { name: 'Wastes nothing', field: 'foreman', about: 'Modules here use 12% less of everything.' },
  digger: { name: 'Knows the rock', field: 'foreman', about: 'Whatever is dug here yields 20% more.' },
  refiner: { name: 'Clean melt', field: 'foreman', about: 'Refined goods made here come out 15% more.' },
  maker: { name: 'Steady hands', field: 'foreman', about: 'Finished goods made here come out 15% more.' },
  tinkerer: { name: 'Tinkerer', field: 'foreman', about: 'Machinery spares speed modules up by 20%, not 10%.' },
  stevedore: { name: 'Tight stowage', field: 'harbour', about: 'Workers carry 20% more.' },
  swift: { name: 'Short turnaround', field: 'harbour', about: 'Workers fly 15% faster.' },
  dispatcher: { name: 'Long roads', field: 'harbour', about: 'Sends workers one jump further.' },
  mentor: { name: 'Mentor', field: 'harbour', about: 'Pilots who work here learn twice as fast.' },
  roster: { name: 'Night shift', field: 'harbour', about: 'Room for two more workers.' },
  stores: { name: 'High shelves', field: 'harbour', about: 'Storage is half as big again.' },
  haggler: { name: 'Haggler', field: 'harbour', about: 'Whatever the workers sell brings in 10% more.' },
  landlord: { name: 'Landlord', field: 'bursar', about: 'Habitats here pay 25% more tax.' },
  kindly: { name: 'Good neighbour', field: 'bursar', about: 'People move to this system 30% faster, if it is yours.' },
  curious: { name: 'Stargazer', field: 'bursar', about: 'One insight every five minutes, and a quarter more from observatories here.' },
  warden: { name: 'Old soldier', field: 'bursar', about: 'Guns here hit half as hard again, and the system is slower to fall.' },
  host: { name: 'Good table', field: 'bursar', about: 'Everybody who buys here pays 8% more.' },
  solo: { name: 'Does the books alone', field: 'bursar', about: 'This station counts as half of one in your running costs.' },
  builder: { name: 'Knows a builder', field: 'bursar', about: 'Building and improving here costs 20% less.' },
};
const PERK_IDS = Object.keys(PERKS) as PerkId[];

/** Thousands of credits’ worth of goods, made or carried, that each level takes in all. */
export const LEVELS = [10, 40, 120, 320, 800];
/** Credits a minute, and as much again for every level. */
export const WAGE = 10;

export const POLICIES: Record<PolicyId, { name: string; about: string }> = {
  even: { name: 'Whatever pays', about: 'Fetches what runs low and sells what piles up.' },
  stock: { name: 'Keep us stocked', about: 'What the modules here need comes first.' },
  sell: { name: 'Sell what we make', about: 'Getting goods to paying customers comes first.' },
  family: { name: 'Supply my stations', about: 'What your other stations and building sites need comes first.' },
};
export const POLICY_IDS = Object.keys(POLICIES) as PolicyId[];

export const knows = (s: Station | undefined, perk: PerkId): boolean => s?.manager?.perks.includes(perk) ?? false;
/** The station a ship works for. */
export const bossOf = (w: World, ship: Ship): Station | undefined => (ship.post === undefined ? undefined : w.stations.find((s) => s.id === ship.post && s.owner === 'player'));
export const workersOf = (w: World, s: Station): Ship[] => w.ships.filter((k) => k.post === s.id && k.owner === 'player');
export const berthsOf = (w: World, s: Station): number => 3 + lore(w, 'berths') + (s.size ?? 0) + (knows(s, 'roster') ? 2 : 0) + s.modules.filter((m) => m.spec === 'berths').length * 2;
/** How many jumps away a station sends its ships. */
export const reachOf = (s: Station): number => (s.manager ? 2 + Math.floor(s.manager.level / 2) : 1) + (knows(s, 'dispatcher') ? 1 : 0);
/** What the next level offers, if it has been earned and not chosen yet. */
export const offerFor = (m: Manager): [PerkId, PerkId] | undefined => (m.level > m.perks.length ? m.offers[m.perks.length] : undefined);

/** Work a station did, and what it was worth. */
export const teach = (w: World, s: Station, n: number): void => { if (s.manager) s.manager.xp += n * (1 + lore(w, 'craft')); };
export function learn(w: World, s: Station, ware: WareId, qty: number): void {
  if (s.manager) teach(w, s, (WARES[ware].base * qty) / 1000);
}

const NAMES = ['Agnes Tull', 'Bertrand Oyelaran', 'Calla Renn', 'Dmitri Ashby', 'Esperanza Holm', 'Fintan Achebe', 'Gudrun Sato', 'Hollis Mbeki', 'Ingrid Vale', 'Joaquin Stern', 'Keziah Brandt', 'Leopold Nair', 'Magda Fenwick', 'Nils Okafor', 'Odette Crewe', 'Piotr Langley', 'Quentin Ades', 'Rosalind Yoon', 'Stellan Moreau', 'Theodora Pike', 'Ulla Gant', 'Viktor Amsel', 'Winifred Osei', 'Yannick Dorr', 'Zelda Marsh'];

function candidate(w: World): Manager {
  const used = new Set([...w.hands, ...w.stations.flatMap((s) => s.manager ?? [])].map((m) => m.name));
  const free = NAMES.filter((n) => !used.has(n));
  const field = pick(w, FIELD_IDS);
  const own = PERK_IDS.filter((p) => PERKS[p].field === field);
  const rest = PERK_IDS.filter((p) => PERKS[p].field !== field);
  const take = (from: PerkId[]) => from.splice(Math.floor(random(w) * from.length), 1)[0]!;
  // Always one thing from their own trade, and one from somebody else's.
  const offers = LEVELS.map(() => [take(own), take(rest)] as [PerkId, PerkId]);
  return { name: free.length ? pick(w, free) : `${pick(w, NAMES)} the younger`, field, ...(sideOf(w, 'heads') === 0 ? { xp: LEVELS[0]!, level: 1 } : { xp: 0, level: 0 }), offers, perks: [] };
}

const CANDIDATES = 3;
/** Once a minute: who has learned something, and who is looking for work. */
export function stepCrew(w: World, signals: Signal[]): void {
  let any = false;
  for (const s of w.stations) {
    if (s.owner !== 'player' || !s.modules.length) continue;
    any = true;
    const m = s.manager;
    if (!m) continue;
    if (knows(s, 'curious')) w.insight += 0.2;
    while (m.level < LEVELS.length && m.xp >= LEVELS[m.level]!) {
      m.level++;
      if (!w.house.lessons) report(w, signals, 'pilot', `${m.name} has learned something running ${s.name}. Choose what.`, s.sector);
    }
  }
  if (!any) return;
  // People with a record wait until somebody takes them. The rest move on.
  if (w.tick % 1500 === 0) w.hands = w.hands.filter((m) => m.perks.length > 0);
  while (w.hands.length < CANDIDATES) w.hands.push(candidate(w));
}

/** The station is no longer the player's. Its manager gets out, and its ships find other work. */
export function evict(w: World, s: Station): void {
  if (s.manager) w.hands.unshift(s.manager);
  delete s.manager;
  delete s.policy;
  for (const k of w.ships) if (k.post === s.id) delete k.post;
}
