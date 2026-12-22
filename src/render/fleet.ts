import * as THREE from 'three';
import { FACTIONS, TUNING } from '../sim/data';
import { gateAt } from '../sim/nav';
import type { FactionId, Ship, World } from '../sim/types';
import { PAINTS, WAKES } from './looks';
import { brood, bulker, corsair, courier, cruiser, cutter, destroyer, drone, freighter, frigate, hauler, lancer, tanker, tender } from './models';

const MAX = 260;
const TRAIL = 22;
const KINDS = { freighter, hauler, courier, tanker, bulker, cutter, frigate, lancer, destroyer, tender, cruiser, corsair, drone, brood };
const SIZE: Record<Kind, number> = { freighter: 1, hauler: 1, courier: 1, tanker: 1, bulker: 1.05, cutter: 1, frigate: 1.05, lancer: 1.05, destroyer: 1.1, tender: 1.05, cruiser: 1.2, corsair: 1, drone: 1, brood: 1.25 };
const STERN: Record<Kind, number> = { freighter: 2.4, hauler: 4.4, courier: 1.9, tanker: 4.2, bulker: 6.6, cutter: 1.9, frigate: 2.6, lancer: 2.9, destroyer: 4.6, tender: 3.2, cruiser: 8.3, corsair: 2.1, drone: 1.1, brood: 3.6 };
type Kind = keyof typeof KINDS;

export interface ShipView {
  id: number;
  kind: Kind;
  owner: FactionId;
  /** Last two sampled positions and velocities, for a smooth curve between ticks. */
  ax: number; az: number; bx: number; bz: number;
  avx: number; avz: number; bvx: number; bvz: number;
  x: number; z: number; y: number;
  /** Height it keeps in open space, and the height it is making for. Ships rise over a station instead of flying through it. */
  lane: number; rise: number;
  heading: number;
  bank: number;
  jumping: boolean;
  trail: Float32Array;
  trailAt: number;
  seen: boolean;
  target: number | null;
  hurt: number;
  hp: number;
  shown: boolean;
}

const tint = (owner: FactionId) => new THREE.Color(FACTIONS[owner].color);
const LIVERY = Object.fromEntries((Object.keys(FACTIONS) as FactionId[]).map((f) => [f, {
  hull: new THREE.Color('#ffffff').lerp(tint(f), 0.42),
  glow: tint(f),
}])) as Record<FactionId, { hull: THREE.Color; glow: THREE.Color }>;

/** Where a ship is drawn at a tick, including part-way through a jump. */
function sample(w: World, s: Ship): { x: number; z: number } {
  if (!s.jump) return { x: s.x, z: s.y };
  const a = gateAt(w.galaxy, s.jump.from, s.jump.to);
  const b = gateAt(w.galaxy, s.jump.to, s.jump.from);
  const t = 1 - s.timer / TUNING.jumpSeconds;
  return { x: a.x + (b.x - a.x) * t, z: a.y + (b.y - a.y) * t };
}

export class Fleet {
  readonly group = new THREE.Group();
  readonly views = new Map<number, ShipView>();
  private meshes: Record<Kind, { hull: THREE.InstancedMesh; glow: THREE.InstancedMesh }>;
  private trails: THREE.Mesh;
  private trailPos: Float32Array;
  private trailCol: Float32Array;
  private beams: THREE.Mesh;
  private beamPos = new Float32Array(MAX * 4 * 3);
  private beamCol = new Float32Array(MAX * 4 * 3);
  private lastTrail = 0;
  private paint = PAINTS.bare!;
  private wake = WAKES.plain!;

  constructor(hullMaterial: THREE.Material, glowMaterial: THREE.Material) {
    this.meshes = {} as typeof this.meshes;
    for (const kind of Object.keys(KINDS) as Kind[]) {
      const { hull, glow } = KINDS[kind]().build();
      const pair = {
        hull: new THREE.InstancedMesh(hull, hullMaterial, MAX),
        glow: new THREE.InstancedMesh(glow, glowMaterial, MAX),
      };
      for (const m of [pair.hull, pair.glow]) {
        m.frustumCulled = false;
        m.count = 0;
        m.setColorAt(0, new THREE.Color());
        this.group.add(m);
      }
      this.meshes[kind] = pair;
    }
    const ribbon = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.trailPos = new Float32Array(MAX * TRAIL * 2 * 3);
    this.trailCol = new Float32Array(MAX * TRAIL * 2 * 3);
    const strip: number[] = [];
    for (let s = 0; s < MAX; s++) for (let i = 0; i < TRAIL - 1; i++) {
      const v = (s * TRAIL + i) * 2;
      strip.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    this.trails = new THREE.Mesh(dynamic(this.trailPos, this.trailCol, strip), ribbon);
    const quads: number[] = [];
    for (let i = 0; i < MAX; i++) quads.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    this.beams = new THREE.Mesh(dynamic(this.beamPos, this.beamCol, quads), ribbon);
    for (const m of [this.trails, this.beams]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
      this.group.add(m);
    }
  }

  /** What the player's ships wear. Everybody else keeps to a tint and a plain wake. */
  dress(hull: string, wake: string): void {
    LIVERY.player.glow.set(FACTIONS.player.color);
    this.paint = PAINTS[hull] ?? PAINTS.bare!;
    this.wake = WAKES[wake] ?? WAKES.plain!;
  }

  /** Takes a new tick's positions as the next points to glide to. */
  sync(w: World): void {
    for (const v of this.views.values()) v.seen = false;
    const ports = new Map<string, World['stations']>();
    for (const s of w.stations) ports.set(s.sector, [...(ports.get(s.sector) ?? []), s]);
    for (const s of w.ships) {
      const { x, z } = sample(w, s);
      let v = this.views.get(s.id);
      if (!v) {
        v = {
          id: s.id, kind: s.kind, owner: s.owner, ax: x, az: z, bx: x, bz: z, avx: 0, avz: 0, bvx: 0, bvz: 0,
          x, z, y: ((s.id * 37) % 9) - 1, lane: ((s.id * 37) % 9) - 1, rise: 0, heading: 0, bank: 0, jumping: false, trail: new Float32Array(TRAIL * 2), trailAt: 0,
          seen: true, target: null, hurt: 0, hp: s.hp, shown: false,
        };
        for (let i = 0; i < TRAIL; i++) v.trail.set([x, z], i * 2);
        this.views.set(s.id, v);
      }
      v.seen = true;
      v.ax = v.x; v.az = v.z; v.avx = v.bvx; v.avz = v.bvz;
      v.bx = x; v.bz = z;
      v.bvx = (x - v.ax); v.bvz = (z - v.az);
      // A tow or a fast-forward: appear there, do not streak across the map.
      if (Math.hypot(v.bvx, v.bvz) > 160) {
        v.ax = v.x = x; v.az = v.z = z; v.avx = v.avz = v.bvx = v.bvz = 0;
        for (let i = 0; i < TRAIL; i++) v.trail.set([x, z], i * 2);
      }
      v.rise = v.lane;
      if (!s.jump) for (const at of ports.get(s.sector) ?? []) if (Math.hypot(at.x - s.x, at.y - s.y) < 26) v.rise = 6 + (s.id % 3);
      v.owner = s.owner;
      v.jumping = s.jump !== null;
      v.target = s.target;
      if (s.hp < v.hp - 0.01) v.hurt = 1;
      v.hp = s.hp;
      v.shown = w.sectors[s.sector]!.discovered || (s.jump !== null && w.sectors[s.jump.to]!.discovered);
    }
    for (const [id, v] of this.views) if (!v.seen) this.views.delete(id);
  }

  /** `t` runs 0..1 between ticks. `far` 0..1 fattens ships so they read from afar. */
  update(time: number, dt: number, t: number, distance: number): void {
    const counts = Object.fromEntries(Object.keys(KINDS).map((k) => [k, 0])) as Record<Kind, number>;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    // Grows slower than the camera recedes: readable from afar, never bigger than a station.
    const grow = Math.min(5.4, Math.max(1, (distance / 200) ** 0.68));
    const stamp = time - this.lastTrail > 0.042;
    if (stamp) this.lastTrail = time;
    let slot = 0;
    let beam = 0;
    const hullColor = new THREE.Color();
    const c = new THREE.Color();

    for (const v of this.views.values()) {
      const [t2, t3] = [t * t, t * t * t];
      const [h1, h2, h3, h4] = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];
      const nx = h1 * v.ax + h2 * v.avx + h3 * v.bx + h4 * v.bvx;
      const nz = h1 * v.az + h2 * v.avz + h3 * v.bz + h4 * v.bvz;
      const [dx, dz] = [nx - v.x, nz - v.z];
      const speed = Math.hypot(dx, dz) / Math.max(dt, 0.001);
      v.x = nx; v.z = nz;
      v.y += (v.rise - v.y) * Math.min(1, dt * 1.6);
      if (speed > 0.6) {
        const want = Math.atan2(dz, dx);
        const turn = ((want - v.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        const step = turn * Math.min(1, dt * (v.jumping ? 14 : 4.5));
        v.heading += step;
        v.bank += (THREE.MathUtils.clamp(turn * 0.9, -0.7, 0.7) - v.bank) * Math.min(1, dt * 3);
      } else v.bank *= 1 - Math.min(1, dt * 2);
      v.hurt = Math.max(0, v.hurt - dt * 3);
      if (stamp) {
        v.trail.copyWithin(2, 0, (TRAIL - 1) * 2);
        v.trail[0] = v.x; v.trail[1] = v.z;
      }
      if (!v.shown || slot >= MAX) continue;

      const mine = v.owner === 'player';
      const size = grow * (mine ? 1.25 : 1) * SIZE[v.kind];
      const stretch = v.jumping ? 1 + 3 / grow : 1;
      const bob = Math.sin(time * 0.8 + v.id) * 0.25;
      q.setFromEuler(e.set(v.bank, -v.heading, 0, 'YXZ'));
      m.compose(new THREE.Vector3(v.x, v.y + bob, v.z), q, new THREE.Vector3(size * stretch, size / Math.sqrt(stretch), size / Math.sqrt(stretch)));
      const pair = this.meshes[v.kind];
      const i = counts[v.kind]++;
      const colors = LIVERY[v.owner];
      pair.hull.setMatrixAt(i, m);
      pair.glow.setMatrixAt(i, m);
      const lights = mine ? this.paint(colors.glow, v.heading, time, colors.hull) : 1;
      pair.hull.setColorAt(i, hullColor.copy(colors.hull).multiplyScalar(1 + v.hurt * 3));
      pair.glow.setColorAt(i, hullColor.copy(colors.glow).multiplyScalar(lights * (v.jumping ? 3 : 0.55 + Math.min(1, speed / 9) * 0.7)));

      // Trail: a flat ribbon tapering back from the engines.
      const width = grow * (mine ? 0.42 : 0.3) * (v.jumping ? 2 : 1);
      const back = STERN[v.kind];
      const [ox, oz] = [-Math.cos(v.heading) * back * size, -Math.sin(v.heading) * back * size];
      const power = (v.jumping ? 2.2 : 0.95) * (0.8 + grow * 0.25) * (mine ? 1.5 : 1);
      let [px, pz] = [v.x + ox, v.z + oz];
      let [sx, sz] = [-Math.sin(v.heading), Math.cos(v.heading)];
      for (let k = 0; k < TRAIL; k++) {
        const [cx, cz] = k === 0 ? [px, pz] : [v.trail[k * 2]! + ox, v.trail[k * 2 + 1]! + oz];
        const d = Math.hypot(px - cx, pz - cz);
        if (d > 0.02) [sx, sz] = [-(pz - cz) / d, (px - cx) / d];
        const wide = (mine ? this.wake : WAKES.plain!)(k / (TRAIL - 1), time, v.id, colors.glow, c);
        const at = (slot * TRAIL + k) * 6;
        const half = width * wide;
        this.trailPos.set([cx + sx * half, v.y, cz + sz * half, cx - sx * half, v.y, cz - sz * half], at);
        c.multiplyScalar(power);
        this.trailCol.set([c.r, c.g, c.b, c.r, c.g, c.b], at);
        [px, pz] = [cx, cz];
      }
      slot++;

      // Tracer: a bolt that crosses to the target twice a second.
      const foe = v.target !== null ? this.views.get(v.target) : undefined;
      if (foe && beam < MAX) {
        const phase = (time * 2.1 + v.id * 0.37) % 1;
        const [fx, fz] = [foe.x - v.x, foe.z - v.z];
        const len = Math.hypot(fx, fz) || 1;
        const [a, b] = [Math.max(0, phase * 1.35 - 0.35), Math.min(1, phase * 1.35)];
        const half = (v.kind === 'destroyer' || v.kind === 'brood' ? 0.24 : 0.12) * grow;
        const [ux, uz] = [(-fz / len) * half, (fx / len) * half];
        const [y1, y2] = [v.y + (foe.y - v.y) * a, v.y + (foe.y - v.y) * b];
        const { r, g, b: blue } = colors.glow;
        const at = beam * 12;
        this.beamPos.set([
          v.x + fx * a + ux, y1, v.z + fz * a + uz, v.x + fx * a - ux, y1, v.z + fz * a - uz,
          v.x + fx * b + ux, y2, v.z + fz * b + uz, v.x + fx * b - ux, y2, v.z + fz * b - uz,
        ], at);
        this.beamCol.set([0, 0, 0, 0, 0, 0, r * 6 + 1, g * 6 + 1, blue * 6 + 1, r * 6 + 1, g * 6 + 1, blue * 6 + 1], at);
        beam++;
      }
    }

    for (const kind of Object.keys(KINDS) as Kind[]) {
      for (const mesh of Object.values(this.meshes[kind])) {
        mesh.count = counts[kind];
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
      }
    }
    commit(this.trails.geometry, slot * (TRAIL - 1) * 6);
    commit(this.beams.geometry, beam * 6);
  }
}

function dynamic(position: Float32Array, color: Float32Array, index: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(index);
  return g;
}

function commit(g: THREE.BufferGeometry, count: number): void {
  g.setDrawRange(0, count);
  g.attributes.position!.needsUpdate = true;
  g.attributes.color!.needsUpdate = true;
}
