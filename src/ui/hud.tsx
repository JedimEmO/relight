import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { MAX_AWAY, SPEEDS, type PanelId } from '../game';
import * as cmd from '../sim/commands';
import { offerFor } from '../sim/crew';
import { FACTIONS, POWERS } from '../sim/data';
import { hostileTo } from '../sim/economy';
import { nameOf } from '../sim/nav';
import { forget } from '../sim/save';
import { incomeRate } from '../sim/step';
import { STORIES } from '../sim/stories';
import { BRANCHES, TECH_IDS, branchDone, has, refineCost, techDef, type TechId } from '../sim/tech';
import type { SectorId, VictoryId, World } from '../sim/types';
import { heldBy } from '../sim/war';
import { clock, Meter, num, Sure, visit, type Ctx } from './bits';
import { Begin } from './begin';
import { Ledger } from './economy';
import { ENDINGS } from './endings';
import { goalFor, unlocked, type Goal } from './goal';
import { Sign, type SignId } from './icons';
import { Inspector } from './inspect';
import { Lettering } from './lettering';
import { Panel, TITLES } from './panels';

export function Hud({ watch, ...ctx }: Ctx & { watch: () => void }) {
  const { game, stage } = ctx;
  const [, redraw] = useState(0);
  useEffect(() => game.watch(() => redraw((n) => n + 1)), []);
  if (!game.world.origin) return <Begin {...ctx} />;
  if (game.away) return <AwayCard {...ctx} />;
  if (game.watching) return <Caption key={game.watching.title} {...game.watching} />;
  const goal = goalFor(game);
  game.beckon = goal?.beckon;
  return (
    <div class={`hud${game.selection ? ' has-selection' : ''}${game.panel ? ' has-panel' : ''}${game.page ? ' has-book' : ''}`}>
      <Purse {...ctx} />
      {game.timed && game.timeOpen && <Time {...ctx} />}
      <Rail {...ctx} goal={goal} watch={watch} />
      <Panel {...ctx} beckon={goal?.beckon} />
      <Ledger {...ctx} />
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

function Purse({ game, sound }: Ctx) {
  const w = game.world;
  const rate = incomeRate(w);
  return (
    <header class="purse">
      <Lettering text="Relight" size={17} weight={1.5} />
      <p class="credits">{num(w.credits)}<span> credits</span></p>
      <p class="dim">{rate >= 0 ? '+' : ''}{num(rate)} a minute{w.insight >= 1 && <>, <b class="insight">{num(Math.floor(w.insight))} insight</b></>}</p>
      <div class="tools">
        <button class="quiet" onClick={() => { sound.wake(); sound.toggle(); game.changed(); }}>{sound.muted ? 'Turn sound on' : 'Turn sound off'}</button>
        <Sure label="Start over" ask="Erase this game?" run={() => {
          forget();
          // Leaving would save the old game again.
          game.save = () => {};
          location.reload();
        }} />
        {game.timed && (
          <button class={game.speed === 1 ? 'quiet' : 'quiet off-beat'} aria-expanded={game.timeOpen} title="Speed and jumps, for testing (T)"
            onClick={() => { sound.click(); game.timeOpen = !game.timeOpen; game.changed(); }}>{game.speed === 0 ? 'Paused' : game.speed === 1 ? 'Time' : `Time, ${game.speed}×`}</button>
        )}
      </div>
    </header>
  );
}

/** For testing: how fast the clock runs, and a way past the waiting. */
function Time({ game, stage, sound }: Ctx) {
  const [minutes, setMinutes] = useState('180');
  const most = MAX_AWAY / 60;
  const n = Number(minutes);
  const fine = n >= 1 && n <= most;
  const jump = (seconds: number) => { sound.click(); game.jump(seconds); };
  return (
    <section class="time panel" aria-label="Time" style={{ '--aside': `${stage.rig.toAside}px` }}>
      <div class="chips" role="group" aria-label="Speed">
        {SPEEDS.map((s) => (
          <button key={s} class={game.speed === s ? 'chip on' : 'chip'} aria-pressed={game.speed === s} onClick={() => { sound.click(); game.speed = s; game.changed(); }}>{s ? `${s}×` : 'Pause'}</button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (fine) jump(n * 60); }}>
        <span>Jump</span>
        {[['10m', 600], ['1h', 3600], ['8h', 8 * 3600]].map(([label, s]) => <button key={label} type="button" class="chip" title={`Jump forward ${label}`} onClick={() => jump(s as number)}>{label}</button>)}
        <label><input type="number" min="1" max={most} value={minutes} onInput={(e) => setMinutes(e.currentTarget.value)} /> min</label>
        <button class="chip" disabled={!fine} title={fine ? `Jump forward ${clock(n * 60)}` : `1 to ${num(most)} minutes at a time`}>Go</button>
      </form>
      <p class="dim">{clock(game.world.tick)} played</p>
    </section>
  );
}

/* ---------- rail ---------- */

const affordable = (w: World) => TECH_IDS.filter((id) => !has(w, id) && techDef(id).cost <= w.insight && (!techDef(id).needs || has(w, techDef(id).needs as TechId))).length
  + BRANCHES.filter((b) => branchDone(w, b) && refineCost(w, b) <= w.insight).length;

function badge(w: World, id: PanelId): [count: number, why: string] {
  switch (id) {
    case 'company': {
      const n = cmd.playerShips(w).filter((s) => !s.pilot && s.phase === 'idle').length;
      const m = cmd.playerStations(w).filter((s) => s.manager && offerFor(s.manager)).length;
      return [n + m, [n && `${n} waiting for orders`, m && `${m} with something to learn`].filter(Boolean).join(', ')];
    }
    case 'research': { const n = affordable(w); return [n, `${n} within reach`]; }
    case 'powers': { const n = POWERS.filter((p) => hostileTo(w, p)).length; return [n, `${n} hostile to you`]; }
    case 'navy': { const n = heldBy(w, 'player').filter((s) => w.sectors[s]!.claimant && w.sectors[s]!.claimant !== 'player').length; return [n, `${n} of your systems under attack`]; }
    default: return [0, ''];
  }
}

function Rail({ game, stage, sound, goal, watch }: Ctx & { goal: Goal | null; watch: () => void }) {
  const w = game.world;
  return (
    <nav class="rail" aria-label="Panels">
      {unlocked(w).map((id, i) => {
        const [n, why] = badge(w, id);
        const on = game.panel === id;
        return (
          <button key={id} class={`${on ? 'on' : ''}${goal?.panel === id && !on ? ' beckon' : ''}`} aria-pressed={on} title={`${TITLES[id]} (${i + 1})${n ? `: ${why}` : ''}`} onClick={() => { sound.click(); game.open(id); }}>
            <Sign id={id as SignId} /><span>{TITLES[id]}</span>{n > 0 && <i class={id === 'navy' || id === 'powers' ? 'badge bad' : 'badge'}>{n}</i>}
          </button>
        );
      })}
      <hr />
      <button title="See the whole map (M)" onClick={() => stage.whole()}><Sign id="map" /><span>Whole map</span></button>
      <button class="wide" title="Back to Lantern Rest (H)" onClick={() => stage.rig.look(0, -114, 440)}><Sign id="home" /><span>Home port</span></button>
      <button class="wide" title="Lean back and watch the galaxy (C)" onClick={watch}><Sign id="watch" /><span>Watch</span></button>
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


function Victory({ game, id }: Ctx & { id: VictoryId }) {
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
      <button class="act solid" autoFocus onClick={() => { game.won = null; game.changed(); }}>Keep playing</button>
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
