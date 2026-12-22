import { useState } from 'preact/hooks';
import { FACTIONS, SIDES } from '../sim/data';
import { sectorIds } from '../sim/nav';
import type { World } from '../sim/types';
import { hueOf } from './bits';

const W = 296;
const H = 104;

const ago = (minutes: number) => (minutes < 1 ? 'Now' : minutes < 60 ? `${Math.round(minutes)} min ago` : `${(minutes / 60).toFixed(1).replace('.0', '')} h ago`);

/** Who held how much of the galaxy, from the first minute to this one. Empty height is space nobody held. */
export function Chronicle({ w }: { w: World }) {
  const [at, point] = useState<number | null>(null);
  const { rows, every } = w.chronicle;
  if (rows.length < 4) return null;
  const all = sectorIds(w.galaxy).length;
  const x = (i: number) => (i / (rows.length - 1)) * W;
  const y = (n: number) => H - (n / all) * H;
  const floor = rows.map(() => 0);
  const bands = SIDES.map((side, k) => {
    const low = [...floor];
    rows.forEach((r, i) => (floor[i]! += r[k]!));
    const top = floor.map((n, i) => `${x(i).toFixed(1)} ${y(n).toFixed(1)}`);
    const bottom = low.map((n, i) => `${x(i).toFixed(1)} ${y(n).toFixed(1)}`).reverse();
    return { side, k, d: `M${top.join('L')}L${bottom.join('L')}Z` };
  }).filter(({ k }) => rows.some((r) => r[k]! > 0));
  // The record thins itself out now and then, maybe under the pointer.
  const shown = Math.min(at ?? rows.length - 1, rows.length - 1);
  const row = rows[shown]!;
  const move = (e: PointerEvent) => {
    const box = (e.currentTarget as Element).getBoundingClientRect();
    point(Math.max(0, Math.min(rows.length - 1, Math.round(((e.clientX - box.left) / box.width) * (rows.length - 1)))));
  };
  return (
    <figure class="chronicle">
      <figcaption>Systems held<em>{ago((rows.length - 1 - shown) * every)}</em></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" onPointerMove={move} onPointerLeave={() => point(null)}>
        {bands.map(({ side, d }) => <path key={side} d={d} fill={hueOf(side)} />)}
        {at !== null && <line x1={x(shown)} x2={x(shown)} y1={0} y2={H} />}
      </svg>
      <ul>
        {bands.map(({ side, k }) => <li key={side} style={{ '--hue': hueOf(side) }}><span>{FACTIONS[side].short}</span><b>{row[k]}</b></li>)}
      </ul>
    </figure>
  );
}
