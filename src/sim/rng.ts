import type { World } from './types';

/** Mulberry32, with its state in the world so a loaded save continues identically. */
export function random(w: World): number {
  w.rng = (w.rng + 0x6d2b79f5) | 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const between = (w: World, low: number, high: number) => low + (high - low) * random(w);
export const pick = <T>(w: World, list: readonly T[]): T => list[Math.floor(random(w) * list.length)]!;
