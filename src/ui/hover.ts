import type { Game, Selection } from '../game';
import { shipById } from '../sim/commands';
import { FACTIONS, SHIP_STATS, WARES, WARE_IDS } from '../sim/data';
import { available, room } from '../sim/economy';
import { defOf, nameOf } from '../sim/nav';
import { stationById } from '../sim/ships';
import type { WareId, World } from '../sim/types';
import { doing, heldLine, hueOf, list } from './bits';

const names = (ids: WareId[]) => list(ids.map((id) => WARES[id].name.toLowerCase()));

/** Title, one line about it, and what a click would do. */
export function describe(w: World, s: NonNullable<Selection>): { title: string; line: string; act: string; hue: string } | null {
  if (s.kind === 'sector') {
    const sector = w.sectors[s.id]!;
    if (!sector.discovered) return { title: 'Uncharted system', line: 'Nobody in your company has been here.', act: 'Click to send a ship', hue: '#cbbfe6' };
    const count = w.stations.filter((x) => x.sector === s.id && x.slot >= 0).length;
    const fields = Object.keys(defOf(w, s.id).fields) as WareId[];
    return {
      title: nameOf(w, s.id), hue: hueOf(sector.owner),
      line: `${heldLine(w, s.id)}. ${count === 1 ? '1 station' : `${count || 'No'} stations`}${fields.length ? `, ${names(fields)} to dig` : ''}.`,
      act: 'Click to open this system',
    };
  }
  if (s.kind === 'station') {
    const x = stationById(w, s.id);
    if (!x) return null;
    const sells = WARE_IDS.filter((id) => available(x, id) >= 5);
    const wants = WARE_IDS.filter((id) => room(x, id) >= 5);
    const parts = [sells.length && `Sells ${names(sells)}.`, wants.length && `Wants ${names(wants)}.`].filter(Boolean);
    return { title: x.name, hue: hueOf(x.owner), line: x.owner === 'swarm' ? 'It is breathing.' : x.owner === 'pirate' ? 'Pirates fly from here.' : parts.join(' ') || 'Nothing to trade right now.', act: 'Click to see its goods' };
  }
  if (s.kind === 'ship') {
    const x = shipById(w, s.id);
    if (!x) return null;
    const mine = x.owner === 'player';
    return {
      title: mine ? x.name : `${FACTIONS[x.owner].short} ${SHIP_STATS[x.kind].name.toLowerCase()}`, hue: hueOf(x.owner),
      line: mine ? doing(w, x) : x.cargo ? `Carrying ${x.cargo.qty} ${WARES[x.cargo.ware].name.toLowerCase()}` : SHIP_STATS[x.kind].dps ? 'Armed' : 'Empty',
      act: mine && !x.pilot && x.phase === 'idle' ? 'Click to give it orders' : 'Click for details',
    };
  }
  const lit = w.lit.includes(s.link);
  return { title: lit ? 'Ancient gate' : 'Dead gate', hue: '#ffc36b', line: lit ? 'Burning again.' : 'Older than anyone’s charts.', act: lit ? 'Click for details' : 'Click to see what it needs' };
}

/** Follows the pointer and says what is under it. */
export class HoverCard {
  private el = document.createElement('div');
  private title = document.createElement('b');
  private line = document.createElement('span');
  private act = document.createElement('small');
  private x = 0;
  private y = 0;

  constructor(private game: Game, parent: HTMLElement) {
    this.el.className = 'hover-card';
    this.el.append(this.title, this.line, this.act);
    parent.append(this.el);
  }

  move(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  update(): void {
    const s = this.game.hover;
    const text = s && describe(this.game.world, s);
    this.el.classList.toggle('on', !!text);
    if (!text) return;
    const put = (el: HTMLElement, value: string) => el.textContent !== value && (el.textContent = value);
    put(this.title, text.title);
    put(this.line, text.line);
    put(this.act, text.act);
    this.title.style.color = text.hue;
    const right = this.x + 290 > innerWidth;
    const low = this.y + 110 > innerHeight;
    this.el.style.transform = `translate(${this.x + (right ? -16 : 18)}px, ${this.y + (low ? -14 : 16)}px) translate(${right ? '-100%' : '0'}, ${low ? '-100%' : '0'})`;
  }
}
