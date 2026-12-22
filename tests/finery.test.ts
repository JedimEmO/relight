import { describe, expect, it } from 'vitest';
import { SCORES, type Band } from '../src/audio/scores';
import { merits } from '../src/foundation';
import { COLOURS, GATES, PAINTS, SKIES, WAKES } from '../src/render/looks';
import { PIECES, STAGES, buyPiece, endow, giveToStatue, heightOf, lampsFor, piecesOf, setShare, stageOf } from '../src/sim/finery';
import { begin } from '../src/sim/origins';
import { pack, unpack } from '../src/sim/save';
import { step } from '../src/sim/step';
import type { Signal, World } from '../src/sim/types';
import { createWorld } from '../src/sim/world';

const fresh = (seed = 4): World => {
  const w = createWorld(seed, null);
  begin(w, 'captain');
  return w;
};

describe('finery', () => {
  it('changes nothing but the balance', () => {
    const [plain, dressed] = [fresh(), fresh()];
    plain.credits = 1_000_000;
    dressed.credits = 1_000_000;
    for (const p of PIECES) if (p.cost && dressed.credits >= p.cost + 100_000) expect(buyPiece(dressed, p.id)).toBeNull();
    dressed.credits = plain.credits;
    for (let i = 0; i < 1800; i++) { step(plain, []); step(dressed, []); }
    dressed.finery = plain.finery;
    expect(dressed).toEqual(plain);
  });

  it('sells a piece once, and only for money', () => {
    const w = fresh();
    w.credits = 24_999;
    expect(buyPiece(w, 'honey')).toMatch(/1 more credits/);
    w.credits = 60_000;
    expect(buyPiece(w, 'honey')).toBeNull();
    expect(w.credits).toBe(35_000);
    expect(buyPiece(w, 'honey')).toBe('We have that.');
    expect(buyPiece(w, 'crownlight')).toBe('That is not for sale here.');
    expect(w.credits).toBe(35_000);
  });

  it('raises the statue in stages, and never stops', () => {
    const w = fresh();
    const signals: Signal[] = [];
    w.credits = 50_000_000;
    giveToStatue(w, 49_999, signals);
    expect(signals).toHaveLength(0);
    giveToStatue(w, 1, signals);
    expect(signals.some((s) => s.type === 'statue' && s.stage === 1)).toBe(true);
    giveToStatue(w, 10_000_000, signals);
    expect(stageOf(w.finery.statue.paid)).toBe(STAGES.length);
    expect(heightOf(20_000_000)).toBeGreaterThan(heightOf(10_000_000));
    expect(w.finery.statue.of).toBe(w.ships.find((s) => s.owner === 'player')!.name);
  });

  it('takes its share of profits, and never more than there is', () => {
    const w = fresh();
    setShare(w, 0.5);
    w.credits = 10_000;
    w.stats.revenue += 4000;
    const start = w.credits;
    while (w.tick % 60 !== 59) step(w, []);
    w.history.push(w.stats.revenue - w.stats.goodsCost - 1000);
    step(w, []);
    expect(w.finery.statue.paid).toBe(500);
    expect(w.credits).toBeLessThanOrEqual(start);
    w.credits = 120;
    w.stats.revenue += 40_000;
    for (let i = 0; i < 60; i++) step(w, []);
    expect(w.credits).toBeGreaterThanOrEqual(0);
  });

  it('pays less and less for one fortune, however it is split', () => {
    const w = fresh();
    w.credits = 9_000_000;
    expect(endow(w, 1_000_000)).toBe(0);
    w.victory.push('crown');
    const parts = endow(w, 1_000_000) + endow(w, 3_000_000);
    expect(parts).toBe(lampsFor(4_000_000));
    expect(lampsFor(4_000_000)).toBeLessThan(4 * lampsFor(1_000_000));
    expect(endow(w, 6_000_000)).toBe(0);
  });

  it('counts an ending and an origin once each', () => {
    expect(merits([])).toBe(0);
    expect(merits([{ ending: 'crown', origin: 'captain' }, { ending: 'crown', origin: 'captain' }])).toBe(15);
    expect(merits([{ ending: 'crown', origin: 'captain' }, { ending: 'dawn', origin: 'captain' }])).toBe(25);
  });

  it('opens games saved before there was any', () => {
    const w = fresh();
    const old = JSON.parse(pack(w, 1)) as { world: Partial<World> };
    delete old.world.finery;
    expect(unpack(JSON.stringify(old))!.world.finery.own).toEqual([]);
  });

  it('can draw and play every piece it sells', () => {
    const drawn = { colours: COLOURS, hull: PAINTS, wake: WAKES, gates: GATES, sky: SKIES, music: { home: 1, ...SCORES } };
    for (const [slot, table] of Object.entries(drawn)) expect(Object.keys(table).sort()).toEqual(piecesOf(slot as keyof typeof drawn).map((p) => p.id).sort());
    expect(new Set(PIECES.map((p) => p.id)).size).toBe(PIECES.length);
  });

  it('gives every ending something of its own', () => {
    for (const id of ['crown', 'concord', 'dominion', 'dawn', 'toll', 'exchange']) expect(PIECES.some((p) => p.ending === id)).toBe(true);
  });
});

describe('music', () => {
  it('keeps to the notes the chimes are in', () => {
    const key = new Set([9, 11, 1, 2, 4, 6, 8]);
    for (const [name, score] of Object.entries(SCORES)) {
      const heard = new Set<number>();
      const note = (n: number | number[]) => [n].flat().forEach((k) => heard.add(k % 12));
      const band = { pad: note, keys: note, bell: note, pluck: note, bass: note, choir: note, drum() {}, hiss() {} } as unknown as Band;
      for (let n = 0; n < 64; n++) expect(score(band, n, 0)).toBeGreaterThan(1);
      expect([...heard].filter((k) => !key.has(k)), name).toEqual([]);
    }
  });
});
