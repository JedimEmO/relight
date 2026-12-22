import type { ComponentChildren } from 'preact';
import { LEAGUE, inLeague, seized } from '../sim/politics';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as cmd from '../sim/commands';
import { CLASS, FACTIONS, SHIP_STATS, WARSHIP_IDS, hullOf, isWarship } from '../sim/data';
import { hostile, openChart } from '../sim/economy';
import { DRILLS, KNACKS, LEVELS, ORDERS, ORDER_IDS, ROLLS, STANCES, STANCE_IDS, campaignFoes, count as tally, drillFor, levelOf, mayBuild, mostWings, odds, oddsText, outcome, pointless, shipsOf, sum, type Odds } from '../sim/fleets';
import { defOf, hops, nameOf, sectorIds } from '../sim/nav';
import { TAUGHT_SHIP } from '../sim/stars';
import { navyBill } from '../sim/step';
import type { Battle, FactionId, SectorId, Ship, ShipKind, Station, WarshipKind, Wing, World } from '../sim/types';
import { heldBy } from '../sim/war';
import { docksOf, pending, warshipPrice } from '../sim/yards';
import { Buy, Meter, clock, count, doing, heldLine, hueOf, list, num, the, visit, type Ctx } from './bits';
import { WARE_COLOR } from './icons';
import { StarLink } from './stars';

const lower = (kind: ShipKind) => SHIP_STATS[kind].name.toLowerCase();
const plural = (n: number, kind: ShipKind) => `${n} ${lower(kind)}${n === 1 ? '' : 's'}`;
export const roll = (ships: { kind: ShipKind }[]) => Object.entries(tally(ships)).map(([k, n]) => plural(n, k as ShipKind));

/** Side views, nose to the right. */
const SHAPES: Partial<Record<ShipKind, string>> = {
  cutter: 'M7 7L12 4.5L23 7L12 9.5ZM9 5.5L6 3M9 8.5L6 11',
  frigate: 'M4 5H13L25 7L13 9H4ZM8 5V2.5H13L15 5M8 9V11H12',
  lancer: 'M3 5.5H11V8.5H3ZM11 7H29M15 5.2V8.8M19 5.2V8.8M23 5.6V8.4M4 8.5L2 11',
  destroyer: 'M2 4.5H16L29 7.5L16 10H2ZM6 4.5V2H13V4.5M18 5V3.2H22',
  tender: 'M4 5.5H22L25 7.5L22 10H4ZM7 5.5C7 2.5 11 2.5 11 5.5C11 2.5 15 2.5 15 5.5M18 5.5V2H24V4',
  cruiser: 'M1 4.5H15L31 7.5L15 11H1ZM4 4.5V2.2H9V.8H13V4.5M17 5V3.4H21M22 6V4.6H25M3 11V13H10V11',
};
export const Hull = ({ kind, size = 32 }: { kind: ShipKind; size?: number }) => <svg class="hull" width={size} height={(size * 14) / 32} viewBox="0 0 32 14" aria-hidden="true"><path d={SHAPES[kind] ?? SHAPES.frigate} /></svg>;

const Hulls = ({ ships }: { ships: { kind: ShipKind }[] }) => (
  <span class="hulls">{WARSHIP_IDS.filter((k) => tally(ships)[k]).map((k) => <span key={k} title={SHIP_STATS[k].name}><Hull kind={k} size={24} />{tally(ships)[k]}</span>)}</span>
);
const goodOdds = (o: Odds) => (o.ratio >= 1.25 ? 'well' : o.ratio >= 0.85 ? 'even' : 'ill');
const fit = (w: World, x: Wing) => shipsOf(w, x).filter((s) => s.phase === 'fleet');
/** Where most of a wing is, which is not always where it was sent. */
function whereabouts(w: World, x: Wing): SectorId {
  const n = new Map<SectorId, number>();
  for (const s of shipsOf(w, x)) { const at = s.jump?.to ?? s.sector; n.set(at, (n.get(at) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? x.post;
}
const shown = (w: World, id: SectorId) => (w.sectors[id]!.discovered ? nameOf(w, id) : 'an uncharted system');
export const chosenWing = (game: Ctx['game']) => game.world.navy.wings.find((x) => x.id === game.wing) ?? game.world.navy.wings[0];

/* ---------- one wing ---------- */

export function Orders({ game, sound, wing }: Ctx & { wing: Wing }) {
  const w = game.world;
  const foes = campaignFoes(w);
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
      {wing.order === 'campaign' && (
        <>
          <div class="chips" role="radiogroup" aria-label="Against whom">
            {foes.map((f) => <button key={f} role="radio" aria-checked={wing.foe === f} class={wing.foe === f ? 'chip on' : 'chip'} onClick={() => { sound.click(); cmd.startCampaign(w, wing.id, f); game.changed(); }}>{FACTIONS[f].short}</button>)}
          </div>
          <p>{wing.phase === 'advance' ? `Moving on ${shown(w, wing.at)}.` : `Gathering at ${shown(w, wing.post)}, for ${shown(w, wing.at)}.`} <span class="dim">{oddsText(odds(w, fit(w, wing), wing.at))}.</span></p>
        </>
      )}
      <Learnable game={game} />
    </>
  );
}
/** Orders nobody has learned to give yet, and where to learn them. */
function Learnable({ game }: { game: Ctx['game'] }) {
  const w = game.world;
  const shut = ORDER_IDS.filter((o) => ORDERS[o].star && !w.tech.includes(ORDERS[o].star!));
  if (!shut.length) return null;
  return <p class="dim">Can be learned: {shut.map((o, i) => <span key={o}>{i > 0 && ', '}<StarLink game={game} id={ORDERS[o].star!} label={ORDERS[o].name.toLowerCase()} /></span>)}.</p>;
}

function Commander({ game, sound, wing }: Ctx & { wing: Wing }) {
  const { commander: c } = wing;
  const w = game.world;
  const level = levelOf(c);
  const [from, to] = [LEVELS[level - 1]!, LEVELS[level]];
  const offer = drillFor(c);
  const later = c.offers.slice(c.drills.length + (offer ? 1 : 0));
  return (
    <>
      <h3>{c.name}, level {level}</h3>
      {to !== undefined && <Meter value={(c.xp - from) / (to - from)} label={`${num(Math.ceil(to - c.xp))} more wins to level ${level + 1}`} />}
      <p class="dim">{KNACKS[c.knack].name}: {KNACKS[c.knack].about}.</p>
      {c.drills.length > 0 && <ul class="known-perks">{c.drills.map((d) => <li key={d}><b>{DRILLS[d].name}.</b> {DRILLS[d].about}</li>)}</ul>}
      {offer && (
        <div class="offer choice">
          <b>{c.name} can drill the wing in one of these</b>
          <div class="picker">{offer.map((d) => <button key={d} class="act" onClick={() => { sound.learn(); cmd.chooseDrill(w, wing.id, d); game.changed(); }}><span>{DRILLS[d].name}<small>{DRILLS[d].about}</small></span></button>)}</div>
        </div>
      )}
      {later.length > 0 && (
        <details class="fold"><summary>What comes later</summary>
          <ol class="career">{later.map((pair, i) => { const at = level + i + 1; return <li key={i} value={at}>{pair.map((d) => <span key={d}><b>{DRILLS[d].name}.</b> {DRILLS[d].about}</span>)}</li>; })}</ol>
        </details>
      )}
    </>
  );
}

/** What a wing should consist of. The yards see to the rest. */
function Strength({ game, sound, wing }: Ctx & { wing: Wing }) {
  const w = game.world;
  const [said, say] = useState('');
  const have = tally(shipsOf(w, wing));
  const coming = tally(pending(w, 'player').filter((o) => o.task?.wing === wing.id));
  const set = (kind: WarshipKind, n: number) => { sound.click(); say(''); cmd.setRoll(w, wing.id, { ...wing.roll, [kind]: Math.max(0, n) }); game.changed(); };
  const lack = cmd.lacking(w, wing);
  const price = lack.reduce((n, k) => n + warshipPrice(w, k), 0);
  const docks = docksOf(w).length;
  return (
    <>
      <h3>Strength</h3>
      <div class="chips templates" role="group" aria-label="Start from">
        {ROLLS.map((r) => {
          const missing = (Object.keys(r.roll) as WarshipKind[]).find((k) => mayBuild(w, k));
          return <button key={r.name} class="chip" disabled={!!missing} title={missing ? mayBuild(w, missing)! : `${r.about}: ${list(Object.entries(r.roll).map(([k, n]) => plural(n, k as ShipKind)))}`} onClick={() => { sound.click(); say(''); cmd.setRoll(w, wing.id, { ...r.roll }); game.changed(); }}>{r.name}</button>;
        })}
      </div>
      <ul class="roll">
        {WARSHIP_IDS.map((k) => {
          const [here, want, due] = [have[k] ?? 0, wing.roll[k] ?? 0, coming[k] ?? 0];
          const no = mayBuild(w, k);
          if (no && !here) return <li key={k} class="shut"><Hull kind={k} /><span>{SHIP_STATS[k].name}<small>{TAUGHT_SHIP[k] && !w.tech.includes('wolfpacks') ? <StarLink game={game} id={TAUGHT_SHIP[k]!} label="Learn to build them" /> : no}</small></span></li>;
          return (
            <li key={k}>
              <Hull kind={k} /><span title={CLASS[k]!.about}>{SHIP_STATS[k].name}<small>{here} here{due > 0 && `, ${due} coming`}{!no && `, ${num(warshipPrice(w, k))} each`}</small></span>
              <span class="stepper" role="group" aria-label={`${SHIP_STATS[k].name}s wanted`}><button aria-label="One fewer" disabled={!want} onClick={() => set(k, want - 1)}>−</button><b class={here < want ? 'keen' : ''}>{want}</b><button aria-label="One more" disabled={!!no} onClick={() => set(k, want + 1)}>+</button></span>
            </li>
          );
        })}
      </ul>
      {!docks ? <p class="warn">You have no working drydock. Add one to a station of yours to build warships.</p> : (
        <>
          <label class="switch"><input type="checkbox" checked={wing.refill} onChange={() => { sound.click(); cmd.setRoll(w, wing.id, wing.roll, !wing.refill); game.changed(); }} />
            <span>Keep it at this strength<small>Your drydocks build whatever is missing and replace what is lost, while you have twice the money it takes.</small></span></label>
          {lack.length > 0 && <Buy game={game} label={`Order ${count(lack.length, 'ship')} now`} detail={list(roll(lack.map((kind) => ({ kind }))))} cost={price} run={() => { sound.click(); const { done, no } = cmd.fillWing(w, wing.id); say(no ? `${done} ordered. ${no}` : ''); return no; }} />}
          {said && <p class="warn">{said}</p>}
        </>
      )}
    </>
  );
}

function Muster(ctx: Ctx & { wing: Wing }) {
  const { game, sound, wing } = ctx;
  const w = game.world;
  const [picked, pick] = useState<number[]>([]);
  const ships = shipsOf(w, wing).sort((a, b) => WARSHIP_IDS.indexOf(b.kind as WarshipKind) - WARSHIP_IDS.indexOf(a.kind as WarshipKind) || a.id - b.id);
  const chosen = picked.filter((id) => ships.some((s) => s.id === id));
  const others = w.navy.wings.filter((x) => x !== wing);
  const move = (to: number | 'new') => { sound.click(); cmd.moveShips(w, chosen, to); pick([]); game.changed(); };
  if (!ships.length) return null;
  return (
    <details class="fold muster">
      <summary>The ships, and moving them to another wing</summary>
      <ul class="rows">
        {ships.map((s) => {
          const on = chosen.includes(s.id);
          return (
            <li key={s.id} class={on ? 'row on' : 'row'} onClick={() => pick(on ? chosen.filter((x) => x !== s.id) : [...chosen, s.id])}>
              <input type="checkbox" aria-label={`Pick ${s.name}`} checked={on} onClick={(e) => e.stopPropagation()} onChange={() => pick(on ? chosen.filter((x) => x !== s.id) : [...chosen, s.id])} />
              <Hull kind={s.kind} size={26} />
              <b><button class="link plain" onClick={(e) => { e.stopPropagation(); visit(ctx, { kind: 'ship', id: s.id }); }}>{s.name}</button></b>
              <span class="dim">{doing(w, s)}</span>
              <Meter value={s.hp / hullOf(s)} label={`Hull ${num(s.hp)} of ${num(hullOf(s))}`} />
            </li>
          );
        })}
      </ul>
      {chosen.length > 0 && (
        <div class="chips">
          {others.map((x) => <button key={x.id} class="chip" onClick={() => move(x.id)}>Move to {x.name}</button>)}
          {w.navy.wings.length < mostWings(w) && <button class="chip" onClick={() => move('new')}>Move to a new wing</button>}
        </div>
      )}
      {!chosen.length && others.length > 0 && <div class="chips">{others.map((x) => <button key={x.id} class="chip" title="The commander with the longer record stays" onClick={() => { sound.click(); cmd.joinWing(w, wing.id, x.id); game.wing = x.id; game.changed(); }}>Merge into {x.name}</button>)}</div>}
    </details>
  );
}

function WingRow(ctx: Ctx & { wing: Wing; on: boolean }) {
  const { game, sound, wing, on } = ctx;
  const w = game.world;
  const ships = shipsOf(w, wing);
  const at = whereabouts(w, wing);
  const sound_ = ships.length ? ships.reduce((n, s) => n + s.hp / hullOf(s), 0) / ships.length : 0;
  return (
    <article class={on ? 'wing on' : 'wing'}>
      <button class="row" aria-expanded={on} onClick={() => { sound.click(); game.wing = wing.id; game.changed(); }}>
        <b>{wing.name}{drillFor(wing.commander) && <i class="tag">drill to choose</i>}<em>{ORDERS[wing.order].name}</em></b>
        <span class="dim">{!ships.length ? 'No ships yet' : at === wing.post ? `At ${shown(w, at)}` : `At ${shown(w, at)}, bound for ${shown(w, wing.post)}`}</span>
        {ships.length > 0 && <><Hulls ships={ships} /><Meter value={sound_} label={`${Math.round(sound_ * 100)}% of its hull left`} /></>}
      </button>
      {on && (
        <div class="wing-body">
          <h3>Orders</h3>
          <Orders {...ctx} />
          <h3>How hard to fight</h3>
          <div class="chips" role="radiogroup" aria-label="How hard to fight">
            {STANCE_IDS.map((k) => <button key={k} role="radio" aria-checked={wing.stance === k} class={wing.stance === k ? 'chip on' : 'chip'} title={STANCES[k].about} onClick={() => { sound.click(); cmd.setStance(w, wing.id, k); game.changed(); }}>{STANCES[k].name}</button>)}
          </div>
          <p class="dim">{STANCES[wing.stance].about}</p>
          <Strength {...ctx} />
          <Muster {...ctx} />
          <Commander {...ctx} />
        </div>
      )}
    </article>
  );
}

/* ---------- the panel ---------- */

type Side = 'wings' | 'docks' | 'fights';

/** What the powers make of all this. */
function League({ game }: Ctx) {
  const w = game.world;
  const n = seized(w);
  const foes = inLeague(w);
  if (foes.length > 1) return <p class="warn">In league against you: the {list(foes.map((p) => FACTIONS[p].short))}. A peace takes them out of it, one by one.</p>;
  if (w.league === 1) return <p class="warn">You hold {count(n, 'system')} you took by force. At {LEAGUE[1]}, every power that does not trust you joins in.</p>;
  return null;
}

export function Navy(ctx: Ctx) {
  const { game, sound } = ctx;
  const w = game.world;
  const [side, turn] = useState<Side>('wings');
  const navy = cmd.navyShips(w);
  const mine = chosenWing(game);
  const fighting = w.battles.filter((b) => !b.over).length;
  return (
    <>
      {navy.length > 0 && (
        <div class="stores">
          <span>Arms</span><Meter value={w.navy.supply} label={`${Math.round(w.navy.supply * 100)}% supplied`} hue={WARE_COLOR.arms} /><em class={w.navy.supply > 0.7 ? '' : 'warn'}>{Math.round(w.navy.supply * 100)}%</em>
          <p class="dim">{w.navy.supply <= 0.7 && 'Running dry. They draw arms from your own stations: make some in a foundry, or fill a bastion’s store. '}Pay is {num(navyBill(w))} a minute.</p>
        </div>
      )}
      <League {...ctx} />
      <div class="tabs small sides" role="tablist">
        {([['wings', 'Wings'], ['docks', 'Drydocks'], ['fights', 'Fights']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={side === id} class={side === id ? 'tab on' : 'tab'} onClick={() => { sound.click(); turn(id); }}>{label}{id === 'fights' && fighting > 0 && <i class="dot" title="Somebody is shooting" />}</button>
        ))}
      </div>
      {side === 'wings' && (
        <>
          {!navy.length && <p>A fleet defends your systems, claims empty ones, hunts pirates or lives like them, and burns out the Swarm. Say what a wing should consist of, and your drydocks build it.</p>}
          {w.navy.wings.map((x) => <WingRow key={x.id} {...ctx} wing={x} on={x === mine} />)}
          {w.navy.wings.length < mostWings(w) && <button class="link more" onClick={() => { sound.click(); const at = heldBy(w, 'player')[0] ?? 'lantern'; cmd.raiseWing(w, at); game.wing = w.navy.wings[w.navy.wings.length - 1]!.id; game.changed(); }}>Raise another wing</button>}
          <p class="dim">{w.navy.wings.length} of {mostWings(w)} wings.</p>
        </>
      )}
      {side === 'docks' && <Docks {...ctx} />}
      {side === 'fights' && <Fights {...ctx} />}
      {w.hive.awake && (
        <>
          <h2 style={{ color: FACTIONS.swarm.color }}>The Swarm</h2>
          <p>{w.stations.some((s) => s.owner === 'swarm') ? `${w.ships.filter((s) => s.owner === 'swarm').length} hulls seen, ${heldBy(w, 'swarm').length} systems dark. It keeps coming while a nest is left. Stations it overruns go dark, but they survive.${w.hive.pact ? ' The four powers have a truce until it is beaten back.' : ''}` : 'Every nest you know of is burned.'}</p>
        </>
      )}
    </>
  );
}

/** What is on the slips at one drydock, and what is next. */
export function Slips({ game, sound, docks }: Ctx & { docks: Station[] }) {
  const w = game.world;
  const rows = docks.flatMap((s) => [
    ...s.modules.flatMap((m) => (m.building && isWarship(m.building.kind) ? [{ s, o: m.building, done: m.progress as number | null }] : [])),
    ...s.queue.filter((o) => isWarship(o.kind)).map((o) => ({ s, o, done: null as number | null })),
  ]);
  if (!rows.length) return <p class="dim">Nothing on the slips.</p>;
  return (
    <ul class="rows queue">
      {rows.map(({ s, o, done }) => (
        <li key={o.id} class="row">
          <b>{SHIP_STATS[o.kind].name}<i class="tag">for {w.navy.wings.find((x) => x.id === o.task?.wing)?.name ?? w.navy.wings[0]!.name}</i></b>
          {done === null && <button class="link undo" onClick={() => { sound.click(); cmd.cancelOrder(w, s.id, o.id); game.changed(); }}>Cancel</button>}
          <span class="dim">{done === null ? 'Waiting' : 'On the slip'} at {s.name}</span>
          {done !== null && <Meter value={done} label={`${Math.round(done * 100)}% built`} />}
        </li>
      ))}
    </ul>
  );
}

function Docks(ctx: Ctx) {
  const docks = docksOf(ctx.game.world);
  if (!docks.length) return <p>You have no drydock. Add one to a station of yours, under Build.</p>;
  return <><Slips {...ctx} docks={docks} /><p class="dim">{list(docks.map((s) => s.name))}. Pilots ordered to “My stations” bring the hull plate, engines and arms, and so do ships that work there.</p></>;
}

const side = (n: Battle['ours'], who: string) => `${who} ${sum(n.sent)}, lost ${sum(n.lost) || 'none'}`;
function Fights(ctx: Ctx) {
  const { game, sound } = ctx;
  const w = game.world;
  const list_ = w.battles.filter((b) => b.over || sum(b.ours.sent) > 0).slice().reverse();
  if (!list_.length) return <p class="dim">Nobody has shot at your fleet yet.</p>;
  return (
    <ul class="rows fights">
      {list_.map((b) => (
        <li key={b.id}>
          <button class={game.target === b.sector ? 'row on' : 'row'} onClick={() => { sound.click(); game.target = b.sector; game.changed(); }}>
            <b>{shown(w, b.sector)}<em class={!b.over ? 'keen' : outcome(b) === 'won' ? 'call' : outcome(b) === 'lost' ? 'warn' : 'dim'}>{!b.over ? 'fighting now' : outcome(b)}</em></b>
            <span class="dim">{b.wings.join(', ')} against {the(b.foe)}{b.over && `, ${clock(w.tick - b.last)} ago`}</span>
            <span>{side(b.ours, 'You sent')}. {side(b.theirs, 'They had')}.</span>
            <Losses b={b} />
          </button>
        </li>
      ))}
    </ul>
  );
}
/** Every hull that went in, with the lost ones crossed out. */
const Losses = ({ b }: { b: Battle }) => (
  <span class="losses">
    {([['ours', 'var(--lamp)'], ['theirs', hueOf(b.foe)]] as const).map(([who, hue]) => (
      <span key={who} style={{ color: hue }}>{Object.entries(b[who].sent).flatMap(([k, n]) => Array.from({ length: Math.min(n, 9) }, (_, i) => <i key={k + i} class={i < (b[who].lost[k as ShipKind] ?? 0) ? 'gone' : ''} title={SHIP_STATS[k as ShipKind].name}><Hull kind={k as ShipKind} size={18} /></i>))}</span>
    ))}
  </span>
);

/* ---------- the map ---------- */

interface Spot { id: SectorId; x: number; y: number }

/** The galaxy as a table to move wings around on. */
const owned = (w: World, id: SectorId): FactionId | null => (w.sectors[id]!.discovered ? w.sectors[id]!.owner : null);

export function WarMap(ctx: Ctx) {
  const { game, sound } = ctx;
  const ref = useRef<HTMLDivElement>(null);
  const [size, measure] = useState({ w: 0, h: 0 });
  const [over, point] = useState<SectorId | null>(null);
  useEffect(() => {
    const el = ref.current!;
    const look = () => measure({ w: el.clientWidth, h: el.clientHeight });
    const watch = new ResizeObserver(look);
    watch.observe(el);
    look();
    return () => watch.disconnect();
  }, []);
  const w = game.world;
  const next = cmd.scoutable(w);
  const ids = sectorIds(w.galaxy).filter((id) => w.sectors[id]!.discovered || next.includes(id));
  const phone = size.w <= 720;
  const card = !phone && size.w > 1100 ? (size.w > 1500 ? 348 : 300) : 0;
  // The panel covers the left of the table, and the card the right.
  const box = phone ? { l: 36, r: size.w - 36, t: 168, b: size.h * 0.56 - 24 } : { l: 580, r: size.w - 70 - card, t: 74, b: size.h - 70 };
  const at = ids.map((id) => defOf(w, id).at);
  const [x0, x1, y0, y1] = [Math.min(...at.map((p) => p.x)), Math.max(...at.map((p) => p.x)), Math.min(...at.map((p) => p.y)), Math.max(...at.map((p) => p.y))];
  // Only who is next to whom matters here, so the map may stretch a little to fit.
  const [fx, fy] = [(box.r - box.l) / Math.max(1, x1 - x0), (box.b - box.t) / Math.max(1, y1 - y0)];
  const [kx, ky] = [Math.min(fx, fy * 1.5, 0.62), Math.min(fy, fx * 1.7, 0.62)];
  const land = Math.min(130, 300 * Math.min(kx, ky));
  const spots = new Map<SectorId, Spot>(ids.map((id, i) => [id, { id, x: (box.l + box.r) / 2 + (at[i]!.x - (x0 + x1) / 2) * kx, y: (box.t + box.b) / 2 + (at[i]!.y - (y0 + y1) / 2) * ky }]));
  const here = new Map<SectorId, Map<FactionId, Ship[]>>();
  for (const s of w.ships) {
    if (!isWarship(s.kind) || s.owner === 'player' || !w.sectors[s.sector]!.discovered) continue;
    const all = here.get(s.sector) ?? here.set(s.sector, new Map()).get(s.sector)!;
    (all.get(s.owner) ?? all.set(s.owner, []).get(s.owner)!).push(s);
  }
  const wing = chosenWing(game);
  const target = game.target && spots.has(game.target) ? game.target : null;
  const road = (from: SectorId, to: SectorId) => [from, ...(hops(w.galaxy, from, to, openChart(w)) ?? [])].map((id) => spots.get(id)).filter((p): p is Spot => !!p);
  const line = (p: Spot[]) => p.map((s, i) => `${i ? 'L' : 'M'}${s.x} ${s.y}`).join('');
  const roads = w.navy.wings.flatMap((x) => { const from = whereabouts(w, x); return shipsOf(w, x).length && from !== x.post ? [{ id: x.id, d: line(road(from, x.post)), on: x === wing }] : []; });
  const pick = (id: SectorId) => { sound.click(); game.target = target === id ? null : id; game.changed(); };
  const lit = over ?? target;
  return (
    <div class="cover table" ref={ref} aria-label="Map of the war" onClick={(e) => { if (e.target instanceof Element && !e.target.closest('button')) { game.target = null; game.changed(); } }}>
      {size.w > 0 && (
        <>
          <svg width={size.w} height={size.h} aria-hidden="true">
            <defs>{[...new Set([...spots.keys()].map((id) => owned(w, id)))].flatMap((o) => [
              <radialGradient key={`ball-${o}`} id={`ball-${o ?? 'none'}`} cx="0.32" cy="0.28" r="0.85"><stop offset="0" stop-color={`color-mix(in srgb, ${hueOf(o)} 78%, white)`} /><stop offset="0.42" stop-color={`color-mix(in srgb, ${hueOf(o)} 72%, #120a24)`} /><stop offset="1" stop-color={`color-mix(in srgb, ${hueOf(o)} 14%, #0a0516)`} /></radialGradient>,
              <radialGradient key={o ?? 'none'} id={`land-${o ?? 'none'}`}><stop offset="0" stop-color={o === 'player' ? '#f0a836' : hueOf(o)} stop-opacity="0.3" /><stop offset="0.55" stop-color={o === 'player' ? '#f0a836' : hueOf(o)} stop-opacity="0.12" /><stop offset="1" stop-color={o === 'player' ? '#f0a836' : hueOf(o)} stop-opacity="0" /></radialGradient>,
            ])}</defs>
            <g class="land">{[...spots.values()].filter(({ id }) => owned(w, id)).map(({ id, x, y }) => <circle key={id} cx={x} cy={y} r={land} fill={`url(#land-${owned(w, id)})`} />)}</g>
            {w.galaxy.links.filter((l) => spots.has(l.a) && spots.has(l.b)).map((l) => {
              const [a, b] = [spots.get(l.a)!, spots.get(l.b)!];
              const same = owned(w, l.a) !== null && owned(w, l.a) === owned(w, l.b);
              return <line key={l.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} class={l.dormant && !w.lit.includes(l.id) ? 'dead' : same ? 'same' : ''} style={{ '--hue': hueOf(owned(w, l.a)) }} />;
            })}
            {roads.map((r) => <path key={r.id} d={r.d} class={r.on ? 'march on' : 'march'} />)}
            {lit && wing && shipsOf(w, wing).length > 0 && whereabouts(w, wing) !== lit && <path d={line(road(whereabouts(w, wing), lit))} class="march maybe" />}
            {[...spots.values()].map(({ id, x, y }) => {
              const s = w.sectors[id]!;
              const r = phone ? 9 : 15;
              const ring = 2 * Math.PI * (r + 5);
              return (
                <g key={id} class={s.discovered ? '' : 'unseen'} style={{ '--hue': hueOf(s.discovered ? s.owner : null) }}>
                  {w.tick - s.lastFight < 8 && s.discovered && <circle cx={x} cy={y} r={r + 12} class="fire" />}
                  <circle cx={x} cy={y} r={r + 3} class="rim" />
                  <circle cx={x} cy={y} r={r} class="disc" fill={`url(#ball-${owned(w, id) ?? 'none'})`} />
                  {target === id && <circle cx={x} cy={y} r={r + 9} class="aim" />}
                  {s.claim > 0.01 && s.claimant && <circle cx={x} cy={y} r={r + 5} class="claim" style={{ stroke: hueOf(s.claimant), strokeDasharray: `${ring * s.claim} ${ring}` }} transform={`rotate(-90 ${x} ${y})`} />}
                </g>
              );
            })}
          </svg>
          {[...spots.values()].map(({ id, x, y }) => (
            <button key={id} class={target === id ? 'place-pin on' : 'place-pin'} style={{ left: `${x}px`, top: `${y}px`, '--hue': hueOf(w.sectors[id]!.owner) }} title={w.sectors[id]!.discovered ? heldLine(w, id) : 'Uncharted'}
              onMouseEnter={() => point(id)} onMouseLeave={() => point(null)} onClick={() => pick(id)}>
              <span class="name">{w.sectors[id]!.discovered ? nameOf(w, id) : 'Uncharted'}</span>
              <span class="forces">{[...(here.get(id) ?? [])].map(([who, ships]) => <i key={who} style={{ color: hueOf(who) }} title={`${FACTIONS[who].name}: ${list(roll(ships))}`} class={hostile(w, 'player', who) ? 'foe' : ''}>{ships.length}</i>)}</span>
            </button>
          ))}
          {w.navy.wings.map((x) => {
            const id = whereabouts(w, x);
            const p = spots.get(id);
            const ships = shipsOf(w, x);
            if (!p || !ships.length) return null;
            const nth = w.navy.wings.filter((o) => shipsOf(w, o).length && whereabouts(w, o) === id).indexOf(x);
            return <button key={x.id} class={x === wing ? 'wing-pin on' : 'wing-pin'} style={{ left: `${p.x}px`, top: `${p.y - (phone ? 12 : 21) - nth * 25}px` }} onClick={() => { sound.click(); game.wing = x.id; game.changed(); }}>{x.name} <b>{ships.length}</b></button>;
          })}
          {target ? <Target {...ctx} id={target} /> : !phone && <p class="hint" style={{ left: `${(box.l + box.r) / 2}px` }}>Pick a system to see who is there, and what would happen if you went.</p>}
          {!phone && !target && <p class="map-key"><i class="mine" />Your wings<i class="foe">3</i>Enemy warships<i>2</i>Other warships</p>}
        </>
      )}
    </div>
  );
}

const Row = ({ children }: { children: ComponentChildren }) => <div class="foes">{children}</div>;

/** Who is in a system, and what each wing could do about it. */
function Target(ctx: Ctx & { id: SectorId }) {
  const { game, sound, id } = ctx;
  const w = game.world;
  const s = w.sectors[id]!;
  const seen = s.discovered;
  const there = w.ships.filter((k) => k.sector === id && isWarship(k.kind) && k.owner !== 'player');
  const owners = [...new Set(there.map((k) => k.owner))];
  const forts = w.stations.filter((k) => k.sector === id && k.owner !== 'player' && k.modules.some((m) => m.id === 'bastion')).length;
  const wings = w.navy.wings.filter((x) => shipsOf(w, x).length);
  const send = (x: Wing) => { sound.click(); cmd.stationNavy(w, id, x.id); game.wing = x.id; game.changed(); };
  return (
    <aside class="inspector panel target" key={id} aria-label="System">
      <button class="close" aria-label="Close" onClick={() => { game.target = null; game.changed(); }}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button>
      <h1>{shown(w, id).replace(/^an /, '').replace(/^u/, 'U')}</h1>
      {seen && <p style={{ color: hueOf(s.owner) }}>{heldLine(w, id)}</p>}
      {s.claim > 0.01 && s.claimant && <p class="warn">{s.claimant === 'player' ? 'Your fleet is' : `${FACTIONS[s.claimant].name} ${s.claimant === 'swarm' ? 'is' : 'are'}`} taking it, {Math.round(s.claim * 100)}% done.</p>}
      {!seen ? <p class="dim">Nobody has been there. A wing would chart it, and meet whatever is there first.</p> : owners.length ? owners.map((o) => (
        <Row key={o}><b style={{ color: hueOf(o) }}>{FACTIONS[o].short}{hostile(w, 'player', o) && <i class="tag">hostile</i>}</b><span class="dim">{list(roll(there.filter((k) => k.owner === o)))}</span></Row>
      )) : <p class="dim">No warships there but yours.</p>}
      {forts > 0 && <p class="dim">{forts === 1 ? 'A bastion shoots' : `${forts} bastions shoot`} at whoever its owner dislikes.</p>}
      {wings.length ? (
        <div class="picker spaced">
          {wings.map((x) => {
            const o = odds(w, fit(w, x), id);
            const far = hops(w.galaxy, whereabouts(w, x), id, openChart(w))?.length;
            const at = x.at === id;
            return (
              <button key={x.id} class="act" disabled={at} onClick={() => send(x)}>
                <span>{at ? (whereabouts(w, x) === id ? `${x.name} is here` : `${x.name} is on its way`) : `Send ${x.name}`}<small class={`odds ${seen ? goodOdds(o) : ''}`}>{seen ? oddsText(o) : 'Nobody knows what is there'}</small></span>
                {!at && far !== undefined && far > 0 && <em><small>{count(far, 'jump')}</small></em>}
              </button>
            );
          })}
        </div>
      ) : <p class="dim">You have no ships to send yet.</p>}
      {wings.length > 0 && seen && (s.owner === null ? <p class="dim">A wing on guard here for a while makes it yours.</p> : s.owner !== 'player' && s.owner !== 'free' && hostile(w, 'player', s.owner) && defOf(w, id).core ? <p class="dim">This is one of their capitals. It can be blockaded, but not taken.</p> : null)}
      {seen && <button class="link more" onClick={() => visit(ctx, { kind: 'sector', id })}>Look at it up close</button>}
    </aside>
  );
}
