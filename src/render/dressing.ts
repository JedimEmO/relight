import * as THREE from 'three';
import { FACTIONS } from '../sim/data';
import { peopleIn } from '../sim/colonies';
import { heightOf, stageOf } from '../sim/finery';
import { defOf } from '../sim/nav';
import type { SectorId, World } from '../sim/types';
import { arc, ball, box, Kit, ring, tube, wedge } from './kit';
import { freighter } from './models';
import { globeOf } from './planets';
import type { Blasts } from './works';

/** Where the statue stands: at Lantern Rest, clear of the port and its lanes. */
const PLOT = { x: 54, z: 62 };
export const statueAt = (w: World) => {
  const { x, y } = defOf(w, 'lantern').at;
  return { x: x + PLOT.x, z: y + PLOT.z };
};

const BRONZE = '#8a5a30';
const VERDIGRIS = '#5f8f7c';
const GOLD = '#f0b040';

/** The same geometry in one metal. */
function cast(g: THREE.BufferGeometry, tone: string): THREE.BufferGeometry {
  const color = new THREE.Color(tone);
  const at = g.attributes.color!;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, color.r, color.g, color.b);
  return g;
}

/** The first ship we ever flew, in metal, climbing. `stage` runs from 1 to 5. */
export function statue(stage: number, lamps = 1): THREE.Group {
  const node = new THREE.Group();
  const base = new Kit()
    .hull(tube(7.5, 1.4, 8), '#474558', { at: [0, -5.4, 0] })
    .hull(tube(5.8, 1.6, 8), '#6b6578', { at: [0, -4.1, 0] })
    .hull(tube(2.4, 5, 8, 1.5), '#8d8798', { at: [0, -1.4, 0] });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    base.hull(box(0.7, 3.4, 0.7), '#cfd0dc', { at: [Math.cos(a) * 6.6, -3.6, Math.sin(a) * 6.6] });
    base.glow(ball(0.34), '#ffd9a0', lamps * (stage >= 3 ? 7 : 2.2), { at: [Math.cos(a) * 6.6, -1.5, Math.sin(a) * 6.6] });
    base.glow(box(0.1, 0.35, 2.6), '#ffcf7a', lamps * (stage >= 3 ? 4 : 1.4), { at: [Math.cos(a) * 5.45, -4.1, Math.sin(a) * 5.45], turn: [0, -a, 0] });
  }
  if (stage >= 4) {
    base.hull(ring(11, 0.55, 6, 72), '#a38a68', { at: [0, 1, 0], turn: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      if (i % 12 === 0) base.hull(box(5.4, 0.5, 0.9), '#6b6578', { at: [Math.cos(a) * 8.4, 0.2, Math.sin(a) * 8.4], turn: [0, -a, 0.28] });
      base.hull(box(1.5, 0.9, 1.25), i % 2 ? '#8a8a9c' : '#cfd0dc', { at: [Math.cos(a) * 11.6, 1, Math.sin(a) * 11.6], turn: [0, -a, 0] });
      if (i % 5) base.glow(box(0.12, 0.4, 0.8), '#ffd9a0', 3 * lamps, { at: [Math.cos(a) * 12.4, 1.1, Math.sin(a) * 12.4], turn: [0, -a, 0] });
    }
  }
  const stone = base.build();
  node.add(
    new THREE.Mesh(stone.hull, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.15 })),
    new THREE.Mesh(stone.glow, new THREE.MeshBasicMaterial({ vertexColors: true })),
  );
  if (stage >= 2) {
    const ship = freighter().build();
    ship.glow.dispose();
    const metal = new THREE.Mesh(cast(ship.hull, stage >= 3 ? GOLD : BRONZE), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: stage >= 3 ? 0.3 : 0.48, envMapIntensity: 1.6, emissive: stage >= 3 ? '#5a3408' : '#2a1406' }));
    metal.scale.setScalar(3.1);
    metal.position.set(0, 5.4, 0);
    metal.rotation.set(0, 0, 0.3);
    node.add(metal);
  } else {
    // Only the cradle, waiting.
    node.add(new THREE.Mesh(cast(new Kit().hull(arc(1.6, 2.1, 2.6, 0.7), VERDIGRIS, { at: [0, 2.6, 0], turn: [0, 0, -Math.PI / 2] }).build().hull, VERDIGRIS), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.8, roughness: 0.5 })));
  }
  if (stage >= 5) {
    const g = new THREE.CylinderGeometry(3.2, 1.6, 150, 24, 1, true).translate(0, 85, 0);
    const beam = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying float up; varying vec3 n, eye; void main() { up = uv.y; vec4 v = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); eye = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying float up; varying vec3 n, eye; void main() { float face = abs(dot(normalize(n), eye)); gl_FragColor = vec4(vec3(1.0, 0.74, 0.36) * pow(clamp(1.0 - up, 0.0, 1.0), 2.2) * smoothstep(0.0, 0.05, up) * face * face * 0.55, 1.0); }',
    }));
    beam.renderOrder = 4;
    node.add(beam);
  }
  return node;
}

function empty(node: THREE.Object3D): void {
  node.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Points) o.geometry.dispose();
  });
  node.clear();
}

const CURTAIN = {
  vertexShader: /* glsl */ `
    uniform float time; varying vec2 at;
    void main() {
      at = uv; vec3 p = position; float a = uv.x * 6.2831853;
      // The hem wanders, and the top leans after it.
      float sway = sin(a * 3.0 + time * 0.21) * 0.09 + sin(a * 7.0 - time * 0.33) * 0.04;
      p.xz *= 1.0 + sway * (0.6 + uv.y);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float time, power; varying vec2 at;
    void main() {
      float a = at.x * 6.2831853;
      float rays = 0.5 + 0.5 * sin(a * 41.0 + sin(a * 9.0 + time * 0.7) * 3.0 + time * 0.9);
      rays *= 0.6 + 0.4 * sin(a * 97.0 - time * 1.3);
      float patches = smoothstep(-0.5, 0.9, sin(a * 2.0 - time * 0.13) + 0.5 * sin(a * 5.0 + time * 0.19));
      // Smoothing reads a little past the edge, where a power of less than nothing would be no number at all.
      float hem = smoothstep(0.0, 0.07, at.y); float fade = pow(clamp(1.0 - at.y, 0.0, 1.0), 1.8);
      vec3 hue = mix(vec3(0.16, 1.0, 0.50), vec3(0.55, 0.28, 1.0), smoothstep(0.1, 0.75, at.y));
      gl_FragColor = vec4(hue * hem * fade * (0.25 + rays) * patches * power, 1.0);
    }`,
};

const LAMPS = 34;
const YACHTS = 14;

/** Things that are only there to be looked at. */
export class Dressing {
  readonly group = new THREE.Group();
  private worlds = new Set<string>();
  private statue = new THREE.Group();
  private cut = 0;
  private clock = { value: 0 };
  private air: THREE.ShaderMaterial;
  private wall = [new THREE.CylinderGeometry(0.72, 0.5, 0.34, 120, 1, true), new THREE.CylinderGeometry(0.52, 0.36, 0.26, 120, 1, true)];
  private skies = new Map<SectorId, THREE.Group>();
  private lanterns: THREE.Points;
  private hung = '';
  private garden = new THREE.Group();
  private planted = '';
  private fleet = new THREE.Group();
  private boats: THREE.InstancedMesh[];
  private capital: SectorId | null = null;
  private rockets: { at: number; x: number; y: number; z: number; hue: string }[] = [];

  constructor(private hull: THREE.Material, private glow: THREE.Material, private blasts: Blasts) {
    this.air = new THREE.ShaderMaterial({
      ...CURTAIN, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { time: this.clock, power: { value: 0.85 } },
    });
    this.lanterns = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: { time: this.clock, scale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float time, scale; varying float bright;
        void main() {
          float t = fract(seed.x + time * (0.010 + 0.008 * seed.y));
          vec3 p = position;
          p.x += sin(time * 0.13 + seed.z * 40.0) * 5.0 * t + t * 9.0; p.z += cos(time * 0.11 + seed.w * 40.0) * 5.0 * t; p.y += t * 34.0;
          bright = smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.6, t) * (0.8 + 0.2 * sin(time * 5.0 + seed.y * 30.0));
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * v;
          gl_PointSize = max(1.6, 1.5 * scale / -v.z);
        }`,
      fragmentShader: /* glsl */ `
        varying float bright;
        void main() {
          vec2 q = gl_PointCoord - 0.5; q.x *= 1.25; float d = length(q) * 2.0;
          gl_FragColor = vec4(vec3(1.0, 0.52, 0.17) * bright * (smoothstep(0.62, 0.40, d) * 1.7 + exp(-d * d * 4.0) * 0.6), 1.0);
        }`,
    }));
    this.lanterns.frustumCulled = false;
    this.lanterns.renderOrder = 4;
    const { hull: plated, glow: lit } = yacht().build();
    this.boats = [new THREE.InstancedMesh(plated, hull, YACHTS), new THREE.InstancedMesh(lit, glow, YACHTS)];
    const c = new THREE.Color();
    for (const m of this.boats) {
      m.frustumCulled = false;
      for (let i = 0; i < YACHTS; i++) m.setColorAt(i, m === this.boats[0] ? c.set('#ffffff') : c.setHSL((i * 0.137) % 1, 0.75, 0.68));
      this.fleet.add(m);
    }
    this.group.add(this.statue, this.lanterns, this.garden, this.fleet);
  }

  dress(worlds: Set<string>): void {
    this.worlds = worlds;
    this.hung = this.planted = '';
  }

  /** The biggest town under our flag, or the system of our first station. */
  seat(w: World): SectorId | null {
    let best: SectorId | null = null;
    let most = -1;
    for (const id in w.sectors) if (w.sectors[id]!.owner === 'player') {
      const n = peopleIn(w, id);
      if (n > most) [best, most] = [id, n];
    }
    return best ?? w.stations.find((s) => s.owner === 'player' && s.slot >= 0)?.sector ?? null;
  }

  /** A few seconds of rockets over the capital, or over a given system. */
  fireworks(w: World, time: number, at: SectorId | null = null): SectorId {
    const id = at ?? this.seat(w) ?? 'lantern';
    const { x, y } = defOf(w, id).at;
    const hues = [FACTIONS.player.color, '#ff7350', '#3fd9b8', '#ee6fd0', '#6d94ff', '#fff2d8'];
    for (let i = 0; i < 20; i++) {
      const last = i >= 14;
      this.rockets.push({
        at: time + (last ? 6.6 + (i - 14) * 0.13 : i * 0.42 + Math.random() * 0.25),
        x: x + (Math.random() - 0.5) * 130, y: 22 + Math.random() * 30, z: y + (Math.random() - 0.5) * 84, hue: hues[i % hues.length]!,
      });
    }
    return id;
  }
  get festive(): boolean { return this.worlds.has('fireworks'); }

  update(w: World, time: number, distance: number, scale: number): void {
    this.clock.value = time;
    (this.lanterns.material as THREE.ShaderMaterial).uniforms.scale!.value = scale;
    this.rockets = this.rockets.filter((r) => {
      if (r.at > time) return true;
      this.blasts.firework(r.x, r.y, r.z, r.hue);
      return false;
    });

    const { paid } = w.finery.statue;
    const stage = stageOf(paid);
    if (stage !== this.cut) {
      this.cut = stage;
      empty(this.statue);
      if (stage) this.statue.add(statue(stage));
      const at = statueAt(w);
      this.statue.position.set(at.x, 6, at.z);
    }
    if (stage) {
      this.statue.rotation.y = time * 0.07;
      this.statue.scale.setScalar((0.62 + 0.5 * Math.log10(heightOf(paid) / 50)) * Math.max(1, Math.min(1.8, distance / 620)));
    }

    this.capital = this.seat(w);
    this.auroras(w);
    this.hang(w);
    this.plant(w, time);
    this.sail(w, time, distance);
  }

  private auroras(w: World): void {
    for (const id in w.sectors) {
      const on = this.worlds.has('lights') && w.sectors[id]!.owner === 'player' && w.sectors[id]!.discovered;
      const has = this.skies.get(id);
      if (on === !!has) continue;
      if (has) {
        this.group.remove(has);
        this.skies.delete(id);
        continue;
      }
      const { x, y, z, radius } = globeOf(defOf(w, id));
      const node = new THREE.Group();
      node.position.set(x, y, z);
      // Leaning a little away from us, so it crowns the pole and does not lie across the face.
      node.rotation.set(-0.16, 0, 0.1);
      this.wall.forEach((g, k) => {
        const m = new THREE.Mesh(g, this.air);
        m.position.y = k ? 1.02 : 0.95;
        m.renderOrder = 2;
        node.add(m);
      });
      node.scale.setScalar(radius);
      this.group.add(node);
      this.skies.set(id, node);
    }
  }

  private hang(w: World): void {
    const ours = this.worlds.has('lanterns') ? w.stations.filter((s) => s.owner === 'player' && s.slot >= 0 && w.sectors[s.sector]!.discovered) : [];
    const key = `${this.worlds.has('lanterns')}|${ours.map((s) => s.id).join()}`;
    this.lanterns.visible = ours.length > 0;
    if (key === this.hung) return;
    this.hung = key;
    const [at, seed] = [new Float32Array(ours.length * LAMPS * 3), new Float32Array(ours.length * LAMPS * 4)];
    ours.forEach((s, k) => {
      for (let i = 0; i < LAMPS; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 3 + Math.random() * 13;
        at.set([s.x + Math.cos(a) * r, 2, s.y + Math.sin(a) * r], (k * LAMPS + i) * 3);
        seed.set([Math.random(), Math.random(), Math.random(), Math.random()], (k * LAMPS + i) * 4);
      }
    });
    this.lanterns.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    this.lanterns.geometry = g;
  }

  private plant(w: World, time: number): void {
    const id = this.worlds.has('gardens') ? this.capital : null;
    if (this.planted !== (id ?? 'none')) {
      this.planted = id ?? 'none';
      empty(this.garden);
      if (id) {
        const { x, y, z, radius } = globeOf(defOf(w, id));
        const { hull, glow } = orchard(radius * 1.2 + 16).build();
        this.garden.add(new THREE.Mesh(hull, this.hull), new THREE.Mesh(glow, this.glow));
        this.garden.position.set(x, y, z);
      }
    }
    this.garden.rotation.set(0.34, time * 0.02, 0.12, 'ZXY');
  }

  private sail(w: World, time: number, distance: number): void {
    const id = this.worlds.has('yachts') ? this.capital : null;
    this.fleet.visible = id !== null && distance < 1500;
    if (!id || !this.fleet.visible) return;
    const { x, y } = defOf(w, id).at;
    const [m, q, e] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler()];
    const size = Math.max(1, Math.min(2.4, distance / 260));
    for (let i = 0; i < YACHTS; i++) {
      // Nobody is racing, but they do keep an eye on each other.
      const a = -time * 0.045 - (i / YACHTS) * 2.1 - Math.sin(time * 0.17 + i * 1.7) * 0.05;
      const r = 88 + Math.sin(i * 2.4) * 7 + Math.sin(time * 0.23 + i) * 1.5;
      q.setFromEuler(e.set(Math.sin(time * 0.6 + i * 2) * 0.16 - 0.12, -a + Math.PI / 2, 0, 'YXZ'));
      m.compose(new THREE.Vector3(x + Math.cos(a) * r, 11 + Math.sin(time * 0.5 + i * 1.3) * 1.2, y + Math.sin(a) * r * 0.86), q, new THREE.Vector3(size, size, size));
      for (const b of this.boats) b.setMatrixAt(i, m);
    }
    for (const b of this.boats) b.instanceMatrix.needsUpdate = true;
  }
}

/** Long, thin and no use at all. The nose points along +x. */
function yacht(): Kit {
  return new Kit()
    .hull(wedge(4.6, 0.5, 0.06, 0.8), '#f4f0ff')
    .hull(wedge(1.7, 0.45, 0.2, 0.5), '#a38a68', { at: [-0.5, 0.4, 0] })
    .hull(box(0.07, 3.4, 0.07), '#cfd0dc', { at: [0.2, 1.9, 0] })
    .glow(wedge(1.5, 0.05, 0.05, 2.5), '#ffffff', 1.1, { at: [-0.7, 1.9, 0], turn: [Math.PI / 2, 0, 0] })
    .glow(ball(0.13), '#ffd9a0', 5, { at: [0.2, 3.7, 0] })
    .glow(tube(0.16, 0.1, 8), '#ffffff', 4, { at: [-2.35, 0, 0], turn: [0, 0, Math.PI / 2] });
}

/** A strip of soil bent round a planet, planted, with a path of lamps. Lies flat. */
function orchard(r: number): Kit {
  const k = new Kit();
  const n = 60;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    k.hull(arc(r - 3, r + 3, (Math.PI * 2) / n - 0.012, 0.7), i % 2 ? '#4c6b3c' : '#59784a', { turn: [Math.PI / 2, 0, a] });
    k.hull(arc(r + 3, r + 3.8, (Math.PI * 2) / n + 0.002, 1.6), '#cfd0dc', { turn: [Math.PI / 2, 0, a] });
    k.hull(arc(r - 3.8, r - 3, (Math.PI * 2) / n + 0.002, 1.6), '#a38a68', { turn: [Math.PI / 2, 0, a] });
    for (let t = 0; t < 4; t++) {
      const b = a + (((i * 7 + t * 3) % 10) / 10 - 0.5) * 0.08;
      const d = r + (t % 2 ? 1.7 : -1.7) + (((i + t) * 5) % 7) * 0.12;
      const s = 0.62 + (((i * 3 + t * 5) % 8) / 8) * 0.5;
      k.hull(new THREE.IcosahedronGeometry(s, 0), ['#6fae4c', '#86c25c', '#e8a0b8', '#5c9a50'][(i + t * 3) % 4]!, { at: [Math.cos(b) * d, 0.8 + s * 0.7, Math.sin(b) * d] });
    }
    k.glow(ball(0.16), '#ffd9a0', 6, { at: [Math.cos(a) * r, 0.9, Math.sin(a) * r] });
  }
  return k;
}
