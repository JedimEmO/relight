import { describe, expect, it } from 'vitest';
import * as cmd from '../src/sim/commands';
import { POWERS, TUNING, WARE_IDS } from '../src/sim/data';
import { findDeals } from '../src/sim/economy';
import { chartOf, hops } from '../src/sim/nav';
import { buyoutPrice, rivalShips, rivalStations, worth } from '../src/sim/rival';
import { STORIES } from '../src/sim/stories';
import { pack, unpack } from '../src/sim/save';
import { lore, starCost } from '../src/sim/stars';
import { createWorld, makeShip } from '../src/sim/world';
import { established, know, run, supply } from './helpers';

const GATE = 'lantern|hollow';

describe('trading', () => {
  it('has a profitable first trade without leaving home', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = createWorld(seed);
      const best = findDeals(w, cmd.playerShips(w)[0]!, 1)[0]!;
      expect(best.profit).toBeGreaterThan(50);
      expect(best.from.sector).toBe('lantern');
    }
  });

  it('can still trade with nothing in the bank', () => {
    const w = createWorld(1);
    w.credits = 0;
    const ship = cmd.playerShips(w)[0]!;
    const d = findDeals(w, ship, 1)[0]!;
    expect(cmd.trade(w, ship.id, d.ware, d.from.id, d.to.id)).toBeNull();
    run(w, 120);
    expect(w.credits).toBeGreaterThan(0);
  });

  it('ranks hand-picked deals by what they earn per second', () => {
    const w = established();
    const ship = cmd.playerShips(w)[0]!;
    ship.pilot = null;
    ship.phase = 'idle';
    const contracted = new Set(w.contracts.map((c) => `${c.station}${c.ware}`));
    const deals = findDeals(w, ship, 50).filter((d) => d.to.owner !== 'player' && !contracted.has(`${d.to.id}${d.ware}`));
    const rates = deals.map((d) => d.profit / d.seconds);
    expect(rates.length).toBeGreaterThan(5);
    expect(rates).toEqual([...rates].sort((a, b) => b - a));
  });

  it('is refused by a power it has angered', () => {
    const w = established();
    w.powers.compact.standing = -80;
    for (const d of findDeals(w, cmd.playerShips(w)[0]!, 999)) {
      expect(d.from.owner).not.toBe('compact');
      expect(d.to.owner).not.toBe('compact');
    }
  });

  it('pays a contract out once it is filled', () => {
    const w = established();
    for (let i = 0; i < 90 && w.stats.contracts === 0; i++) run(w, 60);
    expect(w.stats.contracts).toBeGreaterThan(0);
    expect(w.insight).toBeGreaterThan(0);
  });

  it('puts a wrecked freighter back to work', () => {
    const w = established();
    w.hive.wakeAt = 600;
    run(w, 3 * 3600);
    for (const s of cmd.playerShips(w)) {
      expect(s.hp).toBeGreaterThan(0);
      if (s.phase === 'repair') expect(s.timer).toBeLessThan(600);
    }
  });
});

describe('growing', () => {
  it.each([1, 2, 3, 4])('never strands a lone pilot on an uncharted map (seed %i)', (seed) => {
    const w = createWorld(seed);
    w.credits = 5000;
    cmd.hirePilot(w, cmd.playerShips(w)[0]!.id);
    run(w, 3 * 3600);
    expect(w.stats.trips).toBeGreaterThan(80);
    expect(w.credits).toBeGreaterThan(15000);
  });

  it('charts a system by flying there', () => {
    const w = createWorld(1);
    const ship = cmd.playerShips(w)[0]!;
    const [next] = cmd.scoutable(w);
    expect(cmd.scoutable(w)).not.toContain('hollow');
    cmd.scout(w, ship.id, next!);
    run(w, 150);
    expect(w.sectors[next!]!.discovered).toBe(true);
    expect(w.insight).toBeGreaterThan(0);
  });

  it('finishes a station and wakes the inner gate with what its pilots bring', () => {
    const w = established();
    run(w, 3600);
    expect(cmd.playerStations(w)[0]!.modules).toHaveLength(1);
    w.credits += 40000;
    expect(cmd.wakeGate(w, GATE)).toBeNull();
    for (const s of cmd.playerShips(w)) cmd.setOrder(w, s.id, 'supply');
    const signals = run(w, 2 * 3600);
    expect(signals.some((s) => s.type === 'ignite' && s.link === GATE)).toBe(true);
    expect(hops(w.galaxy, 'lantern', 'hollow', chartOf(w.galaxy, w.lit, []))).toEqual(['hollow']);
  });

  it('claims an empty system by settling it', () => {
    const w = established();
    w.lit.push(GATE);
    w.sectors.hollow!.discovered = true;
    w.credits = 90000;
    expect(cmd.buildStation(w, 'hollow', 'mine')).toBeNull();
    supply(w);
    const signals = run(w, 120);
    expect(signals.some((s) => s.type === 'claim')).toBe(true);
    expect(w.sectors.hollow!.owner).toBe('player');
  });
});

describe('war', () => {
  it('eats arms, fuel and hull plate, and counts them as war', () => {
    const w = createWorld(3);
    let [arms, fuel, hulls] = [0, 0, 0];
    for (let i = 0; i < 120; i++) {
      run(w, 60);
      const { war } = w.ledger[w.ledger.length - 1]!;
      arms += war.arms;
      fuel += war.fuel;
      hulls += war.hulls;
    }
    expect(arms).toBeGreaterThan(100);
    expect(fuel).toBeGreaterThan(100);
    expect(hulls).toBeGreaterThan(50);
  });

  it('starves a fleet whose yard runs out of arms', () => {
    const w = createWorld(3);
    for (let i = 0; i < 240; i++) {
      for (const s of w.stations) if (s.owner === 'choir') s.stock.arms = 0;
      run(w, 1);
    }
    expect(w.powers.choir.fleet.supply).toBeLessThan(0.7);
    expect(w.powers.compact.fleet.supply).toBeGreaterThan(0.7);
  });

  it('lets a fleet hold an empty system until it is yours', () => {
    const w = established(2);
    const id = Object.keys(w.sectors).find((k) => w.sectors[k]!.owner === null && w.sectors[k]!.discovered)!;
    const port = w.stations.find((s) => s.sector === 'lantern' && s.slot >= 0)!;
    for (let i = 0; i < 6; i++) makeShip(w, 'destroyer', 'player', port, `Warden ${i}`);
    expect(cmd.stationNavy(w, id)).toBeNull();
    run(w, 900);
    expect(w.sectors[id]!.owner).toBe('player');
  });

  it('lets the Swarm out on its own if nobody else does', () => {
    const w = createWorld(5);
    w.hive.wakeAt = 300;
    const signals = run(w, 400);
    expect(w.hive.awake).toBe(true);
    expect(signals.some((s) => s.type === 'ignite' && s.by === 'swarm')).toBe(true);
  });
});

describe('an older save', () => {
  it('is refused, because its world had other goods in it', () => {
    const old = JSON.parse(pack(createWorld(4), 1000));
    old.world.version = 2;
    expect(unpack(JSON.stringify(old))).toBeNull();
  });
});

describe('stars without end', () => {
  it('can be lit again and again, for more each time', () => {
    const w = established();
    w.insight = 1e6;
    expect(cmd.research(w, 'endless-trade')).not.toBeNull();
    know(w, 'oneledger', 'manners', 'roof', 'sparks');
    const [cost, more] = [starCost(w, 'endless-trade'), lore(w, 'sale')];
    expect(cmd.research(w, 'endless-trade')).toBeNull();
    expect(w.insight).toBeCloseTo(1e6 - cost);
    expect(starCost(w, 'endless-trade')).toBeGreaterThan(cost);
    expect(lore(w, 'sale')).toBeCloseTo(more + 0.02);
  });
});

describe('stories', () => {
  it.each(Object.keys(STORIES))('%s can be told and answered either way in a brand new world', (id) => {
    for (const choice of [0, 1]) {
      const w = established(4);
      w.credits = 1e6;
      const story = STORIES[id]!;
      expect(story.choices).toHaveLength(2);
      expect(story.text(w, 'dark-n1')).not.toMatch(/undefined|NaN/);
      w.story = { id, sector: 'dark-n1' };
      const before = JSON.stringify(w);
      cmd.answerStory(w, choice);
      expect(w.story).toBeNull();
      expect(JSON.stringify(w)).not.toBe(before);
      run(w, 5);
      expect(Number.isFinite(w.credits)).toBe(true);
    }
  });
});

describe('the chronicle', () => {
  it('thins itself out instead of growing with the game', () => {
    const w = createWorld(3);
    // The minute it samples on, without the hours it would take to get there.
    w.chronicle = { every: 2, rows: Array.from({ length: 160 }, (_, i) => [i, 0, 0, 0, 0, 0, 0]) };
    run(w, 120);
    expect(w.chronicle.every).toBe(4);
    expect(w.chronicle.rows).toHaveLength(81);
    expect(w.chronicle.rows[1]![0]).toBe(2);
    expect(w.chronicle.rows.at(-1)!.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(Object.keys(w.sectors).length);
  });
});

describe('the other company', () => {
  it('grows on what it earns', () => {
    const w = createWorld(2);
    const before = worth(w, 'rival');
    run(w, 2 * 3600);
    expect(worth(w, 'rival')).toBeGreaterThan(before * 4);
    expect(rivalStations(w).length).toBeGreaterThan(0);
  });

  it('can be bought, and everything it had keeps working', () => {
    const w = established(2);
    run(w, 3600);
    const [ships, stations] = [rivalShips(w).length, rivalStations(w).length];
    const [mine, homes] = [cmd.playerShips(w).length, cmd.playerStations(w).length];
    expect(cmd.buyRival(w)).toMatch(/Learn/);
    know(w, 'buyout');
    w.credits = buyoutPrice(w) - 1;
    expect(cmd.buyRival(w)).not.toBeNull();
    w.credits = buyoutPrice(w) + 1000;
    expect(cmd.buyRival(w)).toBeNull();
    expect(cmd.playerShips(w)).toHaveLength(mine + ships);
    expect(cmd.playerStations(w)).toHaveLength(homes + stations);
    const trips = w.stats.trips;
    run(w, 1200);
    expect(rivalShips(w)).toHaveLength(0);
    expect(w.stats.trips).toBeGreaterThan(trips + ships);
  });
});

describe('endings', () => {
  it('crowns Hollow Star after every ring is delivered', () => {
    const w = established();
    w.lit.push(GATE);
    w.sectors.hollow!.discovered = true;
    w.sectors.hollow!.owner = 'player';
    w.tech.push('crown');
    w.credits = 1e6;
    // A city's worth of hands.
    w.colonies.hollow = { people: 80, fed: 1, joy: 0, health: 0, focus: null, governor: null };
    expect(cmd.raiseCrown(w)).toBeNull();
    for (let i = 0; i < TUNING.crown.length; i++) {
      supply(w);
      run(w, 5);
    }
    // Endings are checked once a minute.
    run(w, 60);
    expect(w.victory).toContain('crown');
  });

  it('counts peace among friends, and only then', () => {
    const w = createWorld(6);
    for (let i = 0; i < TUNING.concordMinutes * 60 + 120; i++) {
      for (const r of w.relations) Object.assign(r, { war: false, heat: 0 });
      if (i > 60) for (const p of POWERS) w.powers[p].standing = 95;
      run(w, 1);
      if (i === 300) expect(w.victory).toEqual([]);
    }
    expect(w.victory).toEqual(['concord']);
  });

  it('gives every good a maker and a user', () => {
    const w = createWorld(1);
    run(w, 3600);
    const sum = Object.fromEntries(WARE_IDS.map((id) => [id, { made: 0, used: 0 }]));
    for (const f of w.ledger) for (const id of WARE_IDS) {
      sum[id]!.made += f.made[id];
      sum[id]!.used += f.people[id] + f.industry[id] + f.building[id] + f.war[id];
    }
    for (const id of WARE_IDS) {
      expect(sum[id]!.made, id).toBeGreaterThan(0);
      expect(sum[id]!.used, id).toBeGreaterThan(0);
    }
  });
});
