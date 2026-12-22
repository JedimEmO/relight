import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { MAX_AWAY, SPEEDS, type PanelId } from '../game';
import * as cmd from '../sim/commands';
import { offerFor } from '../sim/crew';
import { drillFor } from '../sim/fleets';
import { closed } from '../sim/stars';
import { upNext } from '../sim/study';
import { FACTIONS, POWERS } from '../sim/data';
import { hostileTo } from '../sim/economy';
import { nameOf } from '../sim/nav';
import { forget } from '../sim/save';
import { incomeRate } from '../sim/step';
import { STORIES } from '../sim/stories';
import type { SectorId, VictoryId, World } from '../sim/types';
import { heldBy } from '../sim/war';
import { clock, count, Meter, num, Sure, visit, type Ctx } from './bits';
import { Begin } from './begin';
import { Ledger } from './economy';
import { ENDINGS } from './endings';
import { Endow, HallView, enterHall } from './finery';
import { goalFor, unlocked, type Goal } from './goal';
import { Sign, type SignId } from './icons';
import { Inspector } from './inspect';
import { Lettering } from './lettering';
import { Panel, TITLES } from './panels';
import { ShipBook } from './ships';
import { StationBook } from './roll';
import { StarCard, StarChart, within } from './stars';
import { WarMap } from './war';

export function Hud({ watch, ...ctx }: Ctx & { watch: () => void }) {
  const { game, stage } = ctx;
  const [, redraw] = useState(0);
  useEffect(() => game.watch(() => redraw((n) => n + 1)), []);
  if (game.hall !== null) return <HallView {...ctx} />;
  if (!game.world.origin) return <Begin {...ctx} />;
  if (game.away) return <AwayCard {...ctx} />;
  if (game.watching) return <Caption key={game.watching.title} {...game.watching} />;
  const goal = goalFor(game);
  game.beckon = goal?.beckon;
  return (
    <div class={`hud${game.selection ? ' has-selection' : ''}${game.panel ? ' has-panel' : ''}${game.page || game.roll ? ' has-book' : ''}${game.covered ? ' has-cover' : ''}`}>
      {game.covered && (game.panel === 'research' ? <StarChart {...ctx} /> : <WarMap {...ctx} />)}
      <Purse {...ctx} />
      {game.timeOpen && <Jump {...ctx} />}
      <Rail {...ctx} goal={goal} watch={watch} />
      <Panel {...ctx} beckon={goal?.beckon} />
      <Ledger {...ctx} />
      <ShipBook {...ctx} />
      <StationBook {...ctx} />
      {game.covered && game.panel === 'research' && <StarCard {...ctx} />}
      <Inspector {...ctx} beckon={goal?.beckon} about={goal?.select?.kind === 'station' ? goal.select.id : undefined} />
      {game.won ? <Victory {...ctx} id={game.won} /> : (
        <>
          <div class="foot" style={{ '--aside': `${stage.rig.toAside}px` }}>
            <StoryCard {...ctx} />
            {goal && !game.storyOpen && <GoalCard {...ctx} goal={goal} />}
          </div>
          <News {...ctx} />
        </>
      )}
    </div>
  );
}

/** Words under a shot while the player leans back. */
function Caption({ title, text }: { title: string; text: () => string }) {
  return (
    <div class="caption">
      <Lettering text={title} size={24} weight={1.1} />
      <p>{text()}</p>
    </div>
  );
}

/* ---------- top left ---------- */

function Purse(ctx: Ctx) {
  const { game, sound } = ctx;
  const w = game.world;
  const rate = incomeRate(w);
  return (
    <header class="purse">
      <Lettering text="Relight" size={17} weight={1.5} />
      <p class="credits">{num(w.credits)}<span> credits</span></p>
      <p class="dim">{rate >= 0 ? '+' : ''}{num(rate)} a minute{w.insight >= 1 && <>, <b class="insight">{num(Math.floor(w.insight))} insight</b></>}</p>
      <Pace {...ctx} />
      <div class="tools">
        <button class="quiet" onClick={() => { sound.wake(); sound.toggle(); game.changed(); }}>{sound.muted ? 'Turn sound on' : 'Turn sound off'}</button>
        <Sure label="Start over" ask="Erase this game?" run={() => {
          forget();
          // Leaving would save the old game again.
          game.save = () => {};
          location.reload();
        }} />
      </div>
    </header>
  );
}

/** How fast the clock runs, always in reach. */
function Pace({ game, sound }: Ctx) {
  return (
    <div class="pace" role="group" aria-label="Speed">
      {SPEEDS.map((s) => (
        <button key={s} class={game.speed === s ? 'on' : ''} aria-pressed={game.speed === s} aria-label={s ? `${s} times the speed` : 'Pause'} title={s ? (s === 1 ? 'Normal speed' : `${s} times as fast`) : 'Pause (space)'}
          onClick={() => { sound.click(); if (s) game.setSpeed(s); else game.pause(); }}>{s ? `${s}×` : <svg viewBox="0 0 12 12"><path d="M4 2V10M8 2V10" /></svg>}</button>
      ))}
      <button class={game.timeOpen ? 'on' : ''} aria-expanded={game.timeOpen} aria-label="Jump ahead" title="Jump ahead (T)" onClick={() => { sound.click(); game.timeOpen = !game.timeOpen; game.changed(); }}><svg viewBox="0 0 12 12"><path d="M1.5 2L6 6L1.5 10M6 2L10.5 6L6 10" /></svg></button>
    </div>
  );
}

/** Lives through a stretch of time in a few seconds. */
function Jump({ game, sound }: Ctx) {
  const [minutes, setMinutes] = useState('30');
  const most = MAX_AWAY / 60;
  const n = Number(minutes);
  const fine = n >= 1 && n <= most;
  const jump = (seconds: number) => { sound.click(); game.timeOpen = false; game.jump(seconds); };
  return (
    <form class="jump panel" aria-label="Jump ahead" onSubmit={(e) => { e.preventDefault(); if (fine) jump(n * 60); }}>
      <b>Jump ahead</b>
      <span class="chips">{([['10m', 600], ['1h', 3600], ['8h', 8 * 3600]] as const).map(([label, s]) => <button key={label} type="button" class="chip" onClick={() => jump(s)}>{label}</button>)}</span>
      <span><label><input type="number" min="1" max={most} value={minutes} onInput={(e) => setMinutes(e.currentTarget.value)} /> minutes</label> <button class="chip" disabled={!fine} title={fine ? '' : `1 to ${num(most)} minutes at a time`}>Go</button></span>
      <small class="dim">{clock(game.world.tick)} played. You can stop on the way.</small>
    </form>
  );
}

/* ---------- rail ---------- */

function badge(w: World, id: PanelId): [count: number, why: string] {
  switch (id) {
    case 'company': {
      const n = cmd.playerShips(w).filter((s) => !s.pilot && s.phase === 'idle').length;
      const m = cmd.playerStations(w).filter((s) => s.manager && offerFor(s.manager)).length;
      return [n + m, [n && `${n} waiting for orders`, m && `${m} with something to learn`].filter(Boolean).join(', ')];
    }
    case 'research': {
      const next = upNext(w);
      // A plan takes care of itself, unless it is waiting for an answer.
      if (next) return next.asks ? [1, 'the plan waits for a choice'] : closed(w, next.id) === 'taught' ? [1, 'the plan waits for a teacher'] : [0, ''];
      const n = within(w).length;
      return [n, `${n} within reach`];
    }
    case 'powers': { const n = POWERS.filter((p) => hostileTo(w, p)).length; return [n, `${n} hostile to you`]; }
    case 'navy': { const n = heldBy(w, 'player').filter((s) => w.sectors[s]!.claimant && w.sectors[s]!.claimant !== 'player').length; const m = w.navy.wings.filter((x) => drillFor(x.commander)).length; return [n + m, [n && `${count(n, 'system')} of yours under attack`, m && `${count(m, 'commander')} with a drill to choose`].filter(Boolean).join(', ')]; }
    default: return [0, ''];
  }
}

function Rail({ game, stage, sound, goal, watch }: Ctx & { goal: Goal | null; watch: () => void }) {
  const w = game.world;
  return (
    <nav class="rail" aria-label="Panels">
      {unlocked(game).map((id, i) => {
        const [n, why] = badge(w, id);
        const on = game.panel === id;
        return (
          <button key={id} class={`${on ? 'on' : ''}${goal?.panel === id && !on ? ' beckon' : ''}`} aria-pressed={on} title={`${TITLES[id]} (${i + 1})${n ? `: ${why}` : ''}`} onClick={() => { sound.click(); game.open(id); }}>
            <Sign id={id as SignId} /><span>{TITLES[id]}</span>{n > 0 && <i class={id === 'navy' || id === 'powers' ? 'badge bad' : 'badge'}>{n}</i>}
          </button>
        );
      })}
      <hr />
      <button title="See the whole map (M)" onClick={() => { if (game.covered) game.open(null); stage.whole(); }}><Sign id="map" /><span>Whole map</span></button>
      <button class="wide" title="Back to Lantern Rest (H)" onClick={() => { if (game.covered) game.open(null); stage.rig.look(0, -114, 440); }}><Sign id="home" /><span>Home port</span></button>
      <button class="wide" title="Lean back and watch the galaxy (C)" onClick={() => { if (game.covered) game.open(null); watch(); }}><Sign id="watch" /><span>Watch</span></button>
    </nav>
  );
}

/* ---------- bottom ---------- */

function GoalCard({ game, stage, sound, goal }: Ctx & { goal: Goal }) {
  const go = goal.select || goal.panel;
  const body = <><b>{goal.text}</b><span>{goal.why}</span></>;
  if (!go) return <div class="goal">{body}</div>;
  return (
    <button class="goal can" onClick={() => {
      sound.click();
      if (goal.star) return game.showStar(goal.star);
      if (goal.panel && game.panel !== goal.panel) game.open(goal.panel);
      if (goal.select) visit({ game, stage }, goal.select);
    }}>{body}<i>Show me</i></button>
  );
}

/** The few asterisks in the writing are stresses. */
const stressed = (text: string): ComponentChildren => text.split('*').map((t, i) => (i % 2 ? <em class="stress" key={i}>{t}</em> : t));

function StoryCard({ game, stage, sound }: Ctx) {
  const w = game.world;
  if (!w.story) return null;
  const story = STORIES[w.story.id]!;
  if (!game.storyOpen) {
    return <button class="letter beckon" onClick={() => { sound.click(); game.storyOpen = true; game.changed(); }}><Sign id="ask" size={16} /><b>{story.title}</b><i>Read</i></button>;
  }
  const { sector } = w.story;
  return (
    <section class="story panel" aria-label="Story">
      <button class="close" aria-label="Decide later" title="Decide later" onClick={() => { game.storyOpen = false; game.changed(); }}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button>
      <h1>{story.title}</h1>
      <p>{stressed(story.text(w, sector))}</p>
      {sector && <button class="link" onClick={() => visit({ game, stage }, { kind: 'sector', id: sector })}>Show {nameOf(w, sector)}</button>}
      <div class="answers">
        {story.choices.map((c, i) => {
          const poor = !!c.cost && w.credits < c.cost;
          return (
            <button key={c.label} class="act" disabled={poor} title={poor ? `${num(c.cost! - w.credits)} credits short` : ''} onClick={() => {
              sound.learn();
              cmd.answerStory(w, i);
              game.storyOpen = false;
              game.changed();
            }}><span>{c.label}<small>{c.hint}</small></span></button>
          );
        })}
      </div>
    </section>
  );
}

function News({ game, stage }: Ctx) {
  const w = game.world;
  // The newest few, and only while they are news. War in uncharted space is not.
  const items = w.events.filter((e) => w.tick - e.tick < 75 && (!e.sector || w.sectors[e.sector]!.discovered)).slice(-4);
  return (
    <ol class="news" aria-live="polite">
      {items.map((e) => (
        <li key={e.id} class={e.kind}>
          {e.sector ? <button title={`Show ${nameOf(w, e.sector)}`} onClick={() => visit({ game, stage }, { kind: 'sector', id: e.sector! })}>{e.text}</button> : <p>{e.text}</p>}
        </li>
      ))}
    </ol>
  );
}

/* ---------- endings ---------- */


function Victory({ id, ...ctx }: Ctx & { id: VictoryId }) {
  const { game } = ctx;
  const w = game.world;
  const [title, text] = ENDINGS[id];
  return (
    <section class="victory" role="dialog" aria-label={title}>
      <Lettering text={title} size={54} weight={0.8} />
      <p>{text}</p>
      <dl>
        <div><dt>Time played</dt><dd>{clock(w.tick)}</dd></div>
        <div><dt>Deliveries</dt><dd>{num(w.stats.trips)}</dd></div>
        <div><dt>Systems held</dt><dd>{heldBy(w, 'player').length}</dd></div>
      </dl>
      <div class="bequest">
        <p>{game.merit > 0 && <b class="call">The foundation gets {count(game.merit, 'lamp')} for this. </b>}{w.credits >= 10_000 && <>What to do with {num(w.credits)} credits? Give them away, and they buy things we keep in every game to come.</>}</p>
        <Endow {...ctx} />
      </div>
      <div class="ways">
        <button class="act solid" autoFocus onClick={() => { game.won = null; game.changed(); }}>Keep playing</button>
        <button class="act" onClick={() => enterHall(ctx)}>Visit the hall</button>
      </div>
    </section>
  );
}

/* ---------- coming back ---------- */

function AwayCard({ game }: Ctx) {
  const a = game.away!;
  const w = game.world;
  if (a.asking) {
    return (
      <section class="away panel" role="dialog" aria-label="Welcome back">
        <h1>You were away {clock(a.gone)}</h1>
        <p>The galaxy has waited for you. It can live through that time now, with your pilots trading and everybody else busy too, or you can carry on from the moment you left.</p>
        {a.gone > a.total && <p class="dim">Catching up covers a day at most.</p>}
        <button class="act solid" autoFocus onClick={() => game.catchUp()}>Catch up {clock(a.total)}</button>
        <button class="act" onClick={() => game.skip()}>Carry on where I left off</button>
      </section>
    );
  }
  const jumped = a.why === 'jump';
  const profit = w.stats.revenue - w.stats.goodsCost - (a.from.revenue - a.from.goodsCost);
  const moved = (Object.keys(a.captures) as SectorId[]).filter((id) => w.sectors[id]!.discovered);
  const ours = moved.filter((id) => w.sectors[id]!.owner === 'player');
  const others = moved.filter((id) => w.sectors[id]!.owner && w.sectors[id]!.owner !== 'player').slice(0, 4)
    .map((id) => `${nameOf(w, id)} is now held by ${w.sectors[id]!.owner === 'free' ? 'free traders' : `the ${FACTIONS[w.sectors[id]!.owner!].short}`}.`);
  const news = [...ours.map((id) => `${nameOf(w, id)} changed hands, and is yours again.`), ...others, ...a.news.slice(-5)].slice(0, 7);
  return (
    <section class={a.finished ? 'away panel done' : 'away panel'} aria-live="polite">
      <h1>{a.finished ? `${jumped ? 'Jumped forward' : 'Caught up'} ${clock(a.total)}` : `${jumped ? 'Jumping forward' : 'Catching up'}, ${clock(a.total - a.done)} to go`}</h1>
      <Meter value={a.total ? a.done / a.total : 1} label={jumped ? 'Jumping forward' : 'Catching up'} />
      <dl>
        <div><dt>Trade profit</dt><dd>{num(profit)}</dd></div>
        <div><dt>Deliveries</dt><dd>{num(w.stats.trips - a.from.trips)}</dd></div>
      </dl>
      {!a.finished && <button class="act" onClick={() => game.halt()}>Stop here</button>}
      {a.finished && (
        <>
          {news.length > 0 && <ul>{news.map((t, i) => <li key={i}>{t}</li>)}</ul>}
          <button class="act solid" autoFocus onClick={() => { game.away = null; game.changed(); }}>Back to work</button>
        </>
      )}
    </section>
  );
}
