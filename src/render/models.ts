import type { ModuleId } from '../sim/types';
import { Kit, arc, ball, box, ring, tube, wedge } from './kit';

const PALE = '#cfd0dc';
const STEEL = '#8a8a9c';
const DARK = '#474558';
const RUST = '#a9674a';
const WINDOW = '#ffd9a0';
const HALF = Math.PI / 2;
/** Glow painted white here takes the owner's colour from the instance. */
const LIVERY = '#ffffff';

/* ---------- ships: nose along +x, about 4 units long ---------- */

export function freighter(): Kit {
  const k = new Kit()
    .hull(box(3.6, 0.32, 0.36), DARK)
    .hull(wedge(1.1, 0.7, 0.35, 0.9, -0.05), PALE, { at: [2.1, 0.08, 0] })
    .hull(box(0.7, 0.8, 1.1), STEEL, { at: [-1.7, 0, 0] })
    .glow(box(0.1, 0.12, 0.5), WINDOW, 2.4, { at: [2.0, 0.36, 0] });
  for (const x of [-0.75, 0.15, 1.05]) {
    for (const z of [-0.5, 0.5]) k.hull(box(0.8, 0.62, 0.56), x > 1 ? PALE : RUST, { at: [x, 0.02, z] });
  }
  for (const z of [-0.32, 0.32]) {
    k.hull(tube(0.24, 0.5, 10), DARK, { at: [-2.2, 0, z], turn: [0, 0, HALF] });
    k.glow(tube(0.19, 0.08, 10), LIVERY, 5, { at: [-2.48, 0, z], turn: [0, 0, HALF] });
  }
  return k;
}

export function hauler(): Kit {
  const k = new Kit()
    .hull(box(6.4, 0.44, 0.5), DARK)
    .hull(wedge(1.5, 1.1, 0.6, 1.4, -0.05), PALE, { at: [3.8, 0.12, 0] })
    .hull(box(1.1, 1.2, 2.1), STEEL, { at: [-3.4, 0, 0] })
    .glow(box(0.12, 0.16, 0.9), WINDOW, 2.4, { at: [3.6, 0.6, 0] });
  for (let i = 0; i < 5; i++) {
    for (const z of [-0.85, 0.85]) k.hull(box(1, 1, 1), i % 2 ? RUST : PALE, { at: [-2.1 + i * 1.12, 0.05, z] });
  }
  for (const z of [-0.7, 0, 0.7]) {
    k.hull(tube(0.32, 0.6, 10), DARK, { at: [-4.1, 0, z], turn: [0, 0, HALF] });
    k.glow(tube(0.25, 0.08, 10), LIVERY, 5, { at: [-4.45, 0, z], turn: [0, 0, HALF] });
  }
  return k;
}

/** Mostly engine, with a little room behind the pilot. */
export function courier(): Kit {
  const k = new Kit()
    .hull(wedge(3.4, 0.6, 0.16, 0.8, -0.04), PALE, { at: [0.5, 0, 0] })
    .hull(box(1, 0.5, 0.6), RUST, { at: [-0.5, 0.36, 0] })
    .glow(box(0.4, 0.1, 0.34), WINDOW, 2.6, { at: [0.6, 0.36, 0] });
  for (const z of [-1, 1]) {
    k.hull(wedge(1.5, 0.12, 0.08, 0.7), STEEL, { at: [-0.8, 0, z * 0.75], turn: [0, z * 0.4, 0] });
    k.hull(tube(0.26, 1.5, 10), DARK, { at: [-1.1, 0, z * 0.62], turn: [0, 0, HALF] });
    k.glow(tube(0.21, 0.08, 10), LIVERY, 7, { at: [-1.9, 0, z * 0.62], turn: [0, 0, HALF] });
  }
  return k;
}

/** Three bottles in a rack. */
export function tanker(): Kit {
  const k = new Kit()
    .hull(box(6, 0.36, 0.5), DARK, { at: [0, -0.7, 0] })
    .hull(wedge(1.4, 1, 0.5, 1.3, -0.05), PALE, { at: [3.7, 0, 0] })
    .hull(box(1, 1.3, 1.8), STEEL, { at: [-3.2, 0, 0] })
    .glow(box(0.12, 0.16, 0.8), WINDOW, 2.4, { at: [3.5, 0.5, 0] });
  for (let i = 0; i < 3; i++) {
    const x = -1.75 + i * 1.8;
    k.hull(ball(0.98), i === 1 ? '#b9dbe6' : PALE, { at: [x, 0.15, 0] });
    k.hull(ring(1, 0.08, 5, 24), RUST, { at: [x, 0.15, 0], turn: [0, HALF, 0] });
  }
  for (const z of [-0.55, 0.55]) {
    k.hull(tube(0.36, 0.6, 10), DARK, { at: [-3.9, 0, z], turn: [0, 0, HALF] });
    k.glow(tube(0.28, 0.08, 10), LIVERY, 5, { at: [-4.24, 0, z], turn: [0, 0, HALF] });
  }
  return k;
}

/** A spine with hoppers on it, and a very small bridge. */
export function bulker(): Kit {
  const k = new Kit()
    .hull(box(11, 0.5, 0.7), DARK, { at: [0, 0.3, 0] })
    .hull(wedge(1.6, 1.2, 0.7, 1.7, -0.05), PALE, { at: [6.1, 0.3, 0] })
    .hull(box(1.6, 1.9, 3.2), STEEL, { at: [-5.6, 0, 0] })
    .glow(box(0.12, 0.18, 1.1), WINDOW, 2.4, { at: [5.8, 0.95, 0] });
  for (let i = 0; i < 6; i++) {
    const x = -3.9 + i * 1.6;
    k.hull(box(1.36, 1.5, 3), i % 3 === 1 ? '#7d6a5a' : RUST, { at: [x, -0.25, 0] }).hull(box(1.42, 0.14, 3.1), PALE, { at: [x, 0.52, 0] });
    if (i % 2) k.glow(box(0.3, 0.1, 0.08), WINDOW, 2, { at: [x, 0.1, 1.54] });
  }
  for (const z of [-1.05, 0, 1.05]) {
    k.hull(tube(0.46, 0.8, 10), DARK, { at: [-6.5, 0, z], turn: [0, 0, HALF] });
    k.glow(tube(0.36, 0.1, 10), LIVERY, 5, { at: [-6.95, 0, z], turn: [0, 0, HALF] });
  }
  return k;
}

export function frigate(): Kit {
  const k = new Kit()
    .hull(wedge(4.6, 0.7, 0.25, 1.3, -0.08), STEEL, { at: [0.4, 0, 0] })
    .hull(wedge(2.2, 0.5, 0.3, 0.7), PALE, { at: [-0.5, 0.5, 0] })
    .hull(box(1.1, 0.9, 1.5), DARK, { at: [-2.1, 0, 0] })
    .glow(box(0.5, 0.1, 0.42), WINDOW, 2.2, { at: [-0.3, 0.76, 0] });
  for (const z of [-1, 1]) {
    k.hull(wedge(2.4, 0.3, 0.12, 0.5), DARK, { at: [-1.1, -0.05, z] });
    k.hull(tube(0.07, 1.6, 6), PALE, { at: [0.5, -0.02, z * 1.08], turn: [0, 0, HALF] });
    k.glow(box(1.5, 0.05, 0.07), LIVERY, 2.2, { at: [-0.9, 0.14, z * 1.04] });
    k.glow(tube(0.2, 0.08, 10), LIVERY, 6, { at: [-2.7, 0, z * 0.45], turn: [0, 0, HALF] });
  }
  return k;
}

/** A dart with two engines and one gun, and nowhere to sleep. */
export function cutter(): Kit {
  const k = new Kit()
    .hull(wedge(3.4, 0.46, 0.12, 0.62, -0.05), PALE, { at: [0.5, 0, 0] })
    .hull(box(0.9, 0.4, 0.5), DARK, { at: [-0.7, 0.24, 0] })
    .glow(box(0.36, 0.08, 0.26), WINDOW, 2.6, { at: [0.2, 0.36, 0] })
    .hull(tube(0.05, 1.5, 6), STEEL, { at: [1.8, -0.18, 0], turn: [0, 0, HALF] });
  for (const z of [-1, 1]) {
    k.hull(wedge(2, 0.1, 0.05, 0.5), STEEL, { at: [-0.5, 0, z * 0.75], turn: [z * 0.35, z * 0.6, 0] });
    k.glow(box(1, 0.05, 0.06), LIVERY, 3, { at: [-0.9, 0.2, z * 1.05], turn: [0, z * 0.6, 0] });
    k.hull(tube(0.2, 1.1, 10), DARK, { at: [-1.3, 0, z * 0.36], turn: [0, 0, HALF] });
    k.glow(tube(0.17, 0.08, 10), LIVERY, 8, { at: [-1.9, 0, z * 0.36], turn: [0, 0, HALF] });
  }
  return k;
}

/** A gun with a ship round it. */
export function lancer(): Kit {
  const k = new Kit()
    .hull(tube(0.2, 7.4, 10), DARK, { at: [1.3, 0, 0], turn: [0, 0, HALF] })
    .hull(box(2.6, 0.7, 0.9), STEEL, { at: [-1.6, 0, 0] })
    .hull(wedge(2.2, 0.5, 0.2, 0.6), PALE, { at: [-0.6, 0.5, 0] })
    .glow(box(0.4, 0.1, 0.36), WINDOW, 2.2, { at: [-0.8, 0.72, 0] })
    .glow(ball(0.2), LIVERY, 7, { at: [5.05, 0, 0] });
  // Coils along the barrel, closer together towards the muzzle.
  for (const [i, x] of [0.4, 1.7, 2.8, 3.7, 4.4].entries()) k.hull(ring(0.42 - i * 0.03, 0.09, 6, 18), PALE, { at: [x, 0, 0], turn: [0, HALF, 0] }).glow(ring(0.3, 0.04, 4, 18), LIVERY, 3.4, { at: [x + 0.12, 0, 0], turn: [0, HALF, 0] });
  for (const z of [-1, 1]) {
    k.hull(wedge(3.4, 0.14, 0.06, 0.7), DARK, { at: [-1.6, -0.05, z * 1], turn: [0, z * 0.25, 0] });
    k.glow(tube(0.22, 0.08, 10), LIVERY, 6, { at: [-2.95, 0, z * 0.3], turn: [0, 0, HALF] });
  }
  return k;
}

/** A workshop that flies, with cranes folded along its back. */
export function tender(): Kit {
  const k = new Kit()
    .hull(box(4.6, 0.8, 1.5), PALE)
    .hull(wedge(1.6, 0.9, 0.4, 1.4, -0.05), STEEL, { at: [2.9, 0.05, 0] })
    .hull(box(1.2, 1.1, 1.9), DARK, { at: [-2.6, 0, 0] })
    .glow(box(0.1, 0.14, 1), WINDOW, 2.6, { at: [2.7, 0.5, 0] });
  for (let i = 0; i < 3; i++) k.hull(tube(0.42, 1.6, 12), i % 2 ? STEEL : '#8fb7a4', { at: [-1.3 + i * 1.25, 0.6, 0], turn: [HALF, 0, 0] });
  for (const z of [-1, 1]) {
    k.hull(box(3.6, 0.16, 0.16), DARK, { at: [0.5, 0.95, z * 0.95], turn: [0, 0, 0.12] }).hull(box(0.16, 0.8, 0.16), DARK, { at: [2.25, 0.8, z * 0.95] });
    k.glow(ball(0.13), '#8dffb8', 6, { at: [2.25, 0.4, z * 0.95] });
    k.glow(box(3.2, 0.06, 0.08), LIVERY, 2.4, { at: [0, 0.1, z * 0.79] });
    k.glow(tube(0.32, 0.1, 10), LIVERY, 5, { at: [-3.25, 0, z * 0.5], turn: [0, 0, HALF] });
  }
  return k;
}

/** Twelve hundred people, four decks of guns and a brass band. */
export function cruiser(): Kit {
  const k = new Kit()
    .hull(wedge(15, 1.6, 0.6, 2.6, -0.12), STEEL, { at: [1.4, 0, 0] })
    .hull(wedge(9.5, 1.3, 0.6, 1.9), PALE, { at: [-0.8, 1.25, 0] })
    .hull(box(3, 1.4, 1.5), PALE, { at: [-2.4, 2.5, 0] })
    .hull(box(1.4, 1.1, 1), STEEL, { at: [-2.9, 3.6, 0] })
    .hull(box(3.4, 2.4, 4.2), DARK, { at: [-6.6, 0, 0] })
    .hull(tube(0.08, 2.4, 6), DARK, { at: [-3.2, 5, 0] })
    .glow(ball(0.16), LIVERY, 8, { at: [-3.2, 6.2, 0] })
    .glow(box(0.1, 0.2, 1.3), WINDOW, 2.6, { at: [-0.85, 2.7, 0] })
    .glow(box(0.1, 0.16, 0.8), WINDOW, 2.6, { at: [-2.15, 3.75, 0] });
  for (const z of [-1, 1]) {
    k.hull(wedge(9, 0.7, 0.25, 1.4), DARK, { at: [-2, -0.15, z * 2.3] });
    k.hull(wedge(4.4, 0.24, 0.1, 1.5), STEEL, { at: [-5, 0.3, z * 3.5], turn: [0, z * 0.3, 0] });
    k.glow(box(7, 0.08, 0.1), LIVERY, 2.6, { at: [-1.6, 0.32, z * 2.62] });
    for (let i = 0; i < 6; i++) if (i % 4) k.glow(box(0.5, 0.12, 0.06), WINDOW, 2, { at: [-4 + i * 1.3, 1.35, z * 1.06] });
    for (const x of [-0.4, 2.2, 4.6]) {
      k.hull(tube(0.5, 0.42, 10), DARK, { at: [x, 1, z * 1.15] });
      for (const s of [-0.16, 0.16]) k.hull(tube(0.09, 2, 6), PALE, { at: [x + 1.1, 1.14, z * 1.15 + s], turn: [0, 0, HALF] });
    }
    for (const [y, d] of [[0.55, 1.35], [-0.55, 1.35], [0, 0.4]] as const) k.glow(tube(0.46, 0.12, 12), LIVERY, 6, { at: [-8.36, y, z * d], turn: [0, 0, HALF] });
  }
  return k;
}

export function destroyer(): Kit {
  const k = new Kit()
    .hull(wedge(8.4, 1.1, 0.5, 2, -0.1), STEEL, { at: [0.6, 0, 0] })
    .hull(wedge(4.6, 0.8, 0.5, 1.2), PALE, { at: [-0.9, 0.8, 0] })
    .hull(box(1.5, 1.1, 0.9), PALE, { at: [-1.6, 1.5, 0] })
    .hull(box(1.8, 1.5, 2.6), DARK, { at: [-3.7, 0, 0] })
    .glow(box(0.7, 0.14, 0.96), WINDOW, 2.2, { at: [-1.25, 1.75, 0] });
  for (const z of [-1, 1]) {
    k.hull(wedge(4.4, 0.4, 0.15, 0.8), DARK, { at: [-1.6, -0.1, z * 1.55] });
    k.glow(box(3.2, 0.06, 0.08), LIVERY, 2.4, { at: [-1.2, 0.18, z * 1.7] });
    for (const x of [-0.2, 1.7]) {
      k.hull(tube(0.36, 0.3, 10), DARK, { at: [x, 0.72, z * 0.62] });
      k.hull(tube(0.09, 1.5, 6), PALE, { at: [x + 0.8, 0.82, z * 0.62], turn: [0, 0, HALF] });
    }
    k.glow(tube(0.36, 0.1, 12), LIVERY, 6, { at: [-4.65, 0.1, z * 0.75], turn: [0, 0, HALF] });
  }
  return k.glow(tube(0.3, 0.1, 12), LIVERY, 6, { at: [-4.65, 0.1, 0], turn: [0, 0, HALF] });
}

/** Built from three other ships, none of them bought. Swept forward, with one odd wing. */
export function corsair(): Kit {
  const [SOOT, BLOOD] = ['#33303f', '#7a2f3f'];
  const k = new Kit()
    .hull(wedge(3.4, 0.6, 0.2, 1, -0.06), SOOT, { at: [0.5, 0, 0] })
    .hull(wedge(1.4, 0.45, 0.25, 0.6), BLOOD, { at: [-0.3, 0.42, 0] })
    .hull(box(0.9, 0.7, 1.1), DARK, { at: [-1.5, 0, 0] })
    .hull(box(1.1, 0.6, 0.5), RUST, { at: [-0.5, -0.4, 0.25] })
    .glow(box(0.4, 0.1, 0.3), LIVERY, 5, { at: [0.3, 0.6, 0] });
  for (const z of [-1, 1]) {
    k.hull(wedge(2.6, 0.16, 0.1, 0.8), z > 0 ? BLOOD : SOOT, { at: [0.2, 0.05, z * 1.25], turn: [0, z * 0.55, 0] });
    k.hull(tube(0.06, z > 0 ? 1.6 : 1.1, 6), PALE, { at: [1.5, 0.05, z * 1.75], turn: [0, 0, HALF] });
    k.glow(tube(0.22, 0.08, 10), LIVERY, 6, { at: [-2, 0, z * 0.34], turn: [0, 0, HALF] });
  }
  return k;
}

const CHITIN = '#4b5236';
const BONE = '#8f9a6a';

/** Swarm hulls grow in threes and have no front window, because nobody is inside. */
export function drone(): Kit {
  const k = new Kit().hull(ball(0.62), CHITIN, { scale: [1.7, 0.8, 1] }).glow(ball(0.24), LIVERY, 5, { at: [0.95, 0.06, 0] });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + HALF;
    k.hull(wedge(3, 0.18, 0.06, 0.5), BONE, { at: [0.2, Math.sin(a) * 0.62, Math.cos(a) * 0.62], turn: [a, 0, 0.1] });
  }
  return k.glow(tube(0.2, 0.1, 8), LIVERY, 6, { at: [-1.15, 0, 0], turn: [0, 0, HALF] });
}

export function brood(): Kit {
  const k = new Kit().hull(ball(1.7), CHITIN, { scale: [2, 0.8, 1.15] });
  for (let i = 0; i < 7; i++) {
    const x = -2.6 + i * 0.86;
    const r = 1.75 - Math.abs(i - 3) * 0.28;
    k.hull(arc(r, r + 0.35, 2.4, 0.3), BONE, { at: [x, 0.1, 0], turn: [0, HALF, HALF] });
    k.glow(ball(0.17), LIVERY, 4, { at: [x, -0.1, 1.5 - Math.abs(i - 3) * 0.2] });
    k.glow(ball(0.17), LIVERY, 4, { at: [x, -0.1, -1.5 + Math.abs(i - 3) * 0.2] });
  }
  for (const z of [-1.3, 0, 1.3]) k.hull(wedge(4.4, 0.35, 0.05, 0.6), BONE, { at: [4, -0.1, z], turn: [0, -z * 0.12, 0] });
  return k.glow(ball(0.7), LIVERY, 5, { at: [-3.4, 0, 0] });
}

/* ---------- stations: hub at the origin, modules on four arms ---------- */

function windows(k: Kit, r: number, y: number, count: number, h = 0.22): void {
  for (let i = 0; i < count; i++) {
    // Skip some, or the lights read as a pattern and not as people.
    if ((i * 7) % 5 === 0) continue;
    const a = (i / count) * Math.PI * 2;
    k.glow(box(0.1, h, 0.34), WINDOW, 1.7, { at: [Math.cos(a) * r, y, Math.sin(a) * r], turn: [0, -a, 0] });
  }
}

const MODULE: Record<ModuleId, () => Kit> = {
  habitat() {
    const k = new Kit()
      .hull(tube(3.3, 1.5, 24), PALE)
      .hull(tube(2.7, 1.1, 24, 1.7), STEEL, { at: [0, 1.25, 0] })
      .hull(ball(1.4), PALE, { at: [0, 1.8, 0] })
      .hull(ring(3.3, 0.26, 6, 28), DARK, { at: [0, 0.75, 0], turn: [HALF, 0, 0] });
    windows(k, 3.33, 0.25, 30);
    windows(k, 3.33, -0.3, 30);
    windows(k, 2.35, 1.3, 18, 0.16);
    return k;
  },
  mine() {
    const k = new Kit()
      .hull(box(3.4, 1.7, 2.6), RUST)
      .hull(tube(0.85, 3.4, 12), STEEL, { at: [0.2, 1.3, 0.9] })
      .hull(tube(0.85, 3.0, 12), STEEL, { at: [-1.1, 1.2, -0.6] });
    for (const z of [-0.8, 0.8]) {
      k.hull(box(5, 0.35, 0.35), DARK, { at: [3.6, -0.3, z], turn: [0, z * 0.25, -0.14] });
      k.hull(tube(0.02, 1.3, 8, 0.6), PALE, { at: [6.3, -0.7, z * 0.6], turn: [0, 0, HALF - 0.14] });
      k.glow(ball(0.16), '#ff9a4d', 4, { at: [5.5, -0.25, z * 0.7] });
    }
    return k;
  },
  harvester() {
    const k = new Kit().hull(box(2.6, 1.5, 3), PALE).hull(ball(1.35), '#b9dbe6', { at: [-0.4, 1.2, 0] });
    for (let i = -1; i <= 1; i++) {
      k.hull(wedge(4.6, 0.25, 0.3, 0.9), STEEL, { at: [3.2, 0.1, i * 1.5], turn: [0, -i * 0.16, 0] });
      k.glow(box(3.6, 0.07, 0.09), '#8fdcff', 2.4, { at: [3.2, 0.3, i * 1.5], turn: [0, -i * 0.16, 0] });
    }
    return k;
  },
  skimmer() {
    const k = new Kit().hull(box(2.4, 1.2, 3.4), DARK).hull(tube(1.1, 2.6, 16), PALE, { at: [-0.3, 1.5, 0] });
    for (const z of [-1.2, 0, 1.2]) {
      k.hull(tube(0.95, 2.4, 14, 0.4), STEEL, { at: [3.4, -0.1, z * 1.35], turn: [0, 0, HALF] });
      k.glow(ring(0.96, 0.06, 4, 24), '#c9a6f5', 3, { at: [4.6, -0.1, z * 1.35], turn: [0, HALF, 0] });
      k.hull(box(2, 0.24, 0.24), DARK, { at: [1.7, -0.1, z * 1.2] });
    }
    return k.glow(ring(1.12, 0.06, 4, 28), '#c9a6f5', 3, { at: [-0.3, 1.9, 0], turn: [HALF, 0, 0] });
  },
  lode() {
    const k = new Kit().hull(box(3, 1.3, 2.8), STEEL).hull(tube(1.3, 0.8, 8), DARK, { at: [0, 1, 0] });
    // The seam itself, clamped between two arms.
    for (const [x, y, z, h, t] of [[4.2, 0.3, 0, 3.4, 0.2], [4.9, -0.3, 0.7, 2.3, 0.5], [3.7, -0.5, -0.8, 2.1, -0.4]] as const) k.glow(tube(0.36, h, 5, 0.05), '#7ff4ff', 1.5, { at: [x, y, z], turn: [t, 0, t] });
    for (const z of [-1.5, 1.5]) k.hull(box(4.6, 0.4, 0.36), DARK, { at: [3, -0.2, z] }).hull(box(0.36, 0.36, 1.1), PALE, { at: [5, -0.2, z * 0.7] });
    return k;
  },
  polymer() {
    const k = new Kit().hull(box(5, 0.5, 3.4), DARK, { at: [0.6, -0.8, 0] });
    for (let i = 0; i < 3; i++) {
      const x = -1 + i * 1.65;
      k.hull(tube(0.7, 3 - i * 0.5, 12), i % 2 ? STEEL : PALE, { at: [x, 0.7 - i * 0.25, -0.7] }).hull(ball(0.7), i % 2 ? STEEL : PALE, { at: [x, 2.2 - i * 0.5, -0.7] });
      k.glow(ring(0.72, 0.05, 4, 24), '#ffb36b', 3, { at: [x, 1.1 - i * 0.25, -0.7], turn: [HALF, 0, 0] });
      k.hull(ring(0.62, 0.16, 6, 20), RUST, { at: [x, 0.1, 1.05], turn: [HALF, 0, 0] });
    }
    return k.hull(tube(0.14, 4.4, 6), STEEL, { at: [0.6, 0.5, 0.2], turn: [0, 0, HALF] });
  },
  lens() {
    const k = new Kit().hull(box(3.4, 1.1, 2.6), PALE, { at: [-0.4, -0.3, 0] }).hull(box(6, 0.24, 0.4), DARK, { at: [2.4, -0.8, 0] });
    for (let i = 0; i < 3; i++) {
      const [x, r] = [1.8 + i * 1.6, 1.5 - i * 0.32];
      k.hull(ring(r, 0.14, 6, 30), STEEL, { at: [x, 0.6, 0], turn: [0, HALF, 0] });
      k.glow(tube(r * 0.92, 0.05, 26), '#8fc4ff', 0.7, { at: [x, 0.6, 0], turn: [0, 0, HALF] });
    }
    return k.glow(ball(0.24), '#dff0ff', 7, { at: [0.6, 0.6, 0] });
  },
  machine() {
    const k = new Kit().hull(box(5, 1.4, 3.2), STEEL, { at: [0.7, -0.3, 0] });
    for (const [x, r, t] of [[-0.6, 1.25, 0], [1.75, 0.95, 0.3]] as const) {
      k.hull(tube(r, 0.5, 20), DARK, { at: [x, 0.75, 0] }).hull(tube(r * 0.4, 0.8, 10), PALE, { at: [x, 0.85, 0] });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + t;
        k.hull(box(0.34, 0.5, 0.3), RUST, { at: [x + Math.cos(a) * r * 1.08, 0.75, Math.sin(a) * r * 1.08], turn: [0, -a, 0] });
      }
    }
    return k.glow(box(3.8, 0.12, 0.08), '#d8f08a', 2.6, { at: [0.7, -0.2, 1.63] }).glow(box(3.8, 0.12, 0.08), '#d8f08a', 2.6, { at: [0.7, -0.2, -1.63] });
  },
  engine() {
    const k = new Kit().hull(box(4.4, 1, 3), DARK, { at: [-0.2, -0.4, 0] });
    // One of them is on the test stand, and lit.
    for (const [z, hot] of [[-0.95, false], [0.95, true]] as const) {
      k.hull(tube(0.6, 2.6, 14), PALE, { at: [1.4, 0.7, z], turn: [0, 0, HALF] }).hull(tube(0.95, 1.2, 16, 0.5), STEEL, { at: [3.2, 0.7, z], turn: [0, 0, HALF] });
      k.glow(tube(hot ? 0.72 : 0.4, 0.08, 16), hot ? '#ff9a5a' : '#6b4a3a', hot ? 6 : 1, { at: [3.82, 0.7, z], turn: [0, 0, HALF] });
      k.hull(box(0.4, 1.4, 0.5), RUST, { at: [0.6, 0.1, z] });
    }
    return k;
  },
  emitter() {
    const k = new Kit().hull(tube(1.9, 1.2, 12), STEEL).hull(tube(0.5, 3.6, 10, 0.2), DARK, { at: [0, 2, 0] });
    for (let i = 0; i < 3; i++) k.glow(ring(1.7 - i * 0.45, 0.07, 4, 36), '#78e0c0', 3.4, { at: [0, 1.3 + i * 0.95, 0], turn: [HALF, 0, 0] });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      k.hull(wedge(2.6, 0.4, 0.14, 0.7), PALE, { at: [Math.cos(a) * 2.2, 0, -Math.sin(a) * 2.2], turn: [0, a, 0.3] });
    }
    return k.glow(ball(0.34), '#c8fff0', 6, { at: [0, 4, 0] });
  },
  clinic() {
    const k = new Kit().hull(tube(2.2, 1.2, 20), PALE).hull(tube(2.2, 0.4, 20, 1.4), '#e8dfe4', { at: [0, 0.8, 0] });
    windows(k, 2.23, 0, 22);
    k.glow(box(1.7, 0.1, 0.5), '#ff9dba', 3.4, { at: [0, 1.05, 0] }).glow(box(0.5, 0.1, 1.7), '#ff9dba', 3.4, { at: [0, 1.05, 0] });
    for (const z of [-1, 1]) k.hull(tube(0.5, 2.4, 12), '#8fb7a0', { at: [2.6, 0, z], turn: [0, 0, HALF] }).glow(ring(0.52, 0.04, 4, 20), '#ff9dba', 2.6, { at: [3.1, 0, z], turn: [0, HALF, 0] });
    return k;
  },
  atelier() {
    const k = new Kit().hull(tube(2.4, 0.5, 6), DARK, { at: [0, -0.5, 0] }).hull(tube(2, 1.2, 6, 1.6), PALE, { at: [0, 0.3, 0] }).hull(tube(1.6, 1, 6, 0.1), '#b08a4e', { at: [0, 1.4, 0] });
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2;
      k.glow(box(0.1, 0.8, 0.8), '#ffd76a', 1.8, { at: [Math.cos(a) * 1.62, 0.3, Math.sin(a) * 1.62], turn: [0, -a, 0] });
    }
    return k.glow(ball(0.2), '#ffe9a8', 7, { at: [0, 2.05, 0] });
  },
  civilyard() {
    const k = new Kit().hull(box(9.6, 0.4, 1), DARK, { at: [2.8, -2, 0] });
    for (let i = 0; i < 4; i++) {
      const x = -1.2 + i * 2.6;
      for (const z of [-1, 1]) k.hull(box(0.4, 4.4, 0.4), i % 2 ? RUST : PALE, { at: [x, 0.2, z * 2.5] }).glow(ball(0.13), '#ffe2a8', 5, { at: [x, 2.6, z * 2.5] });
      k.hull(box(0.36, 0.36, 5.2), STEEL, { at: [x, 2.3, 0] });
    }
    // The crane, half way along with a crate of something.
    k.hull(box(0.9, 0.5, 1), RUST, { at: [3.6, 2, 0.7] }).hull(tube(0.05, 1, 5), DARK, { at: [3.6, 1.3, 0.7] }).hull(box(0.7, 0.5, 0.6), STEEL, { at: [3.6, 0.8, 0.7] });
    return k.add(hauler(), { at: [2.8, -0.5, 0], scale: 0.86 });
  },
  smelter() {
    const k = new Kit()
      .hull(tube(2.4, 2.6, 10, 1.7), DARK)
      .hull(box(2.6, 1.3, 3.2), RUST, { at: [1.9, -0.4, 0] })
      .glow(tube(1.35, 0.1, 20), '#ff7a2e', 5, { at: [0, 1.33, 0] })
      .glow(box(0.1, 0.55, 1.9), '#ff8a3d', 3.4, { at: [3.22, -0.35, 0] });
    for (const z of [-1.1, 1.1]) k.hull(tube(0.32, 3.2, 8), STEEL, { at: [2.1, 1.1, z] });
    return k;
  },
  refinery() {
    const k = new Kit().hull(box(4.2, 0.5, 4), DARK, { at: [0.4, -0.7, 0] });
    for (const [x, z, r] of [[-0.6, -1, 1.25], [1.7, -1, 1.05], [-0.6, 1.2, 1.05], [1.7, 1.1, 1.3]] as const) {
      k.hull(ball(r), PALE, { at: [x, 0.35, z] });
      k.glow(ring(r * 1.01, 0.045, 4, 28), '#7fe3ff', 2.6, { at: [x, 0.35, z], turn: [HALF, 0, 0] });
    }
    return k.hull(tube(0.16, 3.4, 6), STEEL, { at: [0.55, 0.9, 0], turn: [HALF, 0, 0] });
  },
  foundry() {
    const k = new Kit()
      .hull(box(5.4, 1.5, 2.6), STEEL, { at: [0.6, 0, 0] })
      .hull(tube(0.95, 5.8, 14), DARK, { at: [0.8, 1.1, 0], turn: [0, 0, HALF] })
      .glow(tube(0.6, 0.1, 14), '#ff5b4a', 5, { at: [3.72, 1.1, 0], turn: [0, 0, HALF] });
    for (let i = 0; i < 4; i++) {
      k.hull(ring(1.1, 0.16, 6, 20), PALE, { at: [-1.2 + i * 1.3, 1.1, 0], turn: [0, HALF, 0] });
      k.glow(box(0.6, 0.12, 0.06), '#ff8a6a', 2.6, { at: [-1.2 + i * 1.3, 0.1, 1.32] });
    }
    return k;
  },
  shipyard() {
    const k = new Kit().hull(box(8.4, 0.4, 0.8), DARK, { at: [2.4, -1.6, 0] }).hull(box(8.4, 0.3, 0.5), DARK, { at: [2.4, 2, 0] });
    for (let i = 0; i < 6; i++) {
      const x = -1.4 + i * 1.5;
      for (const z of [-1, 1]) {
        k.hull(box(0.28, 3.4, 0.28), PALE, { at: [x, 0.2, z * 1.9], turn: [z * 0.12, 0, 0] });
        k.glow(ball(0.1), '#ffe2a8', 4, { at: [x, 1.9, z * 1.7] });
      }
      k.hull(box(0.26, 0.26, 3.9), STEEL, { at: [x, 1.9, 0] }).hull(box(0.26, 0.26, 4), STEEL, { at: [x, -1.5, 0] });
    }
    return k.add(frigate(), { at: [2.4, 0.1, 0], scale: 1.15 });
  },
  depot() {
    const k = new Kit().hull(box(4.6, 0.3, 4.2), DARK, { at: [0.6, -0.9, 0] });
    for (let i = 0; i < 9; i++) {
      const tall = 1 + ((i * 5) % 3) * 0.75;
      k.hull(box(1.2, tall, 1.1), [RUST, PALE, STEEL][i % 3]!, { at: [-0.8 + (i % 3) * 1.4, -0.75 + tall / 2, -1.4 + Math.floor(i / 3) * 1.4] });
    }
    return k;
  },
  quarry() {
    const k = new Kit().hull(box(3, 1.4, 3), DARK).hull(tube(1.9, 0.5, 6), '#c9a27c', { at: [0, 1, 0] });
    for (let i = 0; i < 3; i++) {
      k.hull(tube(0.75, 0.9, 6, 0.3), '#d8bfa2', { at: [3 + i * 1.5, -0.2, (i - 1) * 1.2] });
      k.hull(box(3.4, 0.22, 0.3), STEEL, { at: [2.4, 0.35, (i - 1) * 1.1], turn: [0, 0, -0.1] });
    }
    return k.glow(tube(1.2, 0.08, 6), '#ffe0b0', 2.4, { at: [0, 1.28, 0] });
  },
  farm() {
    const k = new Kit().hull(box(6.4, 0.4, 0.8), DARK, { at: [1.6, -0.9, 0] });
    for (let i = 0; i < 3; i++) {
      const x = -0.8 + i * 2.5;
      k.hull(tube(1.12, 0.6, 20), PALE, { at: [x, -0.5, 0] });
      k.hull(ball(1.05), '#3f7a45', { at: [x, -0.1, 0], scale: [1, 0.75, 1] });
      k.glow(ring(1.08, 0.05, 4, 28), '#b8ff9a', 2.4, { at: [x, -0.18, 0], turn: [HALF, 0, 0] });
      k.hull(ring(1.06, 0.05, 4, 20), PALE, { at: [x, 0, 0] });
    }
    return k;
  },
  fab() {
    const k = new Kit().hull(box(5, 1.1, 3.4), PALE, { at: [0.7, -0.2, 0] }).hull(box(3.8, 0.8, 2.4), STEEL, { at: [0.7, 0.75, 0] });
    for (let i = 0; i < 5; i++) for (const z of [-1, 0, 1]) if ((i * 3 + z + 1) % 4) k.glow(box(0.5, 0.06, 0.5), '#ffb3f2', 2.2, { at: [-0.9 + i * 0.8, 1.18, z * 0.75] });
    return k.glow(box(4.6, 0.1, 0.08), '#ff9cec', 3, { at: [0.7, 0, 1.72] }).glow(box(4.6, 0.1, 0.08), '#ff9cec', 3, { at: [0.7, 0, -1.72] });
  },
  platers() {
    const k = new Kit().hull(box(5.8, 0.5, 3.6), DARK, { at: [0.8, -0.8, 0] });
    for (let i = 0; i < 5; i++) k.hull(box(0.2, 2.2 - (i % 2) * 0.5, 3), i % 2 ? STEEL : PALE, { at: [-1.2 + i * 1.05, 0.5, 0], turn: [0, 0, 0.16] });
    for (const z of [-1.7, 1.7]) k.hull(box(5.6, 0.26, 0.26), RUST, { at: [0.8, 1.7, z] }).glow(ball(0.16), '#bfe4ff', 6, { at: [z * 0.9, 1.45, z] });
    return k;
  },
  /** Racks of glass, and something bright they are arguing about. */
  laboratory() {
    const k = new Kit().hull(tube(2.7, 1, 6), DARK, { at: [0, -0.5, 0] }).hull(tube(2.3, 0.7, 6), PALE, { at: [0, 0.3, 0] });
    k.glow(ball(0.75), '#b9a4ff', 3.4, { at: [0, 1.9, 0] });
    for (let i = 0; i < 3; i++) k.hull(ring(1.5 + i * 0.32, 0.08, 6, 36), i % 2 ? STEEL : PALE, { at: [0, 1.9, 0], turn: [0.4 + i * 1.05, i * 0.7, 0] });
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2;
      const at = (y: number): [number, number, number] => [Math.cos(a) * 2.7, y, Math.sin(a) * 2.7];
      k.hull(tube(0.42, 1.9, 10), i % 2 ? STEEL : PALE, { at: at(0.35) }).hull(ball(0.42), i % 2 ? STEEL : PALE, { at: at(1.3) });
      k.glow(box(0.1, 0.9, 0.3), i % 2 ? '#8fc4ff' : '#b9a4ff', 2.6, { at: [Math.cos(a) * 3.12, 0.4, Math.sin(a) * 3.12], turn: [0, -a, 0] });
    }
    return k;
  },
  /** A round hall with a board outside that everybody can read. */
  exchange() {
    const k = new Kit().hull(tube(2.9, 0.9, 28), PALE).hull(tube(2.3, 1.1, 28, 2), STEEL, { at: [0, 0.9, 0] }).hull(tube(0.9, 1.2, 14, 0.5), PALE, { at: [0, 1.9, 0] }).glow(ball(0.3), '#ffd27a', 6, { at: [0, 2.7, 0] });
    windows(k, 2.93, 0.05, 26);
    for (const [i, a] of [-0.75, 0, 0.75].entries()) {
      const [x, z] = [Math.cos(a) * 4, Math.sin(a) * 4];
      k.hull(box(0.2, 2.1, 2.3), DARK, { at: [x, 1, z], turn: [0, -a, 0] }).hull(box(1.4, 0.16, 0.2), DARK, { at: [x * 0.82, 0, z * 0.82], turn: [0, -a, 0] });
      for (let n = 0; n < 5; n++) k.glow(box(0.08, 0.13, 0.7 + ((n * 7 + i * 3) % 5) * 0.24), n % 3 ? '#ffd27a' : '#8dffb8', 2.6, { at: [Math.cos(a) * 4.14, 0.3 + n * 0.36, Math.sin(a) * 4.14], turn: [0, -a, 0] });
    }
    return k;
  },
  /** A parade ground, a mast and three hulls to practise on. */
  academy() {
    const k = new Kit().hull(box(5.4, 0.4, 4.6), DARK, { at: [0.8, -0.3, 0] }).hull(box(1.9, 1.7, 4), PALE, { at: [-1, 0.7, 0] }).hull(box(1.2, 0.7, 2.2), STEEL, { at: [-1, 1.9, 0] });
    for (let i = 0; i < 5; i++) if (i !== 2) k.glow(box(0.1, 0.3, 0.42), WINDOW, 2, { at: [-0.02, 0.8, -1.5 + i * 0.75] });
    k.hull(tube(0.07, 4, 6), PALE, { at: [-1, 4, 0] }).glow(ball(0.2), '#ff7350', 7, { at: [-1, 6, 0] });
    for (const z of [-1.3, 0, 1.3]) k.add(cutter(), { at: [2.2, 0.25, z], turn: [0, 0, 0.05], scale: 0.42 });
    return k.glow(box(4.8, 0.07, 0.09), '#ff7350', 2.4, { at: [1, -0.06, 2.24] }).glow(box(4.8, 0.07, 0.09), '#ff7350', 2.4, { at: [1, -0.06, -2.24] });
  },
  observatory() {
    const k = new Kit().hull(tube(1.7, 2, 18), STEEL).hull(ball(1.75), PALE, { at: [0, 1.1, 0] });
    k.hull(tube(2.5, 0.9, 28, 0.6), PALE, { at: [2.6, 1.9, 0], turn: [0, 0, 1.1] });
    k.glow(ring(2.5, 0.06, 4, 40), '#9fd0ff', 3, { at: [3, 1.72, 0], turn: [HALF, HALF - 0.47, 0] });
    return k.hull(tube(0.07, 2.2, 6), DARK, { at: [2, 2.3, 0], turn: [0, 0, 1.1] }).glow(ball(0.2), '#cfe8ff', 7, { at: [1.1, 2.75, 0] });
  },
  bastion() {
    const k = new Kit().hull(tube(2.6, 1.6, 8, 2.1), DARK).hull(tube(1.7, 1, 8, 1.3), STEEL, { at: [0, 1.2, 0] });
    for (const z of [-0.5, 0.5]) k.hull(tube(0.17, 4.4, 8), PALE, { at: [2.3, 1.5, z], turn: [0, 0, HALF - 0.12] }).glow(ball(0.15), '#ff7a5a', 5, { at: [4.5, 1.78, z] });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.hull(box(0.7, 1.1, 0.9), i % 2 ? RUST : STEEL, { at: [Math.cos(a) * 2.5, 0.3, Math.sin(a) * 2.5], turn: [0, -a, 0] });
    }
    return k;
  },
  drydock() {
    const k = new Kit().hull(box(8, 0.4, 0.7), DARK, { at: [2.2, -1.6, 0] });
    for (let i = 0; i < 5; i++) {
      const x = -1.2 + i * 1.75;
      k.hull(arc(2.1, 2.45, 4.2, 0.3), i % 2 ? STEEL : PALE, { at: [x, 0.1, 0], turn: [0, HALF, -HALF] });
      for (const z of [-1, 1]) k.glow(ball(0.11), '#ffdf94', 5, { at: [x, 1.3, z * 1.75] });
    }
    return k;
  },
  nest() {
    return new Kit().hull(ball(2), CHITIN);
  },
};

/** Where modules go: opposite each other first, so a small station still looks finished, then outwards. */
const BERTHS: [turn: number, out: number][] = [
  [0, 9.4], [Math.PI, 9.4], [HALF, 9.4], [-HALF, 9.4], [HALF / 2, 13], [Math.PI + HALF / 2, 13], [Math.PI - HALF / 2, 13], [-HALF / 2, 13], [0, 18], [Math.PI, 18], [HALF, 18], [-HALF, 18], [HALF / 2, 21], [Math.PI + HALF / 2, 21],
];

export function station(modules: { id: ModuleId; mark?: number }[], livery: string, size = 0): Kit {
  const k = new Kit()
    .hull(tube(2.3, 2.4, 18), STEEL)
    .hull(tube(1.6, 4.6, 14, 1.1), PALE, { at: [0, 1.2, 0] })
    .hull(tube(0.12, 5, 6), DARK, { at: [0, 5.4, 0] })
    .hull(ring(5.2, 0.3, 6, 44), DARK, { turn: [HALF, 0, 0] })
    .glow(ring(5.2, 0.1, 4, 64), livery, 2.6, { at: [0, 0.34, 0], turn: [HALF, 0, 0] })
    .glow(ball(0.24), livery, 8, { at: [0, 8, 0] });
  windows(k, 2.33, 0.4, 20);
  windows(k, 2.33, -0.4, 20);
  // Every time a station grows, its middle gets taller and it hangs out another ring.
  if (size > 0) {
    k.hull(tube(1.9, 2.2, 16, 1.4), STEEL, { at: [0, -2, 0] }).hull(ring(3.4, 0.34, 6, 36), PALE, { at: [0, -2.6, 0], turn: [HALF, 0, 0] });
    k.glow(ring(3.4, 0.09, 4, 48), livery, 2.4, { at: [0, -2.2, 0], turn: [HALF, 0, 0] });
  }
  if (size > 1) {
    k.hull(tube(1.8, 2.6, 16, 1.5), STEEL, { at: [0, 4.2, 0] }).hull(tube(2.7, 0.5, 20), PALE, { at: [0, 5.2, 0] });
    windows(k, 1.72, 4.2, 14);
    k.glow(ring(2.7, 0.07, 4, 40), livery, 3, { at: [0, 5.5, 0], turn: [HALF, 0, 0] });
  }
  if (size > 2) {
    k.hull(ring(15.4, 0.42, 6, 72), STEEL, { turn: [HALF, 0, 0] }).glow(ring(15.4, 0.07, 4, 90), livery, 1.1, { at: [0, 0.46, 0], turn: [HALF, 0, 0] });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      k.hull(box(1.5, 0.9, 1.2), i % 3 ? PALE : DARK, { at: [Math.cos(a) * 15.4, 0, -Math.sin(a) * 15.4], turn: [0, a, 0] });
    }
  }
  modules.forEach(({ id, mark = 0 }, i) => {
    const [turn, out] = BERTHS[i % BERTHS.length]!;
    const a = turn + 0.35;
    const [x, z] = [Math.cos(a), -Math.sin(a)];
    k.hull(box(out - 3.4, 0.6, 0.8), DARK, { at: [x * out * 0.49, -0.2, z * out * 0.49], turn: [0, a, 0] });
    k.glow(box(3.2, 0.08, 0.12), livery, 2.6, { at: [x * 4.4, 0.14, z * 4.4], turn: [0, a, 0] });
    k.add(MODULE[id](), { at: [x * out, 0, z * out], turn: [0, a, 0], scale: 1.18 + mark * 0.08 });
    // A lamp on the arm for every improvement.
    for (let n = 0; n < mark; n++) k.glow(ball(0.24), '#ffdf94', 6, { at: [x * (6 + n * 0.8), 0.42, z * (6 + n * 0.8)] });
  });
  return k;
}

/** An old bulk hauler gone nowhere, with everything they ever took bolted on. */
export function haven(): Kit {
  const [SOOT, BLOOD] = ['#33303f', '#7a2f3f'];
  const k = new Kit().hull(box(17, 2.2, 2.6), SOOT).hull(wedge(5, 3, 1.4, 3.4, -0.2), DARK, { at: [10, 0.3, 0] }).hull(box(3.4, 4, 5.4), DARK, { at: [-9, 0.4, 0] });
  for (let i = 0; i < 9; i++) {
    const x = -6 + i * 1.7;
    for (const z of [-1, 1]) {
      if ((i * 5 + z) % 4 === 0) continue;
      k.hull(box(1.5, 1 + ((i * 3) % 4) * 0.5, 1.8), [RUST, BLOOD, STEEL][(i + (z > 0 ? 1 : 0)) % 3]!, { at: [x, 0.3 * ((i % 3) - 1), z * 2.4] });
    }
    if (i % 2) k.glow(box(0.5, 0.14, 0.1), WINDOW, 2.4, { at: [x, 1.2, 1.4] });
  }
  k.add(freighter(), { at: [-2, 3.2, -1], turn: [0.2, 0.7, 0.1], scale: 1.3 });
  k.add(corsair(), { at: [4, 2.6, 4.6], turn: [0, -0.5, 0] });
  for (const [x, h] of [[-9, 7], [-3, 5], [6, 6]] as const) k.hull(tube(0.1, h, 6), DARK, { at: [x, h / 2, 0] }).glow(ball(0.22), '#ff2f62', 9, { at: [x, h, 0] });
  return k.glow(ring(4.2, 0.09, 4, 48), '#ff2f62', 3, { at: [0, 0.2, 0], turn: [HALF, 0, 0] });
}

/** Where the Swarm comes from: a clutch of cells round something bright. */
export function nest(): Kit {
  const k = new Kit().glow(ball(3), '#c2f03c', 1.5).hull(ring(4.4, 1.1, 7, 26), CHITIN, { turn: [HALF, 0, 0] });
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4;
    const y = 1 - (i / 21) * 2;
    const r = Math.sqrt(1 - y * y);
    const at: [number, number, number] = [Math.cos(a) * r * 5.4, y * 4.6, Math.sin(a) * r * 5.4];
    k.hull(ball(1.2 + ((i * 7) % 5) * 0.16), i % 3 ? CHITIN : BONE, { at });
    if (i % 2) k.glow(ball(0.42), '#d8ff5a', 4, { at: [at[0] * 1.2, at[1] * 1.2, at[2] * 1.2] });
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    k.hull(wedge(7 + (i % 3) * 2, 0.8, 0.05, 1.5), BONE, { at: [Math.cos(a) * 9, Math.sin(i * 2) * 1.6, -Math.sin(a) * 9], turn: [0, a, Math.sin(i * 3) * 0.25] });
  }
  return k;
}

/** One hoop of the Crown, lying in the XY plane round a star of radius ~36. */
export function hoop(r: number): Kit {
  const k = new Kit().hull(ring(r, 0.7, 6, 128), '#8d7458');
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    k.hull(arc(r * 0.985, r * (i % 4 ? 1.03 : 1.06), 0.095, i % 4 ? 2.4 : 3.6), i % 2 ? '#5c5566' : '#a38a68', { turn: [0, 0, t] });
    if (i % 2) k.glow(box(0.5, 1.5, 1.2), '#ffc36b', 4, { at: [Math.cos(t) * r * 0.978, Math.sin(t) * r * 0.978, 0], turn: [0, 0, t] });
  }
  return k;
}

/** A sixth of a great work: a street in orbit, lit in the colour of what it is for. */
export function span(r: number, hue: string): Kit {
  const sweep = Math.PI / 3;
  const k = new Kit().hull(arc(r, r + 2.6, sweep - 0.02, 1.1), '#a38a68').hull(arc(r + 2.6, r + 3.1, sweep - 0.02, 2.6), '#cfd0dc');
  for (let i = 0; i < 9; i++) {
    const t = -sweep / 2 + ((i + 0.5) / 9) * sweep;
    const at = (d: number, z = 0): [number, number, number] => [Math.cos(t) * d, Math.sin(t) * d, z];
    const tall = 2 + ((i * 7) % 5) * 0.9;
    k.hull(box(tall, 1.3, 1.5), i % 3 ? '#8a8a9c' : '#5c5566', { at: at(r + 3 + tall / 2, (i % 2) * 1.6 - 0.8), turn: [0, 0, t] });
    k.glow(box(0.25, 0.5, 1.2), hue, 5, { at: at(r + 3.2 + tall, (i % 2) * 1.6 - 0.8), turn: [0, 0, t] });
    k.glow(box(0.14, 2.6, 0.3), hue, 3.4, { at: at(r - 0.15), turn: [0, 0, t] });
    for (const z of [-0.7, 0.7]) k.glow(box(0.3, 0.3, 0.12), '#ffd9a0', 2.4, { at: at(r + 1.4, z), turn: [0, 0, t] });
  }
  return k;
}

/** Bare frame shown while goods for a new station are still arriving. */
export function scaffold(): Kit {
  const k = new Kit().hull(ring(5.2, 0.18, 5, 40), DARK, { turn: [HALF, 0, 0] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.hull(box(5.2, 0.16, 0.16), STEEL, { at: [Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6], turn: [0, -a, 0] });
    k.hull(box(0.16, 3, 0.16), STEEL, { at: [Math.cos(a) * 5.2, 0, Math.sin(a) * 5.2] });
    k.glow(ball(0.16), '#ffcf7a', 5, { at: [Math.cos(a) * 5.2, 1.6, Math.sin(a) * 5.2] });
  }
  return k;
}

/** A gate ring standing in the XY plane, opening along z. An ancient gate's lamps are separate. */
export function gate(r: number, ancient: boolean): Kit {
  const k = new Kit();
  const around = (n: number, make: (i: number, turn: number) => void) => {
    for (let i = 0; i < n; i++) make(i, (i / n) * Math.PI * 2);
  };
  if (!ancient) {
    k.hull(ring(r, r * 0.045, 6, 48), DARK);
    around(12, (i, t) => k.hull(arc(r * 0.94, r * (i % 3 ? 1.07 : 1.15), 0.34, r * 0.16, 0.06), i % 3 ? STEEL : PALE, { turn: [0, 0, t] }));
    around(12, (_, t) => k.glow(box(r * 0.05, r * 0.16, r * 0.2), '#a596ff', 1.7, { at: [Math.cos(t + 0.26) * r * 1.02, Math.sin(t + 0.26) * r * 1.02, 0], turn: [0, 0, t + 0.26] }));
    return k;
  }
  // Built by someone else: dark bronze, three nested rings, and clamps that once held more.
  const [BRONZE, STONE, SOOT] = ['#8d7458', '#5c5566', '#2d2937'];
  k.hull(ring(r * 0.965, r * 0.022, 6, 96), BRONZE);
  k.hull(ring(r * 1.17, r * 0.016, 6, 96), SOOT, { at: [0, 0, r * 0.09] });
  k.hull(ring(r * 1.17, r * 0.016, 6, 96), SOOT, { at: [0, 0, -r * 0.09] });
  around(24, (i, t) => {
    const place = { turn: [0, 0, t] as [number, number, number] };
    k.hull(arc(r * 0.985, r * 1.08, 0.215, r * 0.15), i % 2 ? STONE : BRONZE, place);
    k.hull(arc(r * 1.08, r * 1.125, 0.12, r * 0.25, 0.08), SOOT, place);
  });
  around(8, (i, t) => {
    const place = { turn: [0, 0, t + 0.13] as [number, number, number] };
    k.hull(arc(r * 0.93, r * 1.24, 0.1, r * 0.3), BRONZE, place);
    // One clamp has lost its horn.
    if (i !== 2) k.hull(arc(r * 1.24, r * 1.46, 0.045, r * 0.12), STONE, place);
    k.hull(arc(r * 0.86, r * 0.93, 0.055, r * 0.14), STONE, place);
  });
  return k;
}
