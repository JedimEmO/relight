import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FACTIONS } from '../sim/data';
import { peopleIn } from '../sim/colonies';
import { defOf, gateAt, sectorIds } from '../sim/nav';
import type { SectorId, Signal, World } from '../sim/types';
import type { Look } from '../foundation';
import type { Finished } from '../ui/endings';
import { Backdrop } from './backdrop';
import { Dressing, statueAt } from './dressing';
import { Fleet } from './fleet';
import { Hall } from './hall';
import { COLOURS } from './looks';
import { Planets } from './planets';
import { Territory } from './territory';
import { SUN, surface } from './textures';
import { Belts, Blasts, Crown, Gates, Stations, Wonders } from './works';

export const NEAR = 70;
export const FAR = 4300;
/** Distance and centre that show the whole map. */
const WHOLE = [0, 40, 3900] as const;

/** Eases towards where it is told to look. */
class Rig {
  x = 0; z = -130; distance = 1500;
  toX = 0; toZ = -114; toDistance = 440;
  speed = 3.2;
  /** Pixels the middle of the view sits right of, and above, the middle of the screen. */
  aside = 0; toAside = 0; lift = 0;
  shake = 0;
  /** Turns and tips the camera away from its usual angle. Only the director does this. */
  yaw = 0; tilt = 0;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  look(x: number, z: number, distance = this.toDistance): void {
    this.toX = THREE.MathUtils.clamp(x, -1450, 1450);
    this.toZ = THREE.MathUtils.clamp(z, -1150, 1250);
    this.toDistance = THREE.MathUtils.clamp(distance, NEAR, FAR);
  }

  update(dt: number, time: number): void {
    const k = 1 - Math.exp(-dt * this.speed);
    this.x += (this.toX - this.x) * k;
    this.z += (this.toZ - this.z) * k;
    this.distance *= (this.toDistance / this.distance) ** k;
    // Flatter up close for drama, steeper far out to read as a map.
    const pitch = THREE.MathUtils.lerp(0.72, 1.24, THREE.MathUtils.smoothstep(this.distance, 90, 1100)) + this.tilt;
    this.shake *= Math.exp(-dt * 1.6);
    const s = this.shake * this.distance * 0.012;
    this.camera.position.set(
      this.x + Math.sin(this.yaw) * Math.cos(pitch) * this.distance + Math.sin(time * 41) * s,
      Math.sin(pitch) * this.distance + Math.sin(time * 37 + 2) * s,
      this.z + Math.cos(this.yaw) * Math.cos(pitch) * this.distance,
    );
    this.camera.lookAt(this.x, 0, this.z);
    this.camera.near = this.distance * 0.08;
    this.camera.far = this.distance + 5200;
    this.aside += (this.toAside - this.aside) * (1 - Math.exp(-dt * 7));
    const { innerWidth: w, innerHeight: h } = window;
    this.camera.setViewOffset(w, h, -this.aside, this.lift, w, h);
  }
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(34, 1, 5, 6000);
  readonly rig = new Rig(this.camera);
  readonly fleet: Fleet;
  private scene = new THREE.Scene();
  private composer: EffectComposer;
  private pass: RenderPass;
  private hall: Hall | null = null;
  private hullMaterial: THREE.Material;
  private bloom: UnrealBloomPass;
  private backdrop: Backdrop;
  private planets: Planets;
  private territory: Territory;
  private crown: Crown;
  private wonders: Wonders;
  private stations: Stations;
  private gates: Gates;
  private belts: Belts;
  private blasts = new Blasts();
  private dressing: Dressing;
  private worn = '';
  private time = 0;
  /** People per system, for the lights on the planets. */
  private crowds = new Map<SectorId, number>();
  private counted = -1;
  /** Stage time each dead gate was seen to catch. */
  private litAt = new Map<string, number>();
  /** Systems to ring on the map: under the pointer, and chosen. */
  hover: SectorId | null = null;
  chosen: SectorId | null = null;
  private width = 1;
  private height = 1;

  constructor(canvas: HTMLCanvasElement, w: World) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.scene.environment = this.surroundings();
    this.scene.environmentIntensity = 0.75;

    const sun = new THREE.DirectionalLight('#fff0dc', 3.6);
    sun.position.copy(SUN).multiplyScalar(100);
    const bounce = new THREE.DirectionalLight('#8a74d8', 0.4);
    bounce.position.set(60, -20, -80);
    this.scene.add(sun, bounce);

    const hull = surface('hull', { side: THREE.DoubleSide });
    hull.normalScale.set(1.2, 1.2);
    this.hullMaterial = hull;
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.fleet = new Fleet(hull, glow);
    this.stations = new Stations(hull);
    this.gates = new Gates(w, hull);
    this.crown = new Crown(w, hull);
    this.wonders = new Wonders(hull);
    this.backdrop = new Backdrop(w);
    this.planets = new Planets(w);
    this.territory = new Territory(w);
    const rock = surface('rock', { metalness: 0 });
    this.belts = new Belts(w, rock);
    this.dressing = new Dressing(hull, glow, this.blasts);
    this.scene.add(
      this.backdrop.group, this.planets.group, this.territory.mesh, this.belts.group,
      this.gates.group, this.stations.group, this.crown.group, this.wonders.group, this.fleet.group, this.dressing.group, this.blasts.points,
    );
    for (const id of w.lit) this.litAt.set(id, -60);

    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.pass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.pass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.62, 0.75, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.fleet.sync(w);
  }

  /** A small painted room so bare metal has something to reflect. */
  private surroundings(): THREE.Texture {
    const room = new THREE.Scene();
    const panel = (color: string, power: number, at: [number, number, number], size: number) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }));
      m.position.set(...at);
      room.add(m);
    };
    room.background = new THREE.Color('#0d0a1a');
    panel('#ffe9cf', 9, [-14, 10, 6], 4);
    panel('#6a5ab0', 1.5, [12, 4, -12], 7);
    panel('#c8506a', 1.4, [-10, -8, -12], 6);
    panel('#2aa79a', 1.4, [13, -6, 10], 6);
    const maker = new THREE.PMREMGenerator(this.renderer);
    const map = maker.fromScene(room, 0.03).texture;
    maker.dispose();
    return map;
  }

  private resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  /** Puts on what the wardrobe says. Cheap to call when nothing changed. */
  dress(look: Look): void {
    const key = `${Object.values(look).filter((v) => typeof v === 'string').join()}|${[...look.worlds].join()}`;
    if (key === this.worn) return;
    this.worn = key;
    // Every chart and panel reads our colour from the same place as the map.
    FACTIONS.player.color = COLOURS[look.colours] ?? COLOURS.lamp!;
    this.fleet.dress(look.hull, look.wake);
    this.territory.recolour();
    this.gates.dress(look.gates);
    this.backdrop.dress(look.sky);
    this.dressing.dress(look.worlds);
  }

  /** Builds the hall from the finished games, or clears it away. */
  visitHall(finished: Finished[] | null, statue = 0): void {
    this.hall?.dispose();
    this.hall = finished && new Hall(this.scene.environment!, this.hullMaterial, finished, statue);
    this.pass.scene = this.hall?.scene ?? this.scene;
  }

  private following: { id: number; since: number } | null = null;
  /** Stays with a ship for a while, or until somebody takes the wheel. */
  follow(id: number): void {
    this.following = { id, since: performance.now() };
  }

  showCapital(w: World): void {
    const { x, y } = defOf(w, this.dressing.seat(w) ?? 'lantern').at;
    this.following = null;
    this.rig.look(x, y - 12, 300);
  }

  /** Lets some off now, and goes to look. */
  fireworks(w: World): void {
    const { x, y } = defOf(w, this.dressing.fireworks(w, this.time)).at;
    this.steeredAt = -1e9;
    this.show(x, y, 330, 8);
  }

  /** Plays what just happened. `quiet` skips the noise of a fast-forward. */
  react(w: World, signals: Signal[], quiet: boolean): void {
    const seen = (id: SectorId) => w.sectors[id]!.discovered;
    for (const s of signals) {
      if (s.type === 'ignite') this.litAt.set(s.link, quiet ? this.time - 60 : this.time);
      if (quiet) continue;
      if (s.type === 'explosion') this.blasts.explode(s.x, s.y, FACTIONS[s.owner].color, s.big ? 2 : 1);
      if (s.type === 'boarded') this.blasts.explode(s.x, s.y, FACTIONS[s.by].color, 0.5);
      if (s.type === 'claim' || (s.type === 'capture' && s.by === 'player')) {
        const { x, y } = defOf(w, s.sector).at;
        this.territory.shockwave(x, y, this.time);
        this.show(x, y, 420, 5);
      }
      if (s.type === 'work') {
        const { x, y } = defOf(w, s.sector).at;
        this.show(x, y - 30, 300, 7);
        setTimeout(() => this.territory.shockwave(x, y, this.time), 1800);
      }
      if (s.type === 'crown') {
        const { x, y } = defOf(w, 'hollow').at;
        this.rig.shake = 0.6;
        this.show(x, y - 30, 330, 7);
        setTimeout(() => this.territory.shockwave(x, y, this.time), 1800);
      }
      if (s.type === 'statue') {
        const { x, z } = statueAt(w);
        this.show(x, z, 190, 6);
        setTimeout(() => this.territory.shockwave(x, z, this.time), 1200);
        if (this.dressing.festive) this.dressing.fireworks(w, this.time + 1.2, 'lantern');
      }
      if (this.dressing.festive && ((s.type === 'event' && s.event.kind === 'peace' && / peace/.test(s.event.text)) || s.type === 'victory')) this.dressing.fireworks(w, this.time + 1);
      if (s.type === 'victory') {
        const { x, y } = defOf(w, s.id === 'crown' ? 'hollow' : 'lantern').at;
        this.rig.speed = 0.7;
        // Low enough that the ending's text sits under the star, not over it.
        if (s.id === 'crown') this.rig.look(x, y + 45, 400);
        else this.whole();
        [0, 900, 1800].forEach((ms) => setTimeout(() => this.territory.shockwave(x, y, this.time), ms));
        setTimeout(() => (this.rig.speed = 3.2), 9000);
      }
      if (s.type === 'ignite') {
        const link = w.galaxy.links.find((l) => l.id === s.link)!;
        const near = seen(link.a) ? link.a : link.b;
        if (!seen(near)) continue;
        const at = gateAt(w.galaxy, near, near === link.a ? link.b : link.a);
        const mine = s.by === 'player';
        if (mine) {
          this.rig.speed = 1.3;
          this.rig.look(at.x, at.y - 4, 150);
        }
        setTimeout(() => {
          this.territory.shockwave(at.x, at.y, this.time);
          this.blasts.explode(at.x, at.y, mine ? '#ffb347' : FACTIONS.swarm.color, 3);
          if (mine) this.rig.shake = 1;
        }, 1700);
        if (mine) {
          const far = defOf(w, near === link.a ? link.b : link.a).at;
          setTimeout(() => this.rig.look((at.x + far.x) / 2, (at.y + far.y) / 2, 760), 4600);
          setTimeout(() => (this.rig.speed = 3.2), 8500);
        }
      }
    }
    this.fleet.sync(w);
  }

  drawHall(dt: number, stop: number, aside: number): void {
    this.time += dt;
    this.hall?.update(this.camera, this.time, dt, stop, aside, this.width, this.height);
    this.composer.render(dt);
  }

  /** Steps back until every system is in view. */
  whole(): void {
    const [x, z, distance] = WHOLE;
    this.rig.look(x, z, distance * Math.min(1.1, Math.max(1, 1.1 / this.camera.aspect)));
  }

  /** Drifts over to something worth seeing, unless the player is busy steering. */
  private show(x: number, z: number, distance: number, seconds: number): void {
    if (performance.now() - this.steeredAt < 4000) return;
    this.rig.speed = 1.6;
    this.rig.look(x, z, distance);
    setTimeout(() => (this.rig.speed = 3.2), seconds * 1000);
  }
  /** When the player last moved the camera by hand. */
  steeredAt = -1e9;

  /** `t` runs 0..1 between the last tick and the next. */
  draw(w: World, dt: number, t: number): void {
    this.time += dt;
    const { time, rig } = this;
    if (this.following) {
      const { id, since } = this.following;
      const v = this.fleet.views.get(id);
      if (v && !v.jumping && this.steeredAt < since && performance.now() - since < 14000) rig.look(v.x, v.z, 105);
      else this.following = null;
    }
    rig.update(dt, time);
    const far = THREE.MathUtils.smoothstep(rig.distance, 260, 900);
    this.backdrop.update(time, rig.x, rig.z, rig.distance, this.width / this.height, this.renderer.getPixelRatio());
    if (w.tick !== this.counted) {
      this.counted = w.tick;
      if (w.tick % 5 === 0 || !this.crowds.size) for (const id of sectorIds(w.galaxy)) this.crowds.set(id, peopleIn(w, id));
    }
    this.planets.update(time, dt, (id) => w.sectors[id]!.discovered, (id) => this.crowds.get(id) ?? 0);
    this.territory.update(this.renderer, w, time, dt, far, this.hover, this.chosen);
    this.belts.update(w, dt, rig.distance);
    this.gates.update(w, time, rig.distance, (id) => (this.litAt.has(id) ? time - this.litAt.get(id)! : null));
    this.crown.update(w, time, dt);
    this.wonders.update(w, time);
    this.stations.update(w, time, rig.distance);
    this.fleet.update(time, dt, t, rig.distance);
    const sharp = this.height * this.renderer.getPixelRatio() * 1.6;
    this.dressing.update(w, time, rig.distance, sharp);
    this.blasts.update(dt, sharp);
    this.composer.render(dt);
  }

  /** Screen position of a point on the map, or null when behind the camera. */
  project(x: number, z: number, y = 0): { x: number; y: number } | null {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height };
  }

  /** Map point under a screen position. */
  ground(px: number, py: number): { x: number; z: number } {
    const v = new THREE.Vector3((px / this.width) * 2 - 1, -(py / this.height) * 2 + 1, 0.5).unproject(this.camera);
    v.sub(this.camera.position);
    const k = -this.camera.position.y / Math.min(-0.01, v.y);
    return { x: this.camera.position.x + v.x * k, z: this.camera.position.z + v.z * k };
  }
}
