import { describe, expect, it } from 'vitest';
import { GOODS, MONEY, PLACE, keepBooks, lately } from '../src/sim/books';
import { WARE_IDS } from '../src/sim/data';
import { createWorld } from '../src/sim/world';
import { established, run } from './helpers';

const last = <T>(rows: T[]): T => rows[rows.length - 1]!;

describe('the books', () => {
  it('say the same about the galaxy and about its systems', () => {
    const w = established();
    run(w, 3600);
    for (const k of WARE_IDS) {
      const whole = last(w.books.goods[k].hour);
      const parts = Object.entries(w.books.places).filter(([id]) => id.endsWith(`:${k}`)).map(([, r]) => last(r.hour));
      const sum = (c: number) => parts.reduce((n, r) => n + r[c]!, 0);
      const near = (a: number, b: number) => expect(Math.abs(a - b), k).toBeLessThan(3);
      near(sum(PLACE.made), whole[GOODS.made]!);
      near(sum(PLACE.short), whole[GOODS.short]!);
      near(sum(PLACE.stock), whole[GOODS.stock]!);
      near(sum(PLACE.used), whole[GOODS.people]! + whole[GOODS.industry]! + whole[GOODS.building]! + whole[GOODS.war]!);
    }
  });

  it('account for every credit', () => {
    const w = established();
    w.contracts.length = 0;
    run(w, 60);
    for (let i = 0; i < 40; i++) {
      const before = w.credits;
      run(w, 60);
      const r = last(w.books.money.hour);
      const came = r[MONEY.sales]! + r[MONEY.taxes]! + r[MONEY.bonuses]! + r[MONEY.other]!;
      const went = r[MONEY.goods]! + r[MONEY.offices]! + r[MONEY.crews]! + r[MONEY.fees]! + r[MONEY.invested]!;
      expect(Math.abs(w.credits - before - (came - went))).toBeLessThan(2);
      const byGood = last(w.books.earned.hour).reduce((n, v) => n + v, 0);
      expect(Math.abs(byGood - (r[MONEY.sales]! - r[MONEY.goods]!))).toBeLessThan(2);
    }
  });

  it('count what a station stands still for', () => {
    const w = createWorld(3, 'captain');
    const s = w.stations.find((x) => x.modules.some((m) => m.id === 'habitat') && x.owner === 'free')!;
    const starve = () => { s.stock.food = 0; run(w, 1); };
    for (let i = 0; i < 120; i++) starve();
    expect(lately(w.books.places[`${s.sector}:food`], PLACE.short, 1)).toBeGreaterThan(5);
  });

  it('never outgrow a save, and keep every page in step', () => {
    const w = createWorld(5, 'captain');
    run(w, 60);
    // Nothing moves: this is about the paper, not the goods.
    for (let i = 0; i < 60 * 50; i++) {
      w.tick += 60;
      if (i === 1000) delete w.books.places['lantern:food'];
      keepBooks(w);
    }
    const { money, places, goods, minutes, every } = w.books;
    expect(money.hour).toHaveLength(60);
    expect(money.shift).toHaveLength(60);
    expect(money.whole.length).toBeLessThan(96);
    expect(money.whole).toHaveLength(Math.floor(minutes / every));
    expect(goods.fuel.whole).toHaveLength(money.whole.length);
    // The page opened late covers the last 2000 minutes and no more.
    expect(Math.abs(places['lantern:food']!.whole.length - 2000 / every)).toBeLessThan(2);
    expect(JSON.stringify(w.books).length).toBeLessThan(1_500_000);
  });
});
