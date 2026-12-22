import { rebuildReservations } from './ships';
import type { World } from './types';
import { SAVE_VERSION } from './world';

// Earlier worlds are under `relight.save` and `relight.galaxy`. They have another shape, so they are left alone.
const KEY = 'relight.goods';

export interface Save { savedAt: number; world: World }

export const pack = (w: World, now: number): string => JSON.stringify({ savedAt: now, world: w } satisfies Save);

export function unpack(text: string): Save | null {
  try {
    const save = JSON.parse(text) as Save;
    if (save.world?.version !== SAVE_VERSION || !Number.isFinite(save.savedAt)) return null;
    // Games from before stations had managers.
    save.world.hands ??= [];
    rebuildReservations(save.world);
    return save;
  } catch {
    return null;
  }
}

/** `at` is the moment the world has been played up to. */
export function store(w: World, at: number): void {
  try {
    localStorage.setItem(KEY, pack(w, at));
  } catch {
    // Private windows refuse storage; the game still plays, it just forgets.
  }
}

export function recall(): Save | null {
  try {
    const text = localStorage.getItem(KEY);
    return text ? unpack(text) : null;
  } catch {
    return null;
  }
}

export const forget = () => localStorage.removeItem(KEY);
