import { describe, expect, it } from 'vitest';
import * as cmd from '../src/sim/commands';
import { MODULES } from '../src/sim/data';
import { netFlow } from '../src/sim/economy';
import { overheadOf } from '../src/sim/step';
import { HOUSES, HOUSE_IDS, LINES, NEXT, STARS, STAR_IDS, TAUGHT, TAUGHT_SHIP, TEACHERS, closed, gateway, has, lore, mayLight, routeTo, starCost } from '../src/sim/stars';
import { aimFor, bare, forgo, planned, upNext } from '../src/sim/study';
import { holdOf, slotsOf, workRate } from '../src/sim/tech';
import { createWorld } from '../src/sim/world';
import { established, know, run, supply } from './helpers';

const kinds = (k: string) => STAR_IDS.filter((id) => STARS[id]!.kind === k);

describe('the sky', () => {
  it('has 240 stars, every one of them within reach of every other', () => {
    expect(STAR_IDS).toHaveLength(240);
    expect(kinds('key')).toHaveLength(16);
    expect(kinds('endless')).toHaveLength(8);
    expect(kinds('fork').length).toBeGreaterThan(35);
    const seen = new Set([STAR_IDS[0]!]);
    for (const id of seen) for (const n of NEXT[id]!) seen.add(n);
    expect(seen.size).toBe(STAR_IDS.length);
  });

  it('keeps stars apart, and never crosses to a constellation that is not next door', () => {
    for (const [i, a] of STAR_IDS.entries()) for (const b of STAR_IDS.slice(i + 1)) {
      expect(Math.hypot(STARS[a]!.x - STARS[b]!.x, STARS[a]!.y - STARS[b]!.y), `${a} ${b}`).toBeGreaterThan(36);
    }
    for (const [a, b] of LINES) {
      const [i, j] = [HOUSE_IDS.indexOf(STARS[a]!.house), HOUSE_IDS.indexOf(STARS[b]!.house)];
      expect([0, 1, 7]).toContain(Math.abs(i - j));
    }
  });

  it('says in words what every star does, and names nothing that does not exist', () => {
    for (const id of STAR_IDS) {
      const s = STARS[id]!;
      for (const x of [s, ...(s.sides ?? [])]) {
        expect(x.about.length, id).toBeGreaterThan(10);
        expect(x.about, id).not.toMatch(/undefined|NaN/);
      }
    }
    for (const id of [...Object.values(TAUGHT), ...Object.values(TAUGHT_SHIP), ...Object.keys(TEACHERS)]) expect(STARS[id!], id).toBeDefined();
    for (const id of Object.keys(TAUGHT)) expect(MODULES[id as keyof typeof MODULES].buildable).toBe(true);
  });
});

describe('learning', () => {
  it('starts from where you come from, and only goes to what is next to it', () => {
    const w = createWorld(3, 'steward');
    expect(w.tech).toEqual([gateway('people')]);
    w.insight = 1000;
    expect(cmd.research(w, 'crown')).toMatch(/next to/);
    expect(cmd.research(w, 'bunks')).toBeNull();
    expect(has(w, 'bunks')).toBe(true);
  });

  it('asks which way at a fork, once', () => {
    const w = createWorld(3);
    w.insight = 1000;
    know(w, 'drives', 'brokers', 'handshakes');
    const fork = kinds('fork').find((id) => mayLight(w, id))!;
    expect(cmd.research(w, fork)).toMatch(/Choose/);
    expect(cmd.research(w, fork, 1)).toBeNull();
    expect(cmd.research(w, fork, 0)).toMatch(/Already/);
    for (const [what, n] of STARS[fork]!.sides![1].does) expect(lore(w, what)).not.toBe(0 * n);
  });

  it('a keystone closes the one across from it', () => {
    const w = createWorld(3);
    w.insight = 1e5;
    know(w, 'oneledger', 'roof', 'account:0', 'manners', 'sparks');
    expect(cmd.research(w, 'tramps')).toBeNull();
    expect(closed(w, 'timetable')).toMatch(/for good/);
    const [free, posted] = [w.ships.find((s) => s.owner === 'player')!, { ...w.ships.find((s) => s.owner === 'player')!, post: 1 }];
    expect(holdOf(w, free)).toBeGreaterThan(holdOf(w, posted));
  });

  it('some things are only taught to friends', () => {
    const w = createWorld(3);
    w.insight = 1000;
    know(w, 'embargo', 'words:0', 'defence', 'owed', 'papers');
    expect(cmd.research(w, 'circuitry')).toMatch(/trusts/);
    w.powers.orchid.standing = 60;
    expect(cmd.research(w, 'circuitry')).toBeNull();
  });
});

describe('a plan', () => {
  it('is a road to a far star, lit as the insight comes in', () => {
    const w = createWorld(5);
    const road = routeTo(w, 'cruisers')!;
    expect(road.at(-1)).toBe('cruisers');
    expect(aimFor(w, 'cruisers')).toBeNull();
    expect(w.plan.map(bare)).toEqual(road);
    for (let i = 0; i < 40 && w.plan.length; i++) {
      const next = upNext(w)!;
      if (next.asks) cmd.decide(w, next.id, 0);
      w.insight += starCost(w, next.id);
      run(w, 1);
    }
    expect(has(w, 'cruisers')).toBe(true);
  });

  it('waits at a fork nobody has decided, and drops what no longer leads anywhere', () => {
    const w = createWorld(5);
    w.insight = 1e4;
    aimFor(w, 'lens');
    aimFor(w, 'citadel');
    const first = w.plan.map(bare)[0]!;
    forgo(w, first);
    expect(planned(w, 'citadel')).toBe(false);
    know(w, 'lean', 'machine');
    aimFor(w, 'floors');
    run(w, 5);
    expect(has(w, 'floors')).toBe(false);
    expect(upNext(w)).toEqual({ id: 'floors', asks: true });
    cmd.decide(w, 'floors', 1);
    run(w, 1);
    expect(has(w, 'floors:1')).toBe(true);
  });
});

describe('what is learned', () => {
  it('reaches the stations at once', () => {
    const w = established();
    supply(w);
    run(w, 1);
    const [s] = cmd.playerStations(w);
    const [flow, slots, rate] = [netFlow(s!, 'alloy'), slotsOf(w, s!), workRate(w, s!)];
    w.insight = 1e4;
    know(w, 'casting:0', 'annex', 'lean');
    expect(netFlow(s!, 'alloy')).toBeCloseTo(flow * 1.1);
    expect(slotsOf(w, s!)).toBe(slots + 1);
    expect(workRate(w, s!)).toBeCloseTo(rate * 1.2);
  });

  it('keeps modules back until somebody has learned them', () => {
    const w = established();
    supply(w);
    run(w, 1);
    const [s] = cmd.playerStations(w);
    w.credits = 1e6;
    expect(cmd.addModule(w, s!.id, 'lens')).toMatch(/Learn/);
    know(w, 'lens');
    expect(cmd.addModule(w, s!.id, 'lens')).toBeNull();
  });

  it('cannot save more than three quarters of anything', () => {
    const w = established();
    know(w, 'oneledger', 'partners:0', 'cottage');
    expect(overheadOf(w)).toBeGreaterThanOrEqual(0);
    for (const id of STAR_IDS) know(w, ...(STARS[id]!.kind === 'fork' ? [`${id}:0`] : [id]));
    run(w, 600);
    expect(Number.isFinite(w.credits)).toBe(true);
    expect(w.credits).toBeGreaterThanOrEqual(0);
  });
});

it('every constellation has a name for the star that never ends', () => {
  for (const h of HOUSE_IDS) expect(STARS[`endless-${h}`]!.name).toBe(HOUSES[h].endless.name);
});
