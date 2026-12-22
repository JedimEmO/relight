import * as THREE from 'three';
import { sectorIds } from '../sim/nav';
import type { SectorDef, SectorId, World } from '../sim/types';
import { SUN, clouds, stream } from './textures';

interface Look {
  radius: number;
  air: string;
  airPower: number;
  glow: string;
  glowPower: number;
  /** Sunlight multiplier. Pale worlds need less. */
  sunny?: number;
  bands?: boolean;
  /** Texture repeats across the globe. */
  scale: number;
}

const LOOKS: Record<string, Look> = {
  ember: { radius: 38, air: '#ff7a4a', airPower: 0.7, glow: '#ff5a1c', glowPower: 3.4, scale: 0.42 },
  slag: { radius: 32, air: '#e8a070', airPower: 0.4, glow: '#ffc27a', glowPower: 1.6, scale: 0.42 },
  giant: { radius: 46, air: '#ffd0a0', airPower: 0.55, glow: '#000000', glowPower: 0, bands: true, scale: 1, sunny: 0.62 },
  ocean: { radius: 38, air: '#6fc4ff', airPower: 0.95, glow: '#ffd28a', glowPower: 2.2, scale: 0.34 },
  frost: { radius: 33, air: '#bfe6ff', airPower: 0.7, glow: '#9fe0ff', glowPower: 1.5, scale: 0.42, sunny: 0.66 },
  barren: { radius: 26, air: '#a79fb5', airPower: 0.12, glow: '#000000', glowPower: 0, scale: 0.42 },
  shallows: { radius: 35, air: '#7ff0d8', airPower: 0.8, glow: '#000000', glowPower: 0, scale: 0.38 },
  hollow: { radius: 36, air: '#ffb45e', airPower: 1.2, glow: '#ff9b2f', glowPower: 7, scale: 0.36 },
  dune: { radius: 34, air: '#f0c890', airPower: 0.5, glow: '#ffc27a', glowPower: 1.6, scale: 0.4, sunny: 0.85 },
  jungle: { radius: 36, air: '#8fe8c0', airPower: 0.85, glow: '#ffd28a', glowPower: 1.8, scale: 0.36 },
  toxic: { radius: 33, air: '#c8f05a', airPower: 0.9, glow: '#d8ff5a', glowPower: 1.6, scale: 0.4 },
  crystal: { radius: 31, air: '#f0a8ff', airPower: 0.75, glow: '#ff9cf8', glowPower: 3.2, scale: 0.4, sunny: 0.7 },
  bluegiant: { radius: 47, air: '#8fc0ff', airPower: 0.7, glow: '#000000', glowPower: 0, bands: true, scale: 1, sunny: 0.72 },
};

const VERTEX = /* glsl */ `
  varying vec3 local, normalW, worldAt;
  void main() {
    local = normalize(position);
    normalW = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    worldAt = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

/** Triplanar over ashlar's tileable maps: no seam and no pole to pinch. */
const SURFACE = /* glsl */ `
  uniform sampler2D albedo, facts, clouds;
  uniform vec3 sun, air, glow; uniform float airPower, glowPower, scale, time, shown; uniform bool bands; uniform float sunny, shade, people;
  uniform mat3 spin;
  varying vec3 local, normalW, worldAt;

  vec4 tri(sampler2D map, vec3 p, vec3 w) {
    return texture2D(map, p.zy) * w.x + texture2D(map, p.xz) * w.y + texture2D(map, p.xy) * w.z;
  }

  void main() {
    vec3 w = pow(abs(local), vec3(7.0)); w /= w.x + w.y + w.z;
    vec3 p = local * scale + 0.37 + shade * vec3(5.3, 9.1, 3.7);
    vec3 base, bump = vec3(0.0); vec3 fact;
    if (bands) {
      float lon = atan(local.z, local.x) / 6.28318530718;
      vec2 uv = vec2(lon * 2.0 + shade, asin(clamp(local.y, -1.0, 1.0)) / 3.14159 * 0.85);
      // The seam sits where longitude wraps; explicit gradients hide it.
      vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x = fract(dx.x + 0.5) - 0.5; dy.x = fract(dy.x + 0.5) - 0.5;
      base = textureGrad(albedo, uv, dx, dy).rgb; fact = vec3(0.0);
      // Longitude bunches up at the poles, so calm them to their mean colour.
      base = mix(base, textureLod(albedo, uv, 9.0).rgb * 0.8, smoothstep(0.72, 0.95, abs(local.y)));
    } else {
      base = tri(albedo, p, w).rgb;
      fact = tri(facts, p, w).rgb;
      float e = 0.0022 * scale / 0.4;
      float hx = tri(facts, p + vec3(e, 0.0, 0.0), w).r - fact.r;
      float hy = tri(facts, p + vec3(0.0, e, 0.0), w).r - fact.r;
      float hz = tri(facts, p + vec3(0.0, 0.0, e), w).r - fact.r;
      bump = normalize(spin[0]) * hx + normalize(spin[1]) * hy + normalize(spin[2]) * hz;
    }
    // Two worlds from one texture should not look like twins.
    base *= mix(vec3(1.0), vec3(1.12, 0.98, 0.90) * step(0.5, shade) + vec3(0.92, 1.0, 1.12) * step(shade, 0.5), abs(shade - 0.5) * 1.6);
    vec3 n = normalize(normalW - (bump - normalW * dot(bump, normalW)) * 9.0);
    vec3 v = normalize(cameraPosition - worldAt);
    float facing = dot(normalW, sun);
    float day = clamp(dot(n, sun), 0.0, 1.0) * smoothstep(-0.12, 0.2, facing);
    vec3 col = base * day * vec3(1.95, 1.85, 1.72) * sunny;
    // A breath of light on the night side keeps the globe round.
    col += base * (0.030 + 0.03 * clamp(n.y, 0.0, 1.0)) * mix(vec3(0.7, 0.6, 1.3), air, 0.4);
    float spec = pow(clamp(dot(reflect(-sun, normalW), v), 0.0, 1.0), 90.0) * fact.b * step(0.0, facing);
    col += spec * vec3(1.5, 1.3, 1.0) * 0.32;
    float night = smoothstep(0.22, -0.12, facing);
    float always = glowPower > 3.0 ? 1.0 : 0.0;
    float pulse = 0.85 + 0.15 * sin(time * 0.7 + local.x * 9.0 + local.z * 7.0);
    col += glow * glowPower * pow(fact.g, always > 0.5 ? 2.2 : 1.0) * max(night, always * 0.5) * pulse;
    // Towns: a scatter of lamps along the coastlines of a noise field, spreading as people arrive.
    if (people > 0.001) {
      float land = tri(clouds, local * 0.55 + shade * 3.1, w).r;
      float spread = smoothstep(0.64 - people * 0.22, 0.76 - people * 0.14, land);
      // Lamps sit anywhere in their cell and come in all sizes, or it reads as a grid.
      float lamp = 0.0, pick = 0.0;
      for (int i = 0; i < 2; i++) {
        vec3 cell = local * (i == 0 ? 44.0 : 83.0) + float(i) * 17.3;
        vec3 seed = fract(sin(vec3(dot(floor(cell), vec3(12.9898, 78.233, 37.719)), dot(floor(cell), vec3(39.346, 11.135, 83.155)), dot(floor(cell), vec3(73.156, 52.235, 9.151)))) * 43758.5453);
        float size = 0.12 + 0.22 * seed.x * seed.x;
        lamp += smoothstep(size, 0.0, length(fract(cell) - 0.3 - 0.4 * seed)) * step(0.35, seed.y) * (0.4 + 1.2 * seed.z);
        pick = seed.z;
      }
      float glowing = tri(clouds, local * 2.3 + 0.7, w).g;
      vec3 street = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.88, 0.66), pick);
      col += street * spread * smoothstep(0.12, -0.10, facing) * (lamp * 2.4 + glowing * glowing * 0.5) * (0.5 + people * 0.5);
    }
    float cloud = smoothstep(0.52, 0.78, tri(clouds, local * 0.8 + vec3(time * 0.0015, 0.0, 0.0), w).r) * min(airPower, 0.9);
    if (!bands && airPower > 0.45 && glowPower < 3.0) col = mix(col, vec3(1.6) * clamp(facing, 0.03, 1.0), cloud * 0.75);
    float rim = pow(1.0 - clamp(dot(normalW, v), 0.0, 1.0), 3.0);
    col += air * rim * airPower * (0.10 + 1.1 * smoothstep(-0.25, 0.7, facing));
    // Unseen worlds show only the edge the sun catches.
    vec3 unseen = vec3(0.012, 0.009, 0.026) + vec3(0.16, 0.13, 0.30) * rim * smoothstep(-0.1, 0.8, facing);
    gl_FragColor = vec4(mix(unseen, col, shown), 1.0);
  }`;

const AIR = /* glsl */ `
  uniform vec3 sun, air; uniform float airPower, shown;
  varying vec3 local, normalW, worldAt;
  void main() {
    vec3 v = normalize(cameraPosition - worldAt);
    float depth = clamp(-dot(normalW, v), 0.0, 1.0);
    float lit = smoothstep(-0.45, 0.6, dot(normalW, sun));
    gl_FragColor = vec4(air * pow(depth, 3.2) * airPower * (0.08 + 1.7 * lit) * shown, 1.0);
  }`;

const RING = /* glsl */ `
  uniform sampler2D clouds; uniform vec3 dust; uniform float inner, outer, shown; uniform vec3 sun, centre; uniform float radius;
  varying vec3 local, normalW, worldAt; varying vec2 flat2;
  void main() {
    float r = length(flat2); float t = (r - inner) / (outer - inner);
    float bands = texture2D(clouds, vec2(t * 0.9, 0.23)).g * 0.6 + texture2D(clouds, vec2(t * 3.7, 0.71)).b * 0.4;
    float a = smoothstep(0.38, 0.66, bands) * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.88, t);
    vec3 from = worldAt - centre; float along = dot(from, sun);
    float shade = along < 0.0 ? smoothstep(radius * 0.93, radius * 1.04, length(from - sun * along)) : 1.0;
    gl_FragColor = vec4(dust * 0.50 * shown, a * 0.66 * (0.10 + 0.9 * shade));
  }`;

interface Body {
  id: SectorId; planet: string; body: THREE.Mesh; tilt: number; shown: number;
  skin: THREE.ShaderMaterial; materials: THREE.ShaderMaterial[]; nodes: THREE.Object3D[];
}

export class Planets {
  readonly group = new THREE.Group();
  private worlds: Body[] = [];

  constructor(w: World) {
    const globe = new THREE.SphereGeometry(1, 96, 64);
    const sky = new THREE.SphereGeometry(1.16, 64, 40);
    for (const id of sectorIds(w.galaxy)) {
      const def = w.galaxy.sectors[id]!;
      const look = LOOKS[def.planet]!;
      const { x, y, z, radius } = globeOf(def);
      const shared = {
        sun: { value: SUN }, air: { value: new THREE.Color(look.air) }, airPower: { value: look.airPower }, shown: { value: 0 },
      };
      const skin = new THREE.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: SURFACE,
        uniforms: {
          ...shared, albedo: { value: null }, facts: { value: null }, clouds: { value: clouds },
          glow: { value: new THREE.Color(look.glow) }, glowPower: { value: look.glowPower }, scale: { value: look.scale }, shade: { value: def.shade }, people: { value: 0 },
          time: { value: 0 }, bands: { value: !!look.bands }, sunny: { value: look.sunny ?? 1 }, spin: { value: new THREE.Matrix3() },
        },
      });
      const body = new THREE.Mesh(globe, skin);
      body.scale.setScalar(radius);
      body.position.set(x, y, z);
      const haze = new THREE.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: AIR, uniforms: shared,
        side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const shell = new THREE.Mesh(sky, haze);
      shell.scale.setScalar(radius);
      shell.position.copy(body.position);
      this.group.add(body, shell);
      const materials = [skin, haze];
      const nodes: THREE.Object3D[] = [shell];
      if (look.bands && (def.planet === 'giant' || def.shade > 0.35)) {
        const [inner, outer] = [radius * 1.3, radius * (def.planet === 'giant' ? 2.05 : 1.7)];
        const disc = new THREE.ShaderMaterial({
          transparent: true, side: THREE.DoubleSide, depthWrite: false,
          uniforms: {
            ...shared, clouds: { value: clouds }, inner: { value: inner }, outer: { value: outer }, centre: { value: body.position }, radius: { value: radius },
            dust: { value: new THREE.Color(def.planet === 'giant' ? '#dba899' : '#a9c4e8') },
          },
          vertexShader: VERTEX.replace('varying', 'varying vec2 flat2; varying').replace('local =', 'flat2 = position.xy; local ='),
          fragmentShader: RING,
        });
        const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 128, 1), disc);
        mesh.position.copy(body.position);
        mesh.rotation.set(-Math.PI / 2 - 0.3, 0.2, 0);
        this.group.add(mesh);
        materials.push(disc);
        nodes.push(mesh);
      }
      this.worlds.push({ id, planet: def.planet, body, tilt: look.bands ? -0.3 : 0.5, shown: 0, skin, materials, nodes });
    }
  }

  /** `people` is in thousands. */
  update(time: number, dt: number, shown: (id: SectorId) => boolean, people: (id: SectorId) => number): void {
    for (const w of this.worlds) {
      const goal = shown(w.id) ? 1 : 0;
      w.shown += (goal - w.shown) * Math.min(1, dt * 0.8);
      w.body.rotation.set(w.tilt, time * 0.008, 0.15);
      w.body.updateMatrixWorld();
      for (const n of w.nodes) n.visible = w.shown > 0.004;
      const u = w.skin.uniforms;
      // Uncharted worlds stay a silhouette, and cost no download.
      if (goal) {
        u.albedo!.value = stream(`${w.planet}_color`, true);
        u.facts!.value = stream(`${w.planet}_data`, false);
      }
      u.time!.value = time;
      // Fast at first, slower later: 24,000 people already look like somewhere.
      const lights = goal ? 1 - Math.exp(-people(w.id) / 45) : 0;
      u.people!.value += (lights - u.people!.value) * Math.min(1, dt * 0.5);
      u.spin!.value.setFromMatrix4(w.body.matrixWorld);
      for (const m of w.materials) m.uniforms.shown!.value = w.shown;
    }
  }
}

/** Where a system's own globe is, and how big, for things that hang on it. */
export function globeOf(def: SectorDef): { x: number; y: number; z: number; radius: number } {
  const look = LOOKS[def.planet]!;
  const radius = def.planet === 'hollow' ? look.radius : look.radius * (0.9 + 0.2 * def.shade);
  return { x: def.at.x, y: -radius - 34, z: def.at.y - 40, radius };
}
/** How big a world is drawn, for things that go round it. */
export const radiusOf = (planet: string): number => (LOOKS[planet] ?? LOOKS.barren!).radius;
