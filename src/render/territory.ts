import * as THREE from 'three';
import { FACTIONS } from '../sim/data';
import { isOpen, sectorIds } from '../sim/nav';
import type { FactionId, SectorId, World } from '../sim/types';

/** Order matches the channels of the two field textures. */
const OWNERS: FactionId[] = ['compact', 'wrights', 'orchid', 'choir', 'free', 'player', 'swarm'];
const SPAN = new THREE.Vector4(-1660, -1420, 3320, 2920);

/**
 * Who holds what, as pools of coloured light that merge along friendly lanes.
 * The sum over every system is drawn into a pair of textures only while a border
 * is moving; each frame just reads them.
 */
export class Territory {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private field: THREE.WebGLRenderTarget;
  private painter: THREE.ShaderMaterial;
  private canvas: THREE.Mesh;
  private eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private ids: SectorId[];
  /** Eased weights, so a border flows when a system changes hands. */
  private hold: number[][];
  private stale = true;

  constructor(w: World) {
    const g = w.galaxy;
    this.ids = sectorIds(g);
    const n = this.ids.length;
    this.hold = this.ids.map(() => OWNERS.concat('swarm').map(() => 0));
    this.field = new THREE.WebGLRenderTarget(1024, 900, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.painter = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      defines: { SECTORS: n, LANES: g.links.length },
      uniforms: {
        span: { value: SPAN },
        at: { value: this.ids.map((id) => new THREE.Vector2(g.sectors[id]!.at.x, g.sectors[id]!.at.y)) },
        one: { value: this.ids.map(() => new THREE.Vector4()) },
        two: { value: this.ids.map(() => new THREE.Vector4()) },
        lane: { value: g.links.map((l) => new THREE.Vector3(this.ids.indexOf(l.a), this.ids.indexOf(l.b), 1)) },
      },
      vertexShader: 'out vec2 at2; void main() { at2 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        layout(location = 0) out vec4 f1; layout(location = 1) out vec4 f2;
        uniform vec4 span; uniform vec2 at[SECTORS]; uniform vec4 one[SECTORS]; uniform vec4 two[SECTORS]; uniform vec3 lane[LANES];
        in vec2 at2;
        float segment(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
        void main() {
          vec2 p = span.xy + at2 * span.zw;
          f1 = vec4(0.0); f2 = vec4(0.0);
          for (int i = 0; i < SECTORS; i++) {
            float d = length(p - at[i]); float g = exp(-d * d / 13500.0);
            f1 += one[i] * g; f2 += two[i] * g;
          }
          for (int i = 0; i < LANES; i++) {
            int a = int(lane[i].x), b = int(lane[i].y);
            float d = segment(p, at[a], at[b]); float g = exp(-d * d / 2600.0) * 0.55 * lane[i].z;
            f1 += one[a] * one[b] * g; f2.xyz += two[a].xyz * two[b].xyz * g;
          }
        }`,
    });
    this.canvas = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.painter);
    this.canvas.frustumCulled = false;
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      uniforms: {
        span: { value: SPAN },
        f1: { value: this.field.textures[0] }, f2: { value: this.field.textures[1] },
        hue: { value: OWNERS.map((o) => new THREE.Color(FACTIONS[o].color)) },
        time: { value: 0 },
        /** 0 up close, 1 at galaxy scale. */
        far: { value: 1 },
        shock: { value: new THREE.Vector4(0, 0, -100, 0) },
        /** Rings round the system under the pointer and the selected one: x, y, strength. */
        hover: { value: new THREE.Vector3() }, chosen: { value: new THREE.Vector3() },
      },
      vertexShader: /* glsl */ `
        varying vec2 p;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D f1, f2; uniform vec4 span; uniform vec3 hue[7];
        uniform float time, far; uniform vec4 shock; uniform vec3 hover, chosen; varying vec2 p;
        vec3 halo(vec3 h, vec3 tone, float dashes, float spin) {
          if (h.z < 0.01) return vec3(0.0);
          vec2 q = p - h.xy; float d = length(q);
          float px = fwidth(d);
          float line = 1.0 - smoothstep(px * 0.7, px * 1.9, abs(d - 104.0));
          float gap = dashes > 0.0 ? smoothstep(0.30, 0.36, abs(fract(atan(q.y, q.x) / 6.2831853 * dashes + spin) - 0.5) * 2.0) : 1.0;
          return tone * h.z * (line * gap * mix(0.5, 0.95, far) + mix(0.004, 0.018, far) * (1.0 - smoothstep(0.0, 104.0, d)) + exp(-pow((d - 104.0) / 14.0, 2.0)) * mix(0.0, 0.07, far));
        }
        void main() {
          vec2 uv = (p - span.xy) / span.zw;
          vec4 a = texture2D(f1, uv), b = texture2D(f2, uv);
          float f[7]; f[0] = a.x; f[1] = a.y; f[2] = a.z; f[3] = a.w; f[4] = b.x; f[5] = b.y; f[6] = b.z;
          float all = a.x + a.y + a.z + a.w + b.x + b.y + b.z; float contested = b.w;
          vec3 col = vec3(0.0);
          float hatch = smoothstep(0.35, 0.65, abs(fract((p.x + p.y) / 14.0) - 0.5) * 2.0);
          for (int k = 0; k < 7; k++) {
            float edge = f[k] - (all - f[k]) * 0.9 - 0.36;
            float px = max(fwidth(edge), 0.0004);
            float inside = smoothstep(-px, px, edge);
            float line = 1.0 - smoothstep(px * 0.8, px * 2.2, abs(edge));
            float shore = inside * exp(-edge * 9.0);
            float creep = k == 6 ? 0.7 + 0.5 * sin(p.x * 0.09 + time * 1.4) * sin(p.y * 0.11 - time) : 1.0;
            col += hue[k] * creep * (inside * mix(0.006, 0.030, far) + shore * mix(0.03, 0.17, far) + line * mix(0.20, 0.65, far));
            col += hue[k] * inside * contested * hatch * (0.05 + 0.05 * sin(time * 3.0)) * mix(0.25, 1.0, far);
          }
          col += halo(chosen, vec3(1.0, 0.82, 0.48), 36.0, time * 0.25);
          col += halo(hover, vec3(0.85, 0.80, 1.0), 0.0, 0.0);
          float age = time - shock.z;
          if (age < 6.0) {
            float r = age * 210.0; float d = length(p - shock.xy);
            float wave = exp(-pow((d - r) / (16.0 + age * 10.0), 2.0)) * exp(-age * 0.75);
            col += vec3(1.0, 0.80, 0.46) * wave * 2.4;
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SPAN.z, SPAN.w), this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(SPAN.x + SPAN.z / 2, -3, SPAN.y + SPAN.w / 2);
    this.mesh.renderOrder = 1;
  }

  /** Reads the flags again, after ours changed. */
  recolour(): void {
    OWNERS.forEach((o, i) => (this.material.uniforms.hue!.value as THREE.Color[])[i]!.set(FACTIONS[o].color));
  }

  shockwave(x: number, z: number, time: number): void {
    this.material.uniforms.shock!.value.set(x, z, time, 0);
  }

  update(renderer: THREE.WebGLRenderer, w: World, time: number, dt: number, far: number, hover: SectorId | null, chosen: SectorId | null): void {
    const one = this.painter.uniforms.one!.value as THREE.Vector4[];
    const two = this.painter.uniforms.two!.value as THREE.Vector4[];
    const lane = this.painter.uniforms.lane!.value as THREE.Vector3[];
    const ease = Math.min(1, dt * 1.6);
    this.ids.forEach((id, i) => {
      const s = w.sectors[id]!;
      const h = this.hold[i]!;
      const hot = s.discovered && (s.claim > 0 || w.tick - s.lastFight < 20);
      for (let k = 0; k < 8; k++) {
        const goal = k === 7 ? (hot ? 1 : 0) : s.discovered && s.owner === OWNERS[k] ? 1 : 0;
        const d = goal - h[k]!;
        if (d === 0) continue;
        h[k] = Math.abs(d) < 0.003 ? goal : h[k]! + d * ease;
        this.stale = true;
      }
      one[i]!.set(h[0]!, h[1]!, h[2]!, h[3]!);
      two[i]!.set(h[4]!, h[5]!, h[6]!, h[7]!);
    });
    w.galaxy.links.forEach((l, i) => {
      const open = isOpen(l, w.lit) ? 1 : 0;
      if (lane[i]!.z !== open) {
        lane[i]!.z = open;
        this.stale = true;
      }
    });
    if (this.stale) {
      this.stale = false;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(this.field);
      renderer.render(this.canvas, this.eye);
      renderer.setRenderTarget(was);
    }
    const u = this.material.uniforms;
    u.time!.value = time;
    u.far!.value = far;
    for (const [ring, id] of [[u.hover!.value, hover], [u.chosen!.value, chosen]] as [THREE.Vector3, SectorId | null][]) {
      if (id) {
        const { at } = w.galaxy.sectors[id]!;
        ring.x = at.x;
        ring.y = at.y;
      }
      ring.z += ((id ? 1 : 0) - ring.z) * Math.min(1, dt * 14);
    }
  }
}
