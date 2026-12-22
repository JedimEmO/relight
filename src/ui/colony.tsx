import { WORKS, FOCUS, FOCUS_IDS, GOVERNOR_FEE, RANKS, REFOCUS, TRAITS, colonyAt, rankOf, roomAt, taxOf } from '../sim/colonies';
import * as cmd from '../sim/commands';
import { nameOf } from '../sim/nav';
import { TUNING } from '../sim/data';
import type { FocusId, Governor, SectorId, World } from '../sim/types';
import { Buy, Goods, Meter, ProjectList, num, visit, type Ctx } from './bits';

/** People are counted in thousands. */
export const crowd = (people: number) => `${num(Math.max(1, Math.round(people)) * 1000)}`;
export const rankName = (w: World, id: SectorId) => RANKS[rankOf(colonyAt(w, id)?.people ?? 0)]!.name;

const traits = (g: Governor) => <>{TRAITS[g.gift].name}: {TRAITS[g.gift].about}. {TRAITS[g.flaw].name}: {TRAITS[g.flaw].about}.</>;

/** What is holding a colony back, or that nothing is. */
function outlook(w: World, id: SectorId): [text: string, bad: boolean] {
  const c = colonyAt(w, id)!;
  const room = roomAt(w, id);
  if (c.fed < 0.45) return ['The habitats are standing still, and people are leaving. They need food, fuel and circuits.', true];
  if (c.people > room) return ['There are more people than beds. Some are leaving. Add a habitat to a station here.', true];
  if (c.people > room * 0.93) return [`Every bed is taken. ${room > 10 ? 'Another' : 'A'} habitat here makes room for 26,000 more.`, false];
  if (c.fed < 0.8) return ['Growing slowly. Some habitats are waiting for supplies.', false];
  return ['Growing.', false];
}

export function ColonySection({ game, sound, id }: Ctx & { id: SectorId }) {
  const w = game.world;
  const c = colonyAt(w, id);
  if (!c) return null;
  const rank = rankOf(c.people);
  const next = RANKS[rank + 1];
  const [text, bad] = outlook(w, id);
  return (
    <section class="colony">
      <h2>{RANKS[rank]!.name} of {crowd(c.people)}</h2>
      {next && <Meter value={(c.people - RANKS[rank]!.at) / (next.at - RANKS[rank]!.at)} label={`${next.name} at ${crowd(next.at)} people`} />}
      <p class={bad ? 'warn' : 'dim'}>{text}{next && !bad && ` ${next.name} at ${crowd(next.at)}.`}</p>
      <p>They pay {num(taxOf(w, id))} credits a minute in taxes.</p>
      {rank >= 1 && (
        <>
          <h3>{c.focus ? `Known for its ${FOCUS[c.focus].name.toLowerCase()}. ${num(REFOCUS)} credits to change.` : 'What should it be good at?'}</h3>
          <div class="chips">
            {FOCUS_IDS.map((f) => (
              <button key={f} class={c.focus === f ? 'chip on' : 'chip'} aria-pressed={c.focus === f} title={FOCUS[f].about} disabled={c.focus !== null && c.focus !== f && w.credits < REFOCUS}
                onClick={() => { if (!cmd.setFocus(w, id, f)) sound.learn(); game.changed(); }}>{FOCUS[f].name}</button>
            ))}
          </div>
          <p class="dim">{c.focus ? FOCUS[c.focus].about : 'Point at one to see what it does. The first choice is free.'}</p>
        </>
      )}
      {rank >= 2 && (
        <>
          <h3>Governor</h3>
          {c.governor && <p><b>{c.governor.name}</b> <span class="dim">{traits(c.governor)}</span></p>}
          <details open={!c.governor}>
            <summary>{c.governor ? 'Replace them' : 'Three people have asked for the job'}</summary>
            <div class="picker">
              {w.court.map((g) => (
                <button key={g.name} class="act" disabled={w.credits < GOVERNOR_FEE} onClick={() => { if (!cmd.appoint(w, id, g.name)) sound.learn(); game.changed(); }}>
                  <span>{g.name}<small>{traits(g)}</small></span><em>{num(GOVERNOR_FEE)}</em>
                </button>
              ))}
            </div>
          </details>
        </>
      )}
      {c.focus && rank >= 2 && <Great game={game} id={id} />}
    </section>
  );
}

/** The one big thing a city can build. */
function Great({ game, id }: Pick<Ctx, 'game'> & { id: SectorId }) {
  const w = game.world;
  const { focus } = w.colonies[id]!;
  const site = cmd.workSite(w, id);
  const standing = Object.entries(w.works).find(([, at]) => at === id)?.[0] as FocusId | undefined;
  const kind = standing ?? site?.project?.focus ?? focus!;
  const { name, about } = WORKS[kind];
  const no = cmd.mayRaise(w, id);
  return (
    <>
      <h3>Great work</h3>
      <p><b>{name}</b> <span class="dim">{about}</span></p>
      {standing ? <p class="call">It stands over {nameOf(w, id)}.</p>
        : site?.project ? <><ProjectList project={site.project} /><p class="dim">Pilots ordered to “My stations” bring the goods.</p></>
        : <Buy game={game} label="Raise it" detail={<Goods goods={TUNING.workGoods} />} cost={TUNING.workCredits} no={no} run={() => cmd.raiseWork(w, id)} />}
      {no && !standing && !site && <p class="dim">{no}</p>}
    </>
  );
}

export function Colonies(ctx: Ctx) {
  const w = ctx.game.world;
  const ours = Object.keys(w.colonies).filter((id) => colonyAt(w, id)).sort((a, b) => w.colonies[b]!.people - w.colonies[a]!.people);
  if (!ours.length) return null;
  return (
    <>
      <h2>Systems</h2>
      <ul class="rows">
        {ours.map((id) => {
          const c = w.colonies[id]!;
          const rank = rankOf(c.people);
          const ask = rank >= 1 && !c.focus ? 'Choose what it is good at' : rank >= 2 && !c.governor ? 'Wants a governor' : null;
          return (
            <li key={id}><button class="row go" onClick={() => visit(ctx, { kind: 'sector', id })}>
              <b>{nameOf(w, id)}{c.focus && <i class="tag">{FOCUS[c.focus].name.toLowerCase()}</i>}</b>
              <span class={ask ? 'call' : c.fed < 0.45 ? 'warn' : 'dim'}>{ask ?? `${RANKS[rank]!.name} of ${crowd(c.people)}${c.fed < 0.45 ? ', short of supplies' : ''}`}</span>
            </button></li>
          );
        })}
      </ul>
    </>
  );
}
