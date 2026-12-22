/**
 * Drives the running dev server and saves screenshots.
 * Usage: tsx tools/shots.ts <out-dir> [scene...]   (server on :5199, or SHOT_URL)
 * Each scene gets its own tab, one at a time. Set SHOT_CDP to a running Chrome's
 * debugging address to skip launching (and shutting down) a browser each run.
 */
import { readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';

const out = process.argv[2]!;
const only = process.argv.slice(3);
const late = process.env.SHOT_WORLD ? readFileSync(process.env.SHOT_WORLD, 'utf8') : null;
const url = process.env.SHOT_URL ?? 'http://localhost:5199/';

const look = (p: Page, x: number, z: number, d: number) => p.evaluate(([x, z, d]) => {
  const { rig } = window.relight.stage;
  rig.look(x!, z!, d!);
  Object.assign(rig, { x: rig.toX, z: rig.toZ, distance: rig.toDistance });
}, [x, z, d]);

/** Charts the map, grows a company and runs the galaxy for a while. */
const prosper = async (p: Page, minutes: number, opts: { all?: boolean; swarm?: boolean; navy?: number } = {}) => p.evaluate(async ({ minutes, opts }) => {
  const load = (path: string) => import(/* @vite-ignore */ path);
  const [cmd, { step }, { makeShip }] = await Promise.all([load('/src/sim/commands.ts'), load('/src/sim/step.ts'), load('/src/sim/world.ts')]);
  const { game, stage } = window.relight;
  const w = game.world;
  for (const [id, s] of Object.entries(w.sectors)) if (opts.all || !(id === 'hollow' || id.startsWith('dark'))) s.discovered = true;
  w.credits = 90000;
  w.insight = 60;
  for (const id of ['envoys', 'clerks', 'shipyards']) if (!w.tech.includes(id)) w.tech.push(id);
  w.stats.trips = 12;
  for (let i = 0; i < 6; i++) makeShip(w, (['freighter', 'courier', 'hauler', 'tanker', 'freighter', 'bulker'] as const)[i]!, 'player', w.stations.find((s) => s.name === 'Lantern Exchange')!, `Tender ${i + 1}`);
  for (const s of cmd.playerShips(w).slice(1)) { w.credits += 9000; cmd.hirePilot(w, s.id); }
  w.credits = 60000;
  cmd.buildStation(w, 'lantern', 'smelter');
  for (let i = 0; i < (opts.navy ?? 0); i++) makeShip(w, i % 3 === 2 ? 'destroyer' : 'frigate', 'player', w.stations.find((s) => s.sector === 'lantern' && s.slot >= 0)!, `Warden ${i + 1}`);
  if (opts.swarm) w.hive.wakeAt = 60;
  for (let i = 0; i < minutes * 60; i++) step(w, []);
  w.story = null;
  stage.fleet.sync(w);
  game.changed();
}, { minutes, opts });
const at = (p: Page, id: string) => p.evaluate((id) => window.relight.game.world.galaxy.sectors[id]!.at, id);
const goto = async (p: Page, id: string, d: number, dz = -10) => { const c = await at(p, id); await look(p, c.x, c.y + dz, d); };
const planetShot = (planet: string) => async (p: Page) => {
  await prosper(p, 6, { all: true });
  const id = await p.evaluate((planet) => Object.values(window.relight.game.world.galaxy.sectors).find((s) => s.planet === planet)?.id ?? 'lantern', planet);
  await p.evaluate(() => window.relight.game.open(null));
  await goto(p, id, 230);
  await p.waitForTimeout(4200);
};

/** Puts a station of the player's in Tollgate, stocked, and looks at it. */
const show = (p: Page, modules: string[], d = 46, open = true) => p.evaluate(async ({ modules, d, open }) => {
  const load = (path: string) => import(/* @vite-ignore */ path);
  const [{ makeStation, freeSlot }, { orderShips }, { step }] = await Promise.all([load('/src/sim/world.ts'), load('/src/sim/yards.ts'), load('/src/sim/step.ts')]);
  const { game, stage } = window.relight;
  const w = game.world;
  const s = makeStation(w, 'Candlewick', 'player', 'west', freeSlot(w, 'west'), modules);
  s.open = true;
  for (const k of Object.keys(s.cap) as (keyof typeof s.cap)[]) s.stock[k] = s.cap[k] * 0.6;
  if (modules.includes('civilyard')) {
    w.tech.push('tankers', 'bulkers');
    orderShips(w, 'tanker', 1, { fit: 'tuned', yard: s.id });
    orderShips(w, 'bulker', 1, { fit: 'racks', yard: s.id });
    s.queue.push({ id: 99999, kind: 'freighter', for: 'orchid', paid: 0 });
    for (let i = 0; i < 25; i++) step(w, []);
    w.story = null;
  }
  game.open(null);
  if (open) game.select({ kind: 'station', id: s.id });
  stage.rig.look(s.x, s.y, d);
  Object.assign(stage.rig, { x: s.x, z: s.y, distance: d });
  game.changed();
}, { modules, d, open });

const tab = async (p: Page, name: string) => { await p.click(`.sides [role=tab]:has-text("${name}")`); await p.waitForTimeout(400); };
/** A station with a manager, workers and some history. */
const led = async (p: Page, size: number, modules: string[], d = 80) => {
  await prosper(p, 20);
  await show(p, modules, d);
  await p.evaluate(async ({ size }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const [cmd, { step }, { refresh }] = await Promise.all([load('/src/sim/commands.ts'), load('/src/sim/step.ts'), load('/src/sim/economy.ts')]);
    const { game } = window.relight;
    const w = game.world;
    const s = w.stations.find((x) => x.name === 'Candlewick')!;
    for (let i = 0; i < 70; i++) step(w, []);
    w.credits = 90000;
    cmd.hireManager(w, s.id, w.hands[0]!.name);
    const m = s.manager!;
    Object.assign(m, { level: 3, xp: 170, perks: [m.offers[0]![0], m.offers[1]![1]] });
    s.size = size;
    s.modules.forEach((x, i) => { if (i % 3 !== 2) x.mark = 1 + (i % 2); });
    refresh(w, s);
    for (const k of cmd.playerShips(w).slice(1, 4)) cmd.postShip(w, k.id, s.id);
    for (let i = 0; i < 90; i++) step(w, []);
    w.story = null;
    game.changed();
  }, { size });
  await p.waitForTimeout(2500);
};

const scenes: Record<string, (p: Page) => Promise<void>> = {
  async managed(p) { await led(p, 1, ['smelter', 'mine', 'platers', 'habitat', 'machine']); await tab(p, 'Crew'); },
  async workers(p) { await scenes.managed!(p); await p.evaluate(() => { document.querySelector('.inspector')!.scrollTop = 520; }); await p.waitForTimeout(300); },
  async hire(p) { await prosper(p, 20); await show(p, ['smelter', 'mine', 'habitat'], 70); await p.evaluate(async () => { const path = '/src/sim/step.ts'; const { step } = await import(/* @vite-ignore */ path); const { game } = window.relight; for (let i = 0; i < 70; i++) step(game.world, []); game.world.story = null; game.world.credits = 20000; game.changed(); }); await tab(p, 'Manager'); },
  async improve(p) { await led(p, 1, ['smelter', 'mine', 'platers', 'habitat', 'machine']); await p.click('.module >> nth=1'); await p.waitForTimeout(300); await p.evaluate(() => { document.querySelector('.inspector')!.scrollTop = 360; }); await p.waitForTimeout(300); },
  async grow(p) { await led(p, 1, ['smelter', 'mine', 'platers', 'habitat', 'machine']); await tab(p, 'Build'); },
  async hub(p) { await led(p, 2, ['smelter', 'mine', 'platers', 'habitat', 'machine', 'lens'], 58); await p.evaluate(() => window.relight.game.select(null)); await p.waitForTimeout(1200); },
  async citadel(p) { await led(p, 3, ['smelter', 'mine', 'platers', 'habitat', 'machine', 'lens', 'habitat', 'observatory'], 70); await p.evaluate(() => window.relight.game.select(null)); await p.waitForTimeout(1200); },
  async posted(p) { await led(p, 1, ['smelter', 'mine', 'platers']); await p.evaluate(() => { const { game } = window.relight; game.select({ kind: 'ship', id: game.world.ships.find((s) => s.post !== undefined)!.id }); }); await p.waitForTimeout(400); },
  async yard(p) { await prosper(p, 20); await show(p, ['civilyard', 'platers', 'habitat'], 70); await p.waitForTimeout(3000); },
  async yardlow(p) { await scenes.yard!(p); await tab(p, 'Ships'); await p.evaluate(() => { document.querySelector('.inspector')!.scrollTop = 520; }); await p.waitForTimeout(500); },
  async picker(p) { await scenes.yard!(p); await tab(p, 'Build'); await p.evaluate(() => { const el = document.querySelector('.inspector')!; [...el.querySelectorAll<HTMLElement>('[role=tab]')].find((b) => b.textContent!.startsWith('Assemble'))!.click(); el.scrollTop = 99999; }); await p.waitForTimeout(500); },
  async works1(p) { await prosper(p, 5); await show(p, ['skimmer', 'lode', 'polymer', 'lens'], 48, false); await p.waitForTimeout(3000); },
  async works2(p) { await prosper(p, 5); await show(p, ['machine', 'engine', 'emitter', 'clinic'], 48, false); await p.waitForTimeout(3000); },
  async works3(p) { await prosper(p, 5); await show(p, ['atelier', 'civilyard', 'platers', 'habitat'], 48, false); await p.waitForTimeout(3000); },
  async orders(p) { await prosper(p, 12); await p.evaluate(async () => { const { game } = window.relight; const path = '/src/sim/yards.ts'; const { orderShips } = await import(/* @vite-ignore */ path); game.world.credits = 90000; orderShips(game.world, 'freighter', 2, { task: { order: 'supply' } }); orderShips(game.world, 'hauler'); game.panel = 'company'; game.changed(); }); await p.waitForTimeout(1500); await p.evaluate(() => { document.querySelector('.side-panel .scroll')!.scrollTop = 250; }); await p.waitForTimeout(400); },
  async tinker(p) { await prosper(p, 25); await p.evaluate(() => { const { game, stage } = window.relight; const s = game.world.stations.find((x) => x.name === 'Tinker’s Forge')!; game.open(null); game.select({ kind: 'station', id: s.id }); stage.rig.look(s.x, s.y, 90); }); await p.waitForTimeout(3000); },
  /** One of each hull, in a row. */
  async hulls(p) { await prosper(p, 2); await p.evaluate(() => { const { game, stage } = window.relight; game.open(null); const kinds = ['courier', 'freighter', 'tanker', 'hauler', 'bulker'] as const; const w = game.world; const ours = w.ships.filter((s) => s.owner === 'player'); kinds.forEach((k, i) => Object.assign(ours[i]!, { kind: k, sector: 'lantern', x: -20 + i * 1, y: 150 + i * 5, jump: null, phase: 'repair', timer: 9999, path: [] })); stage.fleet.views.clear(); stage.fleet.sync(w); stage.rig.look(-18, 160, 34); Object.assign(stage.rig, { x: -18, z: 160, distance: 34 }); }); await p.waitForTimeout(1500); },
  async gas(p) { await prosper(p, 5, { all: true }); await p.evaluate(() => window.relight.game.open(null)); await goto(p, 'west', 100); const id = await p.evaluate(() => Object.values(window.relight.game.world.galaxy.sectors).find((s) => s.fields.crystal && s.fields.gas)?.id ?? 'east'); await goto(p, id, 230); await p.waitForTimeout(3500); },
  async crystal(p) { await prosper(p, 5, { all: true }); await p.evaluate(() => window.relight.game.open(null)); const id = await p.evaluate(() => Object.values(window.relight.game.world.galaxy.sectors).find((s) => s.fields.crystal && s.id !== 'hollow')!.id); await goto(p, id, 230); await p.waitForTimeout(3500); },
  async start(p) { await p.waitForTimeout(3500); },
  async ship(p) {
    await p.click('.side-panel .row');
    await p.waitForTimeout(1500);
    await p.hover('.deal');
    await p.waitForTimeout(600);
  },
  async galaxy(p) { await prosper(p, 40); await p.evaluate(() => { const { stage } = window.relight; stage.whole(); }); await p.waitForTimeout(3500); },
  async full(p) { await prosper(p, 60, { all: true, swarm: true }); await p.evaluate(() => window.relight.game.open('powers')); await p.evaluate(() => { const { stage } = window.relight; stage.whole(); }); await p.waitForTimeout(3500); },
  /** An ordinary early game: half the map unknown. */
  async early(p) { await prosper(p, 3); await p.evaluate(() => { const { game, stage } = window.relight; for (const [id, x] of Object.entries(game.world.sectors)) x.discovered = ['lantern', 'west', 'north'].includes(id); game.changed(); stage.whole(); stage.rig.look(0, -150, 1500); }); await p.waitForTimeout(3500); await p.mouse.move(1210, 320); await p.waitForTimeout(400); },
  async mid(p) { await prosper(p, 30); await look(p, 0, -200, 1300); await p.waitForTimeout(3500); },
  async capital(p) {
    await prosper(p, 30);
    await p.evaluate(() => { const { game } = window.relight; game.select({ kind: 'sector', id: 'nw-capital' }); });
    await goto(p, 'nw-capital', 260);
    await p.waitForTimeout(3500);
  },
  async station(p) {
    await prosper(p, 30);
    await p.evaluate(() => {
      const s = window.relight.game.world.stations.find((x) => x.sector === 'ne-capital' && x.slot >= 0)!;
      window.relight.game.select({ kind: 'station', id: s.id });
      window.relight.stage.rig.look(s.x, s.y, 90);
    });
    await p.waitForTimeout(4000);
  },
  async economy(p) { await prosper(p, 40); await p.evaluate(() => { const { game } = window.relight; game.panel = 'economy'; game.ware = 'food'; game.changed(); }); await look(p, 0, -100, 1500); await p.waitForTimeout(3000); },
  /** The books, after four hours of trade. */
  async books(p) { await prosper(p, 240, { swarm: true }); await p.evaluate(() => window.relight.game.read({ kind: 'ware', id: 'fuel' })); await look(p, 0, -100, 1500); await p.waitForTimeout(1500); await p.mouse.move(800, 420); await p.waitForTimeout(500); },
  async booksystem(p) { await prosper(p, 240); await p.evaluate(() => { const { game } = window.relight; game.span = 'whole'; game.read({ kind: 'system', id: 'nw-capital' }); game.select({ kind: 'sector', id: 'nw-capital' }); }); await goto(p, 'nw-capital', 400); await p.waitForTimeout(500); await p.click('.side-panel [role=tab]:nth-child(2)'); await p.waitForTimeout(1500); },
  async bookmoney(p) { await prosper(p, 240); await p.evaluate(() => { const { game } = window.relight; game.span = 'shift'; game.read({ kind: 'company' }); }); await p.waitForTimeout(1500); },
  async booktable(p) { await scenes.books!(p); await p.evaluate(() => { const el = document.querySelector('.ledger .scroll')!; el.scrollTop = 720; }); await p.waitForTimeout(400); },
  async bookships(p) { await scenes.bookmoney!(p); await p.evaluate(() => { const el = document.querySelector('.ledger .scroll')!; el.scrollTop = 9999; }); await p.waitForTimeout(400); },
  /** A small laptop, with a good somebody is starved of. */
  async bookshort(p) { await p.setViewportSize({ width: 1280, height: 720 }); await prosper(p, 100, { swarm: true }); await p.evaluate(() => { const { game } = window.relight; const b = game.world.books; const sum = (k: keyof typeof b.goods) => b.goods[k].hour.reduce((n, r) => n + r[5]!, 0); game.read({ kind: 'ware', id: (Object.keys(b.goods) as (keyof typeof b.goods)[]).sort((a, c) => sum(c) - sum(a))[0]! }); }); await p.waitForTimeout(600); await p.evaluate(() => { document.querySelector('.ledger .scroll')!.scrollTop = 150; }); await p.waitForTimeout(900); },
  async phonebook(p) { await prosper(p, 90); await p.evaluate(() => window.relight.game.read({ kind: 'ware', id: 'food' })); await p.waitForTimeout(1500); },
  async powers(p) { await prosper(p, 40); await p.evaluate(() => { const { game } = window.relight; game.panel = 'powers'; game.changed(); }); await look(p, 0, -100, 1900); await p.waitForTimeout(3000); },
async research(p) { await prosper(p, 20); await p.evaluate(() => window.relight.game.open('research')); await p.waitForTimeout(1800); },
  async phoneresearch(p) { await scenes.research!(p); },
  async phonenavy(p) { await scenes.navy!(p); },
  /** The rest of these look at a real late game: SHOT_WORLD names a world saved by tools/balance.ts. */
  async lateresearch(p) { await p.evaluate(() => window.relight.game.open('research')); await p.waitForTimeout(1800); },
  async latestar(p) { await p.evaluate(() => { const { game } = window.relight; game.showStar(game.world.tech.filter((t) => !t.includes(':')).at(-1)!); }); await p.waitForTimeout(1800); },
  async latewar(p) { await p.evaluate(() => { const { game } = window.relight; game.open('navy'); }); await p.waitForTimeout(1500); },
  async latetarget(p) { await scenes.latewar!(p); await p.evaluate(() => { const { game } = window.relight; const w = game.world; game.target = Object.keys(w.sectors).find((id) => !['player', null].includes(w.sectors[id]!.owner))!; game.changed(); }); await p.waitForTimeout(800); },
  async lateships(p) { await p.evaluate(() => { const { game } = window.relight; game.panel = 'company'; game.selection = null; game.roll = 'ships'; game.changed(); }); await p.waitForTimeout(1500); },
  async latestations(p) { await p.evaluate(() => { const { game } = window.relight; game.panel = 'company'; game.selection = null; game.roll = 'stations'; game.changed(); }); await p.waitForTimeout(1500); },
  async latecompany(p) { await p.evaluate(() => { const { game } = window.relight; game.panel = 'company'; game.selection = null; game.changed(); }); await p.waitForTimeout(1500); },
  async latecrew(p) { await p.evaluate(() => { const { game, stage } = window.relight; const s = game.world.stations.find((x) => x.owner === 'player' && x.manager && x.modules.length > 3)!; game.panel = null; game.select({ kind: 'station', id: s.id }); stage.rig.look(s.x, s.y, 80); }); await p.waitForTimeout(1500); await tab(p, 'Crew'); },
  async latemap(p) { await p.evaluate(() => { const { game, stage } = window.relight; game.open(null); game.panel = null; game.changed(); stage.whole(); }); await p.waitForTimeout(3000); },
  async navy(p) { await prosper(p, 20, { navy: 6, all: true, swarm: true }); await p.evaluate(() => { const { game } = window.relight; game.panel = 'navy'; game.changed(); }); await look(p, 0, -114, 260); await p.waitForTimeout(2500); },
  async endings(p) { await prosper(p, 5, { all: true }); await p.evaluate(() => { const { game } = window.relight; game.world.lit.push('lantern|hollow'); game.panel = 'endings'; game.changed(); }); await goto(p, 'hollow', 420); await p.waitForTimeout(2500); },
  async swarm(p) {
    await prosper(p, 45, { all: true, swarm: true });
    await goto(p, 'dark-n2', 260);
    await p.waitForTimeout(3500);
  },
  async battle(p) {
    await prosper(p, 5);
    await p.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { step } = await load('/src/sim/step.ts');
      const { game, stage } = window.relight;
      const w = game.world;
      const hot = () => Object.entries(w.sectors).find(([id, s]) => w.tick - s.lastFight < 2 && w.ships.filter((x) => x.sector === id && (x.kind === 'frigate' || x.kind === 'destroyer')).length > 6);
      for (let i = 0; i < 12000 && !hot(); i++) step(w, []);
      for (let i = 0; i < 4; i++) step(w, []);
      stage.fleet.sync(w);
      const id = hot()?.[0] ?? 'nw-border';
      const c = w.galaxy.sectors[id]!.at;
      const f = w.ships.find((x) => x.sector === id && x.target !== null && x.phase === 'fleet') ?? { x: c.x, y: c.y };
      stage.rig.look(f.x, f.y, 170);
      game.panel = null;
    });
    await p.waitForTimeout(4500);
  },
  async history(p) { await prosper(p, 240, { swarm: true }); await p.evaluate(() => window.relight.game.open('powers')); await look(p, 0, -100, 1500); await p.waitForTimeout(3000); const box = (await p.locator('.chronicle svg').boundingBox())!; await p.mouse.move(box.x + box.width * 0.4, box.y + 40); await p.waitForTimeout(300); },
  /** Six cuts of the camera's own choosing. */
  async watch(p) { await prosper(p, 40, { all: true, swarm: true }); await p.click('[title^="Lean back"]'); for (let i = 1; i <= 6; i++) { await p.waitForTimeout(3800); await p.screenshot({ path: `${out}/watch-${i}.png` }); await p.evaluate(() => { (window.relight.director as unknown as { age: number }).age = 99; }); } },
  /** The night side of a world the player settled. */
  async colony(p) {
    await prosper(p, 5, { all: true });
    await p.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { makeStation, freeSlot } = await load('/src/sim/world.ts');
      const { game, stage } = window.relight;
      const w = game.world;
      for (const [id, people] of [['north', 74], ['hollow', 14]] as const) {
        Object.assign(w.sectors[id]!, { owner: 'player' });
        w.colonies[id] = { people, fed: 1, joy: 0, health: 0, focus: id === 'north' ? 'archive' : null, governor: null };
        makeStation(w, id === 'north' ? 'Tallow House' : 'Sconce', 'player', id, freeSlot(w, id)!, ['habitat', 'habitat', 'habitat']);
      }
      w.court = [{ name: 'Ysolde Kane', gift: 'learned', flaw: 'vain' }, { name: 'Lucan Frey', gift: 'veteran', flaw: 'gruff' }, { name: 'Thandi Wren', gift: 'beloved', flaw: 'idle' }];
      game.panel = null;
      game.select({ kind: 'sector', id: 'north' });
      const { at } = w.galaxy.sectors.north!;
      stage.rig.look(at.x, at.y - 12, 210);
    });
    await p.waitForTimeout(6500);
  },
  async begin(p) { await p.waitForTimeout(3500); await p.hover('.origins button:nth-child(4)'); await p.waitForTimeout(500); },
  async phonebegin(p) { await p.waitForTimeout(2500); },
  /** A city with its great work closed all the way round. */
  async wonder(p) {
    await scenes.colony!(p);
    await p.evaluate(() => {
      const { game, stage } = window.relight;
      const w = game.world;
      w.works = { archive: 'north' };
      game.select(null);
      const { at } = w.galaxy.sectors.north!;
      stage.rig.look(at.x, at.y - 26, 235);
    });
    await p.waitForTimeout(3500);
  },
  async wings(p) {
    await prosper(p, 20, { navy: 6, all: true });
    await p.evaluate(async () => {
      const cmd = await import(/* @vite-ignore */ '/src/sim/commands.ts' as string);
      const { game } = window.relight;
      const w = game.world;
      cmd.splitWing(w, w.navy.wings[0]!.id);
      const prey = Object.keys(w.sectors).find((id) => id.endsWith('border'))!;
      cmd.stationNavy(w, prey, w.navy.wings[1]!.id);
      cmd.orderWing(w, w.navy.wings[1]!.id, 'raid');
      cmd.orderWing(w, w.navy.wings[0]!.id, 'escort');
      game.panel = 'navy';
      game.select({ kind: 'sector', id: prey });
      const { at } = w.galaxy.sectors[prey]!;
      window.relight.stage.rig.look(at.x, at.y, 330);
    });
    await p.waitForTimeout(3500);
  },
  async haven(p) {
    await prosper(p, 5, { all: true });
    await p.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { step } = await load('/src/sim/step.ts');
      const { game, stage } = window.relight;
      const w = game.world;
      w.pirates.returnAt = 0;
      w.pirates.loot = 14000;
      for (let i = 0; i < 400; i++) step(w, []);
      const den = w.stations.find((s) => s.owner === 'pirate')!;
      game.panel = null;
      game.select({ kind: 'station', id: den.id });
      stage.rig.look(den.x, den.y, 95);
    });
    await p.waitForTimeout(3500);
  },
  async court(p) {
    await prosper(p, 25, { all: true });
    await p.evaluate(async () => {
      const cmd = await import(/* @vite-ignore */ '/src/sim/commands.ts' as string);
      const { game } = window.relight;
      const w = game.world;
      w.powers.compact.standing = 40;
      w.powers.compact.favours = 2;
      cmd.sign(w, 'compact', 'supply');
      game.open('powers');
      game.panel = 'powers';
      game.changed();
    });
    await p.waitForTimeout(2500);
    await p.evaluate(() => document.querySelector('.power')!.scrollIntoView());
    await p.waitForTimeout(600);
  },
  /** An uncharted dark system, with a fleet that could go there. */
  async dark(p) {
    await prosper(p, 20, { navy: 6, all: true });
    await p.evaluate(() => {
      const { game, stage } = window.relight;
      const w = game.world;
      w.lit.push('lantern|hollow', 'far-north|dark-n1');
      w.sectors['dark-n1']!.discovered = false;
      game.panel = null;
      game.select({ kind: 'sector', id: 'dark-n1' });
      const { at } = w.galaxy.sectors['dark-n1']!;
      stage.rig.look(at.x, at.y, 330);
    });
    await p.waitForTimeout(3000);
  },
  /** The city card, where a great work is raised. */
  async raise(p) {
    await scenes.colony!(p);
    await p.evaluate(() => {
      const { game } = window.relight;
      game.world.colonies.north!.focus = 'market';
      game.world.credits = 400000;
      game.panel = null;
      game.select({ kind: 'sector', id: 'north' });
      document.querySelectorAll('h3').forEach((h) => h.textContent === 'Great work' && h.scrollIntoView({ block: 'center' }));
    });
    await p.waitForTimeout(800);
    await p.evaluate(() => document.querySelectorAll('h3').forEach((h) => h.textContent === 'Great work' && h.scrollIntoView({ block: 'center' })));
    await p.waitForTimeout(500);
  },
  async phonewings(p) { await scenes.wings!(p); await p.evaluate(() => window.relight.game.select(null)); await p.waitForTimeout(600); },
  async phonecolony(p) { await scenes.raise!(p); },
  async gate(p) {
    await p.evaluate(() => { const { game } = window.relight; const g = game.world.galaxy; game.world.stats.trips = 9; const l = g.links.find((k) => k.id === 'lantern|hollow')!; game.select({ kind: 'gate', link: l.id, at: 'lantern' }); });
    await p.evaluate(async () => { const load = (path: string) => import(/* @vite-ignore */ path); const { gateAt } = await load('/src/sim/nav.ts'); const { game, stage } = window.relight; const a = gateAt(game.world.galaxy, 'lantern', 'hollow'); stage.rig.look(a.x, a.y - 6, 170); });
    await p.waitForTimeout(2500);
  },
  async ignite(p) {
    await prosper(p, 5);
    await p.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const cmd = await load('/src/sim/commands.ts');
      const w = window.relight.game.world;
      w.credits = 50000;
      cmd.wakeGate(w, 'lantern|hollow');
      const s = w.stations.find((x) => x.project?.kind === 'gate')!;
      s.project!.got = { ...s.project!.need };
    });
    await p.waitForTimeout(4300);
  },
  async crown(p) {
    await prosper(p, 60, { all: true });
    await p.evaluate(() => { const { game } = window.relight; game.world.lit.push('lantern|hollow'); game.world.crown = 3; game.world.sectors.hollow!.owner = 'player'; game.panel = null; game.won = 'crown'; game.changed(); });
    await goto(p, 'hollow', 330, -30);
    await p.waitForTimeout(6500);
  },
  async story(p) { await prosper(p, 10); await p.evaluate(() => { const { game } = window.relight; game.world.story = { id: 'singer', sector: null }; game.storyOpen = true; game.changed(); }); await p.waitForTimeout(1500); },
  async phone(p) { await prosper(p, 10); await p.evaluate(() => window.relight.game.open(null)); await p.waitForTimeout(2000); },
  async phoneship(p) { await p.waitForTimeout(800); await p.click('.goal'); await p.waitForTimeout(2000); },
  ...Object.fromEntries(['dune', 'jungle', 'toxic', 'crystal', 'bluegiant', 'hollow', 'giant', 'ocean'].map((n) => [n, planetShot(n)])),
};

const cdp = process.env.SHOT_CDP;
const browser = cdp ? await chromium.connectOverCDP(cdp) : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const names = only.length ? only : Object.keys(scenes);
const queue = [...names];
if (names.some((n) => !scenes[n])) throw new Error(`Scenes: ${Object.keys(scenes).join(' ')}`);
async function worker(): Promise<void> {
  for (let name = queue.shift(); name; name = queue.shift()) {
    const context = await browser.newContext({ viewport: name.startsWith('phone') ? { width: 400, height: 820 } : { width: Number(process.env.SHOT_WIDTH ?? 1600), height: Number(process.env.SHOT_HEIGHT ?? 900) } });
    const page = await context.newPage();
    // tsx wraps functions in a helper the page does not have.
    await page.addInitScript('globalThis.__name = (f) => f');
    if (name.startsWith('late') && late) await page.addInitScript(([text]) => localStorage.setItem('relight.stars', JSON.stringify({ savedAt: Date.now(), world: JSON.parse(text!) })), [late]);
    const started = Date.now();
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${name}] ${m.text().slice(0, 600)}`));
    page.on('pageerror', (e) => console.log(`[${name}] ${e.message}`));
    try {
      await page.goto(name.endsWith('begin') ? url : `${url}?origin=captain`);
      await page.waitForSelector('body.ready', { timeout: 20000 });
      const ready = Date.now() - started;
      await page.waitForTimeout(300);
      await scenes[name]!(page);
      await page.screenshot({ path: `${out}/${name}.png` });
      const fps = await page.evaluate(() => new Promise<number>((done) => {
        let n = 0; const t = performance.now();
        const f = () => { n++; performance.now() - t < 1000 ? requestAnimationFrame(f) : done(n); };
        requestAnimationFrame(f);
      }));
      const gpu = await page.evaluate(() => {
        const gl = window.relight.stage.renderer.getContext();
        return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) as string;
      });
      console.log(`${name}: ready in ${ready} ms, ${fps} fps, total ${Date.now() - started} ms, ${gpu.slice(0, 60)}`);
    } catch (e) { console.log(`[${name}] ${(e as Error).message.slice(0, 400)}`); }
    await context.close();
  }
}
await worker();
// Chrome can hang on shutdown with a GPU context; Playwright kills it when we exit.
if (!cdp) await Promise.race([browser.close(), new Promise((done) => setTimeout(done, 2000))]);
process.exit(0);
