import { describe, expect, it } from 'vitest';
import { heldBy } from '../src/sim/war';
import { createWorld } from '../src/sim/world';
import { run } from './helpers';

describe('the Swarm over a whole night', () => {
  it('comes out, is pushed back, and never eats everything (seed 2)', () => {
    const w = createWorld(2);
    const held: number[] = [];
    let taken = 0;
    for (let i = 0; i < 10 * 60; i++) {
      taken += run(w, 60).filter((s) => s.type === 'capture' && s.by === 'swarm').length;
      held.push(heldBy(w, 'swarm').length);
    }
    expect(taken).toBeGreaterThan(3);
    expect(Math.max(...held)).toBeLessThan(12);
  }, 30000);
});
