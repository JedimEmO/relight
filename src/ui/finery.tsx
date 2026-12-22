import { useEffect, useState } from 'preact/hooks';
import { MERIT, merits } from '../foundation';
import { COLOURS, GATES, SKIES } from '../render/looks';
import { STOPS } from '../render/hall';
import { statueAt } from '../render/dressing';
import { FACTIONS, SIDES } from '../sim/data';
import { PIECES, SHARES, SLOTS, STAGES, buyPiece, endow, giveToStatue, heightOf, lampsFor, piecesOf, setShare, stageOf, type Piece, type Slot } from '../sim/finery';
import { ORIGINS } from '../sim/origins';
import { incomeRate } from '../sim/step';
import { Buy, Meter, Sure, clock, count, num, type Ctx } from './bits';
import { ENDINGS, type Finished } from './endings';
import { Lettering } from './lettering';

const TABS = { ships: 'Ships', space: 'Space', statue: 'The statue', foundation: 'Foundation' } as const;
type Tab = keyof typeof TABS;
const IN: Record<Slot, Tab> = { colours: 'ships', hull: 'ships', wake: 'ships', worlds: 'space', gates: 'space', sky: 'space', music: 'space' };

const css = (v: number[], k: number) => `rgb(${v.map((c) => Math.round(255 * Math.min(1, c * k))).join(' ')})`;
/** A patch of what the piece looks like. */
function swatch(p: Piece): string {
  const own = FACTIONS.player.color;
  switch (p.slot) {
    case 'colours': return COLOURS[p.id]!;
    case 'hull': return { bare: `linear-gradient(120deg, #cfd0dc, ${own})`, coat: own, night: `linear-gradient(120deg, #0a0912 70%, ${own})`, pearl: 'linear-gradient(120deg, #ffd6ea, #d6e6ff, #d8ffe9, #fff3cf)', gilt: 'linear-gradient(120deg, #8a5a14, #ffe08a, #b57a1e)', parade: '#fff' }[p.id]!;
    case 'wake': return { plain: `linear-gradient(90deg, ${own}, transparent)`, comet: `linear-gradient(90deg, #fff, ${own} 40%, transparent)`, beads: `repeating-linear-gradient(90deg, ${own} 0 4px, transparent 4px 9px)`, ember: 'linear-gradient(90deg, #ffd070, #ff2a08, transparent)', aurora: 'linear-gradient(90deg, #4dff9a, #38c6ff, #a56bff, transparent)', flags: 'linear-gradient(90deg, #ff7350 25%, #3fd9b8 0 50%, #ee6fd0 0 75%, #6d94ff 0)', blood: 'linear-gradient(90deg, #ff1030, transparent)' }[p.id]!;
    case 'gates': return `radial-gradient(circle, transparent 34%, ${GATES[p.id]!.swirl} 40%, ${GATES[p.id]!.lane} 62%, transparent 68%)`;
    case 'sky': return `linear-gradient(140deg, ${css(SKIES[p.id]!.mid, 5)}, ${css(SKIES[p.id]!.base, 5)} 55%, ${css(SKIES[p.id]!.pull ? SKIES[p.id]!.far : [0.2, 0.05, 0.1], 5)})`;
    case 'worlds': return { lights: 'linear-gradient(0deg, transparent, #4dff9a 40%, #a56bff 80%, transparent)', lanterns: 'radial-gradient(circle at 30% 65%, #ff9a40 14%, transparent 18%), radial-gradient(circle at 70% 35%, #ff9a40 16%, transparent 20%)', gardens: 'radial-gradient(circle, transparent 42%, #6fae4c 46% 60%, transparent 64%)', yachts: 'linear-gradient(115deg, transparent 48%, #f4f0ff 50%)', fireworks: 'repeating-conic-gradient(#ffdf94 0 9deg, transparent 9deg 30deg)' }[p.id]!;
    case 'music': return '';
  }
}

/** Credits for this game, lamps for all of them. */
export function Finery(ctx: Ctx) {
  const { game, sound } = ctx;
  const w = game.world;
  const [tab, setTab] = useState<Tab>('ships');
  const [open, setOpen] = useState<string | null>(null);
  const go = (t: Tab) => { sound.click(); game.wardrobe.trying = null; setOpen(null); setTab(t); game.changed(); };
  const show = (p: Piece) => { setTab(IN[p.slot]); setOpen(p.id); press(ctx, p); };
  const slots = (Object.keys(SLOTS) as Slot[]).filter((s) => IN[s] === tab);
  return (
    <>
      <div class="tabs" role="tablist">{(Object.keys(TABS) as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} class={tab === t ? 'chip on' : 'chip'} onClick={() => go(t)}>{TABS[t]}</button>)}</div>
      {tab === 'ships' && <p class="dim">None of this makes us faster, safer or richer. Click anything to try it on first.</p>}
      {slots.map((s) => <Shelf key={s} {...ctx} slot={s} open={open} pick={(p) => { setOpen(open === p.id && game.wardrobe.shows(w, p) && p.slot !== 'worlds' ? null : p.id); press(ctx, p); }} />)}
      {tab === 'statue' && <Statue {...ctx} />}
      {tab === 'foundation' && <Foundation {...ctx} show={show} />}
    </>
  );
}

/** What we have goes on. What we do not have goes on until the panel closes. */
function press({ game, sound }: Ctx, p: Piece): void {
  const { wardrobe, world } = game;
  sound.click();
  if (!wardrobe.has(world, p)) wardrobe.trying = wardrobe.trying === p.id ? null : p.id;
  else if (p.slot === 'worlds') wardrobe.trying = null;
  else wardrobe.wear(p);
  game.changed();
}

function Shelf({ slot, open, pick, ...ctx }: Ctx & { slot: Slot; open: string | null; pick: (p: Piece) => void }) {
  const { game, stage, sound } = ctx;
  const w = game.world;
  const { wardrobe } = game;
  const shown = PIECES.find((p) => p.id === open && p.slot === slot);
  const tunes = wardrobe.tunes(w).length;
  return (
    <section class="shelf">
      <h2>{SLOTS[slot].name}</h2>
      <ul>
        {piecesOf(slot).map((p) => {
          const has = wardrobe.has(w, p);
          const tried = PIECES.find((x) => x.id === wardrobe.trying);
          // Trying on a coat means taking the old one off. Around the worlds there is room for everything.
          const off = (tried?.slot === slot && slot !== 'worlds') || (slot === 'music' && wardrobe.shuffle);
          const on = tried === p || (wardrobe.shows(w, p) && !off);
          return (
            <li key={p.id}>
              <button class={`piece${on ? ' on' : ''}${has ? '' : ' unowned'}${open === p.id ? ' open' : ''}`} aria-pressed={on} title={p.about} onClick={() => pick(p)}>
                {slot === 'music' ? <svg class="note" viewBox="0 0 20 20" aria-hidden="true"><path d="M7 15V4L16 2.5V13M7 15A2.5 2 0 1 1 2.2 15A2.5 2 0 1 1 7 15M16 13A2.5 2 0 1 1 11.2 13A2.5 2 0 1 1 16 13" /></svg> : <i class={slot === 'wake' ? 'long' : ''} style={{ background: swatch(p) }} />}
                <span>{p.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {slot === 'music' && tunes > 1 && <label class="check"><input type="checkbox" checked={wardrobe.shuffle} onChange={(e) => { wardrobe.setShuffle(e.currentTarget.checked); game.changed(); }} /> Play all {tunes} of ours in turn</label>}
      {shown && <Tag {...ctx} p={shown} />}
      {slot === 'wake' && w.ships.some((s) => s.owner === 'player') && (
        <button class="link" onClick={() => {
          sound.click();
          // Whichever of ours is moving fastest shows it best.
          const views = [...stage.fleet.views.values()].filter((v) => v.owner === 'player' && v.shown && !v.jumping);
          const v = views.sort((a, b) => Math.hypot(b.bvx, b.bvz) - Math.hypot(a.bvx, a.bvz))[0];
          if (v) stage.follow(v.id);
        }}>Look at one of our ships</button>
      )}
      {slot === 'worlds' && <button class="link" onClick={() => { sound.click(); stage.showCapital(w); }}>Look at our capital</button>}
    </section>
  );
}

/** What a piece is, and the ways to get it. */
function Tag({ game, stage, sound, p }: Ctx & { p: Piece }) {
  const w = game.world;
  const { wardrobe } = game;
  const [kept, has] = [wardrobe.kept(p), wardrobe.has(w, p)];
  const poor = p.lamps !== undefined && wardrobe.lamps < p.lamps;
  return (
    <div class="tag-card">
      <p>{p.about}</p>
      {!has && <p class="dim">{p.ending ? `Comes with the ending “${ENDINGS[p.ending][0]}”. Trying it on is free.` : wardrobe.trying === p.id ? 'On trial until you close this.' : 'Click it again to try it on.'}</p>}
      {!has && p.cost && <Buy game={game} label="Buy for this game" cost={p.cost} run={() => { const no = buyPiece(w, p.id); if (!no) { sound.learn(); wardrobe.wear(p); game.save(); } return no; }} />}
      {!kept && p.lamps && (
        <button class="act lamp" disabled={poor} title={poor ? `The foundation has ${count(wardrobe.lamps, 'lamp')}` : ''} onClick={() => { if (wardrobe.keep(p)) { sound.learn(); if (!has) wardrobe.wear(p); } game.changed(); }}>
          <span>Keep for every game</span><em>{p.lamps} lamps</em>
        </button>
      )}
      {has && p.slot === 'worlds' && <label class="check"><input type="checkbox" checked={wardrobe.shows(w, p)} onChange={(e) => { wardrobe.wear(p, e.currentTarget.checked); game.changed(); }} /> Show it</label>}
      {p.id === 'fireworks' && has && <button class="chip" onClick={() => { sound.click(); stage.fireworks(w); }}>Set some off</button>}
      {has && !kept && !p.lamps && <p class="dim">Ours for this game.</p>}
    </div>
  );
}

function Statue({ game, stage, sound }: Ctx) {
  const w = game.world;
  const { statue } = w.finery;
  const stage_ = stageOf(statue.paid);
  const next = STAGES[stage_];
  const from = stage_ ? STAGES[stage_ - 1]![0] : 0;
  const name = statue.of || w.ships.find((s) => s.owner === 'player')?.name || 'our first ship';
  const rate = Math.max(0, incomeRate(w));
  const gifts = [10_000, 100_000, 1_000_000].filter((n) => n <= w.credits);
  const give = (n: number) => { sound.click(); giveToStatue(w, n, game.pending); game.changed(); };
  return (
    <>
      <p>{name}, in metal, at Lantern Rest. It takes any amount of money and gives nothing back.</p>
      {statue.paid > 0 && <p class="big-line"><b>{heightOf(statue.paid) ? `${num(heightOf(statue.paid))} metres` : 'A hole in the ground'}</b><span class="dim"> for {num(statue.paid)} credits</span></p>}
      {next ? <><Meter value={(statue.paid - from) / (next[0] - from)} label={`${num(next[0] - statue.paid)} credits to go`} /><p class="dim">Next: {next[1].replace(/^./, (c) => c.toLowerCase())}, in {num(next[0] - statue.paid)} credits.</p></> : <p class="dim">It is finished. It can still get taller.</p>}
      <h2>Out of every profit</h2>
      <div class="chips">{SHARES.map((s) => <button key={s} class={statue.share === s ? 'chip on' : 'chip'} aria-pressed={statue.share === s} onClick={() => { sound.click(); setShare(w, s); game.changed(); }}>{s ? `${s * 100}%` : 'Nothing'}</button>)}</div>
      <p class="dim">{statue.share ? `About ${num(rate * statue.share)} credits a minute, as things are going.` : 'Set aside a part of what we earn, for as long as we like.'}</p>
      <h2>Give now</h2>
      <div class="chips">
        {gifts.map((n) => <button key={n} class="chip" onClick={() => give(n)}>{num(n)}</button>)}
        {w.credits >= 2 && <Sure key="half" label="Half of all we have" ask={`Give ${num(w.credits / 2)}?`} run={() => give(Math.floor(w.credits / 2))} />}
      </div>
      {stage_ > 0 && <button class="act" onClick={() => { sound.click(); const { x, z } = statueAt(w); stage.rig.look(x, z - 6, 105); }}><span>Go and look at it</span></button>}
    </>
  );
}

const Lamps = ({ n }: { n: number }) => <span class="lamps"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5V4M6 4H14L16 8V13L14 17H6L4 13V8ZM10 8V13" /></svg><b>{num(n)}</b> {n === 1 ? 'lamp' : 'lamps'}</span>;

/** Turns what is left of a fortune into lamps. */
export function Endow({ game, sound }: Ctx) {
  const w = game.world;
  const { given } = w.finery;
  const worth = (n: number) => lampsFor(given + n) - lampsFor(given);
  const give = (n: number) => {
    const lamps = endow(w, n);
    game.wardrobe.endow(lamps);
    // The credits and the lamps must not be saved apart.
    game.save();
    sound.learn();
    game.changed();
  };
  const all = Math.floor(w.credits);
  const need = 10_000 * (lampsFor(given) + 1) ** 2 - given;
  if (!worth(all)) return <p class="dim">The next lamp takes {num(need)} credits.</p>;
  return (
    <div class="chips endow">
      {worth(all / 2) > 0 && <Sure key="half" label={`Give half, for ${count(worth(all / 2), 'lamp')}`} ask={`Give ${num(all / 2)} credits?`} run={() => give(all / 2)} />}
      <Sure key="all" label={`Give it all, for ${count(worth(all), 'lamp')}`} ask={`Give ${num(all)} credits?`} run={() => give(all)} />
    </div>
  );
}

function Foundation({ show, ...ctx }: Ctx & { show: (p: Piece) => void }) {
  const { game } = ctx;
  const w = game.world;
  const { wardrobe } = game;
  const wanted = PIECES.filter((p) => p.lamps && !wardrobe.kept(p)).sort((a, b) => a.lamps! - b.lamps!);
  return (
    <>
      <p>The foundation outlives any one company. What it buys is there in every game from the first minute.</p>
      <p class="big-line"><Lamps n={wardrobe.lamps} /></p>
      <p class="dim">The first time we reach an ending is worth {MERIT.ending} lamps, and the first time with each origin another {MERIT.origin}.</p>
      <h2>Give this fortune away</h2>
      {w.victory.length ? <><p class="dim">The more one game has given, the less the next credit counts.{w.finery.given > 0 && ` This one has given ${num(w.finery.given)}.`}</p><Endow {...ctx} /></> : <p class="dim">Once this game has reached an ending. {num(w.credits)} credits would come to {count(lampsFor(w.credits), 'lamp')}.</p>}
      <button class="act" onClick={() => enterHall(ctx)}><span>Visit the hall<small>{count(new Set(wardrobe.finished.map((f) => f.ending)).size, 'ending')} of {Object.keys(ENDINGS).length} on their plinths</small></span></button>
      <h2>{wanted.length ? 'What lamps can buy' : 'There is nothing left to buy'}</h2>
      <ul class="wanted">{wanted.map((p) => <li key={p.id}><button class="row go" onClick={() => show(p)}><b>{p.name}<em class={wardrobe.lamps >= p.lamps! ? 'call' : 'dim'}>{p.lamps}</em></b><span class="dim">{SLOTS[p.slot].name}</span></button></li>)}</ul>
    </>
  );
}

/* ---------- the hall ---------- */

export function enterHall({ game, stage, sound }: Ctx): void {
  sound.wake();
  sound.click();
  const { finished } = game.wardrobe;
  stage.visitHall(finished, Math.max(game.world.finery.statue.paid, ...finished.map((f) => f.statue ?? 0)));
  game.hall = Math.max(0, STOPS.findIndex((s) => s.kind === 'ending' && finished.some((f) => f.ending === s.id)));
  game.changed();
}
export function leaveHall({ game, stage }: Pick<Ctx, 'game' | 'stage'>): void {
  stage.visitHall(null);
  game.hall = null;
  game.changed();
}

export function HallView(ctx: Ctx) {
  const { game, sound } = ctx;
  const at = game.hall!;
  const stop = STOPS[at]!;
  const { finished } = game.wardrobe;
  const turn = (by: number) => { sound.click(); game.hall = (at + by + STOPS.length) % STOPS.length; game.changed(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') turn(-1);
      if (e.key === 'ArrowRight' || e.key === 'd') turn(1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const mine = finished.filter((f) => stop.kind !== 'statue' && (stop.kind === 'ending' ? f.ending : f.origin) === stop.id);
  const best = [...mine].sort((a, b) => a.seconds - b.seconds)[0];
  const last = [...mine].reverse().find((f) => f.map);
  const paid = Math.max(game.world.finery.statue.paid, ...finished.map((f) => f.statue ?? 0));
  const title = stop.kind === 'statue' ? 'The statue' : stop.kind === 'ending' ? ENDINGS[stop.id][0] : ORIGINS[stop.id].name;
  return (
    <section class="hall" aria-label="The hall">
      <header><Lettering text="The hall" size={17} weight={1.5} /><p class="dim">{merits(finished)} lamps earned here</p></header>
      <button class="turn left" aria-label="Turn left" onClick={() => turn(-1)}><svg viewBox="0 0 20 20"><path d="M13 3L6 10L13 17" /></svg></button>
      <button class="turn right" aria-label="Turn right" onClick={() => turn(1)}><svg viewBox="0 0 20 20"><path d="M7 3L14 10L7 17" /></svg></button>
      <div class="plaque" aria-live="polite">
        <h1>{title}</h1>
        {stop.kind === 'statue' ? (
          paid >= STAGES[0]![0] ? <p>The tallest we have raised was {num(heightOf(paid))} metres, and cost {num(paid)} credits.</p> : <p class="dim">Empty. No company of ours has raised one yet.</p>
        ) : !best ? (
          <p class="dim">{stop.kind === 'ending' ? 'Not reached yet.' : 'No company of theirs has reached an ending yet.'} {MERIT[stop.kind]} lamps are waiting for whoever does.</p>
        ) : (
          <>
            {stop.kind === 'ending' && <p>{ENDINGS[stop.id][1]}</p>}
            <p class="dim">{stop.kind === 'ending' ? `Reached ${times(mine.length)}, most quickly in ${clock(best.seconds)} by ${ORIGINS[best.origin]?.name.toLowerCase() ?? 'somebody'}.` : `${count(mine.length, 'ending')}: ${[...new Set(mine.map((f) => ENDINGS[f.ending][0]))].join(', ')}.`}</p>
            {last && <figure><Portrait f={last} /><figcaption class="dim">The galaxy as we left it</figcaption></figure>}
          </>
        )}
        {stop.kind === 'ending' && <p class="call">{PIECES.filter((p) => p.ending === stop.id).map((p) => p.name).join(' and ')} {best ? 'came with it' : 'comes with it'}.</p>}
      </div>
      <button class="act leave" onClick={() => leaveHall(ctx)}><span>Leave the hall</span></button>
    </section>
  );
}
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

function Portrait({ f }: { f: Finished }) {
  const { at, lanes } = f.map!;
  const [x0, x1] = [Math.min(...at.map((p) => p[0])), Math.max(...at.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...at.map((p) => p[1])), Math.max(...at.map((p) => p[1]))];
  const hue = (side: number) => (SIDES[side] ? FACTIONS[SIDES[side]!].color : '#5b5074');
  return (
    <svg class="portrait" viewBox={`${x0 - 90} ${y0 - 90} ${x1 - x0 + 180} ${y1 - y0 + 180}`} role="img" aria-label="Who held what at the end">
      {lanes.map(([a, b], i) => <line key={i} x1={at[a]![0]} y1={at[a]![1]} x2={at[b]![0]} y2={at[b]![1]} />)}
      {at.map(([x, y, side], i) => <g key={i} fill={hue(side)}><circle cx={x} cy={y} r="78" opacity="0.16" /><circle cx={x} cy={y} r="27" /></g>)}
    </svg>
  );
}
