import { hostileTo, isPower, openChart } from './economy';
import { hops, sectorIds } from './nav';
import { pick } from './rng';
import type { Commander, KnackId, SectorId, Ship, Wing, WingOrder, World } from './types';

/** The player's warships fly in wings. Each has a post, an order and somebody in charge. */

export const ORDERS: Record<WingOrder, { name: string; about: string }> = {
  guard: { name: 'Guard', about: 'Holds this system. An empty or hostile one becomes yours.' },
  escort: { name: 'Escort', about: 'Covers your freighters up to two jumps out, and hunts pirates.' },
  blockade: { name: 'Blockade', about: 'Stops all trade with an enemy’s stations here, until they pay for peace.' },
  raid: { name: 'Raid', about: 'Boards the freighters of whoever holds this system, and sells the cargo. They will mind.' },
};
export const ORDER_IDS = Object.keys(ORDERS) as WingOrder[];

export const KNACKS: Record<KnackId, { name: string; about: string }> = {
  bold: { name: 'Bold', about: 'the wing hits 20% harder' },
  careful: { name: 'Careful', about: 'the wing takes 20% less damage' },
  thrifty: { name: 'Thrifty', about: 'the wing uses half the arms' },
  hunter: { name: 'Hunter', about: 'prizes and bounties pay half as much again' },
};
const NAMES = ['Ilka Moreau', 'Dag Thorsen', 'Amara Voss', 'Piotr Kade', 'Selene Ruiz', 'Hob Castellan', 'Yara Nightingale', 'Finn Achebe', 'Morwen Zell', 'Casimir Boyd', 'Leocadia Tarn', 'Bram Okonkwo'];
const WINGS = ['Home Wing', 'Second Wing', 'Lantern Wing', 'Long Wing'];
export const MOST_WINGS = WINGS.length;
/** Experience at which a commander reaches the next level. Every level adds `EDGE` to the wing's guns. */
export const LEVELS = [0, 10, 30, 70, 140];
export const EDGE = 0.08;

export function newCommander(w: World): Commander {
  const used = new Set(w.navy.wings.map((x) => x.commander.name));
  return { name: pick(w, NAMES.filter((n) => !used.has(n))), knack: pick(w, Object.keys(KNACKS) as KnackId[]), xp: 0 };
}
export const levelOf = (c: Commander) => LEVELS.reduce((n, at, i) => (c.xp >= at ? i + 1 : n), 1);

export function newWing(w: World, at: SectorId): Wing {
  const used = new Set(w.navy.wings.map((x) => x.name));
  const wing: Wing = { id: w.nextId++, name: WINGS.find((n) => !used.has(n))!, at, post: at, order: 'guard', commander: newCommander(w), restUntil: 0, prizes: 0 };
  w.navy.wings.push(wing);
  return wing;
}

export const wingById = (w: World, id: number | undefined) => w.navy.wings.find((x) => x.id === id);
/** A ship whose wing is gone flies with the first one. */
export const wingOf = (w: World, s: Ship): Wing => wingById(w, s.wing) ?? w.navy.wings[0]!;
export const shipsOf = (w: World, wing: Wing) => w.ships.filter((s) => s.owner === 'player' && s.wing !== undefined && wingOf(w, s) === wing);

/** What a commander adds to the guns, takes off the damage, or saves in arms. */
export const punch = (c: Commander) => 1 + (levelOf(c) - 1) * EDGE + (c.knack === 'bold' ? 0.2 : 0);
export const spoils = (c: Commander) => (c.knack === 'hunter' ? 1.5 : 1);

/** Whether a wing with this order here would do anything. Null means yes. */
export function pointless(w: World, order: WingOrder, at: SectorId): string | null {
  const { owner } = w.sectors[at]!;
  if (order === 'raid' && !isPower(owner)) return 'Raids need a system held by one of the four powers.';
  if (order === 'blockade' && !(isPower(owner) && hostileTo(w, owner))) return 'A blockade needs a power that is hostile to you.';
  return null;
}

/** Every few seconds: escorts go where they are needed, blockades close. */
export function stepWings(w: World, here: Map<SectorId, Ship[]>): void {
  const closed: SectorId[] = [];
  const chart = openChart(w);
  for (const wing of w.navy.wings) {
    wing.post = wing.at;
    if (wing.order === 'escort') {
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
  }
  w.blockades = closed;
}
