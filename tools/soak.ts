/**
 * Leaves the game running fast while clicking around, and reports errors, leftovers and memory.
 * Usage: tsx tools/soak.ts [seconds]   (dev server on :5199; SHOT_CDP as in shots.ts)
 */
import { chromium } from 'playwright-core';

const seconds = Number(process.argv[2] ?? 45);
const browser = process.env.SHOT_CDP
  ? await chromium.connectOverCDP(process.env.SHOT_CDP)
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const page = await context.newPage();
await page.addInitScript('globalThis.__name = (f) => f');
const problems: string[] = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => problems.push(e.stack?.slice(0, 500) ?? e.message));
const cdp = await context.newCDPSession(page);

try {
  await page.goto(`${process.env.SHOT_URL ?? 'http://localhost:5199/'}?speed=120&origin=captain`);
  await page.waitForSelector('.ready');
  await page.evaluate(() => {
    const w = window.relight.game.world;
    for (const s of Object.values(w.sectors)) s.discovered = true;
    w.credits = 400000;
    w.insight = 300;
    w.stats.trips = 12;
    w.lit.push('lantern|hollow');
  });
  const end = Date.now() + seconds * 1000;
  for (let round = 0; Date.now() < end; round++) {
    for (const key of ['1', '2', '3', '4', '5', '6', 'Escape', 'm']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(120);
      // Presses whatever can be bought, answered or followed.
      await page.evaluate((n) => {
        const buttons = [...document.querySelectorAll<HTMLButtonElement>('.side-panel .act:not(:disabled), .side-panel .row, .inspector .act:not(:disabled), .story .act, .letter, .victory .act, .ask, .sector-pin')].filter((b) => b.offsetParent);
        buttons[(n * 7) % Math.max(1, buttons.length)]?.click();
      }, round * 8 + key.charCodeAt(0));
      await page.waitForTimeout(120);
    }
    await page.keyboard.press('c');
    await page.waitForTimeout(1200);
    await page.keyboard.press('x');
    if (round % 3 === 0) {
      await cdp.send('HeapProfiler.collectGarbage');
      const s = await page.evaluate(() => {
        const { game, stage, director } = window.relight;
        const w = game.world;
        return {
          hour: (w.tick / 3600).toFixed(1), nodes: document.querySelectorAll('*').length, heap: Math.round((performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1e6),
          gpu: `${stage.renderer.info.memory.geometries}/${stage.renderer.info.memory.textures}`, ships: w.ships.length, stations: w.stations.length, save: Math.round(JSON.stringify(w).length / 1000), watching: director.active,
        };
      });
      console.log(JSON.stringify(s));
    }
  }
} finally {
  console.log(problems.length ? `${problems.length} problems:\n${[...new Set(problems)].slice(0, 8).join('\n')}` : 'no console errors');
  await context.close();
  await browser.close();
}
