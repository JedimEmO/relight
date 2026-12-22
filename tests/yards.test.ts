import { describe, expect, it } from 'vitest';
import * as cmd from '../src/sim/commands';
import { CIVIL, MODULES, WARES, WARE_IDS, hullOf } from '../src/sim/data';
import { available, buys, findDeals, netFlow, refresh, room, sells } from '../src/sim/economy';
import { holdOf } from '../src/sim/tech';
import type { ModuleId, World } from '../src/sim/types';
import { createWorld, freeSlot, makeStation } from '../src/sim/world';
import { commission, missing, orderPrice, pending, salePrice, voidOrders } from '../src/sim/yards';
import { established, know, run } from './helpers';

const shop = (w: World, modules: ModuleId[], sector = 'lantern') => makeStation(w, 'Shop', 'player', sector, freeSlot(w, sector)!, modules);
const forge = (w: World) => w.stations.find((s) => s.name === 'Tinker’s Forge')!;

describe('ordering a ship', () => {
  it('uses up the yard’s goods, and takes as long as the yard does', () => {
    const w = createWorld(1);
    w.credits = 20000;
    const s = forge(w);
    s.queue = [];
    const [plate, price] = [s.stock.hulls, orderPrice(w, s, 'freighter')];
    expect(cmd.orderShips(w, 'freighter', 1, { yard: s.id })).toBeNull();
    expect(w.credits).toBe(20000 - price);
    expect(cmd.playerShips(w)).toHaveLength(1);
    run(w, 2);
    expect(s.stock.hulls).toBeLessThan(plate - 2);
    run(w, CIVIL.freighter.seconds + 5);
    expect(cmd.playerShips(w)).toHaveLength(2);
  });

  it('waits for goods when the shelves are bare, and can be called off meanwhile', () => {
    const w = createWorld(1);
    w.credits = 20000;
    const s = forge(w);
    s.queue = [];
    s.stock.engines = 0;
    cmd.orderShips(w, 'freighter', 1, { yard: s.id });
    for (let i = 0; i < 90; i++) { s.stock.engines = 0; run(w, 1); }
    expect(cmd.playerShips(w)).toHaveLength(1);
    expect(missing(s).engines).toBe(1);
    cmd.cancelOrder(w, s.id, pending(w, 'player')[0]!.id);
    expect(w.credits).toBeCloseTo(20000);
    expect(pending(w, 'player')).toHaveLength(0);
  });

  it('costs more where the goods are dear', () => {
    const w = createWorld(1);
    const s = forge(w);
    for (const k of ['hulls', 'engines', 'machinery'] as const) s.stock[k] = s.cap[k];
    const cheap = orderPrice(w, s, 'freighter');
    for (const k of ['hulls', 'engines', 'machinery'] as const) s.stock[k] = 0;
    expect(orderPrice(w, s, 'freighter')).toBeGreaterThan(cheap);
  });

  it('leaves the unusual hulls and the fittings to yards of your own', () => {
    const w = established();
    w.credits = 1e6;
    expect(cmd.orderShips(w, 'tanker', 1, { yard: forge(w).id })).not.toBeNull();
    expect(cmd.orderShips(w, 'freighter', 1, { fit: 'tuned', yard: forge(w).id })).not.toBeNull();
    const s = shop(w, ['civilyard']);
    for (const k of WARE_IDS) s.stock[k] = s.cap[k];
    expect(cmd.orderShips(w, 'tanker', 1, { yard: s.id })).toMatch(/Learn/);
    know(w, 'tankers', 'racks');
    w.tech = w.tech.filter((id) => id !== 'holds');
    expect(cmd.orderShips(w, 'tanker', 1, { fit: 'racks', yard: s.id })).toBeNull();
    run(w, CIVIL.tanker.seconds + 5);
    const ship = w.ships.find((x) => x.owner === 'player' && x.kind === 'tanker')!;
    expect(holdOf(w, ship)).toBe(188);
    expect(findDeals(w, ship, 99).every((d) => ['ice', 'gas', 'fuel'].includes(d.ware))).toBe(true);
    expect(hullOf({ kind: 'freighter', fit: 'shielded' })).toBe(2 * hullOf({ kind: 'freighter' }));
  });

  it('gives the money back when the yard changes hands', () => {
    const w = established();
    const s = shop(w, ['civilyard']);
    know(w, 'couriers');
    const before = w.credits;
    cmd.orderShips(w, 'courier', 1, { yard: s.id });
    expect(w.credits).toBeLessThan(before);
    voidOrders(w, s);
    expect(w.credits).toBeCloseTo(before);
  });
});

describe('a yard that is open to others', () => {
  it('is where a power that trusts you orders, and it pays when the ship leaves', () => {
    const w = established();
    const s = shop(w, ['civilyard']);
    for (const k of WARE_IDS) s.stock[k] = s.cap[k];
    expect(commission(w, 'choir', 'freighter')).not.toBe(s);
    s.open = true;
    w.powers.choir.standing = 60;
    expect(commission(w, 'choir', 'freighter')).toBe(s);
    let [before, waited] = [0, 0];
    while (!w.stats.sold && waited++ < 90) {
      before = w.till.ships;
      run(w, 1);
    }
    expect(w.stats.sold).toBe(1);
    expect(w.till.ships - before).toBe(salePrice(w, 'freighter'));
  });

  it('sends everybody away when it closes', () => {
    const w = established();
    const s = shop(w, ['civilyard']);
    s.open = true;
    s.queue.push({ id: 1, kind: 'hauler', for: 'rival', paid: 100 }, { id: 2, kind: 'courier', for: 'player', paid: 100 });
    cmd.openYard(w, s.id, false);
    expect(s.queue.map((o) => o.id)).toEqual([2]);
  });
});

describe('what a station yields', () => {
  it('follows the field, so a mine and its smelter only balance where the ground says so', () => {
    const w = createWorld(3);
    const sector = Object.values(w.galaxy.sectors).find((d) => d.fields.ore && freeSlot(w, d.id) !== null)!;
    const s = shop(w, ['mine', 'smelter'], sector.id);
    sector.fields.ore = 0.8;
    refresh(w, s);
    expect(buys(s, 'ore')).toBe(true);
    expect(room(s, 'ore')).toBeGreaterThan(0);
    sector.fields.ore = 1.5;
    refresh(w, s);
    expect(sells(s, 'ore')).toBe(true);
    s.stock.ore = s.cap.ore;
    expect(available(s, 'ore')).toBeGreaterThan(0);
    w.insight = 1000;
    const before = netFlow(s, 'ore');
    know(w, 'lean');
    expect(cmd.research(w, 'pumps')).toBeNull();
    expect(netFlow(s, 'ore')).toBeGreaterThan(before);
  });

  it('runs a tenth faster on spares', () => {
    const w = createWorld(3);
    const [a, b] = [shop(w, ['smelter']), shop(w, ['smelter'], 'west')];
    for (const s of [a, b]) s.stock.ore = s.cap.ore;
    a.stock.machinery = a.cap.machinery;
    run(w, 5);
    expect(a.modules[0]!.progress / b.modules[0]!.progress).toBeCloseTo(1.1, 3);
  });
});

describe('contracts', () => {
  const signed = () => {
    const w = established();
    w.quirks = [];
    const ship = cmd.playerShips(w)[1]!;
    const best = findDeals(w, ship, 60).filter((d) => d.to.owner !== 'player');
    // One nobody would fly for the market price alone.
    const poor = best.at(-1)!;
    w.contracts = [{ id: 1, station: poor.to.id, ware: poor.ware, need: 100, got: 0, theirs: 0, reward: 200, insight: 1, expires: w.tick + 1500 }];
    return { w, ship, poor };
  };

  it('come first for a pilot told so', () => {
    const { w, ship, poor } = signed();
    ship.pilot!.order = 'contracts';
    const [d] = findDeals(w, ship, 1);
    expect([d!.to.id, d!.ware]).toEqual([poor.to.id, poor.ware]);
    expect(d!.bonus).toBeGreaterThan(0);
  });

  it('are worth nothing to a pilot who would arrive too late', () => {
    const { w, ship } = signed();
    w.contracts[0]!.expires = w.tick + 5;
    expect(findDeals(w, ship, 60).every((d) => d.bonus === 0)).toBe(true);
  });
});

describe('goods', () => {
  it('each have at least two uses, or go into something bigger than a recipe', () => {
    for (const k of WARE_IDS) {
      const uses = Object.values(MODULES).filter((m) => m.input[k] || (k !== 'machinery' && m.extra?.[k])).length + Object.values(CIVIL).filter((c) => c.goods[k]).length;
      expect(uses + (['food', 'medicine', 'luxuries', 'machinery', 'ore'].includes(k) ? 1 : 0), WARES[k].name).toBeGreaterThanOrEqual(2);
    }
  });
});
