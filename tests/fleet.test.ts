import { describe, expect, it } from 'vitest';
import * as cmd from '../src/sim/commands';
import { berthsOf, workersOf } from '../src/sim/crew';
import { POWERS, WARE_IDS, WARSHIP_COST, hullOf } from '../src/sim/data';
import { refresh } from '../src/sim/economy';
import { LEVELS, aim, drillFor, mostWings, odds, resist, shipsOf } from '../src/sim/fleets';
import { nameOf } from '../src/sim/nav';
import { pack, unpack } from '../src/sim/save';
import type { ModuleId, SectorId, WarshipKind, World } from '../src/sim/types';
import { heldBy } from '../src/sim/war';
import { freeSlot, makeShip, makeStation } from '../src/sim/world';
import { bound, pending, pilotCost, quote, totalOf } from '../src/sim/yards';
import { established, know, run } from './helpers';

const shop = (w: World, modules: ModuleId[], sector = 'lantern') => makeStation(w, 'Shop', 'player', sector, freeSlot(w, sector)!, modules);
const boss = (w: World, s: ReturnType<typeof shop>) => {
  run(w, 60 - (w.tick % 60));
  w.credits = 1e6;
  expect(cmd.hireManager(w, s.id, w.hands[0]!.name)).toBeNull();
};
const fleet = (w: World, kinds: WarshipKind[], at: SectorId = 'lantern') => kinds.map((k, i) => makeShip(w, k, 'player', w.stations.find((s) => s.sector === at)!, `Test ${i}`));
const stocked = (w: World) => { for (const s of w.stations) for (const k of WARE_IDS) s.stock[k] = Math.max(s.stock[k], s.cap[k], 60); };
const front = (w: World, p: (typeof POWERS)[number]) => heldBy(w, p).find((id) => id.endsWith('border'))!;
const calm = (w: World) => { for (const r of w.relations) Object.assign(r, { war: false, heat: 0 }); };

describe('ordering ships that know what to do', () => {
  it('pays for hulls and pilots at once, and every ship starts on its job by itself', () => {
    const w = established();
    const s = shop(w, ['smelter']);
    boss(w, s);
    const before = w.credits;
    const plan = quote(w, 'freighter', undefined, 3, { post: s.id });
    if (typeof plan === 'string') throw new Error(plan);
    expect(plan).toHaveLength(3);
    expect(cmd.orderShips(w, 'freighter', 3, { task: { post: s.id } })).toBeNull();
    expect(before - w.credits).toBeCloseTo(totalOf(plan));
    expect(bound(w, s)).toBe(3);
    const old = cmd.playerShips(w).length;
    for (let i = 0; i < 900 && pending(w, 'player').length; i++) { stocked(w); run(w, 1); }
    expect(cmd.playerShips(w)).toHaveLength(old + 3);
    expect(workersOf(w, s)).toHaveLength(3);
    expect(workersOf(w, s).every((k) => k.pilot)).toBe(true);
  });

  it('gives back the pilot’s fee with the rest when an order is called off', () => {
    const w = established();
    const { credits } = w;
    expect(cmd.orderShips(w, 'freighter', 2, { task: { order: 'contracts' } })).toBeNull();
    expect(credits - w.credits).toBeGreaterThan(pilotCost(w) * 1.2);
    for (const s of w.stations) for (const o of [...s.queue]) if (o.for === 'player') cmd.cancelOrder(w, s.id, o.id);
    expect(w.credits).toBeCloseTo(credits);
  });

  it('finds other work for a ship whose station is gone', () => {
    const w = established();
    const s = shop(w, ['smelter']);
    boss(w, s);
    cmd.orderShips(w, 'freighter', 1, { task: { post: s.id } });
    cmd.dismissManager(w, s.id);
    for (let i = 0; i < 400 && pending(w, 'player').length; i++) { stocked(w); run(w, 1); }
    const ship = cmd.playerShips(w).at(-1)!;
    expect([ship.post, ship.pilot?.order]).toEqual([undefined, 'free']);
  });

  it('gives many ships one job, pilots included, and says where it stopped', () => {
    const w = established();
    const s = shop(w, ['smelter']);
    boss(w, s);
    const ships = cmd.playerShips(w);
    ships[0]!.pilot = null;
    const cost = cmd.crewCost(w, ships.map((k) => k.id));
    const { credits } = w;
    const { done, no } = cmd.assign(w, ships.map((k) => k.id), s.id);
    expect(done).toBe(berthsOf(w, s));
    expect(no).toMatch(/berth/);
    expect(credits - w.credits).toBeCloseTo(cost);
    expect(cmd.assign(w, ships.map((k) => k.id), 'contracts')).toEqual({ done: ships.length, no: null });
    expect(ships.every((k) => k.post === undefined && k.pilot!.order === 'contracts')).toBe(true);
  });

  it('lets a manager keep a station staffed', () => {
    const w = established();
    const s = shop(w, ['smelter']);
    boss(w, s);
    expect(cmd.keepWorkers(w, s.id, 'freighter', 2)).toBeNull();
    for (let i = 0; i < 900 && workersOf(w, s).length < 2; i++) { stocked(w); run(w, 1); }
    expect(workersOf(w, s)).toHaveLength(2);
    run(w, 60);
    expect(bound(w, s)).toBe(2);
  });
});

describe('warships', () => {
  it('each have something they are made for', () => {
    const w = established();
    const [cutter, frigate, lancer, destroyer] = fleet(w, ['cutter', 'frigate', 'lancer', 'destroyer']);
    const beats = (a: typeof cutter, b: typeof cutter) => aim(w, a!, b!.kind, 'choir');
    expect(beats(cutter, lancer)).toBeGreaterThan(1.5);
    expect(beats(lancer, destroyer)).toBeGreaterThan(1.5);
    expect(beats(destroyer, frigate)).toBeGreaterThan(1.2);
    expect(beats(cutter, destroyer)).toBeLessThan(0.7);
  });

  it('are ordered for a wing, and a wing that is told to stays at strength', () => {
    const w = established();
    const dock = shop(w, ['drydock', 'drydock']);
    refresh(w, dock);
    w.credits = 1e6;
    const wing = w.navy.wings[0]!;
    expect(cmd.orderWarships(w, 'cutter', 1, wing.id)).toMatch(/Learn/);
    know(w, 'cutters');
    cmd.setRoll(w, wing.id, { cutter: 2, frigate: 1 }, true);
    for (let i = 0; i < 900 && shipsOf(w, wing).length < 3; i++) { stocked(w); run(w, 1); }
    expect(shipsOf(w, wing).map((s) => s.kind).sort()).toEqual(['cutter', 'cutter', 'frigate']);
    w.ships.splice(w.ships.indexOf(shipsOf(w, wing)[0]!), 1);
    for (let i = 0; i < 400 && shipsOf(w, wing).length < 3; i++) { stocked(w); run(w, 1); }
    expect(shipsOf(w, wing)).toHaveLength(3);
  });

  it('a tender mends the ships around it', () => {
    const w = established();
    const [frigate] = fleet(w, ['frigate', 'tender']);
    frigate!.hp = 60;
    run(w, 10);
    expect(frigate!.hp).toBe(hullOf(frigate!));
  });
});

describe('wings', () => {
  it('fight as their stance and commander say', () => {
    const w = established();
    const [ship] = fleet(w, ['frigate']);
    const wing = w.navy.wings[0]!;
    wing.commander.knack = 'thrifty';
    const plain = aim(w, ship!, 'frigate', 'choir');
    cmd.setStance(w, wing.id, 'bitter');
    expect(aim(w, ship!, 'frigate', 'choir')).toBeCloseTo(plain * 1.2);
    cmd.setStance(w, wing.id, 'steady');
    wing.commander.xp = LEVELS[1]!;
    wing.commander.offers[0] = ['broadside', 'screen'];
    expect(drillFor(wing.commander)).toEqual(['broadside', 'screen']);
    expect(cmd.chooseDrill(w, wing.id, 'storm')).not.toBeNull();
    expect(cmd.chooseDrill(w, wing.id, 'screen')).toBeNull();
    expect(resist(w, ship!)).toBeCloseTo(0.88);
    expect(drillFor(wing.commander)).toBeUndefined();
  });

  it('there are more of them for those who learn how', () => {
    const w = established();
    fleet(w, ['frigate', 'frigate', 'frigate']);
    const ids = cmd.navyShips(w).map((s) => s.id);
    expect(cmd.moveShips(w, ids.slice(0, 1), 'new')).toBeNull();
    expect(w.navy.wings).toHaveLength(2);
    while (cmd.raiseWing(w, 'lantern') === null);
    expect(w.navy.wings).toHaveLength(mostWings(w));
    know(w, 'wings2');
    expect(cmd.raiseWing(w, 'lantern')).toBeNull();
  });

  it('know the odds before they go', () => {
    const w = established();
    w.powers.choir.feud = true;
    const at = front(w, 'choir');
    for (const s of w.ships) if (s.owner === 'choir' && s.kind === 'frigate') Object.assign(s, { sector: at, jump: null });
    const small = odds(w, fleet(w, ['frigate']), at);
    const large = odds(w, fleet(w, ['destroyer', 'destroyer', 'destroyer', 'destroyer', 'destroyer']), at);
    expect(small.foes.length).toBeGreaterThan(1);
    expect(small.ratio).toBeLessThan(0.8);
    expect(large.ratio).toBeGreaterThan(1.3);
  });

  it('answer alarms from where they wait, and go back afterwards', () => {
    const w = established();
    calm(w);
    fleet(w, ['destroyer', 'destroyer', 'destroyer', 'destroyer']);
    const wing = w.navy.wings[0]!;
    cmd.orderWing(w, wing.id, 'defend');
    Object.assign(w.sectors.north!, { owner: 'player', discovered: true });
    const nest = w.stations.find((s) => s.sector === 'north') ?? shop(w, ['mine'], 'north');
    const drone = makeShip(w, 'drone', 'swarm', nest);
    run(w, 6);
    expect(wing.post).toBe('north');
    for (let i = 0; i < 300 && w.ships.includes(drone); i++) run(w, 1);
    expect(w.ships).not.toContain(drone);
    run(w, 30);
    expect(wing.post).toBe('lantern');
  });

  it('a campaign takes one system after another, and comes home when there are none left', () => {
    const w = established();
    know(w, 'campaigns');
    w.credits = 1e6;
    const foe = 'choir';
    cmd.declareFeud(w, foe, []);
    for (const s of heldBy(w, foe)) w.sectors[s]!.discovered = true;
    const wing = w.navy.wings[0]!;
    fleet(w, ['cruiser', 'cruiser', 'destroyer', 'destroyer', 'destroyer', 'tender', 'frigate', 'frigate']);
    expect(cmd.startCampaign(w, wing.id, foe)).toBeNull();
    const before = heldBy(w, foe).length;
    for (let i = 0; i < 150 && wing.order === 'campaign'; i++) {
      calm(w);
      w.navy.supply = 1;
      for (const s of cmd.playerStations(w)) s.stock.arms = s.cap.arms;
      run(w, 60);
    }
    expect(heldBy(w, foe).length).toBeLessThan(before - 1);
    expect(heldBy(w, 'player').length).toBeGreaterThan(1);
    expect(w.battles.some((b) => b.over && b.won)).toBe(true);
    expect(w.battles.every((b) => !b.over || b.seen.length === 0)).toBe(true);
    expect(w.events.some((e) => e.text.includes(nameOf(w, heldBy(w, 'player').at(-1)!)))).toBe(true);
  });

  it('survive a save with everything they were told', () => {
    const w = established();
    fleet(w, ['cutter', 'lancer']);
    cmd.setRoll(w, w.navy.wings[0]!.id, { cutter: 3 }, true);
    const back = unpack(pack(w, 0))!.world;
    run(w, 600);
    run(back, 600);
    expect(JSON.stringify(back)).toBe(JSON.stringify(w));
  });
});

it('no warship costs more than a drydock can hold', () => {
  const w = established();
  know(w, 'cruisers');
  const dock = shop(w, ['drydock']);
  refresh(w, dock);
  for (const { goods } of Object.values(WARSHIP_COST)) for (const [k, n] of Object.entries(goods)) expect(dock.cap[k as 'hulls']).toBeGreaterThanOrEqual(n);
});
