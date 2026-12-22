import { describe, expect, it } from 'vitest';
import * as cmd from '../src/sim/commands';
import { bossOf, offerFor, workersOf } from '../src/sim/crew';
import { POWERS } from '../src/sim/data';
import { rosterOf, shorthanded } from '../src/sim/house';
import { LEAGUE, inLeague, seized } from '../src/sim/politics';
import { pack, unpack } from '../src/sim/save';
import { FIRST_SALE } from '../src/sim/ships';
import { crowded } from '../src/sim/step';
import type { ModuleId, Signal, World } from '../src/sim/types';
import { SPOILS, handOver, heldBy } from '../src/sim/war';
import { freeSlot, makeShip, makeStation } from '../src/sim/world';
import { bound } from '../src/sim/yards';
import { established, run } from './helpers';

const shop = (w: World, modules: ModuleId[], sector = 'lantern') => makeStation(w, 'Shop', 'player', sector, freeSlot(w, sector)!, modules);
const boss = (w: World, s: ReturnType<typeof shop>) => { w.credits = 1e7; expect(cmd.hireManager(w, s.id, w.hands[0]!.name)).toBeNull(); };
const company = (n = 3) => {
  const w = established();
  const all = Array.from({ length: n }, (_, i) => shop(w, ['smelter'], ['lantern', 'west', 'east'][i % 3]!));
  run(w, 60 - (w.tick % 60));
  w.credits = 1e7;
  return { w, all };
};

describe('rules for every station', () => {
  it('fill berths everywhere, except where a station has a number of its own', () => {
    const { w, all } = company();
    for (const s of all) { run(w, 60); boss(w, s); }
    w.house.workers = { kind: 'freighter', n: 2 };
    expect(cmd.keepWorkers(w, all[2]!.id, 'freighter', 0)).toBeNull();
    expect(rosterOf(w, all[2]!).n).toBe(0);
    run(w, 200);
    expect(all.map((s) => bound(w, s))).toEqual([2, 2, 0]);
  });
  it('hire for stations nobody runs, and let people choose for themselves', () => {
    const { w, all } = company();
    run(w, 120);
    expect(all.some((s) => s.manager)).toBe(false);
    Object.assign(w.house, { hire: true, lessons: true });
    run(w, 240);
    expect(all.every((s) => s.manager)).toBe(true);
    const m = all[0]!.manager!;
    m.xp = 45;
    run(w, 80);
    expect(m.level).toBeGreaterThan(0);
    expect(offerFor(m)).toBeUndefined();
    expect(m.perks).toHaveLength(m.level);
  });
  it('never spend the last of the money', () => {
    const { w, all } = company();
    w.house.hire = true;
    w.credits = 100;
    run(w, 30);
    expect(all.some((s) => s.manager)).toBe(false);
  });
  it('survive a save', () => {
    const { w } = company();
    Object.assign(w.house, { hire: true, workers: { kind: 'hauler', n: 3 } });
    expect(unpack(pack(w, 1))!.world.house).toEqual({ hire: true, lessons: false, workers: { kind: 'hauler', n: 3 } });
  });
});

it('ships go to wherever hands are short, pilots included', () => {
  const { w, all } = company(2);
  for (const s of all) { run(w, 60); boss(w, s); }
  const port = w.stations.find((s) => s.name === 'Lantern Exchange')!;
  const ships = Array.from({ length: 3 }, (_, i) => makeShip(w, 'freighter', 'player', port, `New ${i}`));
  expect(cmd.assign(w, ships.map((s) => s.id), 'spread')).toEqual({ done: 3, no: null });
  expect(all.map((s) => workersOf(w, s).length).sort()).toEqual([1, 2]);
  expect(ships.every((s) => s.pilot && bossOf(w, s))).toBe(true);
  while (shorthanded(w)) cmd.assign(w, [makeShip(w, 'freighter', 'player', port, 'More').id], 'spread');
  const last = makeShip(w, 'freighter', 'player', port, 'Too many');
  expect(cmd.assign(w, [last.id], 'spread').done).toBe(0);
  // Nobody pays a pilot for a ship that has nowhere to go.
  expect(last.pilot).toBeNull();
});

describe('taking what belongs to the powers', () => {
  const take = (w: World, n: number, signals: Signal[] = []) => {
    const p = POWERS.find((x) => heldBy(w, x).length)!;
    for (const id of POWERS.flatMap((x) => heldBy(w, x)).filter((id) => !id.endsWith('capital')).slice(0, n)) handOver(w, id, 'player', signals);
    return p;
  };
  it('teaches something every time', () => {
    const w = established();
    const had = w.insight;
    take(w, 1);
    expect(w.insight).toBe(had + SPOILS);
    expect(seized(w)).toBe(1);
  });
  it('gives fair warning, and then unites everybody who does not trust you', () => {
    const w = established();
    w.powers.choir.standing = 90;
    take(w, LEAGUE[0]);
    run(w, 60);
    expect(w.league).toBe(1);
    expect(POWERS.some((p) => w.powers[p].feud)).toBe(false);
    take(w, LEAGUE[1]);
    w.powers.choir.standing = 90;
    run(w, 60);
    expect(w.league).toBe(2);
    expect(inLeague(w).sort()).toEqual(['compact', 'orchid', 'wrights']);
    for (const r of w.relations) if (r.a !== 'choir' && r.b !== 'choir') expect(r.war).toBe(false);
    // Peace takes one of them out of it.
    w.powers.orchid.feud = false;
    expect(inLeague(w)).not.toContain('orchid');
  });
});

it('the first sale of a good at a station teaches something, and the second does not', () => {
  const w = established();
  w.insight = 0;
  run(w, 1200);
  const firsts = Object.values(w.sold).reduce((n, bits) => n + bits.toString(2).replaceAll('0', '').length, 0);
  expect(firsts).toBeGreaterThan(3);
  expect(w.insight).toBeGreaterThanOrEqual(firsts * FIRST_SALE);
  expect(w.stats.trips).toBeGreaterThan(firsts);
});

it('every observatory after the first adds less', () => {
  const w = established();
  const worth = [1, 2, 4, 8].map((n) => { const s = shop(w, Array.from({ length: n }, () => 'observatory' as const)); const all = n * crowded(w); w.stations.splice(w.stations.indexOf(s), 1); return all; });
  expect(worth[1]! - worth[0]!).toBeLessThan(1);
  expect(worth).toEqual([...worth].sort((a, b) => a - b));
  expect(worth[3]).toBeLessThan(3);
});
