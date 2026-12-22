import { boon } from './colonies';
import { bossOf, knows } from './crew';
import { SHIP_STATS, SIZES, isWarship } from './data';
import { isPower } from './economy';
import { treaty } from './rulers';
import type { Ship, Station, World } from './types';

export type Branch = 'Trade' | 'Industry' | 'War' | 'The old light';
export interface TechDef { name: string; branch: Branch; cost: number; needs?: string; about: string }

export const TECHS = {
  holds: { name: 'Packed holds', branch: 'Trade', cost: 8, about: 'Your freighters and haulers carry 25% more.' },
  drives: { name: 'Tuned drives', branch: 'Trade', cost: 16, needs: 'holds', about: 'Your freighters and haulers fly 20% faster.' },
  brokers: { name: 'Brokers', branch: 'Trade', cost: 28, needs: 'drives', about: 'Every sale pays 8% more.' },
  ledgers: { name: 'Shared ledgers', branch: 'Trade', cost: 45, needs: 'brokers', about: 'Pilots search one jump further and learn twice as fast.' },
  lean: { name: 'Lean lines', branch: 'Industry', cost: 10, about: 'Your modules run 20% faster.' },
  prefab: { name: 'Prefab decks', branch: 'Industry', cost: 18, needs: 'lean', about: 'Stations and modules cost a quarter less.' },
  annex: { name: 'Annexes', branch: 'Industry', cost: 30, needs: 'prefab', about: 'Every station holds two modules more.' },
  drills: { name: 'Deep drills', branch: 'Industry', cost: 45, needs: 'annex', about: 'Your mines, harvesters and quarries dig 40% more.' },
  plating: { name: 'Layered plating', branch: 'War', cost: 12, about: 'Your warships take 25% less damage.' },
  gunnery: { name: 'Gunnery tables', branch: 'War', cost: 22, needs: 'plating', about: 'Your warships hit 25% harder.' },
  destroyers: { name: 'Destroyers', branch: 'War', cost: 35, needs: 'gunnery', about: 'Drydocks can build destroyers.' },
  logistics: { name: 'Fleet tenders', branch: 'War', cost: 45, needs: 'destroyers', about: 'Your fleet uses half the arms and half the pay.' },
  envoys: { name: 'Standing envoys', branch: 'The old light', cost: 10, about: 'Deliveries and gifts win half as much standing again.' },
  gatecraft: { name: 'Gatecraft', branch: 'The old light', cost: 25, needs: 'envoys', about: 'Waking a gate takes a third less of everything.' },
  quiet: { name: 'Quiet running', branch: 'The old light', cost: 35, needs: 'gatecraft', about: 'Your freighters are half as likely to be hit.' },
  crown: { name: 'The Crown', branch: 'The old light', cost: 70, needs: 'quiet', about: 'You understand what was being built around Hollow Star, and how to finish it.' },
} satisfies Record<string, TechDef>;
export type TechId = keyof typeof TECHS;
export const TECH_IDS = Object.keys(TECHS) as TechId[];
export const techDef = (id: TechId): TechDef => TECHS[id];
export const branchDone = (w: World, b: Branch) => TECH_IDS.every((id) => techDef(id).branch !== b || has(w, id));

/** What there is left to learn once a branch is finished. Each step adds the same again and costs more. */
export const REFINEMENTS: Record<Branch, { name: string; step: number; about: string }> = {
  Trade: { name: 'Sharper margins', step: 0.02, about: 'Every sale pays 2% more.' },
  Industry: { name: 'Finer tolerances', step: 0.03, about: 'Your modules run 3% faster.' },
  War: { name: 'Longer drills', step: 0.03, about: 'Your warships hit 3% harder.' },
  'The old light': { name: 'Longer memories', step: 0.05, about: 'Deliveries win 5% more standing.' },
};
export const BRANCHES = Object.keys(REFINEMENTS) as Branch[];
export const refinedTo = (w: World, b: Branch) => w.refined[b] ?? 0;
export const refineCost = (w: World, b: Branch) => Math.round((50 * (refinedTo(w, b) + 1) ** 1.3) / 5) * 5;
const refined = (w: World, b: Branch) => refinedTo(w, b) * REFINEMENTS[b].step;

export const has = (w: World, id: TechId) => w.tech.includes(id);

export const holdOf = (w: World, s: Ship) =>
  Math.round(SHIP_STATS[s.kind].hold * (s.owner === 'player' && has(w, 'holds') ? 1.25 : 1) * (s.fit === 'racks' ? 1.25 : 1) * (s.post !== undefined && knows(bossOf(w, s), 'stevedore') ? 1.2 : 1));
export const speedOf = (w: World, s: Ship) =>
  SHIP_STATS[s.kind].speed * (s.owner === 'player' && !isWarship(s.kind) && has(w, 'drives') ? 1.2 : 1) * (s.fit === 'tuned' ? 1.25 : 1) * (s.post !== undefined && knows(bossOf(w, s), 'swift') ? 1.15 : 1);
export const saleBonus = (w: World) => (has(w, 'brokers') ? 1.08 : 1) + refined(w, 'Trade');
/** What a ship of the player's gets for a sale, next to the price on the board. */
export const salesOf = (w: World, s: Ship) => saleBonus(w) * (s.post !== undefined && knows(bossOf(w, s), 'haggler') ? 1.1 : 1);
/** How hard the player's warships hit, against anyone else's. */
export const gunnery = (w: World) => (has(w, 'gunnery') ? 1.25 : 1) + refined(w, 'War');
/** How far a delivery moves a power's opinion. */
export const goodwill = (w: World) => (has(w, 'envoys') ? 1.5 : 1) + refined(w, 'The old light');
export const slotsOf = (w: World, s: Station) => SIZES[s.size ?? 0]!.slots + (has(w, 'annex') ? 2 : 0);
export const buildDiscount = (w: World) => (has(w, 'prefab') ? 0.75 : 1);

/** How fast a station works. Systems we hold run better than ones we lease in. */
export function workRate(w: World, s: Station): number {
  if (s.owner !== 'player') return 1;
  const { owner } = w.sectors[s.sector]!;
  return ((has(w, 'lean') ? 1.2 : 1) + refined(w, 'Industry')) * (owner === 'player' ? 1.15 + boon(w, s.sector, 'works') : isPower(owner) && treaty(w, owner, 'ports') ? 1.15 : 1);
}
