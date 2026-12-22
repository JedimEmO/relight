import { FACTIONS, SHIP_STATS } from '../sim/data';
import { isSite } from '../sim/economy';
import { defOf, nameOf, sectorIds } from '../sim/nav';
import type { SectorId, World } from '../sim/types';
import { heldBy } from '../sim/war';
import type { Stage } from './stage';

export interface Caption { title: string; text: () => string }
interface Shot extends Caption {
  key: string;
  seconds: number;
  /** Where to look this frame, or null when there is nothing left to see. */
  at(): { x: number; z: number } | null;
  distance: [number, number];
  yaw: [number, number];
  /** Added to the usual pitch. Negative looks along the plane. */
  tilt: number;
}

const FADE = 0.9;
const any = <T>(from: T[]): T | undefined => from[Math.floor(Math.random() * from.length)];

/** Films the galaxy while the player leans back. Cuts between shots through black. */
export class Director {
  active = false;
  caption: Caption | null = null;
  private veil = document.createElement('div');
  private shot: Shot | null = null;
  private age = 0;
  private recent: string[] = [];
  private back = { x: 0, z: 0, distance: 0 };

  constructor(private stage: Stage, private describe: (w: World, ship: number) => string, parent: HTMLElement) {
    this.veil.className = 'veil';
    parent.append(this.veil);
  }

  start(): void {
    const { rig } = this.stage;
    this.back = { x: rig.toX, z: rig.toZ, distance: rig.toDistance };
    this.active = true;
    this.shot = null;
  }

  stop(): void {
    this.active = false;
    this.caption = null;
    this.veil.style.opacity = '0';
    const { rig } = this.stage;
    rig.yaw = rig.tilt = 0;
    rig.look(this.back.x, this.back.z, this.back.distance);
  }

  /** Returns true when the caption changed. */
  update(w: World, dt: number): boolean {
    let cut = false;
    this.age += dt;
    let at = this.shot?.at() ?? null;
    if (!this.shot || !at || this.age > this.shot.seconds) {
      this.shot = this.pick(w);
      this.age = 0;
      this.caption = this.shot;
      this.recent = [this.shot.key, ...this.recent].slice(0, 7);
      at = this.shot.at() ?? { x: 0, z: 0 };
      cut = true;
    }
    const { rig } = this.stage;
    const { seconds, distance, yaw, tilt } = this.shot;
    const t = this.age / seconds;
    rig.x = rig.toX = at.x;
    rig.z = rig.toZ = at.z;
    rig.distance = rig.toDistance = distance[0] * (distance[1] / distance[0]) ** t;
    rig.yaw = yaw[0] + (yaw[1] - yaw[0]) * t;
    rig.tilt = tilt;
    this.veil.style.opacity = String(Math.max(0, 1 - this.age / FADE, 1 - (seconds - this.age) / FADE).toFixed(3));
    return cut;
  }

  private pick(w: World): Shot {
    const shots = this.options(w);
    const fresh = shots.filter((s) => !this.recent.includes(s.key));
    // A battle never waits its turn.
    return fresh.find((s) => s.key.startsWith('battle')) ?? any(fresh) ?? shots[shots.length - 1]!;
  }

  private options(w: World): Shot[] {
    const { views } = this.stage.fleet;
    const seen = sectorIds(w.galaxy).filter((id) => w.sectors[id]!.discovered);
    const shots: Shot[] = [];
    const sweep = (by: number): [number, number] => (Math.random() < 0.5 ? [-by, by] : [by, -by]);

    for (const id of seen) {
      const c = defOf(w, id).at;
      const here = () => [...views.values()].filter((v) => v.shown && Math.hypot(v.x - c.x, v.z - c.y) < 105 && SHIP_STATS[v.kind].dps > 0);
      if (w.tick - w.sectors[id]!.lastFight > 5 || here().length < 3) continue;
      let last = { ...middle(here()) };
      shots.push({
        key: `battle ${id}`, seconds: 18, title: nameOf(w, id), distance: [210, 130], yaw: sweep(0.3), tilt: -0.22,
        text: () => {
          const sides = [...new Set(here().map((v) => FACTIONS[v.owner].short))];
          return sides.length > 1 ? `${sides.slice(0, -1).join(', ')} and ${sides.at(-1)} ships, exchanging views` : 'What is left of a battle';
        },
        at: () => {
          const now = here();
          // Glide with the fight instead of twitching with it.
          if (now.length) {
            const m = middle(now);
            last = { x: last.x + (m.x - last.x) * 0.02, z: last.z + (m.z - last.z) * 0.02 };
          }
          return last;
        },
      });
    }

    const flying = [...views.values()].filter((v) => v.shown && (w.ships.find((s) => s.id === v.id)?.path.length ?? 0) > 0);
    const follow = any(flying.filter((v) => v.owner === 'player')) ?? any(flying);
    const other = any(flying);
    for (const v of new Set([follow, other])) {
      if (!v) continue;
      const ship = w.ships.find((s) => s.id === v.id)!;
      shots.push({
        key: `ship ${v.id}`, seconds: 15, distance: [62, 84], yaw: sweep(0.35), tilt: -0.3,
        title: ship.name || `${FACTIONS[v.owner].short} ${SHIP_STATS[v.kind].name}`,
        text: () => this.describe(w, v.id),
        at: () => { const now = views.get(v.id); return now?.shown ? { x: now.x, z: now.z } : null; },
      });
    }

    const site = any(w.stations.filter((s) => !isSite(s) && s.modules.length > 0 && w.sectors[s.sector]!.discovered));
    if (site) shots.push({
      key: `station ${site.id}`, seconds: 14, title: site.name, distance: [96, 70], yaw: sweep(0.4), tilt: -0.26,
      text: () => `${nameOf(w, site.sector)}. ${site.owner === 'player' ? 'Yours' : FACTIONS[site.owner].name}.`,
      at: () => ({ x: site.x, z: site.y }),
    });

    for (const id of [any(seen), any(seen)] as SectorId[]) {
      const def = defOf(w, id);
      shots.push({
        key: `world ${id}`, seconds: 16, title: def.name, distance: [270, 190], yaw: sweep(0.22), tilt: -0.16,
        text: () => def.about, at: () => ({ x: def.at.x, z: def.at.y - 24 }),
      });
    }

    shots.push({
      key: 'map', seconds: 15, title: 'Relight', distance: [2900, 2300], yaw: [0, 0], tilt: 0,
      text: () => {
        const mine = heldBy(w, 'player').length;
        return `Hour ${Math.floor(w.tick / 3600) + 1}. ${seen.length} systems charted${mine ? `, ${mine} yours` : ''}.`;
      },
      at: () => ({ x: 0, z: 0 }),
    });
    return shots;
  }
}

const middle = (vs: { x: number; z: number }[]) => ({
  x: vs.reduce((n, v) => n + v.x, 0) / vs.length, z: vs.reduce((n, v) => n + v.z, 0) / vs.length,
});
