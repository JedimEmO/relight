import { useState } from 'preact/hooks';
import type { PanelId } from '../game';
import * as cmd from '../sim/commands';
import { RANKS, cities, rankAt } from '../sim/colonies';
import { offerFor } from '../sim/crew';
import { FACTIONS, MODULES, POWERS, SIZES, TUNING, WARES, WARE_IDS } from '../sim/data';
import { fillOf, buys, hostileTo, trustedBy, warsOf } from '../sim/economy';
import { nameOf } from '../sim/nav';
import { buyoutPrice, rivalShips, rivalStations, worth } from '../sim/rival';
import { concordMinutes, marketShare, overheadOf, wagesOf } from '../sim/step';
import { stationById } from '../sim/ships';
import { BRANCHES, REFINEMENTS, TECH_IDS, branchDone, has, refineCost, refinedTo, techDef, type TechId } from '../sim/tech';
import type { PowerId, VictoryId } from '../sim/types';
import { fleetCap, heldBy, warshipsOf } from '../sim/war';
import { Buy, clock, count, doing, hueOf, list, Meter, mood, num, ProjectList, Sure, the, visit, type Ctx } from './bits';
import { Chronicle } from './chronicle';
import { Colonies } from './colony';
import { Court, Treaties } from './court';
import { WingCard } from './wings';
import { Economy } from './economy';
import { WARE_COLOR, WareIcon } from './icons';
import { Slip } from './inspect';
import { OrderShips } from './yards';

export const TITLES: Record<PanelId, string> = {
  company: 'Company', economy: 'Economy', research: 'Research', powers: 'Powers', navy: 'Fleet', endings: 'Endings',
};

export function Panel(ctx: Ctx & { beckon?: string }) {
  const { game } = ctx;
  if (!game.panel) return null;
  const Body = { company: Company, economy: Economy, research: Research, powers: Powers, navy: Navy, endings: Endings }[game.panel];
  return (
    <section class={`side-panel panel ${game.panel}`} key={game.panel} aria-label={TITLES[game.panel]}>
      <header><h1>{TITLES[game.panel]}</h1><button class="close" aria-label="Close" onClick={() => game.open(null)}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button></header>
      <div class="scroll"><Body {...ctx} /></div>
    </section>
  );
}

/* ---------- company ---------- */

function Company(ctx: Ctx & { beckon?: string }) {
  const { game, sound, beckon } = ctx;
  const w = game.world;
  const ships = [...cmd.playerShips(w)].sort((a, b) => Number(!!a.pilot) - Number(!!b.pilot));
  const stations = cmd.playerStations(w);
  const [all, showAll] = useState(false);
  const shown = all || ships.length <= 8 ? ships : ships.slice(0, 6);
  const picked = (kind: 'ship' | 'station', id: number) => game.selection?.kind === kind && game.selection.id === id;
  return (
    <>
      <h2>Ships</h2>
      <ul class="rows">
        {shown.map((s, i) => (
          <li key={s.id}>
            <button class={`row go${picked('ship', s.id) ? ' on' : ''}${i === 0 && beckon === 'ship' ? ' beckon' : ''}`} onClick={() => { sound.click(); visit(ctx, { kind: 'ship', id: s.id }); }}>
              <b>{s.name}{!s.pilot && w.stats.trips > 0 && <i class="tag">no pilot</i>}</b>
              <span class={s.phase === 'idle' && !s.pilot ? 'call' : 'dim'}>{doing(w, s)}</span>
            </button>
          </li>
        ))}
      </ul>
      {shown.length < ships.length && <button class="link more" onClick={() => showAll(true)}>Show all {ships.length} ships</button>}
      {w.stats.trips > 0 && (
        <div class={beckon === 'buy' ? 'picker beckon-box' : 'picker'}>
          <OrderShips {...ctx} more={ships.length > 2} />
        </div>
      )}
      {stations.length > 0 && (
        <>
          <h2>Stations</h2>
          <ul class="rows">
            {stations.map((s) => (
              <li key={s.id}>
                <button class={picked('station', s.id) ? 'row go on' : 'row go'} onClick={() => { sound.click(); visit(ctx, { kind: 'station', id: s.id }); }}>
                  <b>{s.name}{s.manager && offerFor(s.manager) && <i class="tag">{s.manager.name.split(' ')[0]} can learn something</i>}</b>
                  <span class="dim">{s.size ? `${SIZES[s.size]!.name} in ` : ''}{nameOf(w, s.sector)}. {w.sectors[s.sector]!.owner === 'swarm' ? 'Overrun' : s.project ? (s.project.kind === 'station' ? 'Under construction' : 'Building') : s.modules.every((m) => m.running || !MODULES[m.id].cycle) ? 'Running' : 'Partly idle'}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {stations.length > 1 && <p class="dim">Running {stations.length} stations costs {num(overheadOf(w))} credits a minute. Each new one makes all of them a little dearer.</p>}
      {wagesOf(w) > 0 && <p class="dim">Managers’ wages come to {num(wagesOf(w))} a minute.</p>}
      {w.books.minutes > 1 && w.stats.trips > 0 && <button class="link more" onClick={() => { sound.click(); game.read({ kind: 'company' }); }}>See where the money comes from</button>}
      <Colonies {...ctx} />
      <Contracts {...ctx} />
      <Competition {...ctx} />
    </>
  );
}

/** The other company, measured against yours. */
function Competition({ game }: Ctx) {
  const w = game.world;
  if (w.rival.bought || w.stats.trips < 5) return null;
  const [mine, theirs] = [worth(w, 'player'), worth(w, 'rival')];
  const top = Math.max(mine, theirs);
  const price = buyoutPrice(w);
  return (
    <>
      <h2>The competition</h2>
      <p class="dim">Palehand & Daughters. {count(rivalShips(w).length, 'ship')}, {count(rivalStations(w).length, 'station')}. They fly the same routes and want the same contracts.</p>
      <div class="race">
        <span>You</span><Meter value={mine / top} label={`You are worth ${num(mine)}`} /><em>{num(mine)}</em>
        <span>Palehand</span><Meter value={theirs / top} label={`They are worth ${num(theirs)}`} hue={hueOf('rival')} /><em>{num(theirs)}</em>
      </div>
      {w.credits > price * 0.25 && <Buy game={game} label="Buy them out" detail="Every ship, crew and station of theirs becomes yours" cost={price} run={() => cmd.buyRival(w)} />}
    </>
  );
}

function Contracts(ctx: Ctx) {
  const w = ctx.game.world;
  if (!w.contracts.length) return null;
  return (
    <>
      <h2>Contracts</h2>
      <p class="dim">Whoever delivers gets the market price. Fill the order and there is a bonus on top. Your pilots favour these.</p>
      <ul class="rows">
        {w.contracts.map((c) => {
          const s = stationById(w, c.station);
          return s && (
            <li key={c.id}>
              <button class="row go" onClick={() => visit(ctx, { kind: 'station', id: s.id })}>
                <b><WareIcon ware={c.ware} /> {num(c.need - c.got)} more {WARES[c.ware].name.toLowerCase()}</b>
                <span class="dim">{s.name}, {nameOf(w, s.sector)}. +{num(c.reward)}, {clock(c.expires - w.tick)} left</span>
                {c.theirs > 0 && <span class="warn">Palehand have brought {num(c.theirs)} of {c.need}</span>}
                <Meter value={c.got / c.need} label={`${num(c.got)} of ${c.need}`} hue={WARE_COLOR[c.ware]} />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/* ---------- research ---------- */

function Research({ game, sound, beckon }: Ctx & { beckon?: string }) {
  const w = game.world;
  return (
    <>
      <p><b class="insight">{num(Math.floor(w.insight))} insight.</b> <span class="dim">You earn it by charting systems, filling contracts, running observatories, and saying yes to strange things.</span></p>
      {BRANCHES.map((b) => (
        <div key={b}>
          <h2>{b}</h2>
          <ol class="branch">
            {TECH_IDS.filter((id) => techDef(id).branch === b).map((id: TechId) => {
              const t = techDef(id);
              const known = has(w, id);
              const locked = !known && !!t.needs && !has(w, t.needs as TechId);
              return (
                <li key={id} class={known ? 'known' : locked ? 'locked' : beckon === 'research' && w.insight >= t.cost ? 'open beckon' : 'open'}>
                  {known || locked ? <div><b>{t.name}</b>{locked && <em>{t.cost}</em>}<small>{t.about}</small></div> : (
                    <Buy game={game} label={t.name} detail={t.about} cost={t.cost} unit="insight" run={() => { sound.learn(); return cmd.research(w, id); }} />
                  )}
                </li>
              );
            })}
            {branchDone(w, b) && (
              <li class="open">
                <Buy game={game} label={refinedTo(w, b) ? `${REFINEMENTS[b].name}, ${refinedTo(w, b)} so far` : REFINEMENTS[b].name} detail={`${REFINEMENTS[b].about} Can be repeated.`} cost={refineCost(w, b)} unit="insight" run={() => { sound.learn(); return cmd.refine(w, b); }} />
              </li>
            )}
          </ol>
        </div>
      ))}
    </>
  );
}

/* ---------- powers ---------- */

const rich = (n: number) => (n < 3000 ? 'nearly broke' : n < 20000 ? 'getting by' : n < 60000 ? 'comfortable' : 'rich');

function Powers(ctx: Ctx) {
  const { game } = ctx;
  const w = game.world;
  const met = (p: PowerId) => Object.values(w.sectors).some((s) => s.discovered && w.galaxy.sectors[s.id]!.region === 'power' && w.sectors[`${s.id.slice(0, 2)}-capital`]!.owner === p) || heldBy(w, p).some((id) => w.sectors[id]!.discovered);
  const known = POWERS.filter(met);
  if (!known.length) return <p>You have not met anyone yet. Chart the systems beyond Tollgate and Merrow Market.</p>;
  return (
    <>
      <Chronicle w={w} />
      {known.map((p) => {
        const power = w.powers[p];
        const wants = WARE_IDS.filter((id) => w.stations.some((s) => s.owner === p && buys(s, id) && fillOf(s, id) < 0.25));
        const foes = warsOf(w, p);
        return (
          <article key={p} class="power" style={{ '--hue': FACTIONS[p].color }}>
            <h2>{FACTIONS[p].name}</h2>
            <p class="dim">{FACTIONS[p].about}</p>
            <p>{foes.length ? <>At war with {list(foes.map(the))}. </> : 'At peace. '}{warshipsOf(w, p).length} of {fleetCap(w, p)} warships{power.fleet.supply < 0.7 && ', badly supplied'}. {heldBy(w, p).length} systems, {rich(power.treasury)}.</p>
            {wants.length > 0 && <p class="wants">Short of {wants.map((id) => <span key={id}><WareIcon ware={id} size={14} /> {WARES[id].name.toLowerCase()}</span>)}</p>}
            <Court {...ctx} power={p} />
            <Standing value={power.standing} />
            <p><b>{num(power.standing)}</b> <span class="dim">They {mood(w, p)}. {hostileTo(w, p) ? 'They will not trade, and their warships shoot.' : trustedBy(w, p) ? 'You may build in their space.' : `At ${TUNING.trustedAt} they lease you space.`}</span></p>
            {hostileTo(w, p) && (
              <>
                <Meter value={power.strain / 100} label={`Worn down ${num(power.strain)}%`} hue="#ff6a55" />
                <p class={power.strain >= 100 ? 'call' : 'dim'}>{power.strain >= 100 ? 'They will sign what you put in front of them.' : 'Blockades, prizes and lost ships wear them down. When they have had enough, the terms are yours.'}</p>
              </>
            )}
            <div class="chips">
              {power.feud || (hostileTo(w, p) && power.strain >= 100)
                ? power.strain >= 100
                  ? <>
                    <button class="chip on" onClick={() => { cmd.dictate(w, p, 'tribute', game.pending); game.changed(); }}>Take {num(cmd.tribute(w, p))} credits</button>
                    {cmd.cession(w, p) && <button class="chip on" onClick={() => { cmd.dictate(w, p, 'system', game.pending); game.changed(); }}>Take {nameOf(w, cmd.cession(w, p)!)}</button>}
                  </>
                  : <button class="chip" disabled={w.credits < cmd.SETTLEMENT} onClick={() => { cmd.settleFeud(w, p, []); game.changed(); }}>Buy peace, {num(cmd.SETTLEMENT)}</button>
                : <>
                  <button class="chip" disabled={w.credits < cmd.GIFT} title={w.credits < cmd.GIFT ? 'Not enough credits' : `Raises their standing by ${num(cmd.giftWorth(w, p))}`} onClick={() => { cmd.sendGift(w, p); game.changed(); }}>Send a gift, {num(cmd.GIFT)}</button>
                  {cmd.navyShips(w).length > 0 && <Sure label="Declare war" ask="They will shoot on sight. Declare it?" run={() => { cmd.declareFeud(w, p, []); game.changed(); }} />}
                </>}
            </div>
            <Treaties {...ctx} power={p} />
          </article>
        );
      })}
      {known.length > 1 && (
        <>
          <h2>Between them</h2>
          <p class="dim">Quarrels build until they are wars, and wars burn until both sides are tired. An envoy costs {num(cmd.ENVOY.credits)} credits and {cmd.ENVOY.insight} insight, and moves things along.</p>
          <ul class="relations">
            {w.relations.filter((r) => known.includes(r.a) && known.includes(r.b)).map((r) => (
              <li key={r.a + r.b}>
                <p><b style={{ color: hueOf(r.a) }}>{FACTIONS[r.a].short}</b> <span class="dim">and</span> <b style={{ color: hueOf(r.b) }}>{FACTIONS[r.b].short}</b><em class={r.war ? 'war' : ''}>{r.war ? 'at war' : r.heat > 75 ? 'close to war' : r.heat > 40 ? 'uneasy' : 'calm'}</em></p>
                <Meter value={r.heat / 100} label={r.war ? `Will to fight ${num(r.heat)}%` : `Tension ${num(r.heat)}%`} hue={r.war ? '#ff6a55' : '#e8c36a'} />
                <div class="chips">
                  <Envoy game={game} a={r.a} b={r.b} aim="cool" label={r.war ? 'Talk them down' : 'Calm it'} />
                  {!r.war && <Envoy game={game} a={r.a} b={r.b} aim="stir" label="Stir it up" />}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Envoy({ game, a, b, aim, label }: { game: Ctx['game']; a: PowerId; b: PowerId; aim: 'cool' | 'stir'; label: string }) {
  const w = game.world;
  const distrust = aim === 'cool' ? [a, b].filter((p) => !trustedBy(w, p)) : [];
  const no = distrust.length ? `${list(distrust.map((p) => `The ${FACTIONS[p].short}`))} must trust you first` : w.credits < cmd.ENVOY.credits || w.insight < cmd.ENVOY.insight ? `Needs ${num(cmd.ENVOY.credits)} credits and ${cmd.ENVOY.insight} insight` : '';
  return <button class="chip" disabled={!!no} title={no} onClick={() => { cmd.sendEnvoy(w, a, b, aim); game.changed(); }}>{label}</button>;
}

/** -100 to 100, with the lines that matter marked. */
function Standing({ value }: { value: number }) {
  const at = (n: number) => `${(n + 100) / 2}%`;
  return (
    <span class="standing" role="img" aria-label={`Standing ${Math.round(value)}`}>
      <i class="mark" style={{ left: at(TUNING.hostileAt) }} title="Hostile below here" />
      <i class="mark" style={{ left: at(TUNING.trustedAt) }} title="Trusted above here" />
      <i class="mark" style={{ left: at(TUNING.friendAt) }} title="Friends above here" />
      <i class="needle" style={{ left: at(value) }} />
    </span>
  );
}

/* ---------- fleet ---------- */

function Navy(ctx: Ctx) {
  const { game } = ctx;
  const w = game.world;
  const navy = cmd.navyShips(w);
  const docks = cmd.playerStations(w).filter((s) => s.modules.some((m) => m.id === 'drydock'));
  const pay = navy.reduce((n, s) => n + TUNING.navyPay[s.kind as 'frigate' | 'destroyer'], 0) * (has(w, 'logistics') ? 0.5 : 1);
  return (
    <>
      {navy.length === 0 && <p>You have no warships. {docks.length ? 'Order one below.' : 'Add a drydock to one of your stations to build them.'} A fleet defends your systems, claims empty ones, hunts pirates or lives like them, and burns out the Swarm.</p>}
      {navy.length > 0 && (
        <>
          <h2>Arms supply</h2>
          <Meter value={w.navy.supply} label={`${Math.round(w.navy.supply * 100)}%`} hue={WARE_COLOR.arms} />
          <p class="dim">{w.navy.supply > 0.7 ? 'Magazines are full.' : 'Running dry. They draw arms from your own stations: make some in a foundry, or a bastion’s store.'} Pay is {num(pay)} credits a minute.</p>
          {w.navy.wings.map((x) => <WingCard key={x.id} {...ctx} wing={x} />)}
          <p class="dim">To move a wing, select a system and send it there.</p>
        </>
      )}
      {docks.map((s) => <div key={s.id}><p class="dock">{s.name}</p><Slip {...ctx} station={s} /></div>)}
      {w.hive.awake && (
        <>
          <h2 style={{ color: FACTIONS.swarm.color }}>The Swarm</h2>
          <p>{w.stations.some((s) => s.owner === 'swarm') ? `${warshipsOf(w, 'swarm').length} hulls seen, ${heldBy(w, 'swarm').length} systems dark. It keeps coming while a nest is left. Stations it overruns go dark, but they survive.${w.hive.pact ? ' The four powers have a truce until it is beaten back.' : ''}` : 'Its nests are ash. The last of it is starving.'}</p>
        </>
      )}
    </>
  );
}

/* ---------- endings ---------- */

function Endings(ctx: Ctx) {
  const { game } = ctx;
  const w = game.world;
  const site = cmd.crownSite(w);
  const friends = POWERS.filter((p) => w.powers[p].standing >= TUNING.friendAt).length;
  const held = heldBy(w, 'player').length;
  const nests = w.stations.filter((s) => s.owner === 'swarm').length;
  const dark = heldBy(w, 'swarm').length;
  const won = (id: VictoryId) => w.victory.includes(id) && <i class="tag won">done</i>;
  const needs: [string, boolean][] = [['Learn the Crown, in Research', has(w, 'crown')], ['Hold Hollow Star', w.sectors.hollow!.owner === 'player']];
  return (
    <>
      <p>Six ways to leave a mark, and they pull in different directions. You can keep playing after any of them.</p>
      <article class="ending">
        <h2>The Crown{won('crown')}</h2>
        <p>Somebody was building something around Hollow Star, and stopped. Finish it, and there is light on the dark side of every gate.</p>
        {site?.project ? <><p class="dim">Ring {w.crown + 1} of {TUNING.crown.length}</p><Checks items={[[`Hollow Star is a ${RANKS[w.crown + 1]!.name.toLowerCase()}, to have the hands for it`, rankAt(w, 'hollow') > w.crown]]} /><ProjectList project={site.project} /></>
          : w.crown >= TUNING.crown.length ? <p class="call">Hollow Star is alight.</p> : (
            <>
              <Checks items={needs} />
              <Buy game={game} label="Raise the Crown" detail="Then deliver goods for three rings" cost={TUNING.crownCredits} no={needs.find(([, ok]) => !ok)?.[0] ?? null} run={() => cmd.raiseCrown(w)} />
            </>
          )}
      </article>
      <article class="ending">
        <h2>The Concord{won('concord')}</h2>
        <p>Four powers that count you a friend, and no war anywhere for {TUNING.concordMinutes} minutes.</p>
        <Checks items={[[`${friends} of 4 count you a friend (standing ${TUNING.friendAt})`, friends === 4], [w.peaceSince === null ? (w.hive.pact ? 'A truce against the Swarm does not count' : 'Somebody is at war') : `${Math.floor(concordMinutes(w))} of ${TUNING.concordMinutes} minutes of peace`, concordMinutes(w) >= TUNING.concordMinutes]]} />
      </article>
      <article class="ending">
        <h2>Dominion{won('dominion')}</h2>
        <p>{TUNING.dominion} systems under your flag, and {TUNING.dominionCities} of them cities. Settle the empty ones, take the rest.</p>
        <Meter value={held / TUNING.dominion} label={`${held} of ${TUNING.dominion}`} /><p class="dim">{held} of {TUNING.dominion} systems, {cities(w)} of {TUNING.dominionCities} cities</p>
      </article>
      <article class="ending">
        <h2>The Exchange{won('exchange')}</h2>
        <p>Make half of everything the galaxy makes, by value, with nobody left to compete with.</p>
        <Meter value={marketShare(w) / TUNING.exchange} label={`${Math.round(marketShare(w) * 100)}% of the galaxy’s output`} />
        <Checks items={[[`${Math.round(marketShare(w) * 100)}% of the galaxy’s output comes off your lines`, marketShare(w) >= TUNING.exchange], ['Palehand & Daughters work for you', w.rival.bought]]} />
      </article>
      <article class="ending">
        <h2>The Toll{won('toll')}</h2>
        <p>Become somebody everyone pays. Put wings on raid, buy in at the pirate haven, and wear two powers down until they sign.</p>
        <Checks items={[[`${Math.min(w.stats.prizes, TUNING.toll)} of ${TUNING.toll} cargoes taken`, w.stats.prizes >= TUNING.toll], ['The pirates count you as their own', w.pirates.terms === 'kin'], [`${Math.min(2, w.stats.dictated)} of 2 peaces signed on your terms`, w.stats.dictated >= 2]]} />
      </article>
      <article class="ending">
        <h2>Dawn{won('dawn')}</h2>
        <p>Burn every nest, and leave no system dark. The Swarm is in the outer dark, behind the gates nobody has lit.</p>
        <Checks items={[[nests ? `${count(nests, 'nest')} left` : 'No nests left', !nests], [dark ? `${count(dark, 'system')} dark` : 'No system dark', !dark]]} />
      </article>
    </>
  );
}

const Checks = ({ items }: { items: [string, boolean][] }) => (
  <ul class="checks">{items.map(([text, ok]) => <li key={text} class={ok ? 'ok' : ''}>{text}</li>)}</ul>
);
