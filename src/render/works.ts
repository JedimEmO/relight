import * as THREE from 'three';
import { FACTIONS, WARE_IDS } from '../sim/data';
import { defOf, gateAt, isOpen, sectorIds } from '../sim/nav';
import { FOCUS_IDS, WORKS } from '../sim/colonies';
import { radiusOf } from './planets';
import type { FocusId, WareId, Link, RawId, SectorId, Station, World } from '../sim/types';
import { gate, haven, hoop, nest, scaffold, span, station } from './models';
import { GATES } from './looks';
import { clouds } from './textures';

function shape(s: Station, dark: boolean) {
  if (s.owner === 'swarm') return nest();
  if (s.owner === 'pirate') return haven();
  if (!s.modules.length) return scaffold();
  return station(s.modules, dark ? '#2a3312' : FACTIONS[s.owner].color, s.size ?? 0);
}

/** Stations, rebuilt only when their modules or owner change. */
export class Stations {
  readonly group = new THREE.Group();
  private live = new Map<number, { key: string; node: THREE.Group; born: number }>();
  private light = new THREE.MeshBasicMaterial({ vertexColors: true });

  constructor(private hull: THREE.Material) {}

  update(w: World, time: number, distance: number): void {
    const seen = new Set<number>();
    for (const s of w.stations) {
      // Building a kit takes a moment, so wait until somebody can see it.
      if (s.slot < 0 || !w.sectors[s.sector]!.discovered) continue;
      seen.add(s.id);
      const dark = w.sectors[s.sector]!.owner === 'swarm';
      const key = `${s.owner}|${s.owner === 'player' ? FACTIONS.player.color : ''}|${dark}|${s.size ?? 0}|${s.modules.map((m) => m.id + (m.mark ?? '')).join()}`;
      let at = this.live.get(s.id);
      if (!at || at.key !== key) {
        if (at) this.drop(s.id);
        const { hull, glow } = shape(s, dark).build();
        const node = new THREE.Group();
        node.add(new THREE.Mesh(hull, this.hull), new THREE.Mesh(glow, this.light));
        node.position.set(s.x, 0, s.y);
        this.group.add(node);
        at = { key, node, born: time };
        this.live.set(s.id, at);
      }
      at.node.rotation.y = s.id * 0.7 + time * 0.018;
      const pop = Math.min(1, (time - at.born) / 0.9);
      const settle = 1 - (1 - pop) ** 3;
      at.node.scale.setScalar((0.6 + 0.4 * settle) * Math.max(0.85, Math.min(1.9, 0.62 + distance / 700)));
    }
    for (const id of this.live.keys()) if (!seen.has(id)) this.drop(id);
  }

  private drop(id: number): void {
    const { node } = this.live.get(id)!;
    this.group.remove(node);
    for (const m of node.children) (m as THREE.Mesh).geometry.dispose();
    this.live.delete(id);
  }
}

/** Three hoops round Hollow Star, hung one at a time as the Crown is built. */
export class Crown {
  readonly group = new THREE.Group();
  private hoops: { node: THREE.Group; shown: number }[] = [];

  constructor(w: World, hull: THREE.Material) {
    const { at } = defOf(w, 'hollow');
    this.group.position.set(at.x, -70, at.y - 40);
    const light = new THREE.MeshBasicMaterial({ vertexColors: true });
    for (const r of [49, 57, 65]) {
      const { hull: plated, glow } = hoop(r).build();
      const node = new THREE.Group();
      node.add(new THREE.Mesh(plated, hull), new THREE.Mesh(glow, light));
      node.visible = false;
      this.group.add(node);
      this.hoops.push({ node, shown: 0 });
    }
  }

  update(w: World, time: number, dt: number): void {
    this.hoops.forEach((h, i) => {
      h.shown += ((w.crown > i ? 1 : 0) - h.shown) * Math.min(1, dt * 0.7);
      h.node.visible = h.shown > 0.01;
      h.node.scale.setScalar(0.4 + 0.6 * h.shown);
      const pace = 0.1 - i * 0.025;
      h.node.rotation.set(1.2 + i * 0.55 + Math.sin(time * pace) * 0.3, time * pace * (i % 2 ? -1 : 1), time * pace * 0.6);
    });
  }
}

const PORTAL = /* glsl */ `
  uniform sampler2D clouds; uniform float time, open, burst; uniform vec3 hue; varying vec2 p;
  void main() {
    float r = length(p); float a = atan(p.y, p.x);
    if (r > 1.0) discard;
    vec2 swirl = vec2(a / 6.2831853 * 2.0 + r * 0.5 - time * 0.035, r * 0.5 - time * 0.10);
    vec2 dx = dFdx(swirl), dy = dFdy(swirl); dx.x = fract(dx.x + 0.5) - 0.5; dy.x = fract(dy.x + 0.5) - 0.5;
    float n = textureGrad(clouds, swirl, dx, dy).r * 0.6 + textureGrad(clouds, swirl * 2.0 + 0.4, dx * 2.0, dy * 2.0).g * 0.4;
    float rim = smoothstep(0.62, 1.0, r); float core = exp(-r * r * 7.0);
    float veil = smoothstep(0.42, 0.66, n) * (0.25 + 0.75 * r);
    float edge = smoothstep(open, open - 0.18, r);
    vec3 col = hue * (veil * 0.9 + rim * 1.8 + core * 0.35) + vec3(1.0, 0.95, 0.85) * (pow(veil * rim, 2.0) * 1.4 + burst * (core * 4.0 + 0.7));
    gl_FragColor = vec4(col * edge * step(0.01, open), 1.0);
  }`;

interface DeadGate { link: Link; from: SectorId; node: THREE.Group; ring: THREE.Group; portal: THREE.ShaderMaterial; lamps: THREE.InstancedMesh; n: number }

const portalOf = (hue: string) => new THREE.ShaderMaterial({
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { clouds: { value: clouds }, time: { value: 0 }, open: { value: 1 }, burst: { value: 0 }, hue: { value: new THREE.Color(hue) } },
  vertexShader: `varying vec2 p;
    void main() {
      p = position.xy;
      vec4 at = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        at = instanceMatrix * at;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * at;
    }`,
  fragmentShader: PORTAL,
});

const R = 8;
const LAMPS = 24;

/** Jump gates, the lanes between them, and the dead ones everybody flies past. */
export class Wonders {
  readonly group = new THREE.Group();
  private live = new Map<FocusId, { at: SectorId; node: THREE.Group; spans: THREE.Group[] }>();
  private light = new THREE.MeshBasicMaterial({ vertexColors: true });

  constructor(private hull: THREE.Material) {}

  update(w: World, time: number): void {
    for (const [i, f] of FOCUS_IDS.entries()) {
      const site = w.stations.find((s) => s.project?.kind === 'work' && s.project.focus === f);
      const at = w.works[f] ?? site?.sector;
      let one = this.live.get(f);
      if (one && one.at !== at) {
        this.group.remove(one.node);
        for (const m of one.node.children) for (const k of m.children) (k as THREE.Mesh).geometry.dispose();
        this.live.delete(f);
        one = undefined;
      }
      if (!at || !w.sectors[at]!.discovered) continue;
      if (!one) {
        const def = defOf(w, at);
        // The Crown's hoops turn closer in.
        const { hull, glow } = span(at === 'hollow' ? 74 : radiusOf(def.planet) + 9, WORKS[f].hue).build();
        const node = new THREE.Group();
        const spans = Array.from({ length: 6 }, (_, k) => {
          const g = new THREE.Group();
          g.add(new THREE.Mesh(hull, this.hull), new THREE.Mesh(glow, this.light));
          g.rotation.z = (k * Math.PI) / 3;
          node.add(g);
          return g;
        });
        node.position.set(def.at.x, -70, def.at.y - 40);
        this.group.add(node);
        this.live.set(f, (one = { at, node, spans }));
      }
      // It closes a sixth at a time, as the goods come in.
      let done = 1;
      if (site?.project) {
        const { need, got } = site.project;
        const goods = Object.keys(need) as WareId[];
        done = goods.reduce((n, k) => n + Math.min(1, (got[k] ?? 0) / need[k]!), 0) / goods.length;
      }
      one.spans.forEach((g, k) => (g.visible = k < 1 + done * 5));
      one.node.rotation.set(1.25 + i * 0.08, 0.32 - i * 0.12, time * 0.03, 'YXZ');
    }
  }
}

export class Gates {
  readonly group = new THREE.Group();
  private small: { from: SectorId; at: THREE.Matrix4 }[] = [];
  private rings: THREE.InstancedMesh;
  private lights: THREE.InstancedMesh;
  private discs: THREE.InstancedMesh;
  private swirl = portalOf('#8f7dff');
  private dead: DeadGate[] = [];
  private lanes: { link: Link; material: THREE.ShaderMaterial; mesh: THREE.Mesh }[] = [];

  constructor(w: World, hull: THREE.Material) {
    const { links } = w.galaxy;
    const live = links.filter((l) => !l.dormant).length * 2;
    const { hull: plated, glow } = gate(R, false).build();
    this.rings = new THREE.InstancedMesh(plated, hull, live);
    this.lights = new THREE.InstancedMesh(glow, new THREE.MeshBasicMaterial({ vertexColors: true }), live);
    this.discs = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 48), this.swirl, live);
    this.discs.renderOrder = 3;
    for (const m of [this.rings, this.lights, this.discs]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
    for (const l of links) {
      for (const [from, to] of [[l.a, l.b], [l.b, l.a]] as const) {
        const at = gateAt(w.galaxy, from, to);
        const [f, t] = [defOf(w, from).at, defOf(w, to).at];
        const turn = Math.atan2(t.x - f.x, t.y - f.y);
        if (l.dormant) this.dead.push(this.ancient(hull, l, from, at, turn));
        else this.small.push({ from, at: new THREE.Matrix4().makeRotationY(turn).setPosition(at.x, 0, at.y) });
      }
      this.lanes.push(this.lane(w, l));
    }
  }

  private ancient(hull: THREE.Material, link: Link, from: SectorId, at: { x: number; y: number }, turn: number): DeadGate {
    const r = link.id === 'lantern|hollow' ? 21 : 15;
    const node = new THREE.Group();
    node.position.set(at.x, 3, at.y);
    node.rotation.y = turn;
    const ring = new THREE.Group();
    ring.add(new THREE.Mesh(gate(r, true).build().hull, hull));
    const portal = portalOf('#ffb347');
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 64), portal);
    disc.scale.setScalar(r * 0.95);
    disc.renderOrder = 3;
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(r * 0.03, r * 0.11, r * 0.19), new THREE.MeshBasicMaterial(), LAMPS);
    const m = new THREE.Matrix4();
    for (let i = 0; i < LAMPS; i++) {
      const t = ((i + 0.5) / LAMPS) * Math.PI * 2;
      m.makeRotationZ(t).setPosition(Math.cos(t) * r * 1.045, Math.sin(t) * r * 1.045, 0);
      lamps.setMatrixAt(i, m);
      lamps.setColorAt(i, new THREE.Color(0, 0, 0));
    }
    ring.add(lamps);
    node.add(ring, disc);
    this.group.add(node);
    return { link, from, node, ring, portal, lamps, n: LAMPS };
  }

  private lane(w: World, link: Link) {
    const [p, q] = [gateAt(w.galaxy, link.a, link.b), gateAt(w.galaxy, link.b, link.a)];
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    const material = new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: { time: { value: 0 }, power: { value: 0 }, length: { value: length }, hue: { value: new THREE.Color(link.dormant ? '#b8742a' : '#6b57f2') } },
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float time, power, length; uniform vec3 hue; varying vec2 at;
        void main() {
          float across = abs(at.y - 0.5) * 2.0; float s = at.x * length;
          float line = exp(-across * across * 14.0);
          float beat = smoothstep(0.55, 1.0, sin(s * 0.22 - time * 2.2) * 0.5 + 0.5);
          float ends = smoothstep(0.0, 0.12, at.x) * smoothstep(1.0, 0.88, at.x);
          gl_FragColor = vec4(hue * line * (0.16 + 0.34 * beat) * power * ends, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, 5), material);
    mesh.position.set((p.x + q.x) / 2, 0, (p.y + q.y) / 2);
    mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(q.y - p.y, q.x - p.x), 'XYZ');
    mesh.renderOrder = 2;
    this.group.add(mesh);
    return { link, material, mesh };
  }

  /** The old gates keep the light they were built with. */
  dress(gates: string): void {
    const g = GATES[gates] ?? GATES.violet!;
    this.swirl.uniforms.hue!.value.set(g.swirl);
    (this.lights.material as THREE.MeshBasicMaterial).color.set(g.lamp);
    for (const l of this.lanes) if (!l.link.dormant) l.material.uniforms.hue!.value.set(g.lane);
  }

  /** `lit` gives seconds since a dead gate was seen to catch, or null while it is dark. */
  update(w: World, time: number, distance: number, lit: (link: string) => number | null): void {
    this.swirl.uniforms.time!.value = time;
    const spin = new THREE.Matrix4().makeRotationZ(time * 0.05);
    const m = new THREE.Matrix4();
    const wide = new THREE.Matrix4().makeScale(R * 0.95, R * 0.95, 1);
    // From far out a gate would shrink to nothing, and gates are how you read the map.
    const k = Math.max(1, Math.min(1.7, distance / 900));
    const grow = new THREE.Matrix4().makeScale(k, k, k);
    let n = 0;
    for (const g of this.small) {
      if (!w.sectors[g.from]!.discovered) continue;
      m.copy(g.at).multiply(grow);
      this.discs.setMatrixAt(n, m.clone().multiply(wide));
      m.multiply(spin);
      this.rings.setMatrixAt(n, m);
      this.lights.setMatrixAt(n, m);
      n++;
    }
    for (const mesh of [this.rings, this.lights, this.discs]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }

    const c = new THREE.Color();
    for (const g of this.dead) {
      g.node.visible = w.sectors[g.from]!.discovered;
      if (!g.node.visible) continue;
      const since = lit(g.link.id);
      const project = w.stations.find((s) => s.project?.link === g.link.id)?.project;
      const need = project ? WARE_IDS.reduce((sum, id) => sum + (project.need[id] ?? 0), 0) : 1;
      const share = project ? WARE_IDS.reduce((sum, id) => sum + (project.got[id] ?? 0), 0) / need : 0;
      const u = g.portal.uniforms;
      u.time!.value = time;
      u.open!.value = since === null ? 0 : smooth((since - 1.6) / 1.2);
      u.burst!.value = since !== null && since > 1.7 ? Math.exp(-(since - 1.7) * 1.4) : 0;
      if (since !== null) g.ring.rotation.z = 0.12 * since + 5 * smooth(since / 3);
      for (let i = 0; i < g.n; i++) {
        if (since === null) {
          // Each delivery wakes more of the ring. Until then, one lamp gutters.
          const on = (i + 0.5) / g.n < share;
          const gutter = i === 5 && Math.sin(time * 1.3) + Math.sin(time * 7.7) > 1.45 ? 1.6 : 0;
          c.set('#ffb347').multiplyScalar(on ? 3.2 + Math.sin(time * 2 + i) * 0.5 : gutter);
        } else c.set('#ffc36b').multiplyScalar(4);
        g.lamps.setColorAt(i, c);
      }
      g.lamps.instanceColor!.needsUpdate = true;
    }
    for (const l of this.lanes) {
      const known = w.sectors[l.link.a]!.discovered || w.sectors[l.link.b]!.discovered;
      l.mesh.visible = known && isOpen(l.link, w.lit) && (!l.link.dormant || (lit(l.link.id) ?? 0) > 2);
      l.mesh.scale.y = Math.max(1, Math.min(2.4, distance / 1100));
      l.material.uniforms.time!.value = time;
      l.material.uniforms.power!.value = 1.25;
    }
  }
}

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

const STONE: Record<RawId, string> = { ore: '#c98f6c', ice: '#8fd0ff', silicon: '#efe0c0', gas: '#b48cff', crystal: '#7ff4ff' };

let puff: THREE.PointsMaterial | null = null;
/** Gas has no edges: a bank of soft lights that drift with the belt. */
function cloud(rich: number, from: number, sweep: number): THREE.Points {
  if (!puff) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    // A handful of overlapping smudges along a bend: a wisp, where one round one would look like a lens flare.
    for (let i = 0; i < 46; i++) {
      const t = i / 45;
      const [x, y] = [26 + t * 76 + Math.sin(i * 7.3) * 9, 64 + Math.sin(t * 5.2) * 17 + Math.cos(i * 4.1) * 10];
      const r = 7 + (Math.sin(i * 2.7) + 1) * 8 * Math.sin(t * Math.PI);
      const fade = g.createRadialGradient(x, y, 0, x, y, r);
      fade.addColorStop(0, 'rgba(255,255,255,.13)');
      fade.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = fade;
      g.fillRect(0, 0, 128, 128);
    }
    puff = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 58, vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending });
  }
  const n = Math.round(130 * rich);
  const [at, tint] = [new Float32Array(n * 3), new Float32Array(n * 3)];
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = from + ((Math.random() + Math.random() + Math.random()) / 3) * sweep;
    const r = 72 + (Math.random() + Math.random() - 1) * 14;
    at.set([Math.cos(a) * r, (Math.random() - 0.5) * 12, Math.sin(a) * r], i * 3);
    c.set(STONE.gas).lerp(new THREE.Color('#5fd8ff'), Math.random() * 0.45).multiplyScalar(0.5 + Math.random() * 0.7);
    tint.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  return new THREE.Points(g, puff);
}

/** Ore, ice, silicon and the rest, in belts that say what a system is worth. */
export class Belts {
  readonly group = new THREE.Group();
  private belts: { id: SectorId; node: THREE.Group; spin: number }[] = [];

  constructor(w: World, rock: THREE.Material) {
    const lumps = [0, 1, 2].map((k) => {
      const g = new THREE.IcosahedronGeometry(1, 3);
      const p = g.attributes.position!;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize();
        const n = Math.sin(v.x * 3.1 + k * 2) * Math.cos(v.y * 2.7 + k) + 0.5 * Math.sin(v.z * 5.3 + v.x * 4 + k * 3);
        v.multiplyScalar(0.85 + n * 0.22);
        p.setXYZ(i, v.x * 1.25, v.y * 0.8, v.z);
      }
      g.computeVertexNormals();
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
      return g;
    });
    for (const id of sectorIds(w.galaxy)) {
      const def = defOf(w, id);
      const node = new THREE.Group();
      node.position.set(def.at.x, -14, def.at.y);
      (Object.entries(def.fields) as [RawId, number][]).forEach(([kind, rich], band, all) => {
        if (kind === 'gas') {
          node.add(cloud(rich, (band / all.length) * Math.PI * 2 + def.at.x, all.length > 2 ? 3 : 4.4));
          return;
        }
        const crystal = kind === 'crystal';
        const count = Math.round((crystal ? 34 : 62) * rich);
        const meshes = lumps.map((g) => new THREE.InstancedMesh(g, rock, Math.ceil(count / 3)));
        const m = new THREE.Matrix4();
        const c = new THREE.Color();
        for (let i = 0; i < count; i++) {
          const mesh = meshes[i % 3]!;
          // An arc, not a ring: denser towards its middle.
          const spread = (Math.random() + Math.random() + Math.random()) / 3;
          const a = (band / all.length) * Math.PI * 2 + spread * (all.length > 2 ? 3 : 4.4) + def.at.x;
          const r = 72 + (Math.random() + Math.random() - 1) * 13;
          const s = 0.5 + Math.random() ** 4 * 3.4;
          m.compose(
            new THREE.Vector3(Math.cos(a) * r, (Math.random() - 0.5) * 9, Math.sin(a) * r),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0)),
            // Crystal grows in needles.
            crystal ? new THREE.Vector3(s * 0.45, s * 1.7, s * 0.4) : new THREE.Vector3(s, s, s),
          );
          mesh.setMatrixAt(Math.floor(i / 3), m);
          c.set(STONE[kind]).multiplyScalar(kind === 'ice' ? 1.7 + Math.random() * 0.6 : crystal ? 2.4 + Math.random() * 1.6 : 0.85 + Math.random() * 0.35);
          mesh.setColorAt(Math.floor(i / 3), c);
        }
        meshes.forEach((mesh, k) => (mesh.count = Math.floor((count - k + 2) / 3)));
        node.add(...meshes);
      });
      this.group.add(node);
      this.belts.push({ id, node, spin: 0.004 + Math.random() * 0.004 });
    }
  }

  update(w: World, dt: number, distance: number): void {
    for (const b of this.belts) {
      b.node.visible = distance < 2600 && w.sectors[b.id]!.discovered;
      b.node.rotation.y += b.spin * dt;
    }
  }
}

/** Fire, sparks and shock rings. */
export class Blasts {
  readonly points: THREE.Points;
  private readonly max = 3600;
  private position = new Float32Array(this.max * 3);
  private velocity = new Float32Array(this.max * 3);
  private life = new Float32Array(this.max * 4);
  private tint = new Float32Array(this.max * 3);
  private next = 0;
  private material: THREE.ShaderMaterial;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    g.setAttribute('life', new THREE.BufferAttribute(this.life, 4));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { scale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 life; attribute vec3 tint; uniform float scale; varying vec3 col; varying float soft;
        void main() {
          float t = clamp(life.x / max(life.y, 0.001), 0.0, 1.0);
          float on = step(life.x, life.y) * step(0.001, life.y);
          col = mix(tint, tint * vec3(0.5, 0.15, 0.08), t) * (1.0 - t) * (1.0 - t) * on;
          soft = life.w;
          vec4 v = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * v;
          gl_PointSize = on * life.z * (soft > 0.5 ? 0.35 + t : 1.0 - t * 0.6) * scale / -v.z;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 col; varying float soft;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(col * (soft > 0.5 ? exp(-d * d * 3.5) : smoothstep(1.0, 0.0, d)), 1.0); }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  private spawn(x: number, y: number, z: number, speed: number, life: number, size: number, c: THREE.Color, soft: boolean): void {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const a = Math.random() * Math.PI * 2;
    const up = Math.random() * 2 - 1;
    const flat = Math.sqrt(1 - up * up);
    const v = speed * (0.3 + Math.random() * 0.9);
    this.position.set([x, y, z], i * 3);
    this.velocity.set([Math.cos(a) * flat * v, up * v * 0.6, Math.sin(a) * flat * v], i * 3);
    this.life.set([0, life * (0.6 + Math.random() * 0.7), size, soft ? 1 : 0], i * 4);
    c.toArray(this.tint, i * 3);
  }

  explode(x: number, z: number, hue: string, size = 1): void {
    const fire = new THREE.Color('#ffb066').multiplyScalar(2.4);
    const hot = new THREE.Color('#fff2d8').multiplyScalar(7);
    const own = new THREE.Color(hue).multiplyScalar(4);
    this.spawn(x, 1, z, 0, 0.35 * size, 30 * size, hot, true);
    for (let i = 0; i < 14 * size; i++) this.spawn(x, 1, z, 4 * size, 1.3, 8 * size, fire, true);
    for (let i = 0; i < 46 * size; i++) this.spawn(x, 1, z, 17 * size, 1.6, 0.9, i % 3 ? own : hot, false);
  }

  /** One rocket: a shell of sparks that all leave at the same speed, and a softer heart. */
  firework(x: number, y: number, z: number, hue: string): void {
    const own = new THREE.Color(hue).multiplyScalar(5);
    const pale = new THREE.Color('#fff2d8').multiplyScalar(6);
    this.spawn(x, y, z, 0, 0.4, 7, own, true);
    for (let i = 0; i < 110; i++) {
      const at = this.next;
      this.spawn(x, y, z, 1, 1.9, 1.25, i % 5 ? own : pale, false);
      const v = new THREE.Vector3().fromArray(this.velocity, at * 3).setLength(i % 5 ? 21 : 12);
      v.toArray(this.velocity, at * 3);
    }
  }

  update(dt: number, scale: number): void {
    this.material.uniforms.scale!.value = scale;
    const drag = Math.exp(-dt * 1.3);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i * 4]! > this.life[i * 4 + 1]!) continue;
      this.life[i * 4]! += dt;
      for (let k = 0; k < 3; k++) {
        this.velocity[i * 3 + k]! *= drag;
        this.position[i * 3 + k]! += this.velocity[i * 3 + k]! * dt;
      }
    }
    for (const a of Object.values(this.points.geometry.attributes)) (a as THREE.BufferAttribute).needsUpdate = true;
  }
}
