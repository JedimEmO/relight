import { rankAt } from './colonies';
import { FACTIONS, POWERS } from './data';
import { shiftStanding, warsOf } from './economy';
import { nameOf } from './nav';
import type { SectorId, World } from './types';
import { makeShip } from './world';

/** A moment that waits for an answer. Time does not stop for it, and nothing bad happens while it waits. */
export interface Choice { label: string; hint: string; cost?: number; take(w: World, at: SectorId | null): void }
export interface Story {
  title: string;
  text(w: World, at: SectorId | null): string;
  /** Checked once a minute. Ruins have no `when`; charting the system starts them. */
  when?(w: World): boolean;
  /** Which of the player's systems this happens in. */
  where?(w: World): SectorId | undefined;
  choices: Choice[];
}

const minutes = (w: World) => w.tick / 60;
const mostArmed = (w: World) => POWERS.find((p) => warsOf(w, p).length) ?? 'compact';
const port = (w: World) => w.stations.find((s) => s.sector === 'lantern' && s.owner === 'free')!;
const credit = (n: number): Choice['take'] => (w) => { w.credits += n; };
const learn = (n: number): Choice['take'] => (w) => { w.insight += n; };

const ourPilots = (w: World) => w.ships.filter((s) => s.owner === 'player' && s.pilot);
const ourStations = (w: World) => w.stations.filter((s) => s.owner === 'player' && s.slot >= 0 && s.modules.length > 0);
const everyone = (w: World, by: number) => { for (const p of POWERS) shiftStanding(w, p, by); };
/** The two powers nearest to a war they have not started. */
const sorest = (w: World) => [...w.relations].filter((r) => !r.war).sort((a, b) => b.heat - a.heat)[0];

/** The player's largest system of at least this rank. */
const biggest = (w: World, rank: number) => Object.keys(w.colonies).filter((id) => rankAt(w, id) >= rank).sort((a, b) => w.colonies[b]!.people - w.colonies[a]!.people)[0];
const crowd = (by: number): Choice['take'] => (w, at) => { const c = at && w.colonies[at]; if (c) c.people = Math.max(1, c.people + by); };

export const STORIES: Record<string, Story> = {
  lifeboat: {
    title: 'A lifeboat with its lights on',
    when: (w) => minutes(w) > 9,
    text: () => 'Nine people and a cat, adrift for a month. Their ship was an old survey vessel, and they still have the logs.',
    choices: [
      { label: 'Buy the logs', hint: '500 credits for 8 insight', cost: 500, take: learn(8) },
      { label: 'Tow them in', hint: 'The port pays 900 credits', take: credit(900) },
    ],
  },
  clerk: {
    title: 'A clerk with a guilty conscience',
    when: (w) => minutes(w) > 28,
    text: (w) => `They have copied the ${FACTIONS[mostArmed(w)].short} patrol schedule. They want it to stop the war. Other people would pay to win it.`,
    choices: [
      { label: 'Return the papers', hint: 'Standing up with the power that lost them', take: (w) => shiftStanding(w, mostArmed(w), 15) },
      { label: 'Sell the papers', hint: '5,000 credits, and one power will remember', take: (w) => { shiftStanding(w, mostArmed(w), -12); w.credits += 5000; } },
    ],
  },
  singer: {
    title: 'The dead gate hums at night',
    when: (w) => minutes(w) > 18,
    text: () => 'Dock workers at Lantern Rest say it has a tune. A retired gate engineer says it has a *fault*, and that faults can be read.',
    choices: [
      { label: 'Fund the engineer', hint: '1,500 credits for 14 insight', cost: 1500, take: learn(14) },
      { label: 'Sell tickets', hint: '1,200 credits', take: credit(1200) },
    ],
  },
  deserter: {
    title: 'A frigate asks for asylum',
    when: (w) => minutes(w) > 75 && w.relations.some((r) => r.war),
    text: (w) => `Its crew served the ${FACTIONS[mostArmed(w)].short} for six years and would like to stop. They come with the ship.`,
    choices: [
      { label: 'Take them in', hint: 'You gain a frigate. One power is furious.', take: (w) => { shiftStanding(w, mostArmed(w), -14); makeShip(w, 'frigate', 'player', port(w), 'Changed My Mind'); } },
      { label: 'Send them home', hint: 'Standing up', take: (w) => shiftStanding(w, mostArmed(w), 12) },
    ],
  },
  bakers: {
    title: 'Bread and circuits',
    when: (w) => minutes(w) > 55,
    text: () => 'The free ports are short this season. The bakers’ union asks whether your company is the kind that helps.',
    choices: [
      { label: 'Cover the season', hint: '4,000 credits. Every power hears about it.', cost: 4000, take: (w) => everyone(w, 6) },
      { label: 'Offer them a loan', hint: '2,500 credits back in interest', take: credit(2500) },
    ],
  },
  letterhead: {
    title: 'A letter on heavy paper',
    when: (w) => minutes(w) > 24 && !w.rival.bought,
    text: () => 'Adela Palehand welcomes you to the trade, and hopes there will be enough of it for both of you. There is a cheque inside, for “starting costs”.',
    choices: [
      { label: 'Cash it', hint: '1,500 credits', take: credit(1500) },
      { label: 'Study the watermark', hint: '10 insight. Old money leaves traces.', take: learn(10) },
    ],
  },
  daughter: {
    title: 'The youngest daughter',
    when: (w) => minutes(w) > 90 && !w.rival.bought,
    text: () => 'Ines Palehand has a ship, a licence and a disagreement with her mother. She would like to fly for somebody else.',
    choices: [
      { label: 'Give her a berth', hint: '3,000 credits. You gain a freighter and a very good pilot.', cost: 3000, take: (w) => {
        const s = makeShip(w, 'freighter', 'player', port(w), 'Disagreement');
        s.pilot = { name: 'Ines Palehand', level: 4, xp: 40, order: 'free' };
      } },
      { label: 'Send her home with a map', hint: '16 insight, and a rather good story', take: learn(16) },
    ],
  },
  cat: {
    title: 'The cat from the lifeboat',
    when: (w) => w.told.includes('lifeboat') && ourStations(w).length > 0,
    text: (w) => `It has moved into ${ourStations(w)[0]?.name ?? 'your station'} and sleeps on the warm end of the reactor. The crew have started asking it about shipping.`,
    choices: [
      { label: 'Put it on the payroll', hint: '300 credits for 9 insight. It is usually right.', cost: 300, take: learn(9) },
      { label: 'Charge for visits', hint: '2,000 credits', take: credit(2000) },
    ],
  },
  round: {
    title: 'The pilots’ table',
    when: (w) => ourPilots(w).length >= 5,
    text: (w) => `${ourPilots(w)[0]?.pilot?.name ?? 'Your oldest pilot'} speaks for all of them. They know shortcuts they have not told you about, and they have not had a raise.`,
    choices: [
      { label: 'Give them the raise', hint: '6,000 credits. Every pilot gains experience.', cost: 6000, take: (w) => { for (const s of ourPilots(w)) s.pilot!.xp += 12; } },
      { label: 'Buy a round instead', hint: '400 credits for 6 insight', cost: 400, take: learn(6) },
    ],
  },
  wedding: {
    title: 'A wedding on the border',
    when: (w) => minutes(w) > 45 && (sorest(w)?.heat ?? 0) > 60,
    text: (w) => { const r = sorest(w); return r ? `The ${FACTIONS[r.a].short} and the ${FACTIONS[r.b].short} have not agreed on anything this year, except these two. Both families want you to do the seating.` : 'Two families want you to do the seating.'; },
    choices: [
      { label: 'Seat them together', hint: '2,500 credits. The quarrel cools a long way.', cost: 2500, take: (w) => { const r = sorest(w); if (r) r.heat = Math.max(0, r.heat - 50); } },
      { label: 'Cater it', hint: '5,000 credits', take: credit(5000) },
    ],
  },
  passenger: {
    title: 'Something in the cargo hold',
    when: (w) => w.hive.awake && w.tick > w.hive.wakeAt + 1500,
    text: () => 'It is the size of a dog, it is folded up, and it is asleep. It is also a drone. The crew would like to know what we do with it before it stops being asleep.',
    choices: [
      { label: 'Take it apart, gently', hint: '24 insight', take: learn(24) },
      { label: 'Give it to the powers', hint: 'Standing up with all four', take: (w) => everyone(w, 7) },
    ],
  },
  quartermaster: {
    title: 'The quartermaster of four navies',
    when: (w) => w.hive.pact,
    text: () => 'Four fleets, one front, and four kinds of ammunition that do not fit each other’s guns. They are asking whether trade can fix that.',
    choices: [
      { label: 'Sort it out for them', hint: '15,000 credits. Every fleet is fully supplied, and they will not forget it.', cost: 15000, take: (w) => { for (const p of POWERS) w.powers[p].fleet.supply = 1; everyone(w, 12); } },
      { label: 'Sell them adapters', hint: '12,000 credits', take: credit(12000) },
    ],
  },
  brass: {
    title: 'The name above the door',
    when: (w) => w.rival.bought,
    text: () => 'Adela Palehand has cleared her desk. She asks for one thing: that the brass plate stays where it is. It says “& Daughters”, and it always meant to be a joke.',
    choices: [
      { label: 'Leave the plate', hint: 'Old clients stay. Standing up with all four powers.', take: (w) => everyone(w, 8) },
      { label: 'Ask what the joke was', hint: '20 insight', take: learn(20) },
    ],
  },
  engineer: {
    title: 'The engineer was right',
    when: (w) => w.told.includes('singer') && w.lit.includes('lantern|hollow'),
    text: () => 'The gate has stopped humming. The old engineer stood under it all night, and says that was never a fault. It was a *knock*.',
    choices: [
      { label: 'Ask who was knocking', hint: '20 insight', take: learn(20) },
      { label: 'Give them a pension', hint: '3,000 credits. The free ports talk, and the powers listen.', cost: 3000, take: (w) => everyone(w, 5) },
    ],
  },
  first: {
    title: 'The first one born here',
    when: (w) => !!biggest(w, 1), where: (w) => biggest(w, 1),
    text: (w, at) => `Seven pounds, very loud, and by every form we can find, a citizen of nowhere. The parents would like it to be a citizen of ${at ? nameOf(w, at) : 'somewhere'}. There has never been one of those.`,
    choices: [
      { label: 'Print the papers', hint: '800 credits. Word gets round, and 2,000 people follow.', cost: 800, take: crowd(2) },
      { label: 'Ask the parents to write it down', hint: '12 insight. Somebody will want to know.', take: learn(12) },
    ],
  },
  theatre: {
    title: 'A theatre, of all things',
    when: (w) => !!biggest(w, 2), where: (w) => biggest(w, 2),
    text: (w, at) => `The people of ${at ? nameOf(w, at) : 'the town'} have voted. They have food, light and air. What they want now is a stage.`,
    choices: [
      { label: 'Build it', hint: '8,000 credits. 6,000 people move in, and the powers send critics.', cost: 8000, take: (w, at) => { crowd(6)(w, at); everyone(w, 4); } },
      { label: 'Build a school instead', hint: '6,000 credits for 26 insight', cost: 6000, take: learn(26) },
    ],
  },
  mayors: {
    title: 'They have elected somebody',
    when: (w) => !!biggest(w, 3), where: (w) => biggest(w, 3),
    text: (w, at) => `Nobody told ${at ? nameOf(w, at) : 'the city'} it could hold elections. It has held one anyway, and the winner is at your door with a list. It is a reasonable list.`,
    choices: [
      { label: 'Sign the list', hint: '20,000 credits. 10,000 people move in.', cost: 20000, take: crowd(10) },
      { label: 'Offer them a trade office', hint: '15,000 credits up front. Some leave in disgust.', take: (w, at) => { credit(15000)(w, at); crowd(-6)(w, at); } },
    ],
  },
  collector: {
    title: 'The collector',
    when: (w) => minutes(w) > 110,
    text: () => 'She has a lamp from before the gates went dark. It has never been switched off, and she is tired of the light.',
    choices: [
      { label: 'Buy the lamp', hint: '12,000 credits for 30 insight', cost: 12000, take: learn(30) },
      { label: 'Find her a buyer', hint: '6,000 credits commission', take: credit(6000) },
    ],
  },
  summons: {
    title: 'Four flags in one room',
    when: (w) => w.hive.awake && w.tick > w.hive.wakeAt + 300,
    text: () => 'With the Swarm loose, all four powers have sent someone to Lantern Rest. Nobody has sat down yet. They are looking at you.',
    choices: [
      { label: 'Speak for a truce', hint: 'Every quarrel cools', take: (w) => { for (const r of w.relations) r.heat = Math.max(r.war ? 1 : 0, r.heat - 45); } },
      { label: 'Sell them guns', hint: '20,000 credits', take: credit(20000) },
    ],
  },
  tables: {
    title: 'The tables are set',
    text: (w, at) => `A station in ${nameOf(w, at!)} with the lights on and nobody in it. Dinner for two hundred, perfectly preserved.`,
    choices: [
      { label: 'Read the station’s journal', hint: '18 insight', take: learn(18) },
      { label: 'Strip it for parts', hint: '9,000 credits', take: credit(9000) },
    ],
  },
  orchard: {
    title: 'Hulls in rows',
    text: (w, at) => `Forty warships are parked in ${nameOf(w, at!)}, evenly spaced. One of them still answers when we knock.`,
    choices: [
      { label: 'Wake it up', hint: 'You gain a destroyer', take: (w) => { makeShip(w, 'destroyer', 'player', port(w), 'Knock Knock'); } },
      { label: 'Study how it slept', hint: '22 insight', take: learn(22) },
    ],
  },
  voice: {
    title: 'A distress call, repeating',
    text: (w, at) => `It has been transmitting from ${nameOf(w, at!)} for nine hundred years. It is not asking for help. It is telling us to turn the lights off.`,
    choices: [
      { label: 'Answer it', hint: '25 insight', take: learn(25) },
      { label: 'Salvage the transmitter', hint: '12,000 credits', take: credit(12000) },
    ],
  },
};

const RUINS = ['tables', 'orchard', 'voice'];

/** Once a minute: at most one story waits at a time. */
export function stepStories(w: World): void {
  if (w.story) return;
  for (const [id, sector] of Object.entries(w.sectors)) {
    if (!sector.discovered || !w.galaxy.sectors[id]!.ruins || w.told.includes(`ruin:${id}`)) continue;
    const found = w.told.filter((t) => t.startsWith('ruin:')).length;
    w.told.push(`ruin:${id}`);
    w.story = { id: RUINS[found % RUINS.length]!, sector: id };
    return;
  }
  const next = Object.entries(STORIES).find(([id, s]) => s.when && !w.told.includes(id) && s.when(w));
  if (!next) return;
  w.told.push(next[0]);
  w.story = { id: next[0], sector: next[1].where?.(w) ?? null };
}
