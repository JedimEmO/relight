import * as cmd from '../src/sim/commands';
import { refresh } from '../src/sim/economy';
import { step } from '../src/sim/step';
import type { Signal, World } from '../src/sim/types';
import { createWorld, makeShip } from '../src/sim/world';

export function run(w: World, ticks: number): Signal[] {
  const all: Signal[] = [];
  for (let i = 0; i < ticks; i++) step(w, all);
  return all;
}

/** A company far enough along to exercise pilots, stations and debt. */
export function established(seed = 7): World {
  const w = createWorld(seed);
  for (const [id, s] of Object.entries(w.sectors)) if (id !== 'hollow' && !id.startsWith('dark')) s.discovered = true;
  w.credits = 60000;
  const port = w.stations.find((s) => s.name === 'Lantern Exchange')!;
  for (let i = 0; i < 4; i++) makeShip(w, 'freighter', 'player', port, `Tender ${i + 1}`);
  w.credits -= 9000;
  for (const s of cmd.playerShips(w)) cmd.hirePilot(w, s.id);
  cmd.buildStation(w, 'lantern', 'smelter');
  return w;
}

/** Teaches the company something without asking how it got there. Forks read `id:0`. */
export function know(w: World, ...ids: string[]): void {
  for (const id of ids) w.tech.push(...(id.includes(':') ? [id.split(':')[0]!, id] : [id]));
  for (const s of w.stations) if (s.owner === 'player') refresh(w, s);
}

/** Hands a building site everything it asked for. */
export function supply(w: World): void {
  for (const s of w.stations) if (s.owner === 'player' && s.project) s.project.got = { ...s.project.need };
}
