import { describe, expect, it } from 'vitest';
import * as cmd from '../src/sim/commands';
import { MODULES } from '../src/sim/data';
import { findDeals, refresh } from '../src/sim/economy';
import { defOf } from '../src/sim/nav';
import { startDeal, stationById } from '../src/sim/ships';
import { handOver, stepWar } from '../src/sim/war';
import { freeSlot, makeStation } from '../src/sim/world';
import type { World } from '../src/sim/types';
import { rebuildReservations } from '../src/sim/ships';
import { established, run, supply } from './helpers';

const open = (w: World) => Object.values(w.sectors).find((s) => s.owner === null && defOf(w, s.id).region === 'open')!.id;

describe('finishing', () => {
  it('brings the last unit to a site even while there is better money elsewhere', () => {
    const w = established();
    const site = w.stations.find((s) => s.owner === 'player' && s.project)!;
    site.project!.got = { ...site.project!.need, alloy: site.project!.need.alloy! - 1 };
    site.incoming.alloy = 0;
    for (const s of w.ships) if (s.owner === 'player') { s.job = null; s.cargo = null; s.phase = 'idle'; s.path = []; }
    for (const s of w.ships) if (s.pilot && s.owner === 'player') s.pilot.order = 'supply';
    rebuildReservations(w);
    run(w, 900);
    expect(site.project).toBeNull();
  });
});

describe('losing a system and winning it back', () => {
  it('brings its stations back, and never takes the Crown', () => {
    const w = established(2);
    const id = open(w);
    const shop = makeStation(w, 'Candlewick', 'player', id, freeSlot(w, id)!, ['smelter']);
    Object.assign(w.sectors.hollow!, { owner: 'player', discovered: true });
    w.lit.push('lantern|hollow');
    w.tech.push('crown');
    w.credits = 1e6;
    expect(cmd.raiseCrown(w)).toBeNull();
    w.powers.compact.feud = true;
    for (const at of [id, 'hollow']) handOver(w, at, 'compact', []);
    expect(shop.owner).toBe('compact');
    expect(cmd.crownSite(w)!.owner).toBe('player');
    for (const at of [id, 'hollow']) handOver(w, at, 'player', []);
    expect(shop.owner).toBe('player');
    expect(w.sectors.hollow!.owner).toBe('player');
  });

  it('leaves neutral stations with their owners', () => {
    const w = established(2);
    const id = open(w);
    const rival = makeStation(w, 'Ledger Row', 'rival', id, freeSlot(w, id)!, ['smelter']);
    const calm = makeStation(w, 'Hushed', 'choir', id, freeSlot(w, id)!, ['smelter']);
    handOver(w, id, 'player', []);
    expect([rival.owner, calm.owner]).toEqual(['rival', 'choir']);
  });
});

describe('drydocks', () => {
  it('build one ship for one order and one set of goods, however many docks there are', () => {
    const w = established(3);
    supply(w);
    run(w, 1);
    const s = cmd.playerStations(w)[0]!;
    for (const id of ['drydock', 'drydock'] as const) s.modules.push({ id, progress: 0, running: false });
    refresh(w, s);
    w.credits = 1e6;
    expect(cmd.orderWarship(w, s.id, 'frigate')).toBeNull();
    Object.assign(s.stock, { hulls: 18, arms: 12, fuel: 24, engines: 4 });
    run(w, MODULES.drydock.cycle * 2);
    expect(cmd.navyShips(w)).toHaveLength(1);
    expect(s.stock.hulls).toBe(9);
    expect(s.incoming.hulls).toBe(0);
  });
});

describe('a gate somebody else lights first', () => {
  it('takes the building site away and returns the fee', () => {
    const w = established(5);
    for (const s of Object.values(w.sectors)) s.discovered = true;
    w.credits = 1e6;
    const outer = w.galaxy.links.filter((l) => l.dormant && l.id !== 'lantern|hollow');
    for (const l of outer) cmd.wakeGate(w, l.id);
    const sites = () => w.stations.filter((s) => s.project?.kind === 'gate').length;
    const [before, credits] = [sites(), w.credits];
    w.hive.wakeAt = w.tick;
    w.lit = [];
    stepWar(w, []);
    expect(w.lit).toHaveLength(1);
    expect(sites()).toBe(before - 1);
    expect(w.credits).toBe(credits + cmd.gateTerms(w, w.lit[0]!).credits);
  });
});

describe('a border that closes behind a loading ship', () => {
  it('does not let goods arrive without the ship', () => {
    const w = established(6);
    const ship = cmd.playerShips(w)[0]!;
    const from = w.stations.find((s) => s.name === 'Pocket Mine')!;
    const far = w.stations.find((s) => s.owner === 'compact')!;
    const to = makeStation(w, 'Far Shop', 'player', far.sector, freeSlot(w, far.sector) ?? 9, ['smelter']);
    Object.assign(ship, { sector: from.sector, x: from.x, y: from.y, path: [], job: null, cargo: null, phase: 'idle' });
    startDeal(w, ship, { ware: 'ore', qty: 10, from, to, cost: 0, income: 0, profit: 0, bonus: 0, seconds: 1, score: 1 });
    for (let i = 0; i < 60 && ship.phase !== 'loading'; i++) run(w, 1);
    expect(ship.phase).toBe('loading');
    w.powers.compact.feud = true;
    run(w, 12);
    expect(stationById(w, to.id)!.stock.ore).toBe(0);
    expect(to.incoming.ore).toBe(0);
  });
});

describe('looking for work', () => {
  it('finds the same best deal in a hurry as it does by comparing them all', () => {
    const w = established(4);
    w.quirks = [];
    run(w, 900);
    let compared = 0;
    for (let round = 0; round < 12; round++) {
      run(w, 120);
      for (const [i, s] of w.ships.entries()) {
        if (s.kind !== 'freighter' && s.kind !== 'hauler') continue;
        if (s.pilot) s.pilot.order = i % 2 ? 'supply' : 'free';
        const probe = { ...s, cargo: null, job: null, jump: null };
        const [quick, full] = [findDeals(w, probe, 1)[0], findDeals(w, probe, 9999)[0]];
        expect(quick?.score ?? 0).toBeCloseTo(full?.score ?? 0, 8);
        if (full) compared++;
      }
    }
    expect(compared).toBeGreaterThan(200);
  });
});
