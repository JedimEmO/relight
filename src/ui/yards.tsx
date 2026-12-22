import { useState } from 'preact/hooks';
import * as cmd from '../sim/commands';
import { CIVIL, CIVIL_IDS, COMMON, FACTIONS, FITS, FIT_IDS, SHIP_STATS, TUNING, WARES, isWarship } from '../sim/data';
import { hostileTo } from '../sim/economy';
import { nameOf } from '../sim/nav';
import type { CivilKind, FitId, Order, Station, WareId } from '../sim/types';
import { goodsFor, hasYard, mayOrder, missing, orderPrice, salePrice, yardsFor } from '../sim/yards';
import { Buy, Goods, Meter, hueOf, list, num, the, visit, type Ctx } from './bits';

const nameFor = (o: Pick<Order, 'kind' | 'fit'>) => `${SHIP_STATS[o.kind].name}${o.fit ? `, ${FITS[o.fit].name.toLowerCase()}` : ''}`;
const holdLine = (kind: CivilKind) => {
  const { only } = CIVIL[kind];
  return `Holds ${SHIP_STATS[kind].hold}. ${only && only.length < 4 ? `Only ${list(only.map((k) => WARES[k].name.toLowerCase()))}.` : CIVIL[kind].about}`;
};
/** What the next ship at this yard is waiting for, in words. */
function waitingFor(s: Station, o: Order): string {
  const short = (Object.entries(goodsFor(o.kind, o.fit)) as [WareId, number][]).filter(([k, n]) => s.stock[k] < n);
  return short.length ? `Waiting for ${list(short.map(([k, n]) => `${num(Math.ceil(n - s.stock[k]))} ${WARES[k].name.toLowerCase()}`))}` : 'Next on the slip';
}

/** Everything a yard has been asked for, the player's own or everybody's. */
function Queue({ ctx, yards, mine }: { ctx: Ctx; yards: Station[]; mine: boolean }) {
  const { game, sound } = ctx;
  const rows = yards.flatMap((s) => [
    ...s.modules.flatMap((m) => (m.building && !isWarship(m.building.kind) ? [{ s, o: m.building, done: m.progress, line: 'On the slip' }] : [])),
    ...s.queue.filter((o) => !isWarship(o.kind)).map((o, i) => ({ s, o, done: null, line: i ? `Number ${i + 1} in line` : waitingFor(s, o) })),
  ]).filter((r) => !mine || r.o.for === 'player');
  if (!rows.length) return null;
  return (
    <ul class="rows queue">
      {rows.map(({ s, o, done, line }) => (
        <li key={o.id} class="row">
          <b>{nameFor(o)}{!mine && o.for !== 'player' && <i class="tag" style={{ color: hueOf(o.for) }}>{the(o.for)}</i>}</b>
          {done === null && o.for === 'player' && <button class="link undo" onClick={() => { sound.click(); cmd.cancelOrder(game.world, s.id, o.id); game.changed(); }}>Cancel</button>}
          <span class="dim">{line}{mine && <> at <button class="link" onClick={() => visit(ctx, { kind: 'station', id: s.id })}>{s.name}</button></>}</span>
          {done !== null && <Meter value={done} label={`${Math.round(done * 100)}% built`} hue={hueOf(o.for)} />}
        </li>
      ))}
    </ul>
  );
}

const goodsLine = (s: Station) => {
  const short = Object.keys(missing(s)) as WareId[];
  return short.length ? `They are waiting for ${list(short.map((k) => WARES[k].name.toLowerCase()))}.` : 'They have the goods on the shelf.';
};

/** On the Company panel: a plain ship from whoever can build it soonest. */
export function OrderShips(ctx: Ctx & { more: boolean }) {
  const { game, more } = ctx;
  const w = game.world;
  const yards = yardsFor(w);
  const s = yards.find((x) => !mayOrder(w, x, 'freighter'));
  return (
    <>
      <Queue ctx={ctx} yards={w.stations.filter(hasYard)} mine />
      {s ? COMMON.filter((k) => more || k === 'freighter').map((k) => (
        <Buy key={k} game={game} label={`Order a ${SHIP_STATS[k].name.toLowerCase()}`} detail={`Holds ${SHIP_STATS[k].hold}${k === 'hauler' ? ', slower' : ''}`}
          cost={orderPrice(w, s, k)} run={() => cmd.orderShip(w, k, undefined, s.id)} />
      )) : <p class="dim">Every yard has enough of your orders for now.</p>}
      {s && <p class="dim">Built at <button class="link" onClick={() => visit(ctx, { kind: 'station', id: s.id })}>{s.name}</button>, {nameOf(w, s.sector)}. {goodsLine(s)}</p>}
    </>
  );
}

/** On a station with a shipyard. The player's own builds everything. */
export function Yard(ctx: Ctx & { station: Station }) {
  const { game, sound, station: s } = ctx;
  const w = game.world;
  const [fit, pick] = useState<FitId | undefined>(undefined);
  const mine = s.owner === 'player';
  const open = mine || yardsFor(w).includes(s);
  const inUse = s.queue.some((o) => !isWarship(o.kind)) || s.modules.some((m) => m.building && !isWarship(m.building.kind));
  return (
    <>
      <h2>Shipyard</h2>
      {inUse ? <Queue ctx={ctx} yards={[s]} mine={false} /> : <p class="dim">Nothing on the slip.</p>}
      {mine && (
        <label class="switch">
          <input type="checkbox" checked={!!s.open} onChange={() => { sound.click(); cmd.openYard(w, s.id, !s.open); game.changed(); }} />
          <span>Build for others<small>Powers that trust you order here first, and so do free traders and Palehand. A freighter brings {num(salePrice('freighter'))}, a hauler {num(salePrice('hauler'))}.</small></span>
        </label>
      )}
      {open ? (
        <>
          {mine && (
            <div class="chips" role="radiogroup" aria-label="Fitting">
              {([undefined, ...FIT_IDS] as const).map((f) => (
                <button key={f ?? 'none'} role="radio" aria-checked={fit === f} class={fit === f ? 'chip on' : 'chip'} onClick={() => { sound.click(); pick(f); }}>{f ? FITS[f].name : 'Plain'}</button>
              ))}
            </div>
          )}
          {mine && <p class="dim">{fit ? `${FITS[fit].name}: ${FITS[fit].about}.` : 'A ship can leave the yard with one extra.'} You pay the wages. Pilots ordered to “My stations” bring the goods.</p>}
          <div class="picker">
            {(mine ? CIVIL_IDS : COMMON).map((k) => (
              <Buy key={k} game={game} label={SHIP_STATS[k].name} detail={<>{holdLine(k)}{mine && <> <Goods goods={goodsFor(k, fit)} /></>}</>}
                cost={orderPrice(w, s, k)} no={mayOrder(w, s, k)} run={() => cmd.orderShip(w, k, mine ? fit : undefined, s.id)} />
            ))}
          </div>
          {!mine && <p class="dim">{goodsLine(s)} The price follows what hull plate, engines and machinery cost here.</p>}
        </>
      ) : <p class="dim">{s.owner !== 'free' && s.owner in w.powers && hostileTo(w, s.owner) ? `The ${FACTIONS[s.owner].short} will not build for you.` : `They only build for those they trust. Standing ${TUNING.trustedAt} needed.`}</p>}
    </>
  );
}
