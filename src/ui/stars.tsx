import { useEffect, useRef, useState } from 'preact/hooks';
import * as cmd from '../sim/commands';
import { FACTIONS } from '../sim/data';
import { HOUSES, HOUSE_IDS, STARS, STAR_IDS, closed, has, mayLight, routeTo, sideOf, starCost, timesOf, type Star, type StarKind } from '../sim/stars';
import { bare, planned, upNext } from '../sim/study';
import type { World } from '../sim/types';
import { Buy, Meter, count, num, type Ctx } from './bits';
import { Sky, lightOf, teaching } from './sky';

export const starName = (w: World, id: string): string => {
  const side = sideOf(w, id);
  return side === null ? STARS[id]!.name : STARS[id]!.sides![side].name;
};
/** A star that could be lit right now. */
export const within = (w: World) => STAR_IDS.filter((id) => mayLight(w, id) && starCost(w, id) <= w.insight);
const known = (w: World) => STAR_IDS.filter((id) => has(w, id) || (STARS[id]!.kind === 'endless' && timesOf(w, STARS[id]!.house) > 0));

/** A way from anything that is locked to the star that opens it. */
export function StarLink({ game, id, label }: { game: Ctx['game']; id: string; label?: string }) {
  return <button class="link" title="Show it on the research chart" onClick={(e) => { e.stopPropagation(); game.showStar(id); }}>{label ?? STARS[id]!.name}</button>;
}

const KINDS: [StarKind | 'reach' | 'taught', string][] = [
  ['reach', 'Within reach'], ['new', 'New things to build'], ['fork', 'Choices'], ['key', 'Keystones'], ['taught', 'Taught by powers'],
];
type Filter = (typeof KINDS)[number][0];
/** What is being looked for. It outlives the panel, as one often goes back and forth. */
const search: { words: string; kind: Filter | null } = { words: '', kind: null };

function found(w: World): string[] | null {
  const words = search.words.trim().toLowerCase();
  if (!words && !search.kind) return null;
  return STAR_IDS.filter((id) => {
    const s = STARS[id]!;
    if (search.kind === 'reach' ? !(mayLight(w, id) && starCost(w, id) <= w.insight) : search.kind === 'taught' ? !s.teacher : search.kind && s.kind !== search.kind) return false;
    return !words || `${s.name} ${s.about} ${s.sides?.map((x) => `${x.name} ${x.about}`).join(' ') ?? ''}`.toLowerCase().includes(words);
  });
}

/* ---------- the chart ---------- */

let sky: Sky | null = null;

export function StarChart({ game, stage, sound }: Ctx) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const s = (sky = new Sky(el, game));
    let on = true;
    const frame = (now: number) => {
      if (!on) return;
      s.aside = stage.rig.toAside;
      s.lift = window.innerWidth <= 720 ? -120 : 0;
      const hits = found(game.world);
      s.picked = hits && new Set(hits);
      s.draw(now);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const touches = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch = 0;
    const spread = () => { const [a, b] = [...touches.values()]; return a && b ? Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) : 1; };
    el.onpointerdown = (e) => {
      sound.wake();
      el.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      pinch = spread();
    };
    el.onpointermove = (e) => {
      const was = touches.get(e.pointerId);
      if (!was) {
        s.hover = s.at(e.clientX, e.clientY);
        el.style.cursor = s.hover ? 'pointer' : 'grab';
        return;
      }
      const [dx, dy] = [e.clientX - was.x, e.clientY - was.y];
      moved += Math.hypot(dx, dy);
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        const now = spread();
        const [a, b] = [...touches.values()];
        s.zoom(now / pinch, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
        pinch = now;
      } else if (moved > 4) s.drag(dx, dy);
    };
    el.onpointerup = (e) => {
      const alone = touches.size === 1;
      touches.delete(e.pointerId);
      if (!alone || moved > 5) return;
      const id = s.at(e.clientX, e.clientY);
      if (id) sound.click();
      game.star = id;
      el.focus();
      game.changed();
    };
    el.onpointercancel = (e) => touches.delete(e.pointerId);
    el.onpointerleave = () => (s.hover = null);
    const wheel = (e: WheelEvent) => { e.preventDefault(); s.zoom(Math.exp(-e.deltaY * 0.0013), e.clientX, e.clientY); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      on = false;
      sky = null;
    };
  }, []);
  const go = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (by) {
      e.preventDefault();
      e.stopPropagation();
      game.star = game.star ? sky!.beside(game.star, by[0]!, by[1]!) : (STAR_IDS.find((id) => has(game.world, id)) ?? STAR_IDS[0]!);
      sky!.fly(game.star);
      game.changed();
    } else if (e.key === '+' || e.key === '-') sky!.zoom(e.key === '+' ? 1.3 : 1 / 1.3, window.innerWidth / 2 + stage.rig.toAside, window.innerHeight / 2);
  };
  return <canvas class="cover chart" ref={ref} tabIndex={0} onKeyDown={go} aria-label="Research chart. Arrow keys move from star to star." />;
}

/** Brings a star into view, if the chart is open. */
export const flyTo = (id: string) => sky?.fly(id);

/* ---------- on the left ---------- */

const tag = (s: Star) => ({ plain: 'Improvement', new: 'Something new', fork: 'A choice, for good', key: 'Keystone', endless: 'Without end' })[s.kind];

function StarRow({ game, sound, id }: Ctx & { id: string }) {
  const w = game.world;
  const look = lightOf(w, id);
  return (
    <button class={game.star === id ? 'row star-row on' : 'row star-row'} style={{ '--hue': HOUSES[STARS[id]!.house].hue }} onClick={() => { sound.click(); game.star = id; flyTo(id); game.changed(); }}>
      <b><i class={`bead ${look}`} />{starName(w, id)}</b><em>{look === 'lit' ? 'known' : look === 'shut' ? 'closed' : num(starCost(w, id))}</em>
    </button>
  );
}

function Plan({ game, sound }: Ctx) {
  const w = game.world;
  if (!w.plan.length) return <p class="dim">Pick any star, however far off, and plan the way there. Whatever is next in the plan is learned as soon as there is insight for it.</p>;
  const next = upNext(w);
  const total = w.plan.reduce((n, p) => n + starCost(w, bare(p)), 0);
  const waits = next && !next.asks && closed(w, next.id) === 'taught';
  return (
    <>
      <ol class="plan">
        {w.plan.map((entry, i) => {
          const id = bare(entry);
          const s = STARS[id]!;
          const side = entry.includes(':') ? (Number(entry.split(':')[1]) as 0 | 1) : null;
          const cost = starCost(w, id);
          return (
            <li key={id} style={{ '--hue': HOUSES[s.house].hue }}>
              <button class={game.star === id ? 'row star-row on' : 'row star-row'} onClick={() => { sound.click(); game.star = id; flyTo(id); game.changed(); }}>
                <b>{side === null ? s.name : s.sides![side].name}</b><em>{num(cost)}</em>
              </button>
              <button class="drop" aria-label={`Take ${s.name} out of the plan`} title="Take it out, and whatever can only be reached through it" onClick={() => { sound.click(); cmd.forgo(w, id); game.changed(); }}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button>
              {s.kind === 'fork' && side === null && (
                <div class={i ? 'ask-side' : 'ask-side now'}>
                  <span>{i ? 'Will ask you' : 'Waits for you'}</span>
                  {([0, 1] as const).map((n) => <button key={n} class="chip" title={s.sides![n].about} onClick={() => { sound.click(); cmd.decide(w, id, n); game.changed(); }}>{s.sides![n].name}</button>)}
                </div>
              )}
              {i === 0 && !next!.asks && !waits && <Meter value={w.insight / cost} label={`${num(Math.floor(w.insight))} of ${num(cost)} insight`} hue={HOUSES[s.house].hue} />}
              {i === 0 && waits && <small class="warn">{teaching(w, s)}</small>}
            </li>
          );
        })}
      </ol>
      <p class="dim">{num(total)} insight in all.</p>
    </>
  );
}

export function Research(ctx: Ctx & { beckon?: string }) {
  const { game, sound, beckon } = ctx;
  const w = game.world;
  const [, redraw] = useState(0);
  const hits = found(w);
  const ready = within(w).length;
  return (
    <>
      <p class="purse-line"><b class="insight">{num(Math.floor(w.insight))}</b> insight<span class="dim">{count(known(w).length, 'star')} of {STAR_IDS.length} lit</span></p>
      <p class="dim">You earn insight by charting, by selling a good somewhere for the first time, by filling contracts, and from observatories and laboratories. Every star you light makes the next a little dearer.</p>
      <h2>The plan</h2>
      <Plan {...ctx} />
      <h2>Find a star</h2>
      <input class="find" type="search" placeholder="Hold, lancers, wages…" aria-label="Find a star" value={search.words} onInput={(e) => { search.words = e.currentTarget.value; redraw((n) => n + 1); }}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && hits?.[0]) { game.star = hits[0]; flyTo(hits[0]); game.changed(); } if (e.key === 'Escape') { search.words = ''; e.currentTarget.blur(); redraw((n) => n + 1); } }} />
      <div class={beckon === 'research' && !search.kind ? 'chips beckon-box' : 'chips'}>
        {KINDS.map(([id, label]) => (
          <button key={id} class={search.kind === id ? 'chip on' : 'chip'} aria-pressed={search.kind === id} onClick={() => { sound.click(); search.kind = search.kind === id ? null : id; redraw((n) => n + 1); }}>{label}{id === 'reach' && ready > 0 && ` (${ready})`}</button>
        ))}
      </div>
      {hits ? (
        <div class="rows hits">
          {!hits.length && <p class="dim">{search.kind === 'reach' ? 'Nothing yet. A plan will use the insight as it comes in.' : 'No star like that.'}</p>}
          {[...hits].sort((a, b) => Number(has(w, a)) - Number(has(w, b))).slice(0, 40).map((id) => <StarRow key={id} {...ctx} id={id} />)}
          {hits.length > 40 && <p class="dim">And {hits.length - 40} more, all marked on the chart.</p>}
        </div>
      ) : (
        <div class="rows hits">
          <button class="row star-row" onClick={() => { sound.click(); sky?.whole(); }}><b>The whole chart</b></button>
          {HOUSE_IDS.map((h) => {
            const all = STAR_IDS.filter((id) => STARS[id]!.house === h);
            const n = all.filter((id) => has(w, id)).length;
            return (
              <button key={h} class="row house" style={{ '--hue': HOUSES[h].hue }} onClick={() => { sound.click(); sky?.flyHouse(h); }}>
                <b>{HOUSES[h].name}<em>{n} of {all.length - 1}</em></b><span class="dim">{HOUSES[h].about}</span>
                <Meter value={n / (all.length - 1)} label={`${n} of ${all.length - 1} lit`} hue={HOUSES[h].hue} />
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

/* ---------- on the right ---------- */

export function StarCard(ctx: Ctx) {
  const { game, sound } = ctx;
  const { star: id } = game;
  if (!id) return null;
  const w = game.world;
  const s = STARS[id]!;
  const look = lightOf(w, id);
  const cost = starCost(w, id);
  const side = sideOf(w, id);
  const no = closed(w, id);
  const lesson = teaching(w, s);
  const inPlan = planned(w, id);
  const learn = (n?: 0 | 1) => { sound.learn(); return cmd.research(w, id, n); };
  const way = look === 'dark' && !no && !inPlan ? routeTo({ ...w, tech: [...w.tech, ...w.plan.map(bare)] }, id) : null;
  const toll = way?.reduce((n, x) => n + starCost(w, x), 0) ?? 0;
  const times = s.kind === 'endless' ? timesOf(w, s.house) : 0;
  return (
    <aside class="inspector panel star-card" key={id} aria-label={s.name} style={{ '--hue': HOUSES[s.house].hue }}>
      <button class="close" aria-label="Close" title="Close (Esc)" onClick={() => { game.star = null; game.changed(); }}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button>
      <h1>{side === null ? s.name : s.sides![side].name}</h1>
      <p><span class="of-house">{HOUSES[s.house].name}</span><span class="dim">. {tag(s)}{times > 0 && `, learned ${count(times, 'time')}`}</span></p>
      {s.kind !== 'fork' && <p class="does">{s.about}</p>}
      {s.kind === 'fork' && side !== null && <><p class="does">{s.sides![side].about}</p><p class="dim">You passed on {s.sides![side ? 0 : 1].name.toLowerCase()}: {s.sides![side ? 0 : 1].about}</p></>}
      {s.kind === 'key' && look !== 'lit' && no !== `You chose ${s.against && STARS[s.against]!.name}, and that was for good.` && s.against && <p class="warn">Taking it closes {STARS[s.against]!.name} for good.</p>}
      {no && no !== 'taught' && look !== 'lit' && <p class="warn">{no}</p>}
      {look === 'lit' && <p class="call">Known.</p>}
      {lesson && <p class="warn">{lesson} <button class="link" onClick={() => game.open('powers')}>See the {FACTIONS[s.teacher!].short}</button></p>}
      {look === 'open' && s.kind !== 'fork' && <div class="picker"><Buy game={game} label={times ? 'Learn it again' : 'Learn it'} cost={cost} unit="insight" run={() => learn()} /></div>}
      {s.kind === 'fork' && side === null && (
        <>
          <p class="dim">You can have one of these. The other is gone for the rest of the game.</p>
          <div class="picker">
            {([0, 1] as const).map((n) => look === 'open'
              ? <Buy key={n} game={game} label={s.sides![n].name} detail={s.sides![n].about} cost={cost} unit="insight" run={() => learn(n)} />
              : <div key={n} class="either"><b>{s.sides![n].name}</b><small>{s.sides![n].about}</small></div>)}
          </div>
        </>
      )}
      {(look === 'open' || look === 'dark') && !inPlan && (look === 'open' ? w.insight < cost : way) && (
        <div class="picker">
          <button class="act" onClick={() => { sound.click(); cmd.aimFor(w, id); game.changed(); }}>
            <span>{look === 'open' ? 'Learn it when I can' : 'Plan the way there'}<small>{look === 'open' ? 'Puts it in the plan' : `${count(way!.length, 'star')}, ${num(toll)} insight`}</small></span>
          </button>
        </div>
      )}
      {way && way.length > 1 && <p class="dim">By way of {way.slice(0, -1).slice(0, 7).map((x) => STARS[x]!.name).join(', ')}{way.length > 8 && ` and ${way.length - 8} more`}.</p>}
      {look === 'dark' && !no && !inPlan && !way && <p class="dim">There is no way there from here.</p>}
      {inPlan && <><p class="call">In the plan.</p><div class="chips"><button class="chip" onClick={() => { sound.click(); cmd.forgo(w, id); game.changed(); }}>Take it out</button></div></>}
    </aside>
  );
}
