import { knows } from './crew';
import { had } from './data';
import { report } from './events';
import { nameOf } from './nav';
import { pick } from './rng';
import { has, lore } from './stars';
import type { Colony, FocusId, Governor, SectorId, Signal, TraitId, World } from './types';

/**
 * People move to systems that fly the player's flag, and stay while the habitats there keep running.
 * That is the whole rule: food, fuel, circuits and war do the rest through the ordinary economy.
 */

/** Thousands of people at which a place earns its next name. */
export const RANKS = [
  { name: 'Outpost', at: 0 }, { name: 'Settlement', at: 6 }, { name: 'Town', at: 24 }, { name: 'City', at: 60 }, { name: 'Metropolis', at: 110 },
] as const;
/** Room for people without any habitat, and what each habitat adds. */
const TENTS = 9;
const PER_HABITAT = 26;

/** What a colony can be good at. Every step above outpost adds `step` again. */
export const FOCUS: Record<FocusId, { name: string; about: string; step: number }> = {
  market: { name: 'Market', about: 'Taxes bring in more, half as much again per rank.', step: 0.5 },
  works: { name: 'Works', about: 'Your stations here run 12% faster per rank.', step: 0.12 },
  archive: { name: 'Archive', about: 'Earns insight, one every four minutes per rank.', step: 0.25 },
  yards: { name: 'Yards', about: 'Shipyards and drydocks here build 30% faster per rank.', step: 0.3 },
  stronghold: { name: 'Stronghold', about: 'Stations here shoot harder, and the system is slower to fall.', step: 0.5 },
};
export const FOCUS_IDS = Object.keys(FOCUS) as FocusId[];

/** A city can raise one thing nobody else has. It works for the whole company, for as long as the city is yours. */
export const WORKS: Record<FocusId, { name: string; about: string; hue: string }> = {
  market: { name: 'The Long Arcade', about: 'Taxes in all your systems are half as high again.', hue: '#ffdf94' },
  works: { name: 'The Great Loom', about: 'All your stations run 12% faster.', hue: '#ff9a5a' },
  archive: { name: 'The Lantern Library', about: 'Three insight every minute.', hue: '#b9a4ff' },
  yards: { name: 'The Slipway', about: 'All your shipyards and drydocks build twice as fast, and crews cost half.', hue: '#7fd0ff' },
  stronghold: { name: 'The Long Wall', about: 'Your stations everywhere shoot twice as hard, and your systems fall half as fast.', hue: '#ff6a6a' },
};
export const hasWork = (w: World, f: FocusId): boolean => { const at = w.works[f]; return at !== undefined && w.sectors[at]!.owner === 'player'; };

type Effect = 'tax' | 'growth' | 'works' | 'archive' | 'yards' | 'stronghold';
/** Governors come with one gift and one flaw. */
export const TRAITS: Record<TraitId, { name: string; about: string; does: Partial<Record<Effect, number>> }> = {
  beloved: { name: 'Beloved', about: 'people arrive 60% faster', does: { growth: 0.6 } },
  frugal: { name: 'Frugal', about: 'taxes bring in 40% more', does: { tax: 0.4 } },
  driven: { name: 'Driven', about: 'stations run 12% faster', does: { works: 0.12 } },
  learned: { name: 'Learned', about: 'one insight every four minutes', does: { archive: 0.25 } },
  veteran: { name: 'Veteran', about: 'the system is much harder to take', does: { stronghold: 0.8 } },
  shipwright: { name: 'Shipwright', about: 'ships are built 35% faster', does: { yards: 0.35 } },
  vain: { name: 'Vain', about: 'a quarter of the taxes go on statues', does: { tax: -0.25 } },
  gruff: { name: 'Gruff', about: 'people arrive 30% slower', does: { growth: -0.3 } },
  idle: { name: 'Unhurried', about: 'stations run 6% slower', does: { works: -0.06 } },
  trusting: { name: 'Trusting', about: 'the system is easier to take', does: { stronghold: -0.3 } },
};
const GIFTS: TraitId[] = ['beloved', 'frugal', 'driven', 'learned', 'veteran', 'shipwright'];
const FLAWS: TraitId[] = ['vain', 'gruff', 'idle', 'trusting'];
const NAMES = ['Oda Marrable', 'Cyprian Holt', 'Ysolde Kane', 'Benedikt Aro', 'Thandi Wren', 'Lucan Frey', 'Mirela Stagg', 'Osei Laurent', 'Perpetua Voss', 'Anselm Dray', 'Halima Crane', 'Tobias Ekwueme', 'Sunniva Roth', 'Caspar Lindqvist', 'Ximena Pell', 'Ravi Thorne', 'Edda Falk', 'Jules Abernathy'];

export const REFOCUS = 5000;
export const GOVERNOR_FEE = 4000;

export const colonyAt = (w: World, id: SectorId): Colony | undefined => (w.sectors[id]!.owner === 'player' ? w.colonies[id] : undefined);
export const rankOf = (people: number): number => RANKS.reduce((n, r, i) => (people >= r.at ? i : n), 0);
export const rankAt = (w: World, id: SectorId): number => rankOf(colonyAt(w, id)?.people ?? 0);

/** Systems of the player's that have grown into cities. */
export const cities = (w: World): number => Object.keys(w.colonies).filter((id) => rankAt(w, id) >= 3).length;

/** What rank, focus and governor add up to, for one kind of effect. */
export function boon(w: World, id: SectorId, what: Effect): number {
  const c = colonyAt(w, id);
  if (!c) return 0;
  const focus = what === 'tax' ? 'market' : what;
  let sum = c.focus === focus ? rankOf(c.people) * FOCUS[c.focus].step * (1 + lore(w, 'focus')) : 0;
  // Great works reach everywhere, apart from the library, which counts once.
  if (what !== 'growth' && what !== 'archive' && hasWork(w, focus as FocusId)) sum += { tax: 0.5, works: 0.12, yards: 1, stronghold: 1 }[what];
  if (c.governor) sum += (TRAITS[c.governor.gift].does[what] ?? 0) + (TRAITS[c.governor.flaw].does[what] ?? 0) * (has(w, 'discretion') ? 0.5 : 1);
  return sum;
}

/** Habitats, how many of them run, how many have luxuries and medicine as well, and how many people fit. */
function homes(w: World, id: SectorId): { all: number; lit: number; joy: number; health: number; room: number } {
  let [all, lit, joy, health, room] = [0, 0, 0, 0, TENTS];
  for (const s of w.stations) {
    if (s.sector !== id || s.owner !== 'player') continue;
    for (const m of s.modules) {
      if (m.id !== 'habitat') continue;
      all++;
      room += PER_HABITAT * (1 + 0.25 * (m.mark ?? 0)) * (m.spec === 'terraces' ? 1.6 : 1) * (1 + lore(w, 'room'));
      if (!m.running) continue;
      lit++;
      if (had(m, 'luxuries')) joy++;
      if (had(m, 'medicine')) health++;
    }
  }
  return { all, lit, joy, health, room: Math.round(room) };
}
export const roomAt = (w: World, id: SectorId): number => homes(w, id).room;
/** Credits a minute. */
export const taxOf = (w: World, id: SectorId): number => (colonyAt(w, id)?.people ?? 0) * 3 * (1 + 0.5 * (1 + lore(w, 'comfort')) * (colonyAt(w, id)?.joy ?? 0)) * Math.max(0.2, 1 + lore(w, 'tax')) * Math.max(0, 1 + boon(w, id, 'tax'));

/** People living over a world, whoever they answer to. The map draws their lights. */
export function peopleIn(w: World, id: SectorId): number {
  const { owner } = w.sectors[id]!;
  if (owner === 'swarm') return 0;
  const own = colonyAt(w, id);
  if (own) return own.people;
  let n = 0;
  for (const s of w.stations) if (s.sector === id) for (const m of s.modules) if (m.id === 'habitat' && m.running) n++;
  return n * PER_HABITAT;
}

function applicant(w: World): Governor {
  const used = new Set([...w.court, ...Object.values(w.colonies).map((c) => c.governor)].map((g) => g?.name));
  const free = NAMES.filter((n) => !used.has(n));
  return { name: free.length ? pick(w, free) : `${pick(w, NAMES)} the younger`, gift: pick(w, GIFTS), flaw: pick(w, FLAWS) };
}

/** Once a minute. */
export function stepColonies(w: World, signals: Signal[]): void {
  for (const [id, sector] of Object.entries(w.sectors)) {
    if (sector.owner === 'player') w.colonies[id] ??= { people: 1, fed: 1, joy: 0, health: 0, focus: null, governor: null };
  }
  const ours = Object.keys(w.colonies).filter((id) => colonyAt(w, id));
  if (hasWork(w, 'archive')) w.insight += 3;
  for (const [id, c] of Object.entries(w.colonies)) {
    const before = rankOf(c.people);
    if (!ours.includes(id)) {
      // Somebody else's flag. Some leave, most keep their heads down and wait.
      if (c.people > 5) c.people *= 0.99;
      continue;
    }
    const { all, lit, joy, health, room } = homes(w, id);
    c.fed += ((all ? lit / all : 1) - c.fed) * 0.2;
    c.joy += ((all ? joy / all : 0) - c.joy) * 0.2;
    c.health += ((all ? health / all : 0) - c.health) * 0.2;
    const kind = w.stations.some((s) => s.sector === id && knows(s, 'kindly')) ? 1.3 : 1;
    if (c.fed < 0.45 || c.people > room) c.people = Math.max(1, c.people * 0.985);
    else c.people = Math.min(room, c.people + Math.max(0.2, c.people * 0.03) * (1.05 - c.people / room) * c.fed * (1 + 0.6 * c.health) * Math.max(0.2, 1 + boon(w, id, 'growth')) * Math.max(0.2, 1 + lore(w, 'grow')) * kind * (w.origin === 'steward' ? 1.4 : 1));
    const tax = taxOf(w, id);
    w.credits += tax;
    w.stats.revenue += tax;
    w.till.taxes += tax;
    w.insight += Math.max(0, boon(w, id, 'archive')) + 0.1 * lore(w, 'land');
    const now = rankOf(c.people);
    if (now > before) {
      signals.push({ type: 'grown', sector: id, rank: now });
      report(w, signals, 'build', `${nameOf(w, id)} is a ${RANKS[now]!.name.toLowerCase()} now.${now === 1 ? ' It can choose what to be good at.' : now === 2 ? ' It wants a governor.' : ''}`, id);
    } else if (now < before) report(w, signals, 'danger', `People are leaving ${nameOf(w, id)}. Its habitats are running dry.`, id);
  }
  if (ours.some((id) => rankAt(w, id) >= 2) && (!w.court.length || w.tick % 1500 === 0)) {
    w.court = [];
    for (let i = 0; i < 3; i++) w.court.push(applicant(w));
  }
}

/** A system went dark. Whoever can get away heads for the player's brightest lights. */
export function flee(w: World, from: SectorId, signals: Signal[]): void {
  const lost = w.colonies[from];
  const crowd = lost ? lost.people * 0.25 : w.stations.some((s) => s.sector === from && s.modules.some((m) => m.id === 'habitat')) ? 6 : 0;
  if (lost) lost.people -= crowd;
  const haven = Object.keys(w.colonies).filter((id) => id !== from && colonyAt(w, id)).sort((a, b) => w.colonies[b]!.people - w.colonies[a]!.people)[0];
  if (!haven || crowd < 2) return;
  w.colonies[haven]!.people += crowd;
  report(w, signals, 'swarm', `${Math.round(crowd)},000 people got out of ${nameOf(w, from)}. They have asked ${nameOf(w, haven)} for beds.`, haven);
}
