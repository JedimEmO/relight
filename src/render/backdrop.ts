import * as THREE from 'three';

import type { FactionId, World } from '../sim/types';
import { SKIES } from './looks';
import { clouds } from './textures';

const GAS: Partial<Record<FactionId, [number, number, number]>> = {
  compact: [0.23, 0.06, 0.07], wrights: [0.02, 0.12, 0.145], orchid: [0.2, 0.035, 0.15], choir: [0.035, 0.07, 0.22],
};
const gas = (w: World, corner: string) => new THREE.Vector3(...(GAS[w.sectors[`${corner}-capital`]!.owner!] ?? [0.085, 0.04, 0.165]));

/**
 * Nebula drawn behind everything. Each corner of the map takes the hue of the
 * power that lives there, with violet between.
 */
export class Backdrop {
  readonly group = new THREE.Group();
  private sky: THREE.ShaderMaterial;
  private stars: THREE.ShaderMaterial;

  constructor(w: World) {
    this.sky = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        clouds: { value: clouds },
        look: { value: new THREE.Vector3() },
        aspect: { value: 1 },
        time: { value: 0 },
        mid: { value: new THREE.Vector3() }, away: { value: new THREE.Vector3() }, base: { value: new THREE.Vector3() }, pull: { value: 0 }, power: { value: 1 },
        nw: { value: gas(w, 'nw') }, ne: { value: gas(w, 'ne') }, se: { value: gas(w, 'se') }, sw: { value: gas(w, 'sw') },
      },
      vertexShader: /* glsl */ `
        varying vec2 at;
        void main() { at = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D clouds; uniform vec3 look; uniform float aspect, time; uniform vec3 nw, ne, se, sw, mid, away, base; uniform float pull, power;
        varying vec2 at;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          // Far things barely shift, which is what makes them far.
          float zoom = 0.10 + look.z * 0.00006;
          vec2 p = at * vec2(aspect, -1.0) * zoom + look.xy * 0.00016;
          vec3 a = texture2D(clouds, p + vec2(time * 0.0004, 0.0)).rgb;
          vec3 b = texture2D(clouds, p * 1.9 + (a.rg - 0.5) * 0.16 + 0.31).rgb;
          vec3 c = texture2D(clouds, p * 4.3 + (b.gb - 0.5) * 0.10 + 0.67).rgb;
          float gas = smoothstep(0.40, 0.72, a.r * 0.5 + b.g * 0.34 + c.b * 0.16);
          float lane = smoothstep(0.42, 0.60, b.r * 0.65 + c.g * 0.35);
          vec2 place = clamp((look.xy + at * vec2(aspect, -1.0) * look.z * 0.30) / vec2(1000.0, 640.0), -1.0, 1.0);
          vec2 m = place * 0.5 + 0.5;
          float east = smoothstep(0.2, 0.8, m.x);
          vec3 corner = mix(mix(nw, ne, east), mix(sw, se, east), smoothstep(0.15, 0.85, m.y));
          vec3 hue = mix(mid, mix(corner, away, pull), smoothstep(0.15, 0.95, length(place)));
          hue *= power;
          vec3 col = base;
          col += hue * gas * (0.35 + 0.65 * lane);
          col += (hue * 1.6 + 0.02) * pow(gas * lane, 3.0) * 0.8;
          col *= 0.62;
          gl_FragColor = vec4(col + (hash(gl_FragCoord.xy) - 0.5) / 380.0, 1.0);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.sky);
    quad.frustumCulled = false;
    quad.renderOrder = -10;

    const n = 7000;
    const position = new Float32Array(n * 3);
    const tint = new Float32Array(n * 4);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      position[i * 3] = (Math.random() - 0.5) * 8600;
      position[i * 3 + 1] = -250 - Math.random() * 1500;
      position[i * 3 + 2] = (Math.random() - 0.5) * 7200 - 300;
      const bright = Math.random() ** 7;
      c.setHSL(Math.random() < 0.6 ? 0.62 : 0.08, 0.55 * Math.random(), 0.55 + bright * 0.4);
      c.toArray(tint, i * 4);
      tint[i * 4 + 3] = 0.35 + bright * 3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
    this.stars = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, pixel: { value: 1 }, power: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 tint; uniform float time, pixel, power; varying vec4 glow;
        void main() {
          float twinkle = 0.8 + 0.2 * sin(time * (0.6 + fract(position.x) * 2.0) + position.z);
          glow = vec4(tint.rgb, min(1.0, tint.a * power) * twinkle);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = pixel * (1.1 + tint.a * 0.9) * mix(1.0, power, 0.25);
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 glow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(glow.rgb * 1.3, glow.a * smoothstep(1.0, 0.1, d));
        }`,
    });
    const field = new THREE.Points(g, this.stars);
    field.frustumCulled = false;
    field.renderOrder = -9;
    this.group.add(quad, field);
  }

  dress(sky: string): void {
    const s = SKIES[sky] ?? SKIES.dusklands!;
    const u = this.sky.uniforms;
    u.mid!.value.set(...s.mid);
    u.away!.value.set(...s.far);
    u.base!.value.set(...s.base);
    u.pull!.value = s.pull;
    u.power!.value = s.gas;
    this.stars.uniforms.power!.value = s.stars;
  }

  update(time: number, x: number, z: number, distance: number, aspect: number, pixel: number): void {
    this.sky.uniforms.look!.value.set(x, z, distance);
    this.sky.uniforms.aspect!.value = aspect;
    this.sky.uniforms.time!.value = time;
    this.stars.uniforms.time!.value = time;
    this.stars.uniforms.pixel!.value = pixel;
  }
}

