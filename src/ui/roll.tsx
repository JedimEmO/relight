import { useState } from 'preact/hooks';
import * as cmd from '../sim/commands';
import { berthsOf, offerFor } from '../sim/crew';
import { CIVIL_IDS, MODULES, SHIP_STATS, SIZES, WARES } from '../sim/data';
import { overrun } from '../sim/economy';
import { nameOf } from '../sim/nav';
import { TAUGHT_SHIP, has } from '../sim/stars';
import { slotsOf } from '../sim/tech';
import type { CivilKind, Station, Stock, WareId, World } from '../sim/types';
import { bound, yardsFor } from '../sim/yards';
import { count, list, num, visit, type Ctx } from './bits';

type Sort = 'name' | 'place' | 'size' | 'boss' | 'crew' | 'state';

/** What a station is waiting for, or what it is busy with. */
function stateOf(w: World, s: Station): { text: string; bad: number } {
  if (overrun(w, s)) return { text: 'Overrun', bad: 9 };
  if (!s.modules.length) return { text: 'Under construction', bad: 0 };
  const idle = s.modules.filter((m) => MODULES[m.id].cycle && !m.running);
  const short = new Set<WareId>();
  for (const m of idle) for (const [k, n] of Object.entries(MODULES[m.id].input as Stock)) if (s.stock[k as WareId] < n) short.add(k as WareId);
  if (short.size) return { text: `Short of ${list([...short].slice(0, 3).map((k) => WARES[k].name.toLowerCase()))}`, bad: idle.length };
  if (idle.length) return { text: `${idle.length} of ${s.modules.length} idle, shelves full`, bad: idle.length === s.modules.length && !bound(w, s) ? 1 : 0.5 };
  return { text: s.project ? 'Running, and building' : 'Running', bad: 0 };
}

/** Rules for every station at once. */
function Rules({ game, sound }: Ctx) {
  const w = game.world;
  const { house } = w;
  const own = yardsFor(w).some((x) => x.owner === 'player');
  const kinds = CIVIL_IDS.filter((k) => k === 'freighter' || k === 'hauler' || (own && has(w, TAUGHT_SHIP[k]!)));
  const apart = cmd.playerStations(w).filter((s) => s.roster).length;
  const set = (kind: CivilKind, n: number) => { sound.click(); house.workers = { kind, n }; game.changed(); };
  const tick = (key: 'hire' | 'lessons', label: string, about: string) => (
    <label class="rule"><input type="checkbox" checked={house[key]} onChange={() => { sound.click(); house[key] = !house[key]; game.changed(); }} /><span>{label}<small>{about}</small></span></label>
  );
  return (
    <div class="rules">
      <div class="rule">
        <span class="stepper" role="group" aria-label="Workers for every station"><button aria-label="One fewer" disabled={!house.workers.n} onClick={() => set(house.workers.kind, house.workers.n - 1)}>−</button><b>{house.workers.n}</b><button aria-label="One more" disabled={house.workers.n >= 8} onClick={() => set(house.workers.kind, house.workers.n + 1)}>+</button></span>
        <select aria-label="What they fly" value={house.workers.kind} onChange={(e) => set(e.currentTarget.value as CivilKind, Math.max(1, house.workers.n))}>{kinds.map((k) => <option key={k} value={k}>{SHIP_STATS[k].name.toLowerCase()}s</option>)}</select>
        <span>at every station<small>{apart ? `${count(apart, 'station')} with a number of ${apart === 1 ? 'its' : 'their'} own. ` : ''}Managers order what is missing.</small></span>
        {apart > 0 && <button class="link" onClick={() => { sound.click(); for (const s of cmd.playerStations(w)) delete s.roster; game.changed(); }}>Same for all</button>}
      </div>
      {tick('hire', 'Hire managers for new stations', 'The best who has applied, while you have twice what they cost.')}
      {tick('lessons', 'Let people choose what they learn', 'Managers and commanders keep to their own trade.')}
    </div>
  );
}

/** Every station the company has, and what each is waiting for. */
export function StationBook(ctx: Ctx) {
  const { game, sound } = ctx;
  const w = game.world;
  const [sort, order] = useState<Sort>('state');
  const [said, say] = useState('');
  if (game.roll !== 'stations' || game.panel !== 'company') return null;
  const all = cmd.playerStations(w).map((s) => ({ s, state: stateOf(w, s), crew: bound(w, s), room: berthsOf(w, s) }));
  const by: Record<Sort, (x: (typeof all)[number]) => string | number> = {
    name: (x) => x.s.name, place: (x) => nameOf(w, x.s.sector), size: (x) => -x.s.modules.length, boss: (x) => (x.s.manager ? 1 + x.s.manager.level : 0), crew: (x) => x.crew, state: (x) => -x.state.bad,
  };
  const rows = [...all].sort((a, b) => { const [p, q] = [by[sort](a), by[sort](b)]; return p < q ? -1 : p > q ? 1 : a.s.id - b.s.id; });
  const lone = all.filter((x) => !x.s.manager && x.s.modules.length);
  const best = [...w.hands].sort((a, b) => b.level - a.level)[0];
  const asks = all.filter((x) => x.s.manager && offerFor(x.s.manager)).length;
  const head = (id: Sort, label: string) => <th aria-sort={sort === id ? 'ascending' : 'none'}><button class={sort === id ? 'sorted' : ''} onClick={() => { sound.click(); order(id); }}>{label}</button></th>;
  return (
    <section class="ledger panel ship-book" aria-label="Your stations">
      <button class="close" aria-label="Close" onClick={() => { game.roll = null; game.changed(); }}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button>
      <div class="scroll">
        <h1>Your stations</h1>
        <p class="dim">Rules here hold for all of them, new ones too. A number set at one station counts for that station alone.</p>
        <Rules {...ctx} />
        <div class="sheet spaced">
          <table>
            <thead><tr>{head('name', 'Station')}{head('place', 'System')}{head('size', 'Modules')}{head('boss', 'Manager')}{head('crew', 'Workers')}{head('state', 'Now')}</tr></thead>
            <tbody>
              {rows.map(({ s, state, crew, room }) => (
                <tr key={s.id} onClick={() => visit(ctx, { kind: 'station', id: s.id })}>
                  <td><button class="link">{s.name}</button></td>
                  <td class="dim">{nameOf(w, s.sector)}</td>
                  <td title={SIZES[s.size ?? 0]!.name}>{s.modules.length} of {slotsOf(w, s)}</td>
                  <td>{s.manager ? <>{s.manager.name}, {s.manager.level}{offerFor(s.manager) && <i class="tag">can learn</i>}</>
                    : best && s.modules.length ? <button class="link" onClick={(e) => { e.stopPropagation(); sound.click(); say(cmd.hireManager(w, s.id, best.name) ?? `${best.name} now runs ${s.name}.`); game.changed(); }}>Hire for {num(cmd.managerFee(w, best))}</button> : <span class="dim">None</span>}</td>
                  <td class={s.manager && crew === 0 ? 'warn' : ''}>{s.manager ? `${crew} of ${room}` : ''}</td>
                  <td class={state.bad >= 1 ? 'warn' : 'dim'}>{state.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <footer class="bulk"><p class="dim" aria-live="polite">{said || [lone.length ? `${count(lone.length, 'station')} without a manager` : '', asks ? `${count(asks, 'manager')} with something to learn` : ''].filter(Boolean).join(', ') || 'Everybody has a manager.'}</p></footer>
    </section>
  );
}
