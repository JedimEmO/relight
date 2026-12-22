/**
 * Plays the opening through the real UI, following the goals, then leaves and comes back.
 * Usage: tsx tools/playtest.ts <out-dir>   (dev server on :5199; SHOT_CDP as in shots.ts)
 */
import { chromium } from 'playwright-core';

const out = process.argv[2]!;
const url = process.env.SHOT_URL ?? 'http://localhost:5199/';
const browser = process.env.SHOT_CDP
  ? await chromium.connectOverCDP(process.env.SHOT_CDP)
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
context.setDefaultTimeout(8000);
const page = await context.newPage();
await page.addInitScript('globalThis.__name = (f) => f');
const problems: string[] = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => problems.push(e.message));
const say = (text: string) => console.log(text);
const shot = (name: string) => page.screenshot({ path: `${out}/play-${name}.png` });
const goal = async () => ((await page.locator('.goal b').count()) ? page.locator('.goal b').innerText() : 'no goal');
const state = () => page.evaluate(() => {
  const w = window.relight.game.world;
  const mine = w.ships.filter((s) => s.owner === 'player');
  return {
    min: w.tick / 60, credits: Math.round(w.credits), trips: w.stats.trips, ships: mine.length, pilots: mine.filter((s) => s.pilot).length, idle: mine.some((s) => !s.pilot && s.phase === 'idle'),
    charted: Object.values(w.sectors).filter((s) => s.discovered).length, tech: w.tech.length, stations: w.stations.filter((s) => s.owner === 'player').length, insight: Math.floor(w.insight),
  };
});

try {
  // Fast, so minutes of flying take seconds; every action is still a click.
  await page.goto(`${url}?speed=24&origin=captain`);
  await page.waitForSelector('body.ready');

  // Hovering a system on the map says what it is, and clicking opens it.
  const at = await page.evaluate(() => {
    const { stage, game } = window.relight;
    const c = game.world.galaxy.sectors.lantern!.at;
    return stage.project(c.x + 40, c.y + 45)!;
  });
  await page.waitForTimeout(2500);
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(300);
  say(`hover card: ${(await page.locator('.hover-card').innerText()).replace(/\n/g, ' | ')}`);
  await shot('hover');
  await page.mouse.click(at.x, at.y);
  say(`clicked it: ${await page.locator('.inspector h2').first().innerText()}, goal: ${await goal()}`);
  await page.keyboard.press('Escape');

  let last = '';
  const started = Date.now();
  while (Date.now() - started < 50000) {
    const now = await state();
    const g = await goal();
    if (g !== last) {
      say(`${now.min.toFixed(1).padStart(5)} min  ${g}  (${now.credits} cr, ${now.trips} trips, ${now.ships} ships, ${now.pilots} pilots, ${now.charted} charted, ${now.insight} insight, ${now.stations} stations)`);
      last = g;
    }
    if (/dead gate/.test(g)) break;
    if (await page.locator('.letter').count()) {
      await page.click('.letter');
      await page.waitForTimeout(150);
      say(`       story: ${await page.locator('.story h1').innerText()}`);
      await page.locator('.answers .act:not([disabled])').last().click();
      continue;
    }
    if (/first star/.test(g)) {
      await page.click('button.goal').catch(() => {});
      await page.waitForTimeout(700);
      await shot('research');
      await page.click('.research .chip:has-text("Within reach")');
      await page.click('.research .hits button >> nth=0');
      say(`       star: ${await page.locator('.star-card h1').innerText()}`);
      await page.locator('.star-card .act').first().click();
      await page.waitForTimeout(500);
      await shot('star');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      continue;
    }
    // Do what the game asks, using the control it lights up.
    if (await page.locator('button.goal').count()) await page.click('button.goal').catch(() => {});
    await page.waitForTimeout(120);
    const lit = page.locator('.inspector .beckon:not([disabled]), .inspector .beckon .act:not([disabled]), .side-panel .beckon-box .act:not([disabled]), .side-panel .beckon .act:not([disabled]), .inspector .beckon-box .act:not([disabled])').first();
    const send = page.locator('.act:has-text("Send ")').first();
    if (await send.count()) await send.click({ timeout: 1000 }).catch(() => {});
    else if (await lit.count()) await lit.click({ timeout: 1000 }).catch(() => {});
    else if (now.idle) {
      await page.locator('.rail button').first().click().catch(() => {});
      if (!(await page.locator('.side-panel.company').count())) await page.locator('.rail button').first().click().catch(() => {});
      await page.locator('.side-panel .row:has-text("Waiting for you")').first().click({ timeout: 500 }).catch(() => {});
      await page.locator('.deal').first().click({ timeout: 500 }).catch(() => {});
    }
    await page.waitForTimeout(200);
  }
  await shot('opening');

  // Close the tab, and pretend three hours pass.
  const before = await page.evaluate(() => {
    const { game } = window.relight;
    game.save();
    const raw = JSON.parse(localStorage.getItem('relight.stars')!);
    game.save = () => {};
    raw.savedAt -= 3 * 3600 * 1000;
    localStorage.setItem('relight.stars', JSON.stringify(raw));
    return { tick: raw.world.tick as number, trips: raw.world.stats.trips as number };
  });
  await page.goto(url);
  await page.waitForSelector('.away');
  await page.click('.away .act:has-text("Catch up")');
  await page.waitForTimeout(1500);
  await shot('away-running');
  const start = Date.now();
  await page.waitForSelector('.away.done', { timeout: 30000 });
  say(`caught up in about ${((Date.now() - start) / 1000 + 1.5).toFixed(1)} s`);
  await shot('away-done');
  const after = await page.evaluate(() => ({ tick: window.relight.game.world.tick, trips: window.relight.game.world.stats.trips }));
  say(`ticks ${before.tick} -> ${after.tick} (+${after.tick - before.tick}), trips ${before.trips} -> ${after.trips}`);
  await page.click('.away .act');
  await page.waitForSelector('.purse');
  await page.waitForTimeout(800);
  say(`back: ${JSON.stringify(await state())}, goal: ${await goal()}`);
  await shot('back');
} catch (e) {
  problems.push((e as Error).message.slice(0, 500));
  await shot('failed');
}
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'no console errors');
await context.close();
if (!process.env.SHOT_CDP) await browser.close();
process.exit(problems.length ? 1 : 0);
