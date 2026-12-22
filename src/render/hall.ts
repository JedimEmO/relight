import * as THREE from 'three';
import { heightOf, stageOf } from '../sim/finery';
import { ORIGIN_IDS } from '../sim/origins';
import type { OriginId, VictoryId } from '../sim/types';
import type { Finished } from '../ui/endings';
import { statue } from './dressing';
import { arc, ball, box, Kit, ring, tube, wedge } from './kit';
import { corsair, freighter, gate, hoop, nest, station } from './models';

export type Stop = { kind: 'ending'; id: VictoryId } | { kind: 'origin'; id: OriginId } | { kind: 'statue' };
/** Twelve alcoves in a circle, with whoever visits in the middle. */
export const STOPS: Stop[] = [
  ...(['crown', 'concord', 'dominion', 'dawn', 'toll', 'exchange'] as VictoryId[]).map((id) => ({ kind: 'ending', id }) as const),
  { kind: 'statue' },
  ...ORIGIN_IDS.map((id) => ({ kind: 'origin', id }) as const),
];

const FLAGS = ['#ff7350', '#3fd9b8', '#ee6fd0', '#6d94ff'];
const [GOLD, PALE, STONE] = ['#e0b060', '#cfd0dc', '#6b6578'];
const HALF = Math.PI / 2;
/** For the few things seen from close enough to count the corners. */
const round = (r: number) => new THREE.IcosahedronGeometry(r, 6);

const PRIZES: Record<VictoryId, () => Kit> = {
  crown: () => {
    const k = new Kit().glow(round(1.5), '#ffa030', 1.5);
    [[0.3, 0.2, 0], [1.3, 0.5, 0.4], [0.7, -0.9, 0.9]].forEach((turn, i) => k.add(hoop(49), { scale: 0.047 + i * 0.008, turn: turn as [number, number, number] }));
    return k;
  },
  concord: () => {
    const k = new Kit().hull(tube(2.7, 0.35, 32), '#8d7458', { at: [0, -0.6, 0] }).hull(tube(0.7, 2, 12), STONE, { at: [0, -1.7, 0] }).glow(ball(0.42), '#fff2d8', 1.8, { at: [0, 0.6, 0] });
    FLAGS.forEach((hue, i) => {
      const a = (i / 4) * Math.PI * 2 + 0.6;
      const [x, z] = [Math.cos(a) * 2.3, Math.sin(a) * 2.3];
      k.hull(tube(0.05, 4, 6), PALE, { at: [x, 1.4, z] }).hull(wedge(1.5, 0.05, 0.5, 1), '#ffffff', { at: [x + 0.75, 2.8, z], turn: [HALF, 0, 0] }).glow(wedge(1.4, 0.09, 0.45, 0.92), hue, 1.2, { at: [x + 0.75, 2.8, z], turn: [HALF, 0, 0] });
    });
    return k;
  },
  dominion: () => {
    const k = new Kit().hull(tube(0.16, 7, 8), GOLD, { at: [0, 0.6, 0] }).hull(wedge(1.3, 0.12, 0.02, 0.7), GOLD, { at: [0, 4.6, 0], turn: [0, 0, HALF] }).hull(box(3.6, 0.16, 0.16), GOLD, { at: [0, 3.2, 0] });
    k.hull(box(3.1, 4, 0.06), '#5b3c1c', { at: [0, 1.1, 0] });
    // Twelve systems, and the lanes between them.
    const at = [[-1, 2.5], [0, 2.7], [1, 2.4], [-0.6, 1.8], [0.5, 1.7], [-1.1, 1.1], [0, 1], [1.1, 1.2], [-0.5, 0.3], [0.7, 0.4], [-0.9, -0.4], [0.3, -0.5]] as const;
    at.forEach(([x, y], i) => {
      k.glow(ball(0.13), '#ffdf94', 5, { at: [x, y, 0.08] }).glow(ball(0.13), '#ffdf94', 5, { at: [x, y, -0.08] });
      const next = at[(i + 3) % 12]!;
      const [dx, dy] = [next[0] - x, next[1] - y];
      if (i < 9) k.glow(box(Math.hypot(dx, dy), 0.03, 0.14), '#ffdf94', 1.6, { at: [x + dx / 2, y + dy / 2, 0], turn: [0, 0, Math.atan2(dy, dx)] });
    });
    return k;
  },
  dawn: () => {
    const k = new Kit().glow(round(1.7), '#ffb060', 1.15, { at: [0, 1.5, -0.6] });
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI;
      k.glow(wedge(1.6 + (i % 2) * 0.8, 0.07, 0.04, 0.4), '#ff9a50', 1.1, { at: [Math.cos(a) * 3.1, 1.5 + Math.sin(a) * 3.1, -0.6], turn: [0, 0, a] });
    }
    const dead = new Kit().add(nest(), { scale: 0.2, at: [0, -0.8, 0.6], turn: [0.3, 0.4, 0.2] });
    // Its own lights are out.
    return k.addHull(dead);
  },
  toll: () => {
    const k = new Kit().add(corsair(), { scale: 0.95, at: [0, 1.7, 0], turn: [0, 0.5, 0.25] });
    for (let i = 0; i < 13; i++) k.hull(box(0.95, 0.75, 0.95), ['#a9674a', '#8a8a9c', '#5c5566', '#b08a4a'][i % 4]!, { at: [((i * 7) % 9) * 0.5 - 2, -2 + (i > 8 ? 0.8 : 0), ((i * 5) % 7) * 0.5 - 1.5], turn: [0, i * 0.9, 0] });
    return k;
  },
  exchange: () => {
    const k = new Kit().hull(tube(0.2, 6, 10), GOLD, { at: [0, 0.2, 0] }).hull(tube(1.3, 0.4, 24), GOLD, { at: [0, -2.7, 0] }).hull(box(5.4, 0.22, 0.22), GOLD, { at: [0, 3, 0], turn: [0, 0, -0.16] }).hull(ball(0.38), GOLD, { at: [0, 3.2, 0] });
    for (const [x, y] of [[-2.6, 0.7], [2.6, -0.1]] as const) {
      for (const d of [-0.7, 0.7]) k.hull(tube(0.025, 2.7, 5), PALE, { at: [x + d * 0.5, y + 1.35, 0], turn: [0, 0, d * 0.42] });
      k.hull(tube(1.25, 0.16, 28, 1.35), GOLD, { at: [x, y, 0] });
    }
    for (let i = 0; i < 16; i++) k.hull(tube(0.34, 0.11, 14), '#ffd070', { at: [2.6 + Math.cos(i * 2.4) * 0.6, 0.05 + Math.floor(i / 4) * 0.12, Math.sin(i * 2.4) * 0.6] });
    k.glow(round(0.55), '#ffcf7a', 1.3, { at: [-2.6, 1.3, 0] });
    return k;
  },
};

const KEEPSAKES: Record<OriginId, () => Kit> = {
  captain: () => new Kit().add(freighter(), { scale: 1.35, turn: [0, 0.6, 0.12] }),
  privateer: () => {
    const k = new Kit();
    for (const s of [-1, 1]) k.hull(wedge(6, 0.14, 0.04, 0.5), PALE, { turn: [0, 0, HALF + s * 0.7] }).hull(arc(0.6, 0.85, 3.4, 0.3), GOLD, { at: [s * 1.85, -2.2, 0], turn: [0, 0, s * 0.7 - HALF] });
    return k.glow(ball(0.24), '#ff2f62', 5);
  },
  heir: () => {
    const k = new Kit().hull(ring(2.1, 0.22, 8, 48), GOLD, { at: [0, -0.6, 0], turn: [HALF, 0, 0] });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const tall = i % 2 ? 1.5 : 2.4;
      k.hull(wedge(tall, 0.16, 0.04, 0.75), GOLD, { at: [Math.cos(a) * 2.1, -0.6 + tall / 2, Math.sin(a) * 2.1], turn: [0, -a - HALF, HALF] }).glow(ball(0.17), FLAGS[i % 4]!, 4, { at: [Math.cos(a) * 2.1, -0.4 + tall, Math.sin(a) * 2.1] });
    }
    return k;
  },
  keeper: () => new Kit().add(gate(2.5, true)).glow(ball(0.5), '#ffb347', 5),
  steward: () => new Kit().add(station([{ id: 'habitat' }, { id: 'farm' }] as Parameters<typeof station>[0], '#ffdf94'), { scale: 0.24, turn: [0.35, 0.4, 0] }),
};

const ROUND = 27;

/** Where finished games are kept. Drawn instead of the galaxy, by the same renderer. */
export class Hall {
  readonly scene = new THREE.Scene();
  private spot = new THREE.SpotLight('#ffe2b8', 1500, 60, 0.42, 0.7, 1.7);
  private turning: THREE.Object3D[] = [];
  private angle = 0;

  constructor(environment: THREE.Texture, hull: THREE.Material, finished: Finished[], paid: number) {
    this.scene.environment = environment;
    this.scene.environmentIntensity = 0.42;
    this.scene.background = new THREE.Color('#05030c');
    this.scene.fog = new THREE.Fog('#05030c', 34, 74);
    this.scene.add(new THREE.HemisphereLight('#8f7dff', '#1a1030', 0.5), this.spot, this.spot.target);

    const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 64), new THREE.MeshStandardMaterial({ color: '#1a1428', metalness: 0.55, roughness: 0.34 }));
    floor.rotation.x = -HALF;
    this.scene.add(floor);
    const light = new THREE.MeshBasicMaterial({ vertexColors: true });
    const dark = new THREE.MeshStandardMaterial({ color: '#171122', metalness: 0.3, roughness: 0.85 });

    const room = new Kit();
    for (const r of [9, ROUND - 6.4]) room.glow(ring(r, 0.045, 4, 160), '#ffcf7a', 1.6, { at: [0, 0.05, 0], turn: [HALF, 0, 0] });
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * Math.PI * 2;
      const at = (d: number, y: number): [number, number, number] => [Math.sin(a) * d, y, -Math.cos(a) * d];
      room.hull(tube(1.15, 22, 10, 0.95), '#4a4260', { at: at(ROUND + 5, 11) }).hull(tube(1.7, 1.2, 10), '#6b6578', { at: at(ROUND + 5, 0.6) });
      room.glow(box(0.16, 13, 0.16), '#8f7dff', 0.32, { at: at(ROUND + 3.8, 9) });
    }
    room.hull(ring(ROUND + 5, 0.9, 6, 96), '#4a4260', { at: [0, 20, 0], turn: [HALF, 0, 0] });
    const built = room.build();
    this.scene.add(new THREE.Mesh(built.hull, hull), new THREE.Mesh(built.glow, light));

    STOPS.forEach((stop, i) => {
      const a = (i / STOPS.length) * Math.PI * 2;
      const node = new THREE.Group();
      node.position.set(Math.sin(a) * ROUND, 0, -Math.cos(a) * ROUND);
      node.rotation.y = -a;
      const won = stop.kind === 'statue' ? stageOf(paid) > 0 : finished.some((f) => (stop.kind === 'ending' ? f.ending : f.origin) === stop.id);
      const plinth = new Kit().hull(tube(3.6, 0.7, 8), '#474558', { at: [0, 0.35, 0] }).hull(tube(2.9, 2.1, 8, 2.6), '#6b6578', { at: [0, 1.7, 0] });
      if (won) for (let k = 0; k < 8; k++) {
        const b = ((k + 0.5) / 8) * Math.PI * 2;
        plinth.glow(box(0.06, 0.09, 1.9), '#ffcf7a', 1.7, { at: [Math.cos(b) * 3.35, 0.74, Math.sin(b) * 3.35], turn: [0, -b, 0] });
      }
      const p = plinth.build();
      node.add(new THREE.Mesh(p.hull, hull), new THREE.Mesh(p.glow, light));
      const prize = new THREE.Group();
      if (stop.kind === 'statue') {
        if (won) {
          const s = statue(Math.min(4, stageOf(paid)), 0.28);
          s.scale.setScalar(0.42 + 0.05 * Math.min(3, Math.log10(heightOf(paid) / 50)));
          prize.add(s);
        }
        prize.position.y = 5.4;
      } else {
        const kit = (stop.kind === 'ending' ? PRIZES[stop.id] : KEEPSAKES[stop.id])().build();
        prize.add(new THREE.Mesh(kit.hull, won ? hull : dark));
        if (won) prize.add(new THREE.Mesh(tinted(kit.glow), light));
        prize.position.y = 6;
        if (stop.kind === 'origin') prize.scale.setScalar(0.82);
      }
      this.turning.push(prize);
      node.add(prize);
      if (won) node.add(beam());
      this.scene.add(node);
    });
  }

  /** Looks at one alcove, turning the short way round. */
  update(camera: THREE.PerspectiveCamera, time: number, dt: number, stop: number, aside: number, width: number, height: number): void {
    const goal = (stop / STOPS.length) * Math.PI * 2;
    const turn = ((goal - this.angle + Math.PI * 5) % (Math.PI * 2)) - Math.PI;
    this.angle += turn * (1 - Math.exp(-dt * 3.2));
    const a = this.angle + Math.sin(time * 0.13) * 0.02;
    // A tall window sees less to the sides, so step back.
    const back = 3 + Math.max(0, 1.2 - width / height) * 14;
    camera.position.set(-Math.sin(a) * back, 6.4 + Math.sin(time * 0.19) * 0.25, Math.cos(a) * back);
    camera.lookAt(Math.sin(a) * ROUND, 5.6, -Math.cos(a) * ROUND);
    camera.near = 0.5;
    camera.far = 200;
    // On a phone the words take the lower half.
    camera.setViewOffset(width, height, -aside, width > 1000 ? 0 : height * 0.13, width, height);
    this.spot.position.set(Math.sin(a) * (ROUND - 9), 19, -Math.cos(a) * (ROUND - 9));
    this.spot.target.position.set(Math.sin(a) * ROUND, 4, -Math.cos(a) * ROUND);
    this.turning.forEach((p, i) => (p.rotation.y = time * 0.16 + i));
  }

  dispose(): void {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}

/** Ship lights are painted white and left to whoever flies them. In here they burn warm. */
function tinted(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = g.attributes.color;
  if (c) for (let i = 0; i < c.count; i++) if (c.getX(i) > 1 && c.getX(i) === c.getY(i) && c.getY(i) === c.getZ(i)) c.setXYZ(i, c.getX(i), c.getX(i) * 0.75, c.getX(i) * 0.4);
  return g;
}

const BEAM = new THREE.ShaderMaterial({
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'varying float up; varying vec3 n, eye; void main() { up = uv.y; vec4 v = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); eye = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
  fragmentShader: 'varying float up; varying vec3 n, eye; void main() { float face = abs(dot(normalize(n), eye)); gl_FragColor = vec4(vec3(1.0, 0.80, 0.50) * (0.02 + 0.10 * up * up) * face * face, 1.0); }',
});
function beam(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 4.2, 17, 32, 1, true), BEAM);
  m.position.y = 11;
  m.renderOrder = 4;
  return m;
}
