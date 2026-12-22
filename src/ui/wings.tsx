import * as cmd from '../sim/commands';
import { SHIP_STATS } from '../sim/data';
import { KNACKS, LEVELS, MOST_WINGS, ORDERS, ORDER_IDS, levelOf, pointless, shipsOf, wingOf } from '../sim/fleets';
import { nameOf } from '../sim/nav';
import { corsairs, protection, siegeOf } from '../sim/pirates';
import type { SectorId, Ship, Station, Wing } from '../sim/types';
import { heldLine, Meter, Buy, count, doing, num, visit, type Ctx } from './bits';

function Orders({ game, sound, wing }: Ctx & { wing: Wing }) {
  const w = game.world;
  return (
    <>
      <div class="chips" role="group" aria-label={`Orders for ${wing.name}`}>
        {ORDER_IDS.map((o) => {
          const no = pointless(w, o, wing.at);
          return (
            <button key={o} class={wing.order === o ? 'chip on' : 'chip'} aria-pressed={wing.order === o} disabled={!!no} title={no ?? ORDERS[o].about}
              onClick={() => { cmd.orderWing(w, wing.id, o); sound.click(); game.changed(); }}>{ORDERS[o].name}</button>
          );
        })}
      </div>
      <p class="dim">{ORDERS[wing.order].about}</p>
    </>
  );
}

/** One wing: who leads it, where it is, what it is doing there. */
export function WingCard(ctx: Ctx & { wing: Wing }) {
  const { game, wing } = ctx;
  const w = game.world;
  const ships = shipsOf(w, wing);
  const { commander: c } = wing;
  const level = levelOf(c);
  const next = LEVELS[level];
  const others = w.navy.wings.filter((x) => x !== wing);
  return (
    <article class="wing">
      <h2>{wing.name}<span class="dim"> {count(ships.length, 'ship')}</span></h2>
      <p>At <button class="link" onClick={() => visit(ctx, { kind: 'sector', id: wing.at })}>{w.sectors[wing.at]!.discovered ? nameOf(w, wing.at) : 'an uncharted system'}</button>{wing.post !== wing.at && <>, covering <button class="link" onClick={() => visit(ctx, { kind: 'sector', id: wing.post })}>{nameOf(w, wing.post)}</button></>}.{wing.prizes > 0 && ` ${count(wing.prizes, 'prize')} taken.`}</p>
      <Orders {...ctx} wing={wing} />
      <p><b>{c.name}</b> <span class="dim">Rank {level}. {KNACKS[c.knack].name}: {KNACKS[c.knack].about}.{next !== undefined && ` ${num(next - c.xp)} more ${next - c.xp === 1 ? 'win' : 'wins'} to rank ${level + 1}.`}</span></p>
      <ul class="rows">
        {ships.map((s) => (
          <li key={s.id}><button class="row go" onClick={() => visit(ctx, { kind: 'ship', id: s.id })}>
            <b>{s.name}<i class="tag">{SHIP_STATS[s.kind].name.toLowerCase()}</i></b><span class="dim">{doing(w, s)}</span>
            <Meter value={s.hp / SHIP_STATS[s.kind].hp} label="Hull" />
          </button></li>
        ))}
      </ul>
      {(ships.length > 1 && w.navy.wings.length < MOST_WINGS || others.length > 0) && (
        <div class="chips">
          {ships.length > 1 && w.navy.wings.length < MOST_WINGS && <button class="chip" title="Half the ships leave under a new commander" onClick={() => { cmd.splitWing(w, wing.id); game.changed(); }}>Split in two</button>}
          {others.map((x) => <button key={x.id} class="chip" title="The commander with the longer record stays" onClick={() => { cmd.joinWing(w, wing.id, x.id); game.changed(); }}>Join {x.name}</button>)}
        </div>
      )}
    </article>
  );
}

/** Buttons on a system's card that send a wing there, and say what that would mean. */
export function SendWings(ctx: Ctx & { id: SectorId; note: string }) {
  const { game, id, note } = ctx;
  const w = game.world;
  const wings = w.navy.wings.filter((x) => shipsOf(w, x).length > 0);
  if (!wings.length) return null;
  return (
    <div class="picker">
      {wings.map((x) => {
        const here = x.at === id;
        return (
          <button key={x.id} class="act" disabled={here} onClick={() => { cmd.stationNavy(w, id, x.id); game.changed(); }}>
            <span>{here ? `${x.name} is here` : wings.length > 1 ? `Send ${x.name}` : 'Send the fleet here'}
              <small>{here ? `Orders: ${ORDERS[x.order].name.toLowerCase()}` : note}</small></span>
          </button>
        );
      })}
      {wings.filter((x) => x.at === id).map((x) => <div key={`o${x.id}`}>{wings.length > 1 && <h3>{x.name}</h3>}<Orders {...ctx} wing={x} /></div>)}
    </div>
  );
}

/** Which wing a warship flies in. */
export function WingPicker({ game, ship }: Ctx & { ship: Ship }) {
  const w = game.world;
  if (w.navy.wings.length < 2) return <p class="dim">It flies with {wingOf(w, ship).name}. Orders are given in Fleet.</p>;
  return (
    <>
      <h2>Flies with</h2>
      <div class="chips">
        {w.navy.wings.map((x) => <button key={x.id} class={wingOf(w, ship) === x ? 'chip on' : 'chip'} aria-pressed={wingOf(w, ship) === x} onClick={() => { ship.wing = x.id; ship.path = []; game.changed(); }}>{x.name}</button>)}
      </div>
    </>
  );
}

export function HavenCard(ctx: Ctx & { station: Station }) {
  const { game, station: s } = ctx;
  const w = game.world;
  const { terms } = w.pirates;
  const set = (t: typeof terms) => { cmd.dealWithPirates(w, t); game.changed(); };
  const siege = siegeOf(w);
  return (
    <>
      <h1>{s.name}</h1>
      <p style={{ color: '#ff7d9b' }}>Pirate haven<span class="dim">, in <button class="link" onClick={() => visit(ctx, { kind: 'sector', id: s.sector })}>{nameOf(w, s.sector)}</button>. {heldLine(w, s.sector)}.</span></p>
      <p>{corsairs(w).length === 1 ? 'One corsair flies' : `${count(corsairs(w).length, 'corsair')} fly`} from here. They take cargo and leave the ship, so that it can be robbed again. What they bring home buys the next hull.</p>
      {siege > 0.02 && <><p class="call">They are packing.</p><Meter value={siege} label={`${Math.round(siege * 100)}% broken`} /></>}
      {terms === 'none' && (
        <>
          <h2>Break it</h2>
          <p class="dim">Two warships or more, with nothing left flying against them. You keep what is in the hold, about {num(Math.round((w.pirates.loot + 5000) / 1000) * 1000)} credits, and every power will thank you.</p>
        </>
      )}
      <h2>{terms === 'none' ? 'Or come to terms' : 'Your terms'}</h2>
      {terms === 'paid' && <p>You pay {num(protection(w))} credits a minute, and they do not see your ships.</p>}
      {terms === 'kin' && <p>You are one of them. Your raids sell here at nearly full price, and the powers like you a little less every minute.</p>}
      <div class="picker">
        {terms === 'none' && <button class="act" onClick={() => set('paid')}><span>Pay for protection<small>They leave your ships alone. The price grows with your company.</small></span><em>{num(protection(w))}<small> a minute</small></em></button>}
        {terms !== 'kin' && <Buy game={game} label="Buy in" detail="They leave you alone, and buy what your wings take on raids. The powers find out, slowly." cost={cmd.KIN} run={() => cmd.dealWithPirates(w, 'kin')} />}
        {terms !== 'none' && <button class="act" onClick={() => set('none')}><span>Break it off<small>They will come for your cargo again</small></span></button>}
      </div>
    </>
  );
}
