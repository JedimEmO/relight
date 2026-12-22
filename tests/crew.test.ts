import { describe, expect, it } from 'vitest';
import * as cmd from '../src/sim/commands';
import { LEVELS, PERKS, berthsOf, evict, offerFor, reachOf, workersOf } from '../src/sim/crew';
import { MODULES, SIZES, specsFor } from '../src/sim/data';
import { askPrice, findDeals, netFlow, refresh } from '../src/sim/economy';
import { roomAt } from '../src/sim/colonies';
import { pack, unpack } from '../src/sim/save';
import { overheadOf, wagesOf } from '../src/sim/step';
import { holdOf, slotsOf, speedOf } from '../src/sim/tech';
import type { ModuleId, PerkId, Station, World } from '../src/sim/types';
import { handOver } from '../src/sim/war';
import { freeSlot, makeStation } from '../src/sim/world';
import { established, run, supply } from './helpers';

const shop = (w: World, modules: ModuleId[], sector = 'lantern') => makeStation(w, 'Shop', 'player', sector, freeSlot(w, sector)!, modules);
/** A station with somebody in charge, and time enough for people to have applied. */
function staffed(modules: ModuleId[] = ['smelter'], perks: PerkId[] = []): { w: World; s: Station } {
  const w = established();
  const s = shop(w, modules);
  run(w, 60 - (w.tick % 60));
  w.credits = 1e6;
  expect(cmd.hireManager(w, s.id, w.hands[0]!.name)).toBeNull();
  s.manager!.perks = perks;
  s.manager!.level = perks.length;
  refresh(w, s);
  return { w, s };
}

describe('managers', () => {
  it('apply once there is a station to run, with a whole career to look at', () => {
    const { w, s } = staffed();
    run(w, 60);
    expect(w.hands).toHaveLength(3);
    for (const m of [...w.hands, s.manager!]) {
      expect(m.offers).toHaveLength(LEVELS.length);
      expect(new Set(m.offers.flat()).size).toBe(LEVELS.length * 2);
      for (const [own, other] of m.offers) expect([PERKS[own].field === m.field, PERKS[other].field === m.field]).toEqual([true, false]);
    }
  });

  it('learn from what the station makes, and wait for a choice', () => {
    const { w, s } = staffed(['smelter']);
    for (let i = 0; i < 1800 && !s.manager!.level; i++) { s.stock.ore = s.cap.ore; s.stock.alloy = 0; run(w, 1); }
    expect(s.manager!.level).toBe(1);
    const [a, b] = offerFor(s.manager!)!;
    expect(cmd.choosePerk(w, s.id, s.manager!.offers[1]![0])).not.toBeNull();
    expect(cmd.choosePerk(w, s.id, b)).toBeNull();
    expect(offerFor(s.manager!)).toBeUndefined();
    expect(cmd.choosePerk(w, s.id, a)).not.toBeNull();
  });

  it('change what their station does', () => {
    const plain = staffed(['smelter']).s;
    const flow = (perk: PerkId) => { const { s } = staffed(['smelter'], [perk]); return [netFlow(s, 'alloy') / netFlow(plain, 'alloy'), netFlow(s, 'ore') / netFlow(plain, 'ore')].map((n) => Number(n.toFixed(3))); };
    expect(flow('brisk')).toEqual([1.12, 1.12]);
    expect(flow('sparing')).toEqual([1, 0.88]);
    expect(flow('refiner')).toEqual([1.15, 1]);
    expect(flow('maker')).toEqual([1, 1]);
    const { s } = staffed(['smelter'], ['host']);
    s.stock.alloy = plain.stock.alloy = 0;
    expect(askPrice(s, 'alloy', 1) / askPrice(plain, 'alloy', 1)).toBeCloseTo(1.08);
  });

  it('are paid, and can make a station cheaper to run', () => {
    const { w, s } = staffed();
    const [all, wages] = [overheadOf(w), wagesOf(w)];
    expect(wages).toBeGreaterThan(0);
    s.manager!.perks = ['solo'];
    expect(overheadOf(w)).toBeLessThan(all);
  });

  it('take what they know to the next station', () => {
    const { w, s } = staffed(['smelter'], ['brisk', 'digger']);
    const { name } = s.manager!;
    const next = shop(w, ['mine'], 'west');
    expect(cmd.dismissManager(w, s.id)).toBeNull();
    expect(s.modules[0]!.speed).toBeUndefined();
    expect(cmd.hireManager(w, next.id, name)).toBeNull();
    expect(next.modules[0]!.speed).toBeCloseTo(1.12);
  });

  it('get out when the station is taken, and leave the ships free', () => {
    const { w, s } = staffed(['smelter', 'mine'], ['brisk']);
    const [ship] = cmd.playerShips(w);
    cmd.postShip(w, ship!.id, s.id);
    const { name } = s.manager!;
    w.powers.compact.feud = true;
    w.sectors.lantern!.owner = 'player';
    handOver(w, 'lantern', 'compact', []);
    expect(s.owner).toBe('compact');
    expect(s.manager).toBeUndefined();
    expect(ship!.post).toBeUndefined();
    expect(w.hands[0]!.name).toBe(name);
  });
});

describe('workers', () => {
  it('need a manager, a pilot and a berth', () => {
    const { w, s } = staffed();
    const ships = cmd.playerShips(w);
    expect(berthsOf(s)).toBe(3);
    for (const k of ships.slice(0, 3)) expect(cmd.postShip(w, k.id, s.id)).toBeNull();
    expect(cmd.postShip(w, ships[3]!.id, s.id)).not.toBeNull();
    expect(cmd.postShip(w, ships[0]!.id, s.id)).toBeNull();
    s.manager!.perks = ['roster'];
    expect(cmd.postShip(w, ships[3]!.id, s.id)).toBeNull();
    evict(w, s);
    expect(workersOf(w, s)).toHaveLength(0);
    expect(cmd.postShip(w, ships[0]!.id, s.id)).not.toBeNull();
  });

  it('only make trips that start or end at home, no further than the manager sends them', () => {
    const { w, s } = staffed(['smelter', 'fab']);
    const ship = cmd.playerShips(w).find((k) => !k.cargo && k.phase === 'idle') ?? cmd.playerShips(w)[0]!;
    Object.assign(ship, { cargo: null, phase: 'idle', job: null });
    cmd.postShip(w, ship.id, s.id);
    s.stock.alloy = s.cap.alloy;
    const deals = findDeals(w, ship, 999);
    expect(deals.length).toBeGreaterThan(3);
    expect(deals.every((d) => d.from === s || d.to === s)).toBe(true);
    expect(reachOf(s)).toBe(2);
  });

  it('do first what the manager was told to put first', () => {
    const { w, s } = staffed(['smelter']);
    shop(w, ['platers'], 'west');
    const ship = cmd.playerShips(w)[0]!;
    Object.assign(ship, { cargo: null, phase: 'idle', job: null });
    cmd.postShip(w, ship.id, s.id);
    s.stock.alloy = s.cap.alloy * 0.6;
    s.stock.ore = s.cap.ore * 0.3;
    s.incoming.ore = 0;
    const first = () => findDeals(w, ship, 1)[0]!;
    cmd.setPolicy(w, s.id, 'stock');
    expect(first().to).toBe(s);
    cmd.setPolicy(w, s.id, 'sell');
    expect([first().from, first().to.owner === 'player']).toEqual([s, false]);
    cmd.setPolicy(w, s.id, 'family');
    expect([first().from, first().to.owner]).toEqual([s, 'player']);
  });

  it('keep a station going that nobody else would', () => {
    const made = (staff: boolean) => {
      const { w, s } = staffed(['smelter', 'smelter']);
      for (const k of cmd.playerShips(w)) cmd.setOrder(w, k.id, 'sell:choir');
      if (staff) for (const k of cmd.playerShips(w).slice(0, 3)) cmd.postShip(w, k.id, s.id);
      const before = s.manager!.xp;
      run(w, 2400);
      return s.manager!.xp - before;
    };
    expect(made(true)).toBeGreaterThan(made(false) * 1.3);
  });

  it('gain from a manager who knows ships', () => {
    const { w, s } = staffed(['smelter'], ['stevedore', 'swift']);
    const ship = cmd.playerShips(w)[0]!;
    const [hold, speed] = [holdOf(w, ship), speedOf(w, ship)];
    cmd.postShip(w, ship.id, s.id);
    expect(holdOf(w, ship)).toBe(hold * 1.2);
    expect(speedOf(w, ship)).toBeCloseTo(speed * 1.15);
  });
});

describe('growing a station', () => {
  it('improves a module twice, and the second time for good', () => {
    const { w, s } = staffed(['smelter']);
    const flow = netFlow(s, 'alloy');
    expect(cmd.upgradeModule(w, s.id, 0)).toBeNull();
    expect(cmd.addModule(w, s.id, 'mine')).not.toBeNull();
    supply(w);
    run(w, 1);
    expect(netFlow(s, 'alloy')).toBeCloseTo(flow * 1.25);
    expect(cmd.upgradeModule(w, s.id, 0)).not.toBeNull();
    expect(cmd.upgradeModule(w, s.id, 0, 'terraces')).not.toBeNull();
    expect(cmd.upgradeModule(w, s.id, 0, 'thrifty')).toBeNull();
    supply(w);
    run(w, 1);
    expect(netFlow(s, 'alloy')).toBeCloseTo(flow * 1.5);
    expect(netFlow(s, 'ore') / netFlow(s, 'alloy')).toBeCloseTo(-2 * 0.7);
    expect(cmd.upgradeModule(w, s.id, 0, 'quick')).not.toBeNull();
  });

  it('makes as much as the books of the station say', () => {
    const { w, s } = staffed(['smelter'], ['refiner']);
    Object.assign(s.modules[0]!, { mark: 2, spec: 'quick', progress: 0 });
    w.quirks = [];
    refresh(w, s);
    let made = 0;
    for (let i = 0; i < 1200; i++) {
      s.stock.ore = s.cap.ore;
      s.stock.machinery = 0;
      s.stock.alloy = 0;
      run(w, 1);
      made += s.stock.alloy;
    }
    // Trade with passing ships takes a little; the shelf is emptied every second.
    expect(made / 20 / netFlow(s, 'alloy')).toBeGreaterThan(0.93);
    expect(made / 20 / netFlow(s, 'alloy')).toBeLessThan(1.05);
  });

  it('adds slots and berths, once the manager is up to it', () => {
    const { w, s } = staffed(['smelter']);
    expect(cmd.expand(w, s.id)).not.toBeNull();
    s.manager!.level = 4;
    for (let size = 1; size < SIZES.length; size++) {
      expect(cmd.expand(w, s.id)).toBeNull();
      supply(w);
      run(w, 1);
      expect([s.size, slotsOf(w, s), berthsOf(s)]).toEqual([size, SIZES[size]!.slots, 3 + size]);
    }
    expect(cmd.expand(w, s.id)).not.toBeNull();
  });

  it('gives every module two ways to go', () => {
    for (const id of Object.keys(MODULES) as ModuleId[]) expect(new Set(specsFor(id)).size).toBe(2);
  });

  it('finds room for more people', () => {
    const { w, s } = staffed(['habitat']);
    w.sectors.lantern!.owner = 'player';
    const before = roomAt(w, 'lantern');
    Object.assign(s.modules[0]!, { mark: 2, spec: 'terraces' });
    expect(roomAt(w, 'lantern')).toBeGreaterThan(before + 30);
  });

  it('turns up something else in the spoil', () => {
    const { w, s } = staffed(['mine']);
    Object.assign(s.modules[0]!, { mark: 2, spec: 'sift' });
    refresh(w, s);
    expect(s.cap.silicon).toBeGreaterThan(0);
    expect(netFlow(s, 'silicon')).toBeGreaterThan(0);
    run(w, 30);
    expect(s.stock.silicon).toBeGreaterThan(0);
  });
});

it('a game from before managers still loads', () => {
  const w = established();
  shop(w, ['smelter']);
  const old = JSON.parse(pack(w, 5)) as { world: Partial<World> };
  delete old.world.hands;
  const back = unpack(JSON.stringify(old))!.world;
  run(back, 120);
  expect(back.hands).toHaveLength(3);
});
