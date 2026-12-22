import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Metres of hull texture per world unit. */
const TEXEL = 0.16;

/**
 * Builds one object out of primitive parts. Plated parts take the hull
 * material, lit parts glow, and each list merges to a single draw call.
 */
export class Kit {
  private plated: THREE.BufferGeometry[] = [];
  private lit: THREE.BufferGeometry[] = [];

  hull(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, place: Placement = {}): this {
    this.plated.push(boxProject(paint(settle(geometry, place), new THREE.Color(color))));
    return this;
  }

  /** `power` above 1 pushes the colour into bloom. */
  glow(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, power = 2, place: Placement = {}): this {
    this.lit.push(paint(settle(geometry, place), new THREE.Color(color).multiplyScalar(power)));
    return this;
  }

  /** Copies another kit's parts in, moved as one. */
  add(other: Kit, place: Placement = {}): this {
    for (const g of other.plated) this.plated.push(settle(g.clone(), place));
    for (const g of other.lit) this.lit.push(settle(g.clone(), place));
    return this;
  }

  /** Another kit's parts with its lights out. */
  addHull(other: Kit): this {
    for (const g of other.plated) this.plated.push(g.clone());
    return this;
  }

  build(): { hull: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
    return { hull: merge(this.plated), glow: merge(this.lit) };
  }
}

export interface Placement {
  at?: [number, number, number];
  turn?: [number, number, number];
  scale?: number | [number, number, number];
}

function settle(g: THREE.BufferGeometry, { at = [0, 0, 0], turn = [0, 0, 0], scale = 1 }: Placement): THREE.BufferGeometry {
  const size = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  const flat = g.index ? g.toNonIndexed() : g;
  return flat.applyMatrix4(
    new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), size),
  );
}

function paint(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const n = g.attributes.position!.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Replaces UVs with a projection along each face's main axis, so plating keeps one scale everywhere. */
function boxProject(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position!;
  const uv = new Float32Array(p.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c);
    const [x, y, z] = [Math.abs(b.x), Math.abs(b.y), Math.abs(b.z)];
    for (let k = i; k < i + 3; k++) {
      const [px, py, pz] = [p.getX(k), p.getY(k), p.getZ(k)];
      const [u, v] = y >= x && y >= z ? [px, pz] : x >= z ? [pz, py] : [px, py];
      uv[k * 2] = u * TEXEL;
      uv[k * 2 + 1] = v * TEXEL;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (!list.length) return new THREE.BufferGeometry();
  for (const g of list) for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
  return mergeGeometries(list)!;
}

export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
export const tube = (r: number, h: number, sides = 16, top = r) => new THREE.CylinderGeometry(top, r, h, sides);
export const ball = (r: number) => new THREE.IcosahedronGeometry(r, 2);
export const ring = (r: number, thick: number, sides = 8, around = 48) => new THREE.TorusGeometry(r, thick, sides, around);

/** A slab bent round a circle in the XY plane, centred on angle zero. */
export function arc(inner: number, outer: number, sweep: number, depth: number, bevel = 0.12): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, outer, -sweep / 2, sweep / 2, false);
  s.absarc(0, 0, inner, sweep / 2, -sweep / 2, true);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 5 });
  return g.translate(0, 0, -depth / 2);
}

/** A tapered slab: `front` and `back` are widths, nose towards +x. */
export function wedge(length: number, height: number, front: number, back: number, lift = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(length, height, 1).toNonIndexed();
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const nose = p.getX(i) > 0;
    p.setZ(i, p.getZ(i) * (nose ? front : back));
    if (nose) p.setY(i, p.getY(i) * 0.35 + lift);
  }
  g.computeVertexNormals();
  return g;
}
