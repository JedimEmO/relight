import { describe, expect, it } from 'vitest';
import { boon, colonyAt, rankAt, roomAt, taxOf } from '../src/sim/colonies';
import * as cmd from '../src/sim/commands';
import { POWERS, isWarship } from '../src/sim/data';
import { chartFor, mayTrade } from '../src/sim/economy';
import { shipsOf } from '../src/sim/fleets';
import { ORIGIN_IDS } from '../src/sim/origins';
import { corsairs, havenOf } from '../src/sim/pirates';
import { draft, treaty } from '../src/sim/rulers';
import { pack, unpack } from '../src/sim/save';
import { marketShare, overheadOf } from '../src/sim/step';
import type { World } from '../src/sim/types';
import { heldBy } from '../src/sim/war';
import { createWorld, freeSlot, makeShip, makeStation, quirksOf } from '../src/sim/world';
import { leaning } from '../src/ui/goal';
import { established, know, run, supply } from './helpers';

/** A system of the player's with homes in it, and shelves that never empty. */
function settled(w: World, homes = 3): string {
  Object.assign(w.sectors.north!, { owner: 'player', discovered: true });
  makeStation(w, 'Test House', 'player', 'north', freeSlot(w, 'north')!, Array.from({ length: homes }, () => 'habitat' as const));
  w.colonies.north = { people: 10, fed: 1, joy: 0, health: 0, focus: null, governor: null };
  return 'north';
}
const feed = (w: World) => { for (const s of w.stations) if (s.owner === 'player') for (const k of ['food', 'fuel', 'circuits'] as const) s.stock[k] = s.cap[k]; };
const navy = (w: World, n: number, at = 'lantern') => {
  const port = w.stations.find((s) => s.sector === at)!;
  for (let i = 0; i < n; i++) makeShip(w, 'destroyer', 'player', port, `Test ${i}`);
};
const front = (w: World, p: (typeof POWERS)[number]) => heldBy(w, p).find((id) => id.endsWith('border'))!;

describe('colonies', () => {
  it('grow while they are fed, and shrink when the habitats stop', () => {
    const w = established();
    const id = settled(w);
    for (let i = 0; i < 60; i++) { feed(w); run(w, 60); }
    const full = colonyAt(w, id)!.people;
    expect(full).toBeGreaterThan(24);
    expect(full).toBeLessThanOrEqual(roomAt(w, id));
    // Freighters keep trying, so the shelf has to be swept all the time.
    for (let i = 0; i < 700; i++) {
      for (const s of w.stations) if (s.owner === 'player') s.stock.food = 0;
      run(w, 5);
    }
    expect(colonyAt(w, id)!.people).toBeLessThan(full);
  });

  it('first focus is free, governors cost money, and both change what a place is worth', () => {
    const w = established();
    const id = settled(w);
    w.colonies[id]!.people = 30;
    w.credits = 4000;
    expect(cmd.setFocus(w, id, 'market')).toBeNull();
    expect(w.credits).toBe(4000);
    expect(boon(w, id, 'tax')).toBeCloseTo(1);
    const before = taxOf(w, id);
    w.court = [{ name: 'A', gift: 'frugal', flaw: 'gruff' }];
    expect(cmd.appoint(w, id, 'A')).toBeNull();
    expect(w.credits).toBe(0);
    expect(taxOf(w, id)).toBeGreaterThan(before);
    expect(cmd.setFocus(w, id, 'works')).toMatch(/credits/);
  });

  it('hold the Crown back until there are hands for it', () => {
    const w = established();
    w.sectors.hollow!.owner = 'player';
    w.tech.push('crown');
    w.credits = 1e6;
    cmd.raiseCrown(w);
    cmd.crownSite(w)!.project!.got = { ...cmd.crownSite(w)!.project!.need };
    run(w, 5);
    expect(w.crown).toBe(0);
    w.colonies.hollow = { people: 7, fed: 1, joy: 0, health: 0, focus: null, governor: null };
    run(w, 5);
    expect(rankAt(w, 'hollow')).toBe(1);
    expect(w.crown).toBe(1);
  });
});

describe('wings', () => {
  it('split, take different posts and join again', () => {
    const w = established();
    navy(w, 4);
    const [home] = w.navy.wings;
    expect(cmd.splitWing(w, home!.id)).toBeNull();
    const second = w.navy.wings[1]!;
    expect(shipsOf(w, home!)).toHaveLength(2);
    cmd.stationNavy(w, 'west', second.id);
    run(w, 90);
    expect(shipsOf(w, second).every((s) => s.sector === 'west')).toBe(true);
    expect(shipsOf(w, home!).every((s) => s.sector === 'lantern')).toBe(true);
    expect(cmd.joinWing(w, second.id, home!.id)).toBeNull();
    expect(shipsOf(w, home!)).toHaveLength(4);
  });

  it('raids take cargo, not ships, and are noticed', () => {
    const w = established();
    w.quirks = [];
    know(w, 'raids');
    const id = front(w, 'compact');
    navy(w, 3);
    const wing = w.navy.wings[0]!;
    cmd.stationNavy(w, id, wing.id);
    expect(cmd.orderWing(w, wing.id, 'raid')).toBeNull();
    const fleet = () => w.ships.filter((s) => s.owner === 'compact' && !isWarship(s.kind)).length;
    for (let i = 0; i < 1800; i++) {
      const before = fleet();
      const signals = run(w, 1);
      // Old ships are retired on the minute. At any other time, nobody goes missing for having been boarded.
      if (w.tick % 60 && signals.some((s) => s.type === 'boarded' && s.by === 'player') && !signals.some((s) => s.type === 'explosion')) expect(fleet()).toBe(before);
    }
    expect(w.stats.prizes).toBeGreaterThan(0);
    expect(w.powers.compact.standing).toBeLessThan(0);
  });

  it('a blockade shuts the stations there, and wears a power down until it signs', () => {
    const w = established();
    const id = front(w, 'choir');
    know(w, 'blockades');
    cmd.declareFeud(w, 'choir', []);
    // Nobody else may take the system first.
    const calm = () => { for (const r of w.relations) Object.assign(r, { war: false, heat: 0 }); };
    navy(w, 8);
    w.navy.supply = 1;
    for (const s of w.ships) if (s.owner === 'choir' && s.kind === 'frigate') s.hp = 1;
    const wing = w.navy.wings[0]!;
    cmd.stationNavy(w, id, wing.id);
    expect(cmd.orderWing(w, wing.id, 'blockade')).toBeNull();
    let shut = false;
    for (let i = 0; i < 90 && w.powers.choir.strain < 100; i++) {
      for (const s of w.ships) if (s.owner === 'player') s.hp = 330;
      calm();
      run(w, 60);
      if (w.blockades.includes(id)) {
        shut = true;
        const shop = w.stations.find((s) => s.sector === id && s.owner === 'choir')!;
        expect(mayTrade(w, 'free', shop)).toBe(false);
      }
    }
    expect(shut).toBe(true);
    expect(w.powers.choir.strain).toBeGreaterThanOrEqual(100);
    const held = heldBy(w, 'player').length;
    expect(cmd.dictate(w, 'choir', 'system', [])).toBeNull();
    expect(heldBy(w, 'player')).toHaveLength(held + 1);
    expect(w.powers.choir.feud).toBe(false);
  });
});

describe('pirates', () => {
  it('take cargo and never a ship, and leave paying customers alone', () => {
    const w = createWorld(3, 'captain', ['pirates', 'seams']);
    const signals = run(w, 3 * 3600);
    expect(havenOf(w)).toBeDefined();
    // Between two and ten in three hours, depending on the galaxy.
    expect(signals.filter((s) => s.type === 'boarded').length).toBeGreaterThan(1);
    w.credits = 1e6;
    expect(cmd.dealWithPirates(w, 'paid')).toBeNull();
    run(w, 600);
    expect(w.pirates.terms).toBe('paid');
    w.credits = 0;
    for (const s of cmd.playerShips(w)) s.phase = 'repair';
    run(w, 60);
    expect(w.pirates.terms).toBe('none');
  });

  it('lose their haven to two warships that stay', () => {
    const w = established();
    w.pirates.returnAt = 0;
    run(w, 60);
    const haven = havenOf(w)!;
    navy(w, 5);
    cmd.stationNavy(w, haven.sector);
    const before = w.powers.orchid.standing;
    for (let i = 0; i < 40 && havenOf(w)?.id === haven.id; i++) run(w, 60);
    expect(w.stations).not.toContain(haven);
    expect(corsairs(w)).toHaveLength(0);
    expect(w.powers.orchid.standing).toBeGreaterThan(before);
  });
});

describe('rulers and treaties', () => {
  it('owe a favour once they have what they wanted', () => {
    const w = established();
    const p = w.powers.wrights;
    p.standing = 10;
    p.ruler.want = { kind: 'goods', ware: 'ore', need: 100, got: 100 };
    run(w, 60);
    expect(p.favours).toBe(1);
    const { credits } = w;
    expect(cmd.callFavour(w, 'wrights', 'credits', [])).toBeNull();
    expect(w.credits - credits).toBe(15000);
    expect(cmd.callFavour(w, 'wrights', 'credits', [])).not.toBeNull();
  });

  it('an embargo keeps the pilots away from one power and pleases the other', () => {
    const w = established();
    know(w, 'embargo');
    const { foe } = draft(w, 'compact', 'embargo');
    expect(cmd.sign(w, 'compact', 'embargo')).toBeNull();
    const shop = w.stations.find((s) => s.owner === foe)!;
    expect(mayTrade(w, 'player', shop)).toBe(false);
    expect(chartFor(w, 'player')).toBeDefined();
    const [us, them] = [w.powers.compact.standing, w.powers[foe!].standing];
    for (const s of w.ships) if (s.owner === 'player') s.pilot = null;
    run(w, 600);
    expect(w.powers.compact.standing).toBeGreaterThan(us);
    expect(w.powers[foe!].standing).toBeLessThan(them);
  });

  it('a supply deal pays when it is kept and lapses when it is not', () => {
    const w = established();
    w.powers.orchid.standing = 20;
    expect(cmd.sign(w, 'orchid', 'supply')).toBeNull();
    const t = treaty(w, 'orchid', 'supply')!;
    for (const s of w.ships) if (s.owner === 'player') s.pilot = null;
    t.got = t.need;
    const { credits } = w;
    run(w, 60);
    expect(w.credits).toBeGreaterThan(credits);
    run(w, 1900);
    expect(treaty(w, 'orchid', 'supply')).toBeUndefined();
  });

  it('a system given away brings goodwill, and the stations stay yours', () => {
    const w = established();
    const id = settled(w);
    const own = w.stations.filter((s) => s.owner === 'player').length;
    expect(cmd.cede(w, id, 'choir', [])).toBeNull();
    expect(w.sectors[id]!.owner).toBe('choir');
    expect(w.powers.choir.standing).toBeGreaterThan(15);
    expect(w.stations.filter((s) => s.owner === 'player')).toHaveLength(own);
  });
});

describe('where a game starts and ends', () => {
  it.each(ORIGIN_IDS)('%s can play an hour, and the save goes on the same', (origin) => {
    const w = createWorld(11, origin);
    run(w, 1800);
    const again = unpack(pack(w, 0))!.world;
    run(w, 1800);
    run(again, 1800);
    expect(JSON.stringify(again)).toBe(JSON.stringify(w));
  });

  it('two conditions for every galaxy, never both a truce and old scores', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 400; seed++) {
      const [a, b] = quirksOf(seed);
      expect(a).not.toBe(b);
      expect([a, b].sort().join()).not.toBe('grudge,truce');
      seen.add(a!);
    }
    expect(seen.size).toBe(8);
  });

  it('dawn needs every nest and every dark system gone', () => {
    const w = established();
    w.stations = w.stations.filter((s) => s.owner !== 'swarm');
    run(w, 60);
    expect(w.victory).not.toContain('dawn');
    for (const id of heldBy(w, 'swarm')) w.sectors[id]!.owner = null;
    w.ships = w.ships.filter((s) => s.owner !== 'swarm');
    run(w, 60);
    expect(w.victory).toContain('dawn');
  });

  it('counts what the company makes, and what it costs to run', () => {
    const w = established();
    settled(w, 1);
    expect(marketShare(w)).toBeLessThan(0.1);
    const one = overheadOf(w);
    makeStation(w, 'More', 'player', 'south', freeSlot(w, 'south')!, ['mine']);
    expect(overheadOf(w)).toBe(one * 4);
  });
});

describe('a wing in the dark', () => {
  it('may be the first into an uncharted system, but not past the edge of the map', () => {
    const w = createWorld(6);
    const next = cmd.scoutable(w)[0]!;
    const beyond = Object.keys(w.sectors).find((id) => !w.sectors[id]!.discovered && !cmd.scoutable(w).includes(id))!;
    const ship = makeShip(w, 'frigate', 'player', w.stations.find((s) => s.sector === 'lantern')!);
    ship.wing = w.navy.wings[0]!.id;
    expect(cmd.stationNavy(w, beyond)).toBeTruthy();
    expect(cmd.stationNavy(w, next)).toBeNull();
    run(w, 600);
    expect(w.sectors[next]!.discovered).toBe(true);
  });
});

describe('great works', () => {
  const city = () => {
    const w = established(9);
    settled(w, 6);
    know(w, 'works');
    w.colonies.north = { people: 80, fed: 1, joy: 0, health: 0, focus: 'market', governor: null };
    w.credits = 1e6;
    return w;
  };
  it('takes a city, its goods and a while, and then works everywhere', () => {
    const w = city();
    const before = boon(w, 'north', 'tax');
    w.colonies.north!.people = 20;
    expect(cmd.raiseWork(w, 'north')).toBeTruthy();
    w.colonies.north!.people = 80;
    expect(cmd.raiseWork(w, 'north')).toBeNull();
    expect(cmd.raiseWork(w, 'north')).toBeTruthy();
    expect(boon(w, 'north', 'tax')).toBe(before);
    const stations = w.stations.length;
    supply(w);
    run(w, 5);
    expect(w.works.market).toBe('north');
    expect(w.stations.length).toBe(stations - 1);
    expect(boon(w, 'north', 'tax')).toBeCloseTo(before + 0.5);
  });
  it('stops working when the city is lost, and survives a save', () => {
    const w = city();
    w.works.market = 'north';
    const back = unpack(pack(w, 0))!.world;
    expect(back.works.market).toBe('north');
    const on = boon(w, 'north', 'tax');
    w.sectors.north!.owner = 'choir';
    expect(boon(w, 'north', 'tax')).toBeLessThan(on);
  });
});

describe('the toll', () => {
  it('needs cargoes, kinship and two beaten courts', () => {
    const w = established(10);
    w.stats.prizes = 500;
    w.stats.dictated = 2;
    run(w, 60);
    expect(w.victory).not.toContain('toll');
    w.pirates.terms = 'kin';
    run(w, 60);
    expect(w.victory).toContain('toll');
  });
});

describe('the goal box', () => {
  it('follows what the company is good at', () => {
    const w = established(11);
    expect(leaning(w)).toBeNull();
    w.stats.prizes = 80;
    expect(leaning(w)!.text).toContain('pirates');
    for (const p of POWERS) w.powers[p].standing = 80;
    expect(leaning(w)!.text).toContain('peace');
  });
});
