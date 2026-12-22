import * as cmd from '../sim/commands';
import { FACTIONS, FITS, SHIP_STATS, TUNING, WARES, isWarship } from '../sim/data';
import { hostileTo } from '../sim/economy';
import { has } from '../sim/stars';
import type { Order, Station, WareId } from '../sim/types';
import { goodsFor, hasYard, salePrice, yardsFor } from '../sim/yards';
import { Meter, hueOf, list, num, the, visit, type Ctx } from './bits';
import { OrderForm } from './ships';

const nameFor = (o: Pick<Order, 'kind' | 'fit'>) => `${SHIP_STATS[o.kind].name}${o.fit ? `, ${FITS[o.fit].name.toLowerCase()}` : ''}`;
/** What the next ship at this yard is waiting for, in words. */
function waitingFor(s: Station, o: Order): string {
  const short = (Object.entries(goodsFor(o.kind, o.fit)) as [WareId, number][]).filter(([k, n]) => s.stock[k] < n);
  return short.length ? `Waiting for ${list(short.map(([k, n]) => `${num(Math.ceil(n - s.stock[k]))} ${WARES[k].name.toLowerCase()}`))}` : 'Next on the slip';
}

/** Everything a yard has been asked for, the player's own or everybody's. */
function Queue({ ctx, yards, mine }: { ctx: Ctx; yards: Station[]; mine: boolean }) {
  const { game, sound } = ctx;
  const w = game.world;
  const rows = yards.flatMap((s) => [
    ...s.modules.flatMap((m) => (m.building && !isWarship(m.building.kind) ? [{ s, o: m.building, done: m.progress, line: 'On the slip' }] : [])),
    ...s.queue.filter((o) => !isWarship(o.kind)).map((o, i) => ({ s, o, done: null, line: i ? `Number ${i + 1} in line` : waitingFor(s, o) })),
  ]).filter((r) => !mine || r.o.for === 'player');
  if (!rows.length) return null;
  return (
    <ul class="rows queue">
      {rows.map(({ s, o, done, line }) => (
        <li key={o.id} class="row">
          <b>{nameFor(o)}{o.for === 'player' && o.task?.post !== undefined && <i class="tag">for {w.stations.find((x) => x.id === o.task!.post)?.name ?? 'you'}</i>}{!mine && o.for !== 'player' && <i class="tag" style={{ color: hueOf(o.for) }}>{the(o.for)}</i>}</b>
          {done === null && o.for === 'player' && <button class="link undo" onClick={() => { sound.click(); cmd.cancelOrder(w, s.id, o.id); game.changed(); }}>Cancel</button>}
          <span class="dim">{line}{mine && <> at <button class="link" onClick={() => visit(ctx, { kind: 'station', id: s.id })}>{s.name}</button></>}</span>
          {done !== null && <Meter value={done} label={`${Math.round(done * 100)}% built`} hue={hueOf(o.for)} />}
        </li>
      ))}
    </ul>
  );
}

/** On the Company panel: what is coming, and more of it. */
export function OrderShips(ctx: Ctx) {
  const w = ctx.game.world;
  return (
    <>
      <Queue ctx={ctx} yards={w.stations.filter(hasYard)} mine />
      <h3>Order ships</h3>
      <OrderForm {...ctx} />
    </>
  );
}

/** On a station with a shipyard. The player's own builds everything. */
export function Yard(ctx: Ctx & { station: Station }) {
  const { game, sound, station: s } = ctx;
  const w = game.world;
  const mine = s.owner === 'player';
  const open = yardsFor(w).includes(s);
  const inUse = s.queue.some((o) => !isWarship(o.kind)) || s.modules.some((m) => m.building && !isWarship(m.building.kind));
  return (
    <>
      <h2>Shipyard</h2>
      {inUse ? <Queue ctx={ctx} yards={[s]} mine={false} /> : <p class="dim">Nothing on the slip.</p>}
      {mine && (
        <label class="switch">
          <input type="checkbox" checked={!!s.open} onChange={() => { sound.click(); cmd.openYard(w, s.id, !s.open); game.changed(); }} />
          <span>Build for others<small>Powers that trust you order here first, and so do free traders and Palehand. A freighter brings {num(salePrice(w, 'freighter', s))}, a hauler {num(salePrice(w, 'hauler', s))}.</small></span>
        </label>
      )}
      {open ? (
        <>
          <OrderForm {...ctx} yard={s.id} />
          <p class="dim">{mine ? 'You pay the wages. Pilots ordered to “My stations” bring the goods.' : 'The price follows what hull plate, engines and machinery cost here.'}</p>
        </>
      ) : <p class="dim">{has(w, 'homebuilt') ? 'You only fly what you built yourself.' : s.owner !== 'free' && s.owner in w.powers && hostileTo(w, s.owner) ? `The ${FACTIONS[s.owner].short} will not build for you.` : mine ? 'This yard is not working.' : `They only build for those they trust. Standing ${TUNING.trustedAt} needed.`}</p>}
    </>
  );
}
