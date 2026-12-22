import { refresh } from './economy';
import { report } from './events';
import { STARS, closed, has, mayLight, routeTo, starCost, timesOf } from './stars';
import type { Signal, World } from './types';

/** Lighting stars, one at a time or a whole road of them. */

/** Lights one star. A fork also needs to know which way. */
export function research(w: World, id: string, side?: 0 | 1): string | null {
  const star = STARS[id];
  if (!star) return 'No such star.';
  const no = closed(w, id);
  if (no) return no === 'taught' ? 'Only a power that trusts you teaches this.' : no;
  if (!mayLight(w, id)) return 'Light a star next to it first.';
  if (star.kind === 'fork' && side === undefined) return 'Choose one of the two.';
  const cost = starCost(w, id);
  if (w.insight < cost) return `Needs ${Math.ceil(cost - w.insight)} more insight.`;
  w.insight -= cost;
  if (star.kind === 'endless') w.refined[star.house] = timesOf(w, star.house) + 1;
  else w.tech.push(id);
  if (star.kind === 'fork') w.tech.push(`${id}:${side}`);
  w.plan = w.plan.filter((p) => bare(p) !== id);
  for (const s of w.stations) if (s.owner === 'player') refresh(w, s);
  return null;
}

/** A plan entry without the choice that goes with it. */
export const bare = (entry: string) => entry.split(':')[0]!;
export const planned = (w: World, id: string) => w.plan.some((p) => bare(p) === id);

/** Puts a star and everything on the way to it at the end of the plan. */
export function aimFor(w: World, id: string): string | null {
  if (planned(w, id)) return null;
  // The way there may start from something that is only planned so far.
  const ahead: World = { ...w, tech: [...w.tech, ...w.plan.map(bare)] };
  const way = routeTo(ahead, id);
  if (!way) return 'There is no way there from here.';
  w.plan.push(...way);
  return null;
}
/** Takes a star out of the plan, and whatever could only be reached through it. */
export function forgo(w: World, id: string): void {
  const kept: string[] = [];
  for (const p of w.plan) {
    if (bare(p) === id) continue;
    const then: World = { ...w, tech: [...w.tech, ...kept.map(bare)] };
    if (mayLight(then, bare(p))) kept.push(p);
  }
  w.plan = kept;
}
export function decide(w: World, id: string, side: 0 | 1): void {
  w.plan = w.plan.map((p) => (bare(p) === id ? `${id}:${side}` : p));
}
/** The next star in the plan, and whether it waits for an answer. */
export function upNext(w: World): { id: string; asks: boolean } | null {
  const [first] = w.plan;
  if (!first) return null;
  const id = bare(first);
  return { id, asks: STARS[id]!.kind === 'fork' && !first.includes(':') };
}

export function stepPlan(w: World, signals: Signal[]): void {
  const next = upNext(w);
  if (!next) return;
  const { id } = next;
  const no = closed(w, id);
  // Waiting for a teacher is fine. Anything else will not get better.
  if ((no && no !== 'taught') || (has(w, id) && STARS[id]!.kind !== 'endless')) return forgo(w, id);
  if (no || next.asks || w.insight < starCost(w, id)) return;
  const side = w.plan[0]!.includes(':') ? (Number(w.plan[0]!.split(':')[1]) as 0 | 1) : undefined;
  if (research(w, id, side) !== null) return forgo(w, id);
  const star = STARS[id]!;
  report(w, signals, 'gate', `You have learned ${star.sides && side !== undefined ? star.sides[side].name.toLowerCase() : star.name.toLowerCase()}.`);
}
