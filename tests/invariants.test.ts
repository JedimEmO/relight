import { describe, expect, it } from 'vitest';
import { WARE_IDS } from '../src/sim/data';
import { pack, unpack } from '../src/sim/save';
import { createWorld } from '../src/sim/world';
import { established, run } from './helpers';

describe('determinism', () => {
  it('replays identically from a seed', () => {
    const [a, b] = [established(), established()];
    run(a, 2400);
    run(b, 2400);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('continues identically after a save, so offline time is the same game', () => {
    const live = established();
    run(live, 1500);
    const loaded = unpack(pack(live, 0))!.world;
    run(live, 2400);
    run(loaded, 2400);
    expect(JSON.stringify(loaded)).toBe(JSON.stringify(live));
  });

  it('rejects a damaged save', () => {
    expect(unpack('{')).toBeNull();
    expect(unpack('{"savedAt":1,"world":{"version":99}}')).toBeNull();
  });
});

describe('invariants over hours of play', () => {
  it.each([1, 2, 3])('keeps stock, promises and money sane (seed %i)', (seed) => {
    const w = established(seed);
    w.hive.wakeAt = 1800;
    for (let i = 0; i < 120; i++) {
      run(w, 60);
      expect(w.credits).toBeGreaterThanOrEqual(-1e-6);
      for (const s of w.stations) {
        for (const ware of WARE_IDS) {
          expect(s.stock[ware], `${s.name} ${ware}`).toBeGreaterThanOrEqual(-1e-6);
          const coming = w.ships.filter((x) => x.job?.to === s.id && x.job.ware === ware).reduce((n, x) => n + x.job!.qty, 0);
          const going = w.ships.filter((x) => x.job?.from === s.id && x.job.ware === ware && !x.cargo).reduce((n, x) => n + x.job!.qty, 0);
          expect(s.incoming[ware], `${s.name} incoming ${ware}`).toBeCloseTo(coming, 5);
          expect(s.outgoing[ware], `${s.name} outgoing ${ware}`).toBeCloseTo(going, 5);
        }
      }
    }
  });

  it.each([4, 5])('never lets a capital fall, and keeps the borders moving (seed %i)', (seed) => {
    const w = createWorld(seed);
    const homes = Object.keys(w.sectors).filter((id) => id.endsWith('capital'));
    const owners = homes.map((id) => w.sectors[id]!.owner);
    const captures = run(w, 4 * 3600).filter((s) => s.type === 'capture');
    expect(captures.length).toBeGreaterThan(3);
    expect(homes.map((id) => w.sectors[id]!.owner)).toEqual(owners);
  });
});
