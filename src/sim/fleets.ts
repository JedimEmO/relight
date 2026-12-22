import { CLASS, FACTIONS, SHIP_STATS, TENDS, TUNING, WARSHIP_IDS, had, hullOf, isWarship, versus } from './data';
import { hostile, hostileTo, isPower, isSite, openChart, overrun } from './economy';
import { report } from './events';
import { defOf, hops, nameOf, sectorIds } from './nav';
import { pick, random } from './rng';
import { STARS, has, lore } from './stars';
import type { Battle, Commander, DrillId, KnackId, PowerId, SectorId, Ship, ShipKind, Signal, StanceId, Station, WarshipKind, Wing, WingOrder, World } from './types';

/** The player's warships fly in wings. Each has a post, an order, a stance and somebody in charge. */

export const ORDERS: Record<WingOrder, { name: string; about: string; star?: string }> = {
  guard: { name: 'Guard', about: 'Holds one system. An empty or hostile one becomes yours.' },
  defend: { name: 'Answer alarms', about: 'Waits at its post, and goes wherever one of your systems is attacked.' },
  escort: { name: 'Escort', about: 'Covers your freighters up to two jumps out, and hunts pirates.' },
  raid: { name: 'Raid', about: 'Boards the freighters of whoever holds this system, and sells the cargo. They will mind.', star: 'raids' },
  blockade: { name: 'Blockade', about: 'Stops all trade with an enemy’s stations here, until they pay for peace.', star: 'blockades' },
  campaign: { name: 'Campaign', about: 'Takes one system after another from one enemy. Gathers and mends in between, and picks its own fights.', star: 'campaigns' },
};
export const ORDER_IDS = Object.keys(ORDERS) as WingOrder[];

/** `leaves` is the share of its hull at which a ship breaks off. */
export const STANCES: Record<StanceId, { name: string; about: string; leaves: number; guns: number }> = {
  careful: { name: 'Careful', about: 'Ships go for repairs at half hull. The wing hits 10% softer.', leaves: 0.5, guns: 0.9 },
  steady: { name: 'Steady', about: 'Ships go for repairs when a quarter of the hull is left.', leaves: 0.25, guns: 1 },
  bitter: { name: 'To the end', about: 'Nobody turns back. The wing hits 20% harder.', leaves: 0, guns: 1.2 },
};
export const STANCE_IDS = Object.keys(STANCES) as StanceId[];

export const KNACKS: Record<KnackId, { name: string; about: string }> = {
  bold: { name: 'Bold', about: 'the wing hits 20% harder' },
  careful: { name: 'Careful', about: 'the wing takes 20% less damage' },
  thrifty: { name: 'Thrifty', about: 'the wing uses half the arms' },
  hunter: { name: 'Hunter', about: 'prizes and bounties pay half as much again' },
};
export const DRILLS: Record<DrillId, { name: string; about: string }> = {
  broadside: { name: 'Broadsides', about: 'The wing hits 15% harder.' },
  screen: { name: 'Screening', about: 'The wing takes 12% less damage.' },
  forced: { name: 'Forced march', about: 'The wing flies 20% faster.' },
  plunder: { name: 'Prize crews', about: 'Prizes pay 30% more.' },
  quarter: { name: 'Quartermaster', about: 'The wing uses 30% fewer arms.' },
  storm: { name: 'Storming parties', about: 'Systems fall to the wing 40% faster.' },
  pack: { name: 'Pack hunters', about: 'Cutters and frigates in the wing hit 25% harder.' },
  anvil: { name: 'The anvil', about: 'Destroyers and cruisers in the wing take 20% less damage.' },
  marksman: { name: 'Marksmen', about: 'Lancers in the wing hit 30% harder.' },
  surgeon: { name: 'Damage control', about: 'Tenders in the wing mend twice as fast.' },
  lamplighter: { name: 'Lamplighter', about: 'The wing hits the Swarm 30% harder.' },
  homeguard: { name: 'Home ground', about: 'The wing hits 30% harder in your own systems.' },
};
const NAMES = ['Ilka Moreau', 'Dag Thorsen', 'Amara Voss', 'Piotr Kade', 'Selene Ruiz', 'Hob Castellan', 'Yara Nightingale', 'Finn Achebe', 'Morwen Zell', 'Casimir Boyd', 'Leocadia Tarn', 'Bram Okonkwo'];
const WINGS = ['Home Wing', 'Second Wing', 'Lantern Wing', 'Long Wing', 'Ember Wing', 'North Wing', 'Quiet Wing', 'Last Wing'];
export const mostWings = (w: World) => Math.min(WINGS.length, 4 + lore(w, 'wings'));
/** Experience at which a commander reaches the next level. Every level adds `EDGE` to the wing's guns, and a drill. */
export const LEVELS = [0, 10, 30, 70, 140];
export const EDGE = 0.05;

/** Compositions worth starting from. */
export const ROLLS: { name: string; about: string; roll: Partial<Record<WarshipKind, number>> }[] = [
  { name: 'Watch', about: 'Cheap, for home and pirates', roll: { frigate: 3 } },
  { name: 'Hunters', about: 'Quick, against small ships', roll: { cutter: 5, frigate: 1 } },
  { name: 'Battle line', about: 'Holds and takes systems', roll: { frigate: 4, destroyer: 2 } },
  { name: 'Lances', about: 'Against big ships and broods', roll: { lancer: 4, frigate: 3, tender: 1 } },
  { name: 'Armada', about: 'Everything at once', roll: { cruiser: 1, destroyer: 2, lancer: 2, cutter: 3, tender: 1 } },
];

/** Why a class cannot be built. Null when it can. */
export function mayBuild(w: World, kind: WarshipKind): string | null {
  const star = { cutter: 'cutters', lancer: 'lancers', destroyer: 'destroyers', tender: 'tenders', cruiser: 'cruisers', frigate: null }[kind];
  if ((kind === 'destroyer' || kind === 'cruiser') && has(w, 'wolfpacks')) return 'You chose wolf packs.';
  return star && !has(w, star) ? `Learn ${STARS[star]!.name.toLowerCase()} first.` : null;
}

export function newCommander(w: World): Commander {
  const used = new Set(w.navy.wings.map((x) => x.commander.name));
  const drills = Object.keys(DRILLS) as DrillId[];
  const take = () => drills.splice(Math.floor(random(w) * drills.length), 1)[0]!;
  return { name: pick(w, NAMES.filter((n) => !used.has(n))), knack: pick(w, Object.keys(KNACKS) as KnackId[]), xp: 0, offers: LEVELS.slice(1).map(() => [take(), take()] as [DrillId, DrillId]), drills: [] };
}
export const levelOf = (c: Commander) => LEVELS.reduce((n, at, i) => (c.xp >= at ? i + 1 : n), 1);
/** The choice a commander is waiting for, if any. */
export const drillFor = (c: Commander): [DrillId, DrillId] | undefined => (levelOf(c) - 1 > c.drills.length ? c.offers[c.drills.length] : undefined);
export const train = (w: World, c: Commander, n: number): void => { c.xp += n * (1 + lore(w, 'command')); };
export const drilled = (x: Wing, d: DrillId) => x.commander.drills.includes(d);

export function newWing(w: World, at: SectorId): Wing {
  const used = new Set(w.navy.wings.map((x) => x.name));
  const wing: Wing = {
    id: w.nextId++, name: WINGS.find((n) => !used.has(n))!, at, post: at, order: 'guard', commander: newCommander(w), restUntil: 0, prizes: 0,
    stance: 'steady', roll: {}, refill: false,
  };
  w.navy.wings.push(wing);
  return wing;
}

export const wingById = (w: World, id: number | undefined) => w.navy.wings.find((x) => x.id === id);
/** A ship whose wing is gone flies with the first one. */
export const wingOf = (w: World, s: Ship): Wing => wingById(w, s.wing) ?? w.navy.wings[0]!;
export const shipsOf = (w: World, wing: Wing) => w.ships.filter((s) => s.owner === 'player' && s.wing !== undefined && wingOf(w, s) === wing);
export const count = (ships: { kind: ShipKind }[]): Partial<Record<ShipKind, number>> => {
  const n: Partial<Record<ShipKind, number>> = {};
  for (const s of ships) n[s.kind] = (n[s.kind] ?? 0) + 1;
  return n;
};
export const strength = (ships: Ship[]) => ships.reduce((n, s) => n + (CLASS[s.kind]?.weight ?? 0), 0);

/* ---------- how hard things hit ---------- */

/** Guns of one ship against another kind, next to what its class does on paper. */
export function aim(w: World, s: Ship, foe: ShipKind, whose: string): number {
  let n = versus(s.kind, foe);
  if (s.owner !== 'player') return n;
  const wing = wingOf(w, s);
  const { commander: c } = wing;
  n *= Math.max(0.2, 1 + lore(w, 'guns', `guns.${s.kind}`, whose === 'swarm' ? 'guns.swarm' : whose === 'pirate' ? 'guns.pirate' : ''));
  n *= (1 + (levelOf(c) - 1) * EDGE + (c.knack === 'bold' ? 0.2 : 0) + (drilled(wing, 'broadside') ? 0.15 : 0)) * STANCES[wing.stance].guns;
  if (drilled(wing, 'pack') && (s.kind === 'cutter' || s.kind === 'frigate')) n *= 1.25;
  if (drilled(wing, 'marksman') && s.kind === 'lancer') n *= 1.3;
  if (drilled(wing, 'lamplighter') && whose === 'swarm') n *= 1.3;
  if (drilled(wing, 'homeguard') && w.sectors[s.sector]!.owner === 'player') n *= 1.3;
  return n;
}
/** The share of a hit that gets through. */
export function resist(w: World, s: Ship): number {
  if (s.owner !== 'player') return 1;
  if (!isWarship(s.kind)) return Math.max(0.3, 1 - lore(w, 'armour.cargo'));
  const wing = wingOf(w, s);
  return Math.max(0.3, 1 - lore(w, 'armour', `armour.${s.kind}`)) * (wing.commander.knack === 'careful' ? 0.8 : 1) * (drilled(wing, 'screen') ? 0.88 : 1)
    * (drilled(wing, 'anvil') && CLASS[s.kind]?.big ? 0.8 : 1);
}
export const spoils = (c: Commander) => (c.knack === 'hunter' ? 1.5 : 1) + (c.drills.includes('plunder') ? 0.3 : 0);

/** The best bastion a station has with arms in it, as firepower. */
export const bastion = (w: World, s: Station) => s.modules.reduce((n, m) => (m.id === 'bastion' && m.running ? Math.max(n, (had(m, 'emitters') ? 18 : 12) * (1 + 0.25 * (m.mark ?? 0)) * (m.spec === 'guns' ? 1.5 : 1)) : n), 0)
  * (s.owner === 'player' ? 1 + lore(w, 'bastion') : 1);

/* ---------- odds ---------- */

export interface Odds { ratio: number; foes: Ship[]; guns: number; ours: number; company: boolean }
/**
 * How a fight would go. Both sides wear each other down, so guns and hulls count alike:
 * at a ratio of one either side could win, and at two it is hardly a fight.
 */
export function odds(w: World, ours: Ship[], id: SectorId): Odds {
  const foes = w.ships.filter((s) => s.sector === id && !s.jump && isWarship(s.kind) && s.phase !== 'repair' && hostile(w, 'player', s.owner));
  let guns = 0;
  for (const s of w.stations) if (s.sector === id && !isSite(s) && s.project?.kind !== 'station' && !overrun(w, s) && hostile(w, 'player', s.owner)) guns += bastion(w, s) || (s.owner === 'swarm' ? 4 : 2.2);
  const hulls = (list: Ship[]) => list.reduce((n, s) => n + s.hp / resist(w, s), 0) + list.filter((s) => s.kind === 'tender').length * TENDS * 25;
  /** Average over whoever is on the other side. */
  const fire = (from: Ship[], at: Ship[]) => from.reduce((n, s) => n + SHIP_STATS[s.kind].dps * (at.length ? at.reduce((k, f) => k + aim(w, s, f.kind, f.owner), 0) / at.length : 1), 0);
  const [a, b] = [fire(ours, foes) * hulls(ours) * (0.5 + 0.5 * w.navy.supply), (fire(foes, ours) + guns) * (hulls(foes) || (guns ? 60 : 0))];
  return { ratio: b ? Math.min(9, Math.sqrt(a / b)) : 9, foes, guns, ours: ours.length, company: w.ships.some((s) => s.sector === id && isWarship(s.kind) && s.owner !== 'player') };
}
export const oddsText = (o: Odds): string =>
  !o.ours ? 'No ships in this wing' : o.ratio >= 9 ? (!o.foes.length && o.company ? 'They will be let through' : o.foes.length ? 'Hardly a fight' : 'Nobody there to stop them') : o.ratio >= 1.9 ? 'An easy win' : o.ratio >= 1.25 ? 'Should win' : o.ratio >= 0.85 ? 'Could go either way' : o.ratio >= 0.5 ? 'Would probably lose' : 'Would be slaughtered';

/* ---------- orders ---------- */

/** Everyone a campaign could be against. */
export const campaignFoes = (w: World): (PowerId | 'swarm')[] => {
  const held = new Set(Object.values(w.sectors).filter((s) => s.discovered && !defOf(w, s.id).core).map((s) => s.owner));
  return [...(['compact', 'wrights', 'orchid', 'choir'] as PowerId[]).filter((p) => held.has(p) && hostileTo(w, p)), ...(held.has('swarm') && hostile(w, 'player', 'swarm') ? ['swarm' as const] : [])];
};

/** Whether a wing with this order here would do anything. Null means yes. */
export function pointless(w: World, order: WingOrder, at: SectorId): string | null {
  const { star } = ORDERS[order];
  if (star && !has(w, star)) return `Learn ${STARS[star]!.name.toLowerCase()} first.`;
  const { owner } = w.sectors[at]!;
  if (order === 'raid' && !isPower(owner)) return 'Raids need a system held by one of the four powers.';
  if (order === 'blockade' && !(isPower(owner) && hostileTo(w, owner))) return 'A blockade needs a power that is hostile to you.';
  if (order === 'campaign' && !campaignFoes(w).length) return 'You have no enemy with a system to take.';
  return null;
}

const far = (w: World, a: SectorId, b: SectorId) => hops(w.galaxy, a, b, openChart(w))?.length ?? 99;
/** The nearest place of the player's to gather at. */
const camp = (w: World, near: SectorId): SectorId => {
  let best: SectorId = 'lantern';
  for (const id of sectorIds(w.galaxy)) if (w.sectors[id]!.owner === 'player' && far(w, near, id) < far(w, near, best)) best = id;
  return best;
};

/** One step of a campaign: gather, go, take it, look for the next. */
function campaign(w: World, wing: Wing, signals: Signal[]): void {
  const done = (text: string) => {
    wing.order = 'defend';
    wing.at = camp(w, wing.at);
    delete wing.foe;
    delete wing.phase;
    report(w, signals, 'war', text, wing.at);
  };
  const { foe } = wing;
  if (!foe || !hostile(w, 'player', foe)) return done(`${wing.name} has nobody left to fight, and is coming home.`);
  const goals = sectorIds(w.galaxy).filter((id) => w.sectors[id]!.owner === foe && !defOf(w, id).core && far(w, wing.at, id) < 99);
  if (!goals.length) return done(`${wing.name} has taken everything the ${FACTIONS[foe].short} had within reach.`);
  const ships = shipsOf(w, wing);
  const fit = ships.filter((s) => s.phase === 'fleet');
  if (w.sectors[wing.at]!.owner !== foe) {
    const from = camp(w, wing.at);
    wing.at = goals.sort((a, b) => far(w, from, a) - far(w, from, b) || (a < b ? -1 : 1))[0]!;
    wing.phase = 'gather';
  }
  const chance = odds(w, fit, wing.at).ratio;
  const base = camp(w, wing.at);
  const sound = fit.length ? fit.reduce((n, s) => n + s.hp / hullOf(s), 0) / fit.length : 0;
  if (wing.phase === 'advance') {
    if (fit.length < Math.max(1, ships.length * 0.4) || (chance < 0.55 && wing.stance !== 'bitter')) wing.phase = 'gather';
  } else {
    const together = fit.filter((s) => (s.jump?.to ?? s.sector) === base).length;
    const wanted = wing.refill ? Object.values(wing.roll).reduce((n, k) => n + k, 0) : 0;
    if (fit.length >= Math.max(1, ships.length * 0.8, wanted * 0.7) && together >= fit.length * 0.8 && sound > 0.8 && chance >= (wing.stance === 'bitter' ? 0.8 : 1.15)) {
      wing.phase = 'advance';
      report(w, signals, 'war', `${wing.name} is moving on ${nameOf(w, wing.at)}.`, wing.at);
    }
  }
  wing.post = wing.phase === 'advance' ? wing.at : base;
}

/** Somewhere of the player's that is being shot at or taken. */
function alarm(w: World, wing: Wing, here: Map<SectorId, Ship[]>): SectorId | null {
  let best: { id: SectorId; far: number } | null = null;
  for (const id of sectorIds(w.galaxy)) {
    const s = w.sectors[id]!;
    if (s.owner !== 'player') continue;
    if (!(s.claimant && s.claimant !== 'player' && s.claim > 0) && !(here.get(id) ?? []).some((x) => hostile(w, 'player', x.owner))) continue;
    const d = far(w, wing.at, id);
    if (d < 99 && (!best || d < best.far)) best = { id, far: d };
  }
  if (!best) return null;
  return wing.stance === 'bitter' || odds(w, shipsOf(w, wing).filter((s) => s.phase === 'fleet'), best.id).ratio > 0.6 ? best.id : null;
}

/** Every few seconds: escorts go where they are needed, blockades close, campaigns move on. */
export function stepWings(w: World, here: Map<SectorId, Ship[]>, signals: Signal[]): void {
  const closed: SectorId[] = [];
  const chart = openChart(w);
  for (const wing of w.navy.wings) {
    const was = wing.post;
    wing.post = wing.at;
    if (wing.order === 'campaign') campaign(w, wing, signals);
    else if (wing.order === 'defend') wing.post = alarm(w, wing, here) ?? wing.at;
    else if (wing.order === 'escort') {
      const need = new Map<SectorId, number>();
      for (const s of w.ships) {
        const n = s.owner === 'pirate' ? 12 : s.owner === 'player' && s.cargo ? 1 : 0;
        if (n) need.set(s.sector, (need.get(s.sector) ?? 0) + n);
      }
      let best = 0;
      for (const id of sectorIds(w.galaxy)) {
        const n = need.get(id) ?? 0;
        if (n <= best || !w.sectors[id]!.discovered || w.sectors[id]!.owner === 'swarm' || hostileTo(w, w.sectors[id]!.owner)) continue;
        if ((hops(w.galaxy, wing.at, id, chart)?.length ?? 99) > 2) continue;
        best = n;
        wing.post = id;
      }
    } else if (wing.order === 'blockade' && !pointless(w, 'blockade', wing.at)) {
      const ships = here.get(wing.at) ?? [];
      const ours = ships.filter((s) => s.owner === 'player' && wingOf(w, s) === wing).length;
      if (ours >= 2 && !ships.some((s) => s.owner === w.sectors[wing.at]!.owner)) closed.push(wing.at);
    }
    // New orders reach ships that are still on their way to the last ones.
    if (wing.post !== was) for (const s of shipsOf(w, wing)) if (s.phase === 'fleet' && !s.jump) s.path = [];
  }
  w.blockades = closed;
}

/** What the roll asks for and nobody has laid down yet. */
export function vacancies(w: World, wing: Wing, coming: WarshipKind[]): WarshipKind[] {
  const have = count([...shipsOf(w, wing), ...coming.map((kind) => ({ kind }))]);
  return WARSHIP_IDS.filter((k) => !mayBuild(w, k)).flatMap((k) => Array.from({ length: Math.max(0, (wing.roll[k] ?? 0) - (have[k] ?? 0)) }, () => k));
}
export const rollSize = (wing: Wing) => Object.values(wing.roll).reduce((n, k) => n + k, 0);
export const payOf = (ships: Ship[]) => ships.reduce((n, s) => n + (TUNING.navyPay[s.kind as WarshipKind] ?? 0), 0);

/* ---------- what happened ---------- */

const QUIET = 25;
const KEPT = 14;
const add = (tally: Partial<Record<ShipKind, number>>, kind: ShipKind) => { tally[kind] = (tally[kind] ?? 0) + 1; };

/** Writes down who is in a fight the player has a part in. Called every second there is one. */
export function witness(w: World, id: SectorId, ships: Ship[]): void {
  const theirs = ships.filter((s) => s.owner !== 'player' && hostile(w, 'player', s.owner));
  const ours = ships.filter((s) => s.owner === 'player');
  if (!theirs.length || !ours.length) return;
  let b = w.battles.find((x) => !x.over && x.sector === id);
  if (!b) {
    b = { id: w.nextId++, sector: id, foe: theirs[0]!.owner, from: w.tick, last: w.tick, over: false, wings: [], ours: { sent: {}, lost: {} }, theirs: { sent: {}, lost: {} }, seen: [] };
    w.battles.push(b);
    if (w.battles.length > KEPT) w.battles.shift();
  }
  b.last = w.tick;
  for (const s of [...ours, ...theirs]) {
    if (b.seen.includes(s.id)) continue;
    b.seen.push(s.id);
    add((s.owner === 'player' ? b.ours : b.theirs).sent, s.kind);
    if (s.owner !== 'player') continue;
    const { name } = wingOf(w, s);
    if (!b.wings.includes(name)) b.wings.push(name);
  }
}
/** A warship has gone down. */
export function fallen(w: World, ship: Ship): void {
  const b = w.battles.find((x) => !x.over && x.sector === ship.sector);
  if (b) add((ship.owner === 'player' ? b.ours : b.theirs).lost, ship.kind);
}
export const sum = (tally: Partial<Record<ShipKind, number>>) => Object.values(tally).reduce((n, k) => n + k, 0);
const weigh = (tally: Partial<Record<ShipKind, number>>) => Object.entries(tally).reduce((n, [k, m]) => n + m * (CLASS[k as ShipKind]?.weight ?? 0), 0);
/** Whoever leaves first has not lost, as long as it cost the others more. */
export const outcome = (b: Battle): 'won' | 'lost' | 'broken off' => (b.won ? 'won' : weigh(b.theirs.lost) > weigh(b.ours.lost) ? 'broken off' : 'lost');
export function closeBattles(w: World, here: Map<SectorId, Ship[]>, signals: Signal[]): void {
  for (const b of w.battles) {
    if (b.over || w.tick - b.last < QUIET) continue;
    b.over = true;
    b.seen = [];
    const left = here.get(b.sector) ?? [];
    // Ships in for repairs hold nothing.
    const up = left.filter((s) => s.phase !== 'repair');
    b.won = up.some((s) => s.owner === 'player') && !up.some((s) => hostile(w, 'player', s.owner));
    const [lost, sunk] = [sum(b.ours.lost), sum(b.theirs.lost)];
    if (lost + sunk < 3) continue;
    report(w, signals, outcome(b) === 'lost' ? 'danger' : 'war', `The fight over ${nameOf(w, b.sector)} is ${outcome(b)}. You lost ${lost || 'no'} ${lost === 1 ? 'ship' : 'ships'}, and they lost ${sunk || 'none'}.`, b.sector);
  }
  // Scuffles nobody died in are not worth keeping.
  w.battles = w.battles.filter((b) => !b.over || sum(b.ours.lost) + sum(b.theirs.lost) > 0);
}
