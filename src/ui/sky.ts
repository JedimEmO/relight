import type { Game } from '../game';
import { FACTIONS } from '../sim/data';
import { HOUSES, HOUSE_IDS, LINES, STARS, STAR_IDS, TEACH_AT, closed, has, mayLight, sideOf, starCost, timesOf, type HouseId, type Star } from '../sim/stars';
import { bare } from '../sim/study';
import type { World } from '../sim/types';
import { strokes } from './lettering';

/** `dark` is out of reach for now, and `shut` for good. */
export type Light = 'lit' | 'open' | 'dark' | 'shut';
export const lightOf = (w: World, id: string): Light => {
  if (STARS[id]!.kind !== 'endless' && has(w, id)) return 'lit';
  const no = closed(w, id);
  if (no && no !== 'taught') return 'shut';
  return mayLight(w, id) ? 'open' : 'dark';
};

const RIM = 1085;
const REACH = 1240;
const NEAR = 2.2;
const LAMP = '#ffdf94';
const [FIELD, SCALE] = [2600, 0.5];
const TAU = Math.PI * 2;

const canvas = (size: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
};
/** A soft round glow in one colour, drawn once and stamped often. */
const glows = new Map<string, HTMLCanvasElement>();
function glow(hue: string): HTMLCanvasElement {
  let c = glows.get(hue);
  if (!c) {
    const [made, g] = canvas(96);
    const fill = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    for (const [at, a] of [[0, 'ff'], [0.12, 'b0'], [0.35, '3c'], [0.65, '10'], [1, '00']] as const) fill.addColorStop(at, hue + a);
    g.fillStyle = fill;
    g.fillRect(0, 0, 96, 96);
    glows.set(hue, (c = made));
  }
  return c;
}

/** Everything behind the stars that never changes: a haze for each constellation, and dust. */
let haze: HTMLCanvasElement | undefined;
function backdrop(): HTMLCanvasElement {
  if (haze) return haze;
  const size = FIELD * SCALE;
  const [c, g] = canvas(size);
  g.translate(size / 2, size / 2);
  g.scale(SCALE, SCALE);
  g.globalCompositeOperation = 'lighter';
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [i, h] of HOUSE_IDS.entries()) {
    const a = (i / 8) * TAU - TAU / 4;
    for (let n = 0; n < 9; n++) {
      const [turn, r, reach] = [a + (random() - 0.5) * 0.62, 260 + random() * 760, 150 + random() * 260];
      const [x, y] = [Math.cos(turn) * r, Math.sin(turn) * r];
      const fill = g.createRadialGradient(x, y, 0, x, y, reach);
      fill.addColorStop(0, `${HOUSES[h].hue}1c`);
      fill.addColorStop(1, `${HOUSES[h].hue}00`);
      g.fillStyle = fill;
      g.fillRect(x - reach, y - reach, reach * 2, reach * 2);
    }
  }
  for (let n = 0; n < 900; n++) {
    g.fillStyle = `rgb(222 214 255 / ${0.08 + random() ** 3 * 0.5})`;
    const r = 0.8 + random() * 1.6;
    g.fillRect((random() - 0.5) * FIELD, (random() - 0.5) * FIELD, r, r);
  }
  return (haze = c);
}

const names = new Map<HouseId, { width: number; path: Path2D }>();
function nameOf(h: HouseId) {
  let n = names.get(h);
  if (!n) {
    const { width, parts } = strokes(HOUSES[h].name);
    const path = new Path2D();
    for (const [x, d] of parts) path.addPath(new Path2D(d), new DOMMatrix([1, 0, 0, 1, x - width / 2, -7]));
    names.set(h, (n = { width, path }));
  }
  return n;
}

/** The research chart: every star there is, how they hang together, and which ones are burning. */
export class Sky {
  x = 0;
  y = 0;
  k = 0.8;
  private to = { x: 0, y: 0, k: 0.8 };
  hover: string | null = null;
  /** Stars to point out. Everything else steps back. */
  picked: Set<string> | null = null;
  /** How far the middle of the free space is from the middle of the window. */
  aside = 0;
  lift = 0;
  private g: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private light = new Map<string, Light>();
  private plan = new Set<string>();
  /** Stars next to one that could be lit. */
  private next = new Set<string>();
  private bursts: { id: string; at: number }[] = [];
  private known = -1;
  private last = 0;

  constructor(private el: HTMLCanvasElement, private game: Game) {
    this.g = el.getContext('2d', { alpha: false })!;
    // Opens on what is burning, or on the star somebody asked about.
    const w = game.world;
    const mine = STAR_IDS.filter((id) => has(w, id)).map((id) => STARS[id]!);
    const n = Math.max(1, mine.length);
    this.to = { x: mine.reduce((s, m) => s + m.x, 0) / n, y: mine.reduce((s, m) => s + m.y, 0) / n, k: mine.length > 60 ? 0.62 : 0.95 };
    if (game.star) this.fly(game.star);
    Object.assign(this, this.to, { k: this.to.k * 0.72 });
  }

  fly(id: string, k = Math.max(this.to.k, 0.95)): void {
    const { x, y } = STARS[id]!;
    this.to = { x, y, k };
  }
  flyHouse(h: HouseId): void {
    const a = (HOUSE_IDS.indexOf(h) / 8) * TAU - TAU / 4;
    this.to = { x: Math.cos(a) * 610, y: Math.sin(a) * 610, k: Math.min(0.86, (this.height / 1000)) };
  }
  whole(): void { this.to = { x: 0, y: 0, k: Math.min(this.height / 2380, (this.width - Math.abs(this.aside) * 2) / 2380) }; }

  /** The middle of the chart on screen. */
  private get mid() { return { x: this.width / 2 + this.aside, y: this.height / 2 + this.lift }; }
  toChart(px: number, py: number) { const m = this.mid; return { x: this.x + (px - m.x) / this.k, y: this.y + (py - m.y) / this.k }; }
  toScreen(id: string) { const [m, s] = [this.mid, STARS[id]!]; return { x: m.x + (s.x - this.x) * this.k, y: m.y + (s.y - this.y) * this.k }; }

  /** Moves the chart along with a finger or the mouse, at once. */
  drag(dx: number, dy: number): void {
    this.x = this.to.x = Math.max(-REACH, Math.min(REACH, this.x - dx / this.k));
    this.y = this.to.y = Math.max(-REACH, Math.min(REACH, this.y - dy / this.k));
    this.to.k = this.k;
  }
  zoom(by: number, px: number, py: number): void {
    const at = this.toChart(px, py);
    const k = Math.min(NEAR, Math.max(Math.min(0.3, this.height / 2500), this.to.k * by));
    const m = this.mid;
    // Whatever is under the pointer stays under it.
    this.to = { x: at.x - (px - m.x) / k, y: at.y - (py - m.y) / k, k };
  }

  at(px: number, py: number): string | null {
    let best: string | null = null;
    let near = Math.max(17, 20 * this.k);
    for (const id of STAR_IDS) {
      const p = this.toScreen(id);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < near) [best, near] = [id, d];
    }
    return best;
  }
  /** The next star over in one direction, for the arrow keys. */
  beside(id: string, dx: number, dy: number): string {
    const from = STARS[id]!;
    let best = id;
    let least = Infinity;
    for (const s of Object.values(STARS)) {
      const [x, y] = [s.x - from.x, s.y - from.y];
      const along = x * dx + y * dy;
      if (along <= 4) continue;
      const cost = along + Math.abs(x * dy - y * dx) * 2.2;
      if (cost < least) [best, least] = [s.id, cost];
    }
    return best;
  }

  /** What is lit and what could be. Worked out again only when something was learned or planned. */
  private look(now: number): void {
    const w = this.game.world;
    this.light.clear();
    for (const id of STAR_IDS) this.light.set(id, lightOf(w, id));
    this.plan = new Set(w.plan.map(bare));
    this.next.clear();
    for (const [a, b] of LINES) {
      if (this.light.get(a) === 'open') this.next.add(b);
      if (this.light.get(b) === 'open') this.next.add(a);
    }
    const n = STAR_IDS.filter((id) => has(w, id)).length + Object.values(w.refined).reduce((a, b) => a + b, 0);
    if (this.known >= 0 && n > this.known) {
      const id = [...w.tech].reverse().map(bare).find((t) => STARS[t]);
      if (id) this.bursts.push({ id, at: now });
    }
    this.known = n;
  }

  draw(now: number): void {
    const { g, el, game } = this;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [width, height] = [el.clientWidth, el.clientHeight];
    if (!width || !height) return;
    if (el.width !== Math.round(width * dpr) || el.height !== Math.round(height * dpr)) {
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
    }
    [this.width, this.height] = [width, height];
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const ease = 1 - Math.exp(-dt * 7);
    this.x += (this.to.x - this.x) * ease;
    this.y += (this.to.y - this.y) * ease;
    this.k += (this.to.k - this.k) * ease;
    this.look(now);

    const w = game.world;
    const { k } = this;
    const mid = this.mid;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#070411';
    g.fillRect(0, 0, width, height);
    g.translate(mid.x, mid.y);
    g.scale(k, k);
    g.translate(-this.x, -this.y);
    g.drawImage(backdrop(), -FIELD / 2, -FIELD / 2, FIELD, FIELD);
    this.rings(k);
    this.lines(now / 1000, k);
    const seen = (s: Star) => Math.abs(s.x - this.x) * k < width && Math.abs(s.y - this.y) * k < height;
    for (const s of Object.values(STARS)) if (seen(s)) this.star(w, s, now / 1000, k);
    this.bursts = this.bursts.filter((b) => now - b.at < 1600);
    for (const b of this.bursts) {
      const t = (now - b.at) / 1600;
      const s = STARS[b.id]!;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - t) ** 2;
      const r = 40 + 260 * (1 - (1 - t) ** 3);
      g.drawImage(glow(HOUSES[s.house].hue), s.x - r, s.y - r, r * 2, r * 2);
      g.strokeStyle = '#fff';
      g.lineWidth = 2 / k;
      g.beginPath();
      g.arc(s.x, s.y, r * 0.8, 0, TAU);
      g.stroke();
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    this.labels(w, k);
  }

  /** The instrument the chart is engraved on. */
  private rings(k: number): void {
    const { g } = this;
    g.lineWidth = 1 / k;
    for (const r of [150, 290, 430, 575, 720, 860]) {
      g.strokeStyle = 'rgb(180 160 240 / 0.07)';
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
    }
    g.strokeStyle = 'rgb(200 180 250 / 0.24)';
    for (const r of [RIM, RIM + 14]) {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
    }
    g.beginPath();
    for (let i = 0; i < 240; i++) {
      const a = (i / 240) * TAU + TAU / 16;
      const out = i % 30 === 0 ? RIM + 46 : i % 5 === 0 ? RIM + 14 : RIM + 7;
      g.moveTo(Math.cos(a) * RIM, Math.sin(a) * RIM);
      g.lineTo(Math.cos(a) * out, Math.sin(a) * out);
    }
    g.stroke();
    g.lineCap = g.lineJoin = 'round';
    for (const [i, h] of HOUSE_IDS.entries()) {
      const a = (i / 8) * TAU - TAU / 4;
      const { path, width } = nameOf(h);
      const size = 2.5;
      // Names beside the rim move out by half their own width, so none of them touches it.
      const r = RIM + 58 + Math.abs(Math.cos(a)) * (width / 2) * size;
      g.save();
      g.translate(Math.cos(a) * r, Math.sin(a) * (RIM + 58));
      g.scale(size, size);
      g.strokeStyle = HOUSES[h].hue;
      g.lineWidth = 1.15;
      g.stroke(path);
      g.restore();
    }
    // The lamp in the middle, which everything is lit from.
    g.globalCompositeOperation = 'lighter';
    g.drawImage(glow(LAMP), -95, -95, 190, 190);
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgb(255 223 148 / 0.45)';
    g.lineWidth = 1.4;
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      g.moveTo(Math.cos(a) * 26, Math.sin(a) * 26);
      g.lineTo(Math.cos(a) * (i % 2 ? 40 : 62), Math.sin(a) * (i % 2 ? 40 : 62));
    }
    g.stroke();
  }

  private lines(t: number, k: number): void {
    const { g, light, plan, picked } = this;
    for (const [a, b] of LINES) {
      const [p, q] = [STARS[a]!, STARS[b]!];
      const [la, lb] = [light.get(a), light.get(b)];
      const lit = la === 'lit' && lb === 'lit';
      const road = !lit && (plan.has(a) || la === 'lit') && (plan.has(b) || lb === 'lit') && (plan.has(a) || plan.has(b));
      g.globalAlpha = picked && !lit ? 0.45 : 1;
      g.setLineDash([]);
      if (lit) {
        const [ha, hb] = [HOUSES[p.house].hue, HOUSES[q.house].hue];
        let stroke: string | CanvasGradient = ha;
        if (ha !== hb) {
          stroke = g.createLinearGradient(p.x, p.y, q.x, q.y);
          stroke.addColorStop(0, ha);
          stroke.addColorStop(1, hb);
        }
        g.strokeStyle = stroke;
        g.globalAlpha = 0.16;
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(q.x, q.y);
        g.stroke();
        g.globalAlpha = 0.8;
        g.lineWidth = Math.max(1.6, 1.3 / k);
        g.stroke();
        continue;
      }
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(q.x, q.y);
      if (road) {
        g.strokeStyle = LAMP;
        g.lineWidth = Math.max(1.8, 1.5 / k);
        g.setLineDash([3, 9]);
        g.lineDashOffset = -t * 14;
      } else {
        const near = la === 'lit' || lb === 'lit';
        g.strokeStyle = near ? 'rgb(214 200 255 / 0.42)' : 'rgb(190 170 245 / 0.15)';
        g.lineWidth = Math.max(1, 0.8 / k);
      }
      g.stroke();
    }
    g.setLineDash([]);
    g.globalAlpha = 1;
  }

  private star(w: World, s: Star, t: number, k: number): void {
    const { g, light, plan, picked, game } = this;
    const look = light.get(s.id)!;
    const { hue } = HOUSES[s.house];
    const chosen = game.star === s.id;
    const near = chosen || this.hover === s.id;
    const back = picked && !picked.has(s.id) ? 0.22 : 1;
    const can = look === 'open' && starCost(w, s.id) <= w.insight;
    // Far out, stars keep enough size to be seen.
    const grow = Math.max(1, 0.62 / k) * (near ? 1.15 : 1);
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.6 + s.x);
    g.save();
    g.translate(s.x, s.y);
    g.scale(grow, grow);
    const burning = look === 'lit' || (s.kind === 'endless' && timesOf(w, s.house) > 0);
    if (burning || can || near) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = back * (burning ? 0.85 + 0.15 * Math.sin(t * 1.3 + s.y) : can ? 0.35 + 0.3 * pulse : 0.3);
      const r = s.kind === 'key' ? 62 : burning ? 38 : 32;
      g.drawImage(glow(hue), -r, -r, r * 2, r * 2);
      g.globalCompositeOperation = 'source-over';
    }
    g.globalAlpha = back * (look === 'shut' ? 0.35 : 1);
    const fill = burning ? hue : '#1b1130';
    const line = look === 'open' ? hue : burning ? '#fff' : look === 'shut' ? '#6c5f8c' : mix(hue);
    const mark = (path: () => void, full = burning) => {
      g.beginPath();
      path();
      g.fillStyle = full ? fill : '#1b1130';
      g.fill();
      g.strokeStyle = line;
      g.lineWidth = look === 'open' ? 2.4 : 1.6;
      g.stroke();
    };
    switch (s.kind) {
      case 'plain': mark(() => g.arc(0, 0, 6.5, 0, TAU)); break;
      case 'new': mark(() => { g.moveTo(0, -11); g.lineTo(11, 0); g.lineTo(0, 11); g.lineTo(-11, 0); g.closePath(); }); break;
      case 'fork': {
        // Two stars that share an orbit. Once one is chosen, the other stays a shell.
        const side = sideOf(w, s.id);
        g.strokeStyle = line;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(-9, 0);
        g.lineTo(9, 0);
        g.stroke();
        for (const i of [0, 1] as const) mark(() => g.arc(i ? 9 : -9, 0, side === null ? 6.5 : side === i ? 7.5 : 4, 0, TAU), burning && side === i);
        break;
      }
      case 'key': mark(() => { for (let i = 0; i < 16; i++) { const [a, r] = [(i / 16) * TAU - TAU / 4, i % 2 ? 8.5 : i % 4 ? 15 : 23]; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); }); break;
      case 'endless':
        mark(() => g.arc(0, 0, 8, 0, TAU));
        for (const [r, turn] of [[15, t * 0.5], [21, -t * 0.34]] as const) {
          g.beginPath();
          g.arc(0, 0, r, turn, turn + TAU * 0.72);
          g.stroke();
        }
        break;
    }
    if (burning && s.kind !== 'fork') {
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(0, 0, s.kind === 'key' ? 5 : 3, 0, TAU);
      g.fill();
    }
    if (s.teacher && !burning) {
      g.strokeStyle = FACTIONS[s.teacher].color;
      g.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(0, 0, 17, (i / 3) * TAU + 0.25, ((i + 1) / 3) * TAU - 0.25);
        g.stroke();
      }
    }
    if (plan.has(s.id)) {
      g.strokeStyle = LAMP;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, 0, s.kind === 'key' ? 29 : 19, 0, TAU);
      g.stroke();
    }
    if (chosen) {
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(0, 0, 27, t * 0.6 + (i / 4) * TAU, t * 0.6 + (i / 4) * TAU + 0.7);
        g.stroke();
      }
    }
    g.restore();
  }

  /** Names, the important ones first, and none on top of another. */
  private labels(w: World, k: number): void {
    const { g, light, plan, picked, game } = this;
    const rank = (s: Star): number => {
      if (game.star === s.id || this.hover === s.id) return 0;
      if (picked) return picked.has(s.id) ? 1 : 9;
      const look = light.get(s.id);
      if (plan.has(s.id)) return 1;
      if (look === 'open') return k > 0.36 ? 2 : 9;
      if (s.kind === 'key') return k > 0.42 ? 3 : 9;
      if (look === 'lit') return k > 0.62 ? 5 : 9;
      // One step beyond what can be learned now is worth reading. The rest waits until somebody leans in.
      if (this.next.has(s.id)) return k > 0.55 ? 4 : 9;
      return s.kind === 'new' ? (k > 1.15 ? 6 : 9) : k > 1.3 ? 7 : 9;
    };
    const list = Object.values(STARS).map((s) => [rank(s), s] as const).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]);
    const taken: [number, number, number, number][] = [];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const [r, s] of list) {
      const p = this.toScreen(s.id);
      if (p.x < -80 || p.x > this.width + 80 || p.y < -20 || p.y > this.height + 20) continue;
      const side = sideOf(w, s.id);
      const text = side !== null ? s.sides![side].name : s.kind === 'endless' && timesOf(w, s.house) ? `${s.name}, ${timesOf(w, s.house)}` : s.name;
      g.font = `${r < 3 ? 600 : 500} ${r === 0 ? 14 : 12.5}px 'Avenir Next', 'Segoe UI', Cantarell, 'Noto Sans', system-ui, sans-serif`;
      const half = g.measureText(text).width / 2 + 3;
      const off = (s.kind === 'key' ? 32 : 18) * Math.max(k, 0.62) + 9;
      const spot = [off, -off].map((dy) => [p.x - half, p.y + dy - 8, p.x + half, p.y + dy + 8] as [number, number, number, number])
        .find((b) => !taken.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]));
      const box = spot ?? (r === 0 ? [p.x - half, p.y + off - 8, p.x + half, p.y + off + 8] as [number, number, number, number] : null);
      if (!box) continue;
      taken.push(box);
      const look = light.get(s.id);
      g.strokeStyle = 'rgb(7 4 17 / 0.85)';
      g.lineWidth = 4;
      g.fillStyle = r === 0 ? '#fff' : plan.has(s.id) ? LAMP : look === 'lit' ? HOUSES[s.house].hue : look === 'open' ? '#f1eafd' : look === 'shut' ? '#766a94' : this.next.has(s.id) ? '#a99dc6' : '#8478a6';
      g.strokeText(text, p.x, (box[1] + box[3]) / 2);
      g.fillText(text, p.x, (box[1] + box[3]) / 2);
    }
  }
}

/** A colour most of the way to the dark. */
const mixed = new Map<string, string>();
function mix(hue: string): string {
  let c = mixed.get(hue);
  if (!c) {
    const n = parseInt(hue.slice(1), 16);
    const part = (shift: number, dark: number) => Math.round(((n >> shift) & 255) * 0.42 + dark * 0.58);
    mixed.set(hue, (c = `rgb(${part(16, 60)} ${part(8, 48)} ${part(0, 92)})`));
  }
  return c;
}

/** What the player still has to do before a teacher will talk to them. */
export const teaching = (w: World, s: Star): string | null => (s.teacher && !has(w, s.id) && w.powers[s.teacher].standing < TEACH_AT ? `${FACTIONS[s.teacher].name} teach this to people they trust. Your standing is ${Math.round(w.powers[s.teacher].standing)}, and it takes ${TEACH_AT}.` : null);
