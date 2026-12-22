import * as cmd from '../sim/commands';
import { FACTIONS, WARES } from '../sim/data';
import { nameOf } from '../sim/nav';
import { TEMPERS, TREATIES, TREATY_IDS, draft, favourOf, plea, supplyPay, treaty, wantMeter, wantText } from '../sim/rulers';
import type { PowerId, Treaty, World } from '../sim/types';
import { clock, count, Meter, num, Sure, visit, type Ctx } from './bits';

/** Who speaks for a power, what they are after, and what they owe. */
export function Court(ctx: Ctx & { power: PowerId }) {
  const { game, power: p } = ctx;
  const w = game.world;
  const { ruler, favours, feud } = w.powers[p];
  const meter = wantMeter(w, p);
  const { want } = ruler;
  const goal = plea(w, p);
  const call = (what: 'credits' | 'insight' | 'fleet') => { cmd.callFavour(w, p, what, game.pending); game.changed(); };
  return (
    <div class="court">
      <p><b>{ruler.name}</b> <span class="dim">{TEMPERS[ruler.temper].name}. {TEMPERS[ruler.temper].about}</span></p>
      <p class="want">{wantText(w, p)}{want.sector && w.sectors[want.sector]!.discovered && <> <button class="link" onClick={() => visit(ctx, { kind: 'sector', id: want.sector! })}>Show me</button></>}</p>
      {meter !== null && <Meter value={meter} label={`${num(want.got)} of ${want.need}`} hue={FACTIONS[p].color} />}
      {want.kind === 'claim' && w.sectors[want.sector!]!.owner === 'player' && !feud && (
        <div class="chips"><Sure label={`Give them ${nameOf(w, want.sector!)}`} ask="It will be theirs. Your stations stay. Sure?" run={() => { cmd.cede(w, want.sector!, p, game.pending); game.changed(); }} /></div>
      )}
      {favours > 0 && (
        <>
          <p class="call">They owe you {count(favours, 'favour')}.</p>
          <div class="chips">
            <button class="chip on" onClick={() => call('credits')}>{num(favourOf(w, 'credits'))} credits</button>
            <button class="chip on" onClick={() => call('insight')}>{favourOf(w, 'insight')} insight</button>
            {goal && <button class="chip on" onClick={() => call('fleet')}>Send their fleet to {nameOf(w, goal)}</button>}
          </div>
        </>
      )}
    </div>
  );
}

const terms = (w: World, t: Treaty) => t.kind === 'embargo' ? `You sell nothing to the ${FACTIONS[t.foe!].short}.`
  : t.kind === 'supply' ? `${t.need} ${WARES[t.ware!].name.toLowerCase()} every 15 minutes, for ${num(supplyPay(w, t))} credits on top of the price.` : '';

export function Treaties({ game, power: p }: Ctx & { power: PowerId }) {
  const w = game.world;
  const { standing, feud } = w.powers[p];
  if (feud) return null;
  const signed = w.treaties.filter((t) => t.power === p);
  const open = TREATY_IDS.filter((k) => !treaty(w, p, k));
  return (
    <>
      {signed.map((t) => (
        <div class="treaty" key={t.kind}>
          <p><b>{TREATIES[t.kind].name}.</b> {terms(w, t) || TREATIES[t.kind].about}</p>
          {t.kind === 'supply' && <><Meter value={t.got / t.need} label={`${num(t.got)} of ${t.need} delivered`} hue={FACTIONS[p].color} /><p class="dim">{num(Math.min(t.got, t.need))} of {t.need}, {clock(Math.max(0, t.due - w.tick))} left.</p></>}
          <div class="chips"><Sure label="Break it" ask={`Costs ${cmd.BREAK} standing. Break it?`} run={() => { cmd.breakTreaty(w, p, t.kind); game.changed(); }} /></div>
        </div>
      ))}
      {open.length > 0 && (
        <details class="offers">
          <summary>{signed.length ? 'Sign another treaty' : 'Sign a treaty'}</summary>
          <div class="picker">
            {open.map((k) => {
              const no = standing < TREATIES[k].at;
              return (
                <button key={k} class="act" disabled={no} onClick={() => { cmd.sign(w, p, k); game.changed(); }}>
                  <span>{TREATIES[k].name}<small>{TREATIES[k].about} {!no && terms(w, draft(w, p, k))}</small></span>
                  <em>{no ? <small>at {TREATIES[k].at}</small> : <small>Sign</small>}</em>
                </button>
              );
            })}
          </div>
        </details>
      )}
    </>
  );
}
