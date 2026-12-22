import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The game loop against a fake browser: only the clock, storage and page events matter here. */
let store: Record<string, string>;
let events: Record<string, () => void>;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000_000 });
  store = {};
  events = {};
  const listen = (type: string, fn: () => void) => (events[type] = fn);
  vi.stubGlobal('window', { innerWidth: 1600, addEventListener: listen });
  vi.stubGlobal('document', { hidden: false, addEventListener: listen });
  vi.stubGlobal('location', { search: '?origin=captain' });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v), removeItem: (k: string) => delete store[k] });
});

const pass = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);
const load = async () => new (await import('../src/game')).Game();
const play = (game: { frame(): void }, seconds: number) => { for (let i = 0; i < seconds; i++) { pass(1); game.frame(); } };

describe('a new game', () => {
  it('waits, and saves nothing, until the player has said who they are', async () => {
    vi.stubGlobal('location', { search: '' });
    const game = await load();
    play(game, 30);
    events.pagehide!();
    expect(game.world.tick).toBe(0);
    expect(store).toEqual({});
  });
});

describe('time away', () => {
  it('counts the hours a tab spent hidden before it was closed', async () => {
    const game = await load();
    play(game, 20);
    pass(5 * 3600);
    events.pagehide!();
    pass(60);
    expect((await load()).away?.total).toBe(5 * 3600 + 60);
  });

  it('counts time that passes during the catch-up itself', async () => {
    const game = await load();
    play(game, 20);
    pass(3600);
    game.frame();
    game.catchUp();
    game.frame();
    pass(1800);
    game.frame();
    expect(game.away!.total).toBe(5400);
    while (!game.away!.finished) game.frame();
    expect(game.world.tick).toBe(20 + 5400);
  });

  it('waits for an answer, and offers the hours again if the tab is closed without one', async () => {
    const game = await load();
    play(game, 20);
    events.pagehide!();
    pass(3600);
    const back = await load();
    play(back, 60);
    expect(back.world.tick).toBe(20);
    expect(back.away!.total).toBe(3660);
    events.pagehide!();
    expect((await load()).away!.total).toBe(3660);
  });

  it('can be skipped for good', async () => {
    const game = await load();
    play(game, 20);
    pass(3 * 86400);
    game.frame();
    expect(game.away!.total).toBe(86400);
    game.skip();
    expect(game.world.tick).toBe(20);
    expect((await load()).away).toBeNull();
    play(game, 10);
    expect(game.world.tick).toBe(30);
  });

  it('can be cut short', async () => {
    const game = await load();
    play(game, 20);
    pass(5 * 3600);
    game.frame();
    game.catchUp();
    game.frame();
    game.halt();
    expect(game.away!.finished).toBe(true);
    expect(game.world.tick).toBe(20 + game.away!.total);
    expect(game.world.tick).toBeLessThan(3600);
  });

  it('carries on when the clock is set back', async () => {
    const game = await load();
    play(game, 20);
    pass(-600);
    game.frame();
    const { tick } = game.world;
    play(game, 30);
    expect(game.world.tick).toBeGreaterThanOrEqual(tick + 29);
    expect(game.phase).toBeGreaterThanOrEqual(0);
  });

  it('starts even when the browser refuses storage', async () => {
    const no = () => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
    const game = await load();
    play(game, 20);
    expect(game.world.tick).toBeGreaterThan(15);
  });

  it('means nothing to a paused game', async () => {
    const game = await load();
    play(game, 20);
    game.speed = 0;
    play(game, 30);
    pass(5 * 3600);
    game.frame();
    expect(game.away).toBeNull();
    expect(game.world.tick).toBe(20);
  });

  it('lets go of a selection that no longer exists', async () => {
    const game = await load();
    const ship = game.world.ships.find((s) => s.owner !== 'player')!;
    game.select({ kind: 'ship', id: ship.id });
    game.world.ships.splice(game.world.ships.indexOf(ship), 1);
    play(game, 2);
    expect(game.selection).toBeNull();
  });
});

describe('the time controls', () => {
  it('run the clock faster, but not the time a tab was hidden', async () => {
    const game = await load();
    game.speed = 20;
    play(game, 10);
    expect(game.world.tick).toBe(200);
    pass(100);
    game.frame();
    expect(game.world.tick).toBe(300);
  });

  it('jump ahead by as much as was asked for, without a question', async () => {
    const game = await load();
    play(game, 20);
    game.speed = 0;
    game.jump(1800);
    pass(600);
    while (!game.away!.finished) game.frame();
    expect(game.world.tick).toBe(1820);
    game.away = null;
    play(game, 10);
    expect(game.world.tick).toBe(1820);
  });
});
