import { render } from 'preact';
import { Sound } from './audio/sound';
import { Game } from './game';
import { Director } from './render/director';
import { FAR, NEAR, Stage } from './render/stage';
import { loaded } from './render/textures';
import { scoutable, shipById } from './sim/commands';
import { SECTOR_RADIUS } from './sim/data';
import { defOf, gateAt, sectorIds } from './sim/nav';
import { doing } from './ui/bits';
import { unlocked } from './ui/goal';
import { Hud } from './ui/hud';
import { leaveHall } from './ui/finery';
import { HoverCard } from './ui/hover';
import { Labels } from './ui/labels';
import './ui/style.css';

const canvas = document.querySelector<HTMLCanvasElement>('#space')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

const game = new Game();
const stage = new Stage(canvas, game.world);
const sound = new Sound();
const labels = new Labels(game, stage, sound, document.querySelector('#pins')!);
const card = new HoverCard(game, document.querySelector('#pins')!);

const director = new Director(stage, (w, id) => { const s = shipById(w, id); return s ? doing(w, s) : ''; }, document.querySelector('#pins')!);

/** Any touch, key or scroll ends the show, and does nothing else. */
function watch(on: boolean): void {
  if (on === director.active || (on && (game.away || !game.world.origin))) return;
  if (on) {
    game.select(null);
    director.start();
  } else {
    director.stop();
    game.watching = null;
    game.changed();
  }
  document.body.classList.toggle('watching', on);
}
for (const type of ['pointerdown', 'keydown', 'wheel'] as const) {
  window.addEventListener(type, (e) => {
    if (!director.active) return;
    e.stopImmediatePropagation();
    if (type !== 'wheel') e.preventDefault();
    // Letting go of this press is not a click on the map.
    moved = Infinity;
    watch(false);
  }, { capture: true, passive: false });
}

game.tick((signals, quiet) => {
  stage.react(game.world, signals, quiet || game.covered || game.hall !== null);
  if (quiet) return;
  sound.play(signals);
  // Hidden labels never finish their animation, so they would pile up.
  if (director.active || game.covered || game.hall !== null) return;
  for (const s of signals) if (s.type === 'income') labels.float(s.x, s.y, s.amount);
});

/** Puts on, and plays, what the wardrobe says. */
function dress(): void {
  const look = game.look();
  stage.dress(look);
  sound.tune(look.music, game.wardrobe.shuffle && !game.wardrobe.trying ? game.wardrobe.tunes(game.world) : null);
  document.body.classList.toggle('in-hall', game.hall !== null);
}
game.watch(dress);
dress();

/* ---------- steering ---------- */

const touches = new Map<number, { x: number; y: number }>();
let moved = 0;
let grip: { x: number; z: number } | null = null;
let pinch = 0;

canvas.addEventListener('pointerdown', (e) => {
  sound.wake();
  canvas.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = 0;
  grip = stage.ground(e.clientX, e.clientY);
  if (touches.size === 2) pinch = spread();
});
canvas.addEventListener('pointermove', (e) => {
  const was = touches.get(e.pointerId);
  if (!was) {
    if (e.pointerType === 'mouse') {
      game.hover = pickAt(e.clientX, e.clientY);
      canvas.style.cursor = game.hover ? 'pointer' : 'grab';
      card.move(e.clientX, e.clientY);
    }
    return;
  }
  game.hover = null;
  stage.steeredAt = performance.now();
  moved += Math.hypot(e.clientX - was.x, e.clientY - was.y);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    const now = spread();
    stage.rig.look(stage.rig.toX, stage.rig.toZ, stage.rig.toDistance * (pinch / now));
    pinch = now;
    return;
  }
  if (moved < 5 || !grip) return;
  // Keep the grabbed spot of map under the finger.
  const at = stage.ground(e.clientX, e.clientY);
  stage.rig.look(stage.rig.x + grip.x - at.x, stage.rig.z + grip.z - at.z);
  stage.rig.x = stage.rig.toX;
  stage.rig.z = stage.rig.toZ;
});
const release = (e: PointerEvent) => {
  touches.delete(e.pointerId);
  // After a pinch the finger still down takes hold of what is under it.
  const [held] = touches.values();
  if (held) grip = stage.ground(held.x, held.y);
  if (e.type === 'pointerup' && moved < 5) {
    game.select(pickAt(e.clientX, e.clientY));
    if (game.selection) sound.click();
  }
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', () => (game.hover = null));
canvas.addEventListener('dblclick', (e) => {
  const s = pickAt(e.clientX, e.clientY);
  if (s) labels.visit(s);
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  stage.steeredAt = performance.now();
  const { rig } = stage;
  const before = stage.ground(e.clientX, e.clientY);
  const next = Math.min(FAR, Math.max(NEAR, rig.toDistance * Math.exp(e.deltaY * 0.0012)));
  // Zoom towards the cursor.
  const pull = 1 - next / rig.toDistance;
  rig.look(rig.toX + (before.x - rig.toX) * pull, rig.toZ + (before.z - rig.toZ) * pull, next);
}, { passive: false });
window.addEventListener('keydown', (e) => {
  // Digits typed into a field are not shortcuts.
  if (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') return;
  if (e.target instanceof HTMLSelectElement) return;
  if (game.hall !== null) {
    if (e.key === 'Escape') leaveHall({ game, stage });
    return;
  }
  if (e.key === 'Escape') {
    if (game.storyOpen) game.storyOpen = false;
    else if (game.covered && (game.star || game.target)) game.star = game.target = null;
    else if (game.roll && !game.selection) game.roll = null;
    else if (!game.selection) {
      if (game.page) game.read(null);
      else game.panel = null;
    }
    game.select(null);
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const { rig } = stage;
  const s = rig.toDistance * 0.12;
  const by: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s], a: [-s, 0], d: [s, 0], w: [0, -s], s: [0, s] };
  const go = by[e.key];
  if (go) rig.look(rig.toX + go[0], rig.toZ + go[1]);
  if (go) stage.steeredAt = performance.now();
  if (e.key === 'c') {
    if (game.covered) game.open(null);
    watch(true);
  }
  if (e.key === ' ' && !(e.target instanceof HTMLButtonElement) && game.world.origin) {
    e.preventDefault();
    game.pause();
  }
  if (e.key === 't' && game.world.origin) {
    game.timeOpen = !game.timeOpen;
    game.changed();
  }
  if (e.key === 'm' || e.key === 'h') {
    if (game.covered) game.open(null);
    if (e.key === 'm') stage.whole();
    else rig.look(0, -114, 440);
  }
  const panel = unlocked(game)[Number(e.key) - 1];
  if (panel) game.open(panel);
});

function spread(): number {
  const [a, b] = [...touches.values()];
  return a && b ? Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) : 1;
}

function pickAt(px: number, py: number): Game['selection'] {
  const w = game.world;
  let best: Game['selection'] = null;
  let near = Infinity;
  const consider = (x: number, z: number, y: number, reach: number, s: Game['selection']) => {
    const p = stage.project(x, z, y);
    if (!p) return;
    const d = Math.hypot(p.x - px, p.y - py);
    if (d < reach && d / reach < near) {
      near = d / reach;
      best = s;
    }
  };
  const close = 13000 / stage.rig.distance;
  for (const v of stage.fleet.views.values()) if (v.shown) consider(v.x, v.z, v.y, v.owner === 'player' ? 20 : 12, { kind: 'ship', id: v.id });
  for (const s of w.stations) {
    if (s.slot >= 0 && w.sectors[s.sector]!.discovered) consider(s.x, s.y, 0, Math.max(14, close), { kind: 'station', id: s.id });
  }
  for (const l of w.galaxy.links) {
    if (!l.dormant) continue;
    for (const [from, to] of [[l.a, l.b], [l.b, l.a]] as const) {
      const g = gateAt(w.galaxy, from, to);
      if (w.sectors[from]!.discovered) consider(g.x, g.y, 0, Math.max(12, close * 1.4), { kind: 'gate', link: l.id, at: from });
    }
  }
  if (best) return best;
  const at = stage.ground(px, py);
  const next = scoutable(w);
  const id = sectorIds(w.galaxy).find((s) => {
    const c = defOf(w, s).at;
    return (w.sectors[s]!.discovered || next.includes(s)) && Math.hypot(at.x - c.x, at.z - c.y) < SECTOR_RADIUS;
  });
  return id ? { kind: 'sector', id } : null;
}

/** 0..1: how much fighting is under the camera. */
function battleNear(): number {
  const w = game.world;
  const { x, z, distance } = stage.rig;
  if (distance > 900) return 0;
  for (const id of sectorIds(w.galaxy)) {
    const c = defOf(w, id).at;
    if (w.sectors[id]!.discovered && w.tick - w.sectors[id]!.lastFight < 6 && Math.hypot(c.x - x, c.y - z) < 200) return Math.min(1, 1.2 - distance / 900);
  }
  return 0;
}

/* ---------- go ---------- */

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  game.frame();
  if (game.hall !== null) {
    stage.drawHall(dt, game.hall, innerWidth > 1000 ? -170 : 0);
    requestAnimationFrame(frame);
    return;
  }
  if (game.world.origin) document.body.classList.add('playing');
  const ring = game.hover ?? labels.hover;
  stage.hover = ring?.kind === 'sector' ? ring.id : null;
  stage.chosen = game.selection?.kind === 'sector' ? game.selection.id : null;
  // Keep the middle of the map in the middle of what the panels leave free.
  const wide = innerWidth > 1000 && !game.away && game.world.origin;
  stage.rig.toAside = wide ? ((game.page || game.roll ? 1190 : game.panel ? 444 : 104) - (game.selection || (game.covered && game.star) ? 348 : 0)) / 2 : game.away && innerWidth > 1000 ? 210 : 0;
  stage.rig.lift = innerWidth > 720 ? 26 : 60;
  if (director.active) {
    stage.rig.toAside = stage.rig.lift = 0;
    if (director.update(game.world, dt)) {
      game.watching = director.caption;
      game.changed();
    }
  }
  document.body.classList.toggle('covered', game.covered);
  // Nobody sees the map under a chart, so nobody has to draw it.
  if (!game.covered) stage.draw(game.world, dt, game.phase);
  sound.tension(battleNear());
  if (!director.active && !game.covered && game.world.origin) labels.update();
  if (!game.covered) card.update();
  requestAnimationFrame(frame);
}

void loaded.then(() => {
  render(<Hud game={game} stage={stage} sound={sound} watch={() => watch(true)} />, ui);
  document.body.classList.add('ready');
  if (game.away) stage.whole();
  // A new game opens on the port, with the dead gate in the dark below it.
  if (!game.world.origin) {
    stage.rig.look(0, innerWidth > 1000 ? -52 : -90, 300);
    Object.assign(stage.rig, { x: stage.rig.toX, z: stage.rig.toZ, distance: 420 });
    stage.rig.speed = 0.5;
  }
  last = performance.now();
  requestAnimationFrame(frame);
});

declare global {
  interface Window { relight: { game: Game; stage: Stage; director: Director } }
}
window.relight = { game, stage, director };
