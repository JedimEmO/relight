import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { Sound } from '../audio/sound';
import type { Game, Selection } from '../game';
import type { Stage } from '../render/stage';
import type { Refusal } from '../sim/commands';
import { FACTIONS, MODULES, TUNING, WARES, WARE_IDS } from '../sim/data';
import { hostileTo, trustedBy } from '../sim/economy';
import { defOf, gateAt, nameOf } from '../sim/nav';
import { stationById } from '../sim/ships';
import type { FactionId, PowerId, Project, SectorId, Ship, Stock, World } from '../sim/types';
import { WARE_COLOR, WareIcon } from './icons';

export interface Ctx { game: Game; stage: Stage; sound: Sound }

export const num = (n: number) => Math.round(n).toLocaleString('en').replace('-', '−');
export const clock = (s: number) =>
  s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
export const count = (n: number, what: string) => `${num(n)} ${what}${n === 1 ? '' : 's'}`;
export const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

export const hueOf = (f: FactionId | null) => (f ? FACTIONS[f].color : '#cbbfe6');
export const the = (f: FactionId) => (f === 'player' ? 'you' : f === 'free' ? 'free traders' : f === 'rival' ? 'Palehand' : f === 'pirate' ? 'pirates' : `the ${FACTIONS[f].short}`);
export const heldLine = (w: World, id: SectorId) => {
  const { owner } = w.sectors[id]!;
  return owner === null ? 'Nobody holds it' : owner === 'player' ? 'Yours' : owner === 'free' ? 'Free port' : `Held by ${the(owner)}`;
};
/** Reads after “They”. */
export const mood = (w: World, p: PowerId) => {
  const { feud, standing } = w.powers[p];
  return feud ? 'are at war with you' : hostileTo(w, p) ? 'are hostile to you' : standing >= TUNING.friendAt ? 'count you a friend' : trustedBy(w, p) ? 'trust you' : standing < -8 ? 'are wary of you' : 'are neutral to you';
};

/** Selects something and brings it into view. */
export function visit({ game, stage }: Pick<Ctx, 'game' | 'stage'>, s: Selection): void {
  const w = game.world;
  game.select(s);
  const { rig } = stage;
  if (s?.kind === 'sector') {
    const { x, y } = defOf(w, s.id).at;
    rig.look(x, y, Math.min(rig.toDistance, 420));
  } else if (s?.kind === 'station') {
    const at = stationById(w, s.id);
    if (at) rig.look(at.x, at.y, 170);
  } else if (s?.kind === 'ship') {
    const v = stage.fleet.views.get(s.id);
    if (v) rig.look(v.x, v.z, Math.min(rig.toDistance, 330));
  } else if (s?.kind === 'gate') {
    const l = w.galaxy.links.find((k) => k.id === s.link)!;
    const at = gateAt(w.galaxy, s.at, s.at === l.a ? l.b : l.a);
    rig.look(at.x, at.y - 6, 170);
  }
}

export function Meter({ value, label, hue }: { value: number; label: string; hue?: string }) {
  return (
    <span class="meter" role="img" aria-label={label} title={label}>
      <i style={{ width: `${Math.min(100, Math.max(0, value * 100))}%`, ...(hue ? { background: hue } : {}) }} />
    </span>
  );
}

/** A button that costs credits, and says what is missing when it cannot be pressed. */
export function Buy({ game, label, detail, cost, no, unit, run }: {
  game: Game; label: string; detail?: ComponentChildren; cost: number; no?: Refusal; unit?: 'insight'; run: () => Refusal | void;
}) {
  const have = unit ? game.world.insight : game.world.credits;
  const poor = have < cost;
  return (
    <button class="act" disabled={poor || !!no} title={no ?? (poor ? `${num(Math.ceil(cost - have))} ${unit ?? 'credits'} short` : '')} onClick={() => { run(); game.changed(); }}>
      <span>{label}{detail && <small>{detail}</small>}</span>
      <em>{num(cost)}{unit && <small> {unit}</small>}</em>
      {poor && !no && <i class="saving" style={{ width: `${Math.max(0, (have / cost) * 100)}%` }} />}
    </button>
  );
}

/** Asks once more before doing something hard to undo. */
export function Sure({ label, ask, run }: { label: string; ask: string; run: () => void }) {
  const [armed, arm] = useState(false);
  return <button class={armed ? 'chip grave' : 'chip'} onBlur={() => arm(false)} onClick={() => (armed ? (arm(false), run()) : arm(true))}>{armed ? ask : label}</button>;
}

export function ProjectList({ project }: { project: Project }) {
  return (
    <ul class="stock">
      {WARE_IDS.filter((id) => project.need[id]).map((id) => {
        const [got, need] = [project.got[id] ?? 0, project.need[id]!];
        return (
          <li key={id}>
            <WareIcon ware={id} /><span>{WARES[id].name}</span><em>{num(got)} of {num(need)}</em>
            <Meter value={got / need} label={`${WARES[id].name} delivered`} hue={WARE_COLOR[id]} />
          </li>
        );
      })}
    </ul>
  );
}

export const Goods = ({ goods }: { goods: Partial<Stock> }) => (
  <span class="goods">{WARE_IDS.filter((id) => goods[id]).map((id) => <span key={id} title={WARES[id].name}><WareIcon ware={id} size={14} /> {num(goods[id]!)}</span>)}</span>
);

export function doing(w: World, ship: Ship): string {
  const { job } = ship;
  const to = job && stationById(w, job.to);
  const from = job && stationById(w, job.from);
  const ware = job && WARES[job.ware].name.toLowerCase();
  switch (ship.phase) {
    case 'idle': return ship.pilot ? 'Looking for a deal' : ship.cargo ? `Holding ${ship.cargo.qty} ${WARES[ship.cargo.ware].name.toLowerCase()}` : 'Waiting for you';
    case 'toSource': return `To ${from?.name} for ${job!.qty} ${ware}`;
    case 'loading': return `Loading ${ware} at ${from?.name}`;
    case 'toDest': return `${ship.cargo?.qty} ${ware} to ${to?.name}`;
    case 'unloading': return `Unloading at ${to?.name}`;
    case 'scouting': return 'Charting new space';
    case 'repair': return ship.timer > 0 ? `In repair, ${ship.timer}s` : 'In repair';
    case 'fleet': return `${ship.target !== null ? 'Fighting' : ship.path.length ? 'Under way' : 'On station'} in ${nameOf(w, ship.sector)}`;
  }
}

export const moduleNames = (w: World, id: number) =>
  [...new Set(stationById(w, id)?.modules.map((m) => MODULES[m.id].name))].join(', ');
