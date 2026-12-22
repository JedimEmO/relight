import { chooseDrill, choosePerk, hireManager, managerFee, playerStations } from './commands';
import { berthsOf, offerFor } from './crew';
import { overrun } from './economy';
import { drillFor } from './fleets';
import { report } from './events';
import type { CivilKind, Signal, Station, World } from './types';
import { bound } from './yards';

// Rules for the whole company, so that the thirtieth station takes no more work than the third.

/** How many ships a station keeps: its own rule, or else the company's. */
export const rosterOf = (w: World, s: Station): { kind: CivilKind; n: number } => s.roster ?? w.house.workers;

/** The managed station with the most room for one more worker. Empty ones come first. */
export const shorthanded = (w: World): Station | undefined => playerStations(w)
  .filter((s) => s.manager && !overrun(w, s) && bound(w, s) < berthsOf(w, s))
  .sort((a, b) => bound(w, a) - bound(w, b) || a.id - b.id)[0];

/** Every few seconds: hires whoever has applied, and lets people pick what to learn. They pick what their own trade teaches. */
export function stepHouse(w: World, signals: Signal[]): void {
  if (w.house.hire) {
    const s = playerStations(w).find((x) => !x.manager && x.modules.length > 0 && !overrun(w, x));
    const best = s && [...w.hands].sort((a, b) => b.level - a.level).find((m) => w.credits > managerFee(w, m) * 2);
    if (s && best && !hireManager(w, s.id, best.name)) report(w, signals, 'pilot', `${best.name} now runs ${s.name}.`, s.sector);
  }
  if (!w.house.lessons) return;
  for (const s of playerStations(w)) {
    const offer = s.manager && offerFor(s.manager);
    if (offer) choosePerk(w, s.id, offer[0]);
  }
  for (const wing of w.navy.wings) {
    const offer = drillFor(wing.commander);
    if (offer) chooseDrill(w, wing.id, offer[0]);
  }
}
