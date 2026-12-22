import { useState } from 'preact/hooks';
import * as cmd from '../sim/commands';
import { rosterOf } from '../sim/house';
import { FIELDS, LEVELS, PERKS, POLICIES, POLICY_IDS, berthsOf, offerFor, reachOf, workersOf } from '../sim/crew';
import { CIVIL_IDS, MARK_SPEED, MODULES, MOST_MARKS, SIDE, SIZES, SHIP_STATS, SPECS, WARES, specsFor } from '../sim/data';
import { TAUGHT_SHIP } from '../sim/stars';
import { has, holdOf, slotsOf } from '../sim/tech';
import { bound, yardsFor } from '../sim/yards';
import type { CivilKind, Manager, ModuleId, PerkId, SpecId, Station, StationModule, Stock, WareId } from '../sim/types';
import { Buy, Goods, Meter, Sure, count, doing, list, num, visit, type Ctx } from './bits';
import { OrderForm } from './ships';

/* ---------- the manager ---------- */

/** Everything somebody could learn, level by level. */
function Career({ m, from = 0 }: { m: Manager; from?: number }) {
  return (
    <ol class="career" start={from + 1}>
      {m.offers.slice(from).map((pair, i) => (
        <li key={i} value={from + i + 1}>{pair.map((p) => <span key={p}><b>{PERKS[p].name}.</b> {PERKS[p].about}</span>)}</li>
      ))}
    </ol>
  );
}

function Hire({ game, sound, station: s, beckon }: Ctx & { station: Station; beckon?: string }) {
  const w = game.world;
  const [name, pick] = useState<string | null>(null);
  const m = w.hands.find((h) => h.name === name) ?? w.hands[0];
  return (
    <section class={beckon === 'manager' ? 'beckon-box' : ''}>
      <h2>Hire a manager</h2>
      <p class="dim">A manager gives work to the ships you post here, and gets better at it. With every level, you choose one of two things for them to learn.</p>
      {!m ? <p class="dim">Nobody has applied yet. Give it a minute.</p> : (
        <>
          <div class="chips spaced" role="radiogroup" aria-label="Applicants">
            {w.hands.map((h) => <button key={h.name} role="radio" aria-checked={h === m} class={h === m ? 'chip on' : 'chip'} onClick={() => { sound.click(); pick(h.name); }}>{h.name}</button>)}
          </div>
          <p>{FIELDS[m.field].name}{m.level > 0 && `, level ${m.level}`}. <span class="dim">{FIELDS[m.field].about}</span></p>
          <Buy game={game} label={`Hire ${m.name}`} detail="And a wage, every minute" cost={cmd.managerFee(w, m)} run={() => cmd.hireManager(w, s.id, m.name)} />
          {m.perks.length > 0 && <Known m={m} />}
          {m.perks.length < m.offers.length && <><h3>{m.perks.length ? 'Could still learn' : 'Could learn'}</h3><Career m={m} from={m.perks.length} /></>}
        </>
      )}
    </section>
  );
}

const Known = ({ m }: { m: Manager }) => (
  <ul class="known-perks">{m.perks.map((p: PerkId) => <li key={p}><b>{PERKS[p].name}.</b> {PERKS[p].about}</li>)}</ul>
);

function Boss(ctx: Ctx & { station: Station; m: Manager }) {
  const { game, sound, station: s, m } = ctx;
  const w = game.world;
  const offer = offerFor(m);
  const [from, to] = [LEVELS[m.level - 1] ?? 0, LEVELS[m.level]];
  return (
    <>
      <h2>{m.name}</h2>
      <p class="dim">{FIELDS[m.field].name}, level {m.level}.{to === undefined && ' Nothing left to learn.'}</p>
      {to !== undefined && <Meter value={(m.xp - from) / (to - from)} label={`${num(Math.max(0, to - m.xp) * 1000)} credits’ worth of goods until the next level`} />}
      {offer && (
        <div class="offer choice">
          <b>{m.name} can learn one of these</b>
          <div class="picker">
            {offer.map((p) => (
              <button key={p} class="act" onClick={() => { sound.learn(); cmd.choosePerk(w, s.id, p); game.changed(); }}><span>{PERKS[p].name}<small>{PERKS[p].about}</small></span></button>
            ))}
          </div>
        </div>
      )}
      {m.perks.length > 0 && <Known m={m} />}
      {m.perks.length + (offer ? 1 : 0) < m.offers.length && (
        <details class="fold"><summary>What comes later</summary><Career m={m} from={m.perks.length + (offer ? 1 : 0)} /></details>
      )}
    </>
  );
}

/* ---------- the ships that work here ---------- */

/** The manager orders ships for the empty berths, and again when one is lost. */
function Keep({ game, sound, station: s, berths }: Ctx & { station: Station; berths: number }) {
  const w = game.world;
  const n = rosterOf(w, s).n;
  const own = yardsFor(w).some((x) => x.owner === 'player');
  const kinds = CIVIL_IDS.filter((k) => k === 'freighter' || k === 'hauler' || (own && has(w, TAUGHT_SHIP[k]!)));
  const kind = rosterOf(w, s).kind;
  const set = (k: CivilKind, to: number) => { sound.click(); cmd.keepWorkers(w, s.id, k, to); game.changed(); };
  return (
    <div class="keep">
      <span>Always have</span>
      <span class="stepper" role="group" aria-label="Workers to keep"><button aria-label="One fewer" disabled={!n} onClick={() => set(kind, n - 1)}>−</button><b>{n}</b><button aria-label="One more" disabled={n >= berths} onClick={() => set(kind, n + 1)}>+</button></span>
      <select aria-label="What they fly" value={kind} onChange={(e) => set(e.currentTarget.value as CivilKind, Math.max(1, n))}>{kinds.map((k) => <option key={k} value={k}>{SHIP_STATS[k].name.toLowerCase()}s</option>)}</select>
      <small class="dim">{!s.roster && n ? 'The rule for all your stations. Change it here for this one alone.' : n ? `${s.manager!.name} orders what is missing, pilots and all, while you have half as much again as it costs.` : 'Set a number, and the manager buys ships until there are that many.'}</small>
    </div>
  );
}

function Workers(ctx: Ctx & { station: Station; beckon?: string }) {
  const { game, sound, station: s, beckon } = ctx;
  const w = game.world;
  const [more, showMore] = useState(false);
  const crew = workersOf(w, s);
  const berths = berthsOf(w, s);
  const room = berths - crew.length;
  const coming = bound(w, s) - crew.length;
  const free = cmd.playerShips(w).filter((k) => k.pilot && k.post === undefined).sort((a, b) => Number(b.sector === s.sector) - Number(a.sector === s.sector) || holdOf(w, b) - holdOf(w, a));
  const reach = reachOf(s) + (has(w, 'ledgers') ? 1 : 0);
  return (
    <section class={beckon === 'workers' ? 'beckon-box' : ''}>
      <h2>Workers <span class="dim">{crew.length} of {berths}{coming > 0 && `, ${coming} coming`}</span></h2>
      <p class="dim">{s.manager!.name} sends them up to {count(reach, 'jump')} away. Every trip starts or ends here.</p>
      <ul class="rows queue">
        {crew.map((k) => (
          <li key={k.id} class="row">
            <b><button class="link plain" onClick={() => visit(ctx, { kind: 'ship', id: k.id })}>{k.name}</button></b>
            <button class="link undo" title={`${k.name} goes back to finding its own deals`} onClick={() => { sound.click(); cmd.postShip(w, k.id, null); game.changed(); }}>Release</button>
            <span class="dim">{k.phase === 'idle' ? 'Waiting for work' : doing(w, k)}</span>
          </li>
        ))}
      </ul>
      <Keep {...ctx} berths={berths} />
      {room > 0 && (free.length ? (
        <div class="picker">
          {free.length > 1 && room > 1 && <button class="act" onClick={() => { sound.click(); cmd.assign(w, free.slice(0, room).map((k) => k.id), s.id); game.changed(); }}><span>Post {Math.min(room, free.length)} ships<small>The nearest ones without a post</small></span></button>}
          {free.slice(0, more ? 40 : 3).map((k) => (
            <button key={k.id} class="act" onClick={() => { sound.click(); cmd.postShip(w, k.id, s.id); game.changed(); }}><span>Post {k.name}<small>Holds {holdOf(w, k)}. {k.pilot!.name}, level {k.pilot!.level}</small></span></button>
          ))}
          {!more && free.length > 3 && <button class="link more" onClick={() => showMore(true)}>Show all {free.length} ships</button>}
        </div>
      ) : <p class="dim">All your ships with a pilot have a post.</p>)}
      {room - coming > 0 && <details class="fold"><summary>Order new ships for this station</summary><OrderForm {...ctx} post={s.id} /></details>}
      <h2>What comes first</h2>
      <div class="orders" role="radiogroup" aria-label="What comes first">
        {POLICY_IDS.map((p) => {
          const on = (s.policy ?? 'even') === p;
          return <button key={p} role="radio" aria-checked={on} class={on ? 'order on' : 'order'} onClick={() => { sound.click(); cmd.setPolicy(w, s.id, p); game.changed(); }}><b>{POLICIES[p].name}</b><small>{POLICIES[p].about}</small></button>;
        })}
      </div>
    </section>
  );
}

export function Crew(ctx: Ctx & { station: Station; beckon?: string }) {
  const { game, station: s } = ctx;
  const m = s.manager;
  if (!m) return <Hire {...ctx} />;
  return (
    <>
      <Boss {...ctx} m={m} />
      <Workers {...ctx} />
      <div class="parting"><Sure label={`Let ${m.name.split(' ')[0]} go`} ask="Sure? The ships lose their post." run={() => { cmd.dismissManager(game.world, s.id); game.changed(); }} /></div>
    </>
  );
}

/* ---------- modules ---------- */

const perMinute = (goods: Partial<Stock>, times: number) => list((Object.entries(goods) as [WareId, number][]).map(([k, n]) => { const x = n * times; return `${x < 9.95 ? Number(x.toFixed(1)) : num(x)} ${WARES[k].name.toLowerCase()}`; }));

/** What one module does in a minute, improvements and all. */
function rateLine(m: StationModule): string {
  const def = MODULES[m.id];
  if (!def.cycle || !Object.keys(def.output).length) return def.about;
  const turns = ((m.speed ?? 1) * 60) / def.cycle;
  const makes = perMinute(def.output, turns * (m.rich ?? 1));
  const side = m.spec === 'sift' ? `, and ${perMinute(SIDE[m.id]!, turns)}` : '';
  return Object.keys(def.input).length ? `Makes ${makes} a minute from ${perMinute(def.input, turns * (m.thrift ?? 1))}.` : `Digs ${makes}${side} a minute.`;
}

const specLine = (id: ModuleId, spec: SpecId) => (spec === 'sift' ? `Also turns up a little ${list(Object.keys(SIDE[id]!).map((k) => WARES[k as WareId].name.toLowerCase()))}.` : SPECS[spec].about);

/** A module, with what it does and what it could become behind a click. */
export function ModuleRow({ game, sound, station: s, at, state, open, toggle }: Ctx & { station: Station; at: number; state: string; open: boolean; toggle: () => void }) {
  const w = game.world;
  const m = s.modules[at]!;
  const mark = m.mark ?? 0;
  const mine = s.owner === 'player';
  const terms = cmd.upgradeTerms(w, s, m);
  const busy = s.project ? 'Finish the current build first.' : null;
  const faster = MODULES[m.id].cycle ? 'Runs 25% faster.' : 'Holds more.';
  const last = MODULES[m.id].cycle ? `Runs ${Math.round((MARK_SPEED[2]! / MARK_SPEED[1]! - 1) * 100)}% faster as well.` : 'Holds more as well.';
  return (
    <li>
      <button class={open ? 'row module on' : 'row module'} aria-expanded={open} onClick={() => { sound.click(); toggle(); }}>
        <b>{MODULES[m.id].name}{mark > 0 && <i class="pips" title={`Improved ${mark === 1 ? 'once' : 'twice'}`}>{'•'.repeat(mark)}</i>}</b>
        <small>{state}</small>
      </button>
      {open && (
        <div class="unfold">
          <p>{rateLine(m)}{m.spec && <> <b class="wanted">{SPECS[m.spec].name}.</b> {specLine(m.id, m.spec)}</>}</p>
          {mine && mark < MOST_MARKS - 1 && <Buy game={game} label="Improve it" detail={<>{faster} <Goods goods={terms.goods} /></>} cost={terms.credits} no={busy} run={() => cmd.upgradeModule(w, s.id, at)} />}
          {mine && mark === MOST_MARKS - 1 && (
            <>
              <p class="dim">One more improvement. {last} It also decides what this module is good at, for good.</p>
              <div class="picker">
                {specsFor(m.id).map((x) => <Buy key={x} game={game} label={SPECS[x].name} detail={<>{specLine(m.id, x)} <Goods goods={terms.goods} /></>} cost={terms.credits} no={busy} run={() => cmd.upgradeModule(w, s.id, at, x)} />)}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export function Expand({ game, station: s }: Ctx & { station: Station }) {
  const w = game.world;
  const next = SIZES[(s.size ?? 0) + 1];
  if (!next) return null;
  const here = SIZES[s.size ?? 0]!;
  const no = cmd.mayExpand(w, s);
  return (
    <>
      <h2>Expand</h2>
      <Buy game={game} label={`Grow into a ${next.name.toLowerCase()}`} detail={<>{slotsOf(w, s) + next.slots - here.slots} modules, not {slotsOf(w, s)}, and a berth for one more worker. <Goods goods={cmd.expandGoods(w, s)} /></>} cost={cmd.expandCost(w, s)} no={no} run={() => cmd.expand(w, s.id)} />
      {no && <p class="dim">{no}</p>}
    </>
  );
}

/** What is being built, as a heading. */
export const buildTitle = (s: Station): string => {
  const p = s.project!;
  if (p.kind === 'expand') return `Growing into a ${SIZES[(s.size ?? 0) + 1]!.name.toLowerCase()}`;
  const what = MODULES[p.module!].name.toLowerCase();
  return p.kind === 'upgrade' ? `Improving the ${what}${p.spec ? `: ${SPECS[p.spec].name.toLowerCase()}` : ''}` : `Building ${what}`;
};
