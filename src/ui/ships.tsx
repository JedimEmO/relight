import { useState } from 'preact/hooks';
import * as cmd from '../sim/commands';
import { bossOf } from '../sim/crew';
import { CIVIL, CIVIL_IDS, COMMON, FITS, FIT_IDS, SHIP_STATS, WARES } from '../sim/data';
import { nameOf } from '../sim/nav';
import { TAUGHT_SHIP, has } from '../sim/stars';
import { holdOf } from '../sim/tech';
import type { CivilKind, FitId, Ship, World } from '../sim/types';
import { goodsFor, missing, quote, totalOf, yardsFor } from '../sim/yards';
import { Buy, Goods, count, doing, list, num, visit, type Ctx } from './bits';
import { jobsFor, taskOf } from './jobs';

const lower = (kind: CivilKind) => SHIP_STATS[kind].name.toLowerCase();
export const many = (n: number, kind: CivilKind) => (n === 1 ? `a ${lower(kind)}` : `${n} ${lower(kind)}s`);

/** What was ordered last is what is wanted next, more often than not. */
const last: { kind: CivilKind; n: number; job: string; fit: FitId | '' } = { kind: 'freighter', n: 1, job: 'free', fit: '' };

/** Ships of one kind, however many, that know what to do when they leave the slip. */
export function OrderForm(ctx: Ctx & { yard?: number; post?: number }) {
  const { game, sound, yard, post } = ctx;
  const w = game.world;
  const [, redraw] = useState(0);
  const set = (to: Partial<typeof last>) => { sound.click(); Object.assign(last, to); redraw((n) => n + 1); };
  const own = yardsFor(w).some((s) => s.owner === 'player' && (yard === undefined || s.id === yard));
  const kinds = own ? CIVIL_IDS.filter((k) => !TAUGHT_SHIP[k] || has(w, TAUGHT_SHIP[k]!)) : COMMON;
  const kind = kinds.includes(last.kind) ? last.kind : 'freighter';
  const fits = own ? FIT_IDS.filter((f) => has(w, f)) : [];
  const fit = last.fit && fits.includes(last.fit) ? last.fit : undefined;
  const jobs = jobsFor(w);
  const job = post === undefined ? jobs.find((j) => j.key === last.job && !j.no) : jobs.find((j) => j.to === post);
  const plan = quote(w, kind, fit, last.n, job && taskOf(job), yard);
  const { only } = CIVIL[kind];
  const no = typeof plan === 'string' ? plan : null;
  const total = typeof plan === 'string' ? 0 : totalOf(plan);
  const wages = typeof plan === 'string' ? 0 : plan.reduce((n, q) => n + q.pilot, 0);
  const at = typeof plan === 'string' ? [] : [...new Set(plan.map((q) => q.yard))];
  const short = at[0] ? Object.keys(missing(at[0])) : [];
  return (
    <div class="order-form">
      {kinds.length > 1 && (
        <div class="chips" role="radiogroup" aria-label="Kind of ship">
          {kinds.map((k) => <button key={k} role="radio" aria-checked={kind === k} class={kind === k ? 'chip on' : 'chip'} title={CIVIL[k].about} onClick={() => set({ kind: k })}>{SHIP_STATS[k].name}</button>)}
        </div>
      )}
      <p class="dim">Holds {SHIP_STATS[kind].hold}. {only && only.length < 4 ? `Only ${list(only.map((k) => WARES[k].name.toLowerCase()))}.` : CIVIL[kind].about}</p>
      <div class="fields-row">
        <span class="stepper" role="group" aria-label="How many">
          <button aria-label="One fewer" disabled={last.n <= 1} onClick={() => set({ n: last.n - 1 })}>−</button>
          <b>{last.n}</b>
          <button aria-label="One more" disabled={last.n >= 12} onClick={() => set({ n: last.n + 1 })}>+</button>
        </span>
        {post === undefined && (
          <select aria-label="What they do" value={job?.key ?? ''} onChange={(e) => set({ job: e.currentTarget.value })}>
            {jobs.map((j) => <option key={j.key} value={j.key} disabled={!!j.no}>{j.label}</option>)}
            <option value="">No pilot, I fly it</option>
          </select>
        )}
        {fits.length > 0 && (
          <select aria-label="Fitting" value={fit ?? ''} onChange={(e) => set({ fit: e.currentTarget.value as FitId | '' })}>
            <option value="">Plain</option>
            {fits.map((f) => <option key={f} value={f}>{FITS[f].name}</option>)}
          </select>
        )}
      </div>
      {fit && <p class="dim">{FITS[fit].name}: {FITS[fit].about}.</p>}
      <Buy game={game} label={`Order ${many(last.n, kind)}`} cost={total} no={no}
        detail={no ?? <>{wages > 0 ? `${last.n > 1 ? 'Pilots' : 'The pilot'} for ${num(wages)} included. ` : ''}{yard === undefined ? `Built at ${list(at.map((s) => s.name))}.` : <Goods goods={goodsFor(kind, fit)} />}</>}
        run={() => { sound.click(); return cmd.orderShips(w, kind, last.n, { ...(fit ? { fit } : {}), ...(job ? { task: taskOf(job) } : {}), ...(yard === undefined ? {} : { yard }) }); }} />
      {!no && short.length > 0 && <p class="dim">{at[0]!.name} is waiting for {list(short.map((k) => WARES[k as keyof typeof WARES].name.toLowerCase()))}.</p>}
    </div>
  );
}

/* ---------- all of them ---------- */

type Sort = 'name' | 'kind' | 'work' | 'doing' | 'earned';
const workOf = (w: World, s: Ship, jobs: ReturnType<typeof jobsFor>): string => {
  const boss = bossOf(w, s);
  return boss ? boss.name : !s.pilot ? 'No pilot' : jobs.find((j) => j.to === s.pilot!.order)?.label ?? 'Any profit';
};

/** Every ship the company has, to be picked by the handful and told what to do. */
export function ShipBook(ctx: Ctx) {
  const { game, sound } = ctx;
  const w = game.world;
  const [picked, pick] = useState<number[]>([]);
  const [show, filter] = useState('all');
  const [sort, order] = useState<Sort>('work');
  const [said, say] = useState('');
  if (game.roll !== 'ships' || game.panel !== 'company') return null;
  const jobs = jobsFor(w);
  const all = cmd.playerShips(w).map((s) => ({ s, work: workOf(w, s, jobs) }));
  const posts = new Set(all.flatMap((x) => (bossOf(w, x.s) ? [x.work] : [])));
  const groups = [...new Set(all.map((x) => x.work))].sort((a, b) => Number(b === 'No pilot') - Number(a === 'No pilot') || (a < b ? -1 : 1));
  const by: Record<Sort, (x: (typeof all)[number]) => string | number> = { name: (x) => x.s.name, kind: (x) => x.s.kind, work: (x) => x.work, doing: (x) => doing(w, x.s), earned: (x) => -x.s.earned };
  const rows = all.filter((x) => show === 'all' || !groups.includes(show) || x.work === show).sort((a, b) => { const [p, q] = [by[sort](a), by[sort](b)]; return p < q ? -1 : p > q ? 1 : a.s.id - b.s.id; });
  const chosen = picked.filter((id) => all.some((x) => x.s.id === id));
  const every = rows.length > 0 && rows.every((x) => chosen.includes(x.s.id));
  const cost = cmd.crewCost(w, chosen);
  const tell = (label: string, { done, no }: { done: number; no: string | null }) => {
    sound.click();
    say(no ? `${count(done, 'ship')} done. ${no}` : `${count(done, 'ship')}: ${label}.`);
    if (!no) pick([]);
    game.changed();
  };
  const head = (id: Sort, label: string) => <th aria-sort={sort === id ? 'ascending' : 'none'}><button class={sort === id ? 'sorted' : ''} onClick={() => { sound.click(); order(id); }}>{label}</button></th>;
  return (
    <section class="ledger panel ship-book" aria-label="Your ships">
      <button class="close" aria-label="Close" onClick={() => { game.roll = null; game.changed(); }}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button>
      <div class="scroll">
        <h1>Your ships</h1>
        <p class="dim">Pick as many as you like, and give them all the same work.</p>
        <div class="chips spaced">
          <button class={show === 'all' ? 'chip on' : 'chip'} onClick={() => { sound.click(); filter('all'); }}>All {all.length}</button>
          {groups.filter((g) => !posts.has(g)).map((g) => <button key={g} class={show === g ? 'chip on' : 'chip'} onClick={() => { sound.click(); filter(g); }}>{g} {all.filter((x) => x.work === g).length}</button>)}
          {posts.size > 0 && (
            <select aria-label="Work for one station" value={posts.has(show) ? show : ''} onChange={(e) => { sound.click(); filter(e.currentTarget.value || 'all'); }}>
              <option value="">At a station</option>
              {[...posts].sort().map((g) => <option key={g} value={g}>{g}, {all.filter((x) => x.work === g).length}</option>)}
            </select>
          )}
        </div>
        <div class="sheet spaced">
          <table>
            <thead><tr><th><input type="checkbox" aria-label="Pick all of these" checked={every} onChange={() => pick(every ? [] : rows.map((x) => x.s.id))} /></th>{head('name', 'Ship')}{head('kind', 'Kind')}{head('work', 'Work')}{head('doing', 'Now')}{head('earned', 'Earned')}</tr></thead>
            <tbody>
              {rows.map(({ s, work }) => {
                const on = chosen.includes(s.id);
                return (
                  <tr key={s.id} class={on ? 'on' : ''} onClick={() => pick(on ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])}>
                    <td><input type="checkbox" aria-label={`Pick ${s.name}`} checked={on} onClick={(e) => e.stopPropagation()} onChange={() => pick(on ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])} /></td>
                    <td><button class="link" onClick={(e) => { e.stopPropagation(); visit(ctx, { kind: 'ship', id: s.id }); }}>{s.name}</button></td>
                    <td>{SHIP_STATS[s.kind].name}, {holdOf(w, s)}</td>
                    <td class={s.pilot ? '' : 'keen'}>{work}</td>
                    <td class="dim">{doing(w, s)}, {nameOf(w, s.sector)}</td>
                    <td>{num(s.earned)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <footer class="bulk">
        {chosen.length === 0 ? <p class="dim" aria-live="polite">{said || 'Nothing picked.'}</p> : (
          <>
            <p><b>{count(chosen.length, 'ship')}</b>{cost > 0 && <span class={cost > w.credits ? 'warn' : 'dim'}> Pilots for those without one cost {num(cost)}.</span>} {said && <span class="warn">{said}</span>}</p>
            <div class="chips">{jobs.filter((j) => typeof j.to !== 'number').map((j) => <button key={j.key} class="chip" disabled={!!j.no} title={j.no ?? j.about} onClick={() => tell(j.label, cmd.assign(w, chosen, j.to))}>{j.label}</button>)}</div>
            {jobs.some((j) => typeof j.to === 'number') && (
              <div class="chips">
                <button class="chip" title="One each to the stations with the fewest workers, until they run out" onClick={() => tell('off to where hands are short', cmd.assign(w, chosen, 'spread'))}>Wherever hands are short</button>
                <select aria-label="Work for a station" value="" onChange={(e) => { const j = jobs.find((x) => x.key === e.currentTarget.value); e.currentTarget.value = ''; if (j) tell(j.label, cmd.assign(w, chosen, j.to)); }}>
                  <option value="">Work for a station</option>
                  {jobs.filter((j) => typeof j.to === 'number').map((j) => <option key={j.key} value={j.key} disabled={!!j.no}>{j.label.replace('Work for ', '')}{j.no ? ', full' : ''}</option>)}
                </select>
              </div>
            )}
          </>
        )}
      </footer>
    </section>
  );
}
