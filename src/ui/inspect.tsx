import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import * as cmd from '../sim/commands';
import { ColonySection } from './colony';
import { berthsOf, bossOf, offerFor, workersOf, POLICIES } from '../sim/crew';
import { Crew, Expand, ModuleRow, buildTitle } from './crew';
import { HavenCard, SendWings, WingPicker } from './wings';
import { CIVIL, EXTRAS, FACTIONS, FITS, MODULES, SHIP_STATS, SIZES, TUNING, WARES, WARE_IDS, WARSHIP_COST, had, hullOf, isWarship } from '../sim/data';
import { askPrice, available, bidPrice, buys, findDeals, hostileTo, isPower, queueNeed, room, sells, type Deal } from '../sim/economy';
import { defOf, nameOf } from '../sim/nav';
import { scarcest } from '../sim/rival';
import { stationById } from '../sim/ships';
import { has, holdOf, slotsOf } from '../sim/tech';
import { hasYard } from '../sim/yards';
import type { CivilKind, ModuleId, PilotOrder, PowerId, RawId, SectorId, Ship, Station, WareId } from '../sim/types';
import { Buy, clock, doing, Goods, heldLine, hueOf, list, Meter, mood, moduleNames, num, ProjectList, visit, type Ctx } from './bits';
import { GATE } from './goal';
import { WARE_COLOR, WareIcon } from './icons';
import { Lettering } from './lettering';
import { Yard } from './yards';

/** Whatever is selected, on the right. */
export function Inspector(ctx: Ctx & { beckon?: string; about?: number }) {
  const { game } = ctx;
  const w = game.world;
  const sel = game.selection;
  let body: ComponentChildren = null;
  let key = '';
  if (sel?.kind === 'ship') {
    const ship = cmd.shipById(w, sel.id);
    if (ship) body = <ShipCard {...ctx} ship={ship} />;
    key = `ship${sel.id}`;
  } else if (sel?.kind === 'station') {
    const s = stationById(w, sel.id);
    // A hint is about one station, so the others keep quiet.
    if (s) body = <StationCard {...ctx} beckon={ctx.about === s.id ? ctx.beckon : undefined} station={s} />;
    key = `station${sel.id}`;
  } else if (sel?.kind === 'sector') {
    body = w.sectors[sel.id]!.discovered ? <SectorCard {...ctx} id={sel.id} /> : <UnchartedCard {...ctx} id={sel.id} />;
    key = `sector${sel.id}`;
  } else if (sel?.kind === 'gate') {
    body = <GateCard {...ctx} link={sel.link} at={sel.at} />;
    key = `gate${sel.link}`;
  }
  if (!body) return null;
  return (
    <aside class="inspector panel" key={key} aria-label="Selection">
      <button class="close" aria-label="Close" title="Close (Esc)" onClick={() => game.select(null)}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button>
      {body}
    </aside>
  );
}

/** Where something is, as a way to get there. */
const PlaceLink = ({ ctx, id }: { ctx: Ctx; id: SectorId }) => (
  <button class="link" onClick={() => visit(ctx, { kind: 'sector', id })}>{nameOf(ctx.game.world, id)}</button>
);

/* ---------- ships ---------- */

/** One line per pile of goods: its best buyer. The rest is noise, apart from contracts, which always get a line. */
function shortlist(all: Deal[], loaded: boolean): Deal[] {
  const best = all.filter((d, i) => loaded || all.findIndex((o) => o.ware === d.ware && o.from === d.from) === i);
  const signed = all.filter((d, i) => d.bonus > 0 && all.findIndex((o) => o.ware === d.ware && o.to === d.to) === i).slice(0, 4);
  const keep = new Set([...signed, ...best.filter((d) => !signed.includes(d)).slice(0, 7 - signed.length)]);
  return all.filter((d) => keep.has(d));
}

function ShipCard(ctx: Ctx & { ship: Ship; beckon?: string }) {
  const { game, sound, ship, beckon } = ctx;
  const w = game.world;
  const stats = SHIP_STATS[ship.kind];
  if (ship.owner !== 'player') {
    return (
      <>
        <h1>{FACTIONS[ship.owner].short} {stats.name.toLowerCase()}</h1>
        <p class="dim">In <PlaceLink ctx={ctx} id={ship.sector} /></p>
        {ship.cargo && <p><WareIcon ware={ship.cargo.ware} /> {ship.cargo.qty} {WARES[ship.cargo.ware].name.toLowerCase()} aboard, bound for {stationById(w, ship.job?.to ?? -1)?.name ?? 'nowhere yet'}</p>}
        {isWarship(ship.kind) && <Meter value={ship.hp / hullOf(ship)} label={`Hull ${num(ship.hp)} of ${hullOf(ship)}`} hue={hueOf(ship.owner)} />}
        <p class="dim">{ship.owner === 'swarm' || ship.owner === 'pirate' ? FACTIONS[ship.owner].about : isWarship(ship.kind) ? 'It eats arms and fuel every minute it is out here, and somebody has to bring them.' : 'It hauls real goods. If it is lost, they are too.'}</p>
      </>
    );
  }
  if (isWarship(ship.kind)) {
    return (
      <>
        <h1>{ship.name}</h1>
        <p class="dim">{stats.name}. {doing(w, ship)}</p>
        <Meter value={ship.hp / hullOf(ship)} label={`Hull ${num(ship.hp)} of ${hullOf(ship)}`} />
        <WingPicker {...ctx} ship={ship} />
        <button class="act" onClick={() => game.open('navy')}><span>Open Fleet</span></button>
      </>
    );
  }
  const free = ship.phase === 'idle' && !ship.pilot;
  const deals = free ? shortlist(findDeals(w, ship, 400), !!ship.cargo) : [];
  const { only } = CIVIL[ship.kind as CivilKind];
  const { pilot } = ship;
  const boss = bossOf(w, ship);
  return (
    <>
      <h1>{ship.name}</h1>
      <p class="dim">{stats.name}{ship.fit && ` with ${ship.fit === 'tuned' ? 'a ' : ''}${FITS[ship.fit].name.toLowerCase()}`}, holds {holdOf(w, ship)}.{only && ` Carries only ${list(only.map((k) => WARES[k].name.toLowerCase()))}.`}{ship.trips > 0 && ` ${ship.trips} ${ship.trips === 1 ? 'delivery' : 'deliveries'}, ${num(ship.earned)} earned.`}</p>
      {!free && <p>{doing(w, ship)}</p>}
      {free && (
        <>
          <h2>{ship.cargo ? `Sell ${ship.cargo.qty} ${WARES[ship.cargo.ware].name.toLowerCase()}` : 'Pick a deal'}</h2>
          {deals.length === 0 && <p class="dim">No buyer has room right now. Wait a moment, or chart another system.</p>}
          <ul class="deals" onMouseLeave={() => (game.preview = null)}>
            {deals.map((d, i) => {
              const show = () => (game.preview = { ship: ship.id, from: d.from.id, to: d.to.id });
              return (
                <li key={`${d.ware}${d.from.id}-${d.to.id}`}>
                  <button class={i === 0 && beckon === 'deal' ? 'deal beckon' : 'deal'} onMouseEnter={show} onFocus={show}
                    onClick={() => { sound.click(); cmd.trade(w, ship.id, d.ware, d.from.id, d.to.id); game.preview = null; game.changed(); }}>
                    <WareIcon ware={d.ware} size={22} />
                    <span>
                      <b>{d.qty} {WARES[d.ware].name.toLowerCase()}{d.bonus > 0 && <i class="tag" title="This load’s share of the bonus, paid when the order is full">contract +{num(d.bonus)}</i>}</b>
                      <small>{ship.cargo ? '' : <>{d.from.name} to </>}{d.to.name}{d.to.sector !== ship.sector && `, ${nameOf(w, d.to.sector)}`}</small>
                    </span>
                    <em>{d.to.owner === 'player' ? 'supply' : `${d.profit >= 0 ? '+' : ''}${num(d.profit)}`}<small>{clock(d.seconds)}</small></em>
                  </button>
                </li>
              );
            })}
          </ul>
          {cmd.scoutable(w).length > 0 && !ship.cargo && <p class="dim">Or select any system marked Uncharted to send {ship.name} there.</p>}
        </>
      )}
      {pilot ? (
        <>
          <h2>{pilot.name}, pilot</h2>
          <p class="dim">
            {boss ? `Goes where ${boss.manager?.name ?? boss.name} says.` : `Flies up to ${1 + pilot.level + (has(w, 'ledgers') ? 1 : 0)} jumps for a deal.`}
            {TUNING.pilotLevels[pilot.level] !== undefined && ` ${TUNING.pilotLevels[pilot.level]! - pilot.xp} more deliveries to learn a longer route.`}
          </p>
          <Orders ctx={ctx} ship={ship} order={pilot.order} />
        </>
      ) : w.stats.trips > 0 && (
        <>
          <h2>Pilot</h2>
          <div class={beckon === 'pilot' ? 'beckon' : ''}>
            <Buy game={game} label="Hire a pilot" detail="Finds and flies deals without you" cost={cmd.pilotCost(w)} run={() => cmd.hirePilot(w, ship.id)} />
          </div>
        </>
      )}
    </>
  );
}

function Orders({ ctx: { game, sound }, ship, order }: { ctx: Ctx; ship: Ship; order: PilotOrder }) {
  const w = game.world;
  const met = (Object.keys(w.powers) as PowerId[]).filter((p) => Object.values(w.sectors).some((s) => s.discovered && s.owner === p));
  // A post is an order like any other, only that somebody else thinks it through.
  const posts = cmd.playerStations(w).filter((s) => s.manager && (ship.post === s.id || workersOf(w, s).length < berthsOf(s)));
  const choices: [PilotOrder, string, string, boolean][] = [
    ['free', 'Any profit', 'Takes the best deal in range.', false],
    ['contracts', 'Contracts first', 'Fills any contract in range that can still be met. Otherwise takes the best deal.', false],
    ['supply', 'My stations', 'Hauls to and from your own stations and building sites.', false],
    ...met.map((p) => [`sell:${p}`, `Supply the ${FACTIONS[p].short}`, 'Sells only to them. Keeps them fed, armed and grateful.', hostileTo(w, p)] as [PilotOrder, string, string, boolean]),
  ];
  return (
    <div class="orders" role="radiogroup" aria-label="Orders">
      {posts.map((s) => (
        <button key={s.id} role="radio" aria-checked={ship.post === s.id} class={ship.post === s.id ? 'order on' : 'order'} onClick={() => { sound.click(); cmd.postShip(w, ship.id, s.id); game.changed(); }}>
          <b>Work for {s.name}</b><small>{s.manager!.name} finds the jobs. {POLICIES[s.policy ?? 'even'].name}.</small>
        </button>
      ))}
      {choices.map(([id, label, about, shut]) => (
        <button key={id} role="radio" aria-checked={ship.post === undefined && order === id} disabled={shut} class={ship.post === undefined && order === id ? 'order on' : 'order'}
          onClick={() => { sound.click(); cmd.postShip(w, ship.id, null); cmd.setOrder(w, ship.id, id); game.changed(); }}>
          <b>{label}</b><small>{shut ? 'They will not trade with you.' : about}</small>
        </button>
      ))}
    </div>
  );
}

/* ---------- stations ---------- */

function moduleState(s: Station, m: Station['modules'][number]): string {
  if (m.id === 'depot') return 'Storage tripled';
  if (m.building) return `Building a ${SHIP_STATS[m.building.kind].name.toLowerCase()}`;
  if (m.running || m.progress > 0) {
    const with_ = EXTRAS.filter((k) => had(m, k)).map((k) => (k === 'machinery' ? 'spares' : WARES[k].name.toLowerCase()));
    return with_.length ? `Working, with ${list(with_)}` : 'Working';
  }
  if (m.id === 'drydock' || m.id === 'civilyard') return s.queue.some((o) => isWarship(o.kind) === (m.id === 'drydock')) ? 'Waiting for goods' : 'Nothing ordered';
  const { input } = MODULES[m.id];
  const short = WARE_IDS.filter((id) => s.stock[id] < (input[id] ?? 0));
  if (short.length) return `Out of ${WARES[short[0]!].name.toLowerCase()}`;
  return m.id === 'shipyard' ? 'Fleet at full strength' : 'Storage full';
}

type Side = 'work' | 'crew' | 'ships' | 'build';

function StationCard(ctx: Ctx & { station: Station; beckon?: string }) {
  const { game, sound, station: s, beckon } = ctx;
  const w = game.world;
  const [side, turn] = useState<Side>('work');
  const [unfolded, unfold] = useState<number | null>(null);
  const mine = s.owner === 'player';
  const dark = w.sectors[s.sector]!.owner === 'swarm';
  const contract = w.contracts.find((c) => c.station === s.id);
  if (s.owner === 'pirate') return <HavenCard {...ctx} />;
  if (s.owner === 'swarm') {
    return (
      <>
        <h1>Nest</h1>
        <p class="dim">In <PlaceLink ctx={ctx} id={s.sector} /></p>
        <p>It builds hulls out of whatever drifts past, and it does not stop. Only a fleet can clear it, by holding this system.</p>
        <p class="dim">None of the four powers will come in here. It would have to be yours.</p>
      </>
    );
  }
  const docks = s.modules.some((m) => m.id === 'drydock');
  const running = mine && s.modules.length > 0;
  const pending = !!s.manager && !!offerFor(s.manager);
  // Only stations of the player's have more to them than what is on the shelves.
  const sides = ([['work', 'Work', false], ['crew', s.manager ? 'Crew' : 'Manager', pending || (!s.manager && w.hands.length > 0)], ['ships', 'Ships', false], ['build', 'Build', false]] as [Side, string, boolean][])
    .filter(([id]) => id !== 'ships' || docks || hasYard(s));
  const at = running ? side : 'work';
  const modules = (
    <>
      <h2>Modules{mine && <span class="dim"> {s.modules.length} of {slotsOf(w, s)}</span>}</h2>
      <ul class="modules">
        {s.modules.map((m, i) => <ModuleRow key={i} {...ctx} at={i} state={dark ? 'Dark' : moduleState(s, m)} open={unfolded === i} toggle={() => unfold(unfolded === i ? null : i)} />)}
      </ul>
    </>
  );
  return (
    <>
      <h1>{s.name}</h1>
      <p style={{ color: hueOf(s.owner) }}>{mine ? (s.size ? `Your ${SIZES[s.size]!.name.toLowerCase()}` : 'Yours') : FACTIONS[s.owner].name}<span class="dim">, in <PlaceLink ctx={ctx} id={s.sector} /></span></p>
      {dark && <p class="warn">The Swarm has overrun this system. The station is dark until someone clears it.</p>}
      {contract && (
        <div class="offer">
          <b>Contract: {contract.need} {WARES[contract.ware].name.toLowerCase()}</b>
          <small>Bonus of {num(contract.reward)} credits and {contract.insight} insight. {clock(contract.expires - w.tick)} left.</small>
          <Meter value={contract.got / contract.need} label={`${num(contract.got)} of ${contract.need} delivered`} hue={WARE_COLOR[contract.ware]} />
        </div>
      )}
      {s.project && s.project.kind !== 'gate' && (
        <>
          <h2>{buildTitle(s)}</h2>
          <ProjectList project={s.project} />
          <p class="dim">Free traders bring goods for pay. {s.manager ? 'Workers here bring them too' : 'Pilots ordered to “My stations” bring them sooner'}.</p>
        </>
      )}
      {running && (
        <div class="tabs small sides" role="tablist">
          {sides.map(([id, label, dot]) => (
            <button key={id} role="tab" aria-selected={at === id} class={`${at === id ? 'tab on' : 'tab'}${beckon && at !== id && (beckon === 'manager' || beckon === 'workers') && id === 'crew' ? ' beckon' : ''}`} onClick={() => { sound.click(); turn(id); }}>{label}{dot && <i class="dot" />}</button>
          ))}
        </div>
      )}
      {s.modules.length > 0 && at === 'work' && (
        <>
          <h2>Goods</h2>
          <ul class="stock">
            {WARE_IDS.filter((id) => s.cap[id] > 0).map((id: WareId) => (
              <li key={id}>
                <WareIcon ware={id} /><span><button class="link plain" title={`Prices and use of ${WARES[id].name.toLowerCase()}`} onClick={() => game.read({ kind: 'ware', id })}>{WARES[id].name}</button></span>
                <em class={sells(s, id) ? '' : room(s, id) > s.cap[id] * 0.6 ? 'keen' : ''}>
                  {sells(s, id) ? (available(s, id) >= 1 ? `sells at ${num(askPrice(s, id, 1))}` : 'sold out') : buys(s, id) || queueNeed(s, id) ? `pays ${num(bidPrice(s, id, 1))}` : 'own use'}
                </em>
                <Meter value={s.stock[id] / s.cap[id]} label={`${num(s.stock[id])} of ${num(s.cap[id])} in store`} hue={WARE_COLOR[id]} />
              </li>
            ))}
          </ul>
          {modules}
        </>
      )}
      {at === 'crew' && <Crew {...ctx} />}
      {at === 'ships' && docks && <Slip {...ctx} />}
      {(mine ? at === 'ships' : true) && hasYard(s) && !dark && <Yard {...ctx} />}
      {at === 'build' && (
        <>
          <Expand {...ctx} />
          <h2>Add a module <span class="dim">{s.modules.length} of {slotsOf(w, s)}</span></h2>
          {s.project ? <p class="dim">Finish the current build first.</p>
            : s.modules.length >= slotsOf(w, s) ? <p class="dim">No room left. You can still improve what is here, under Work.</p>
              : <ModulePicker {...ctx} sector={s.sector} base={0} works={s} run={(id) => cmd.addModule(w, s.id, id)} />}
        </>
      )}
    </>
  );
}

export function Slip({ game, station: s }: Ctx & { station: Station }) {
  const w = game.world;
  const queue = s.queue.filter((o) => isWarship(o.kind));
  return (
    <>
      <h2>Order a warship</h2>
      {queue.length > 0 && <p class="dim">Next on the slip: {queue.map((o) => SHIP_STATS[o.kind].name.toLowerCase()).join(', ')}. Pilots ordered to “My stations” bring the goods.</p>}
      <div class="picker">
        {(['frigate', 'destroyer'] as const).map((k) => (
          <Buy key={k} game={game} label={SHIP_STATS[k].name} cost={WARSHIP_COST[k].credits} detail={<Goods goods={WARSHIP_COST[k].goods} />}
            no={k === 'destroyer' && !has(w, 'destroyers') ? 'Research destroyers first.' : queue.length >= 3 ? 'The slip is full.' : null} run={() => cmd.orderWarship(w, s.id, k)} />
        ))}
      </div>
    </>
  );
}

const GROUPS: [string, ModuleId[]][] = [
  ['Dig', ['mine', 'harvester', 'quarry', 'skimmer', 'lode']],
  ['Refine', ['smelter', 'refinery', 'farm', 'polymer', 'fab', 'lens']],
  ['Assemble', ['platers', 'machine', 'engine', 'emitter', 'foundry']],
  ['People', ['habitat', 'atelier', 'clinic', 'observatory']],
  ['Ships', ['civilyard', 'drydock', 'bastion', 'depot']],
];

function ModulePicker({ game, sound, sector, base, works, run }: Ctx & { sector: SectorId; base: number; works?: Station; run: (id: ModuleId) => cmd.Refusal }) {
  const w = game.world;
  const groups = GROUPS.map(([title, ids]) => [title, ids.filter((id) => !cmd.moduleFits(w, sector, id) && !(base && id === 'depot'))] as const).filter(([, ids]) => ids.length);
  const [tab, open] = useState(groups[0]![0]);
  const shown = groups.find(([title]) => title === tab) ?? groups[0]!;
  // What a careful trader would build next, so the choice starts from what is missing out there.
  const wanted = new Set(scarcest(w).slice(0, 4).map(([, id]) => id));
  return (
    <>
      <div class="tabs small" role="tablist">
        {groups.map(([title, ids]) => (
          <button key={title} role="tab" aria-selected={title === shown[0]} class={title === shown[0] ? 'tab on' : 'tab'} onClick={() => { sound.click(); open(title); }}>
            {title}{ids.some((id) => wanted.has(id)) && <i class="dot" title="Something here is in short supply" />}
          </button>
        ))}
      </div>
      <div class="picker" key={shown[0]}>
        {shown[1].map((id) => (
          <Buy key={id} game={game} label={MODULES[id].name} detail={<>{wanted.has(id) && <b class="wanted">In short supply. </b>}{MODULES[id].about} <Goods goods={cmd.siteGoods(id, base ? TUNING.stationAlloy : 0)} /> to build.</>}
            cost={works ? cmd.workCost(w, works, cmd.moduleCost(w, id)) : cmd.placeCost(w, sector, base + cmd.moduleCost(w, id))} run={() => run(id)} />
        ))}
      </div>
    </>
  );
}

/* ---------- systems ---------- */

function UnchartedCard(ctx: Ctx & { id: SectorId }) {
  const { game, sound, stage, id } = ctx;
  const w = game.world;
  const ships = cmd.playerShips(w).filter((s) => !s.pilot);
  const near = cmd.scoutable(w).includes(id);
  const ready = !near ? [] : ships.filter((s) => (s.phase === 'idle' || s.phase === 'toSource') && !s.cargo);
  const going = ships.find((s) => s.phase === 'scouting');
  return (
    <>
      <h1>Uncharted system</h1>
      <p>Nobody in your company has been here. Charting it earns insight, and opens it to your pilots.</p>
      {going && <p class="dim">{going.name} is out charting.</p>}
      <div class="picker spaced">
        {ready.map((s) => (
          <button key={s.id} class="act" onClick={() => { sound.click(); cmd.scout(w, s.id, id); const { at } = defOf(w, id); stage.rig.look(at.x, at.y, 460); game.changed(); }}>
            <span>Send {s.name}<small>From {nameOf(w, s.sector)}</small></span>
          </button>
        ))}
      </div>
      {near && <SendWings {...ctx} id={id} note="They chart it, and meet whatever is there first." />}
      {!near && <p class="dim">No charted road leads there yet.</p>}
      {near && !ready.length && <p class="dim">{ships.length ? 'Your ships without pilots are busy. Wait for one to finish its delivery.' : 'Only a ship without a pilot takes orders like this. Buy one, and leave the seat empty.'}</p>}
    </>
  );
}

const RICH = (n: number) => (n >= 2 ? 'very rich' : n >= 1.2 ? 'rich' : n >= 0.9 ? 'fair' : 'thin');

function SectorCard(ctx: Ctx & { id: SectorId; beckon?: string }) {
  const { game, stage, id, beckon } = ctx;
  const w = game.world;
  const s = w.sectors[id]!;
  const def = defOf(w, id);
  const no = cmd.mayBuildIn(w, id);
  const navy = cmd.navyShips(w);
  const fields = Object.entries(def.fields) as [RawId, number][];
  const stations = w.stations.filter((x) => x.sector === id && x.slot >= 0);
  const gates = w.galaxy.links.filter((l) => l.dormant && !w.lit.includes(l.id) && (l.a === id || l.b === id));
  return (
    <>
      <div class="place" style={{ color: hueOf(s.owner) }}><Lettering text={def.name} size={20} /></div>
      <p style={{ color: hueOf(s.owner) }}>{heldLine(w, id)}{isPower(s.owner) && <span class="dim">. They {mood(w, s.owner)}.</span>}</p>
      <p>{def.about}</p>
      {s.claim > 0.01 && s.claimant && (
        <>
          <p class="warn">{s.claimant === 'player' ? 'Your fleet is' : `${FACTIONS[s.claimant].name} ${s.claimant === 'swarm' ? 'is' : 'are'}`} taking this system.</p>
          <Meter value={s.claim} label={`${Math.round(s.claim * 100)}% taken`} hue={hueOf(s.claimant)} />
        </>
      )}
      {fields.length > 0 && (
        <p class="fields">{fields.map(([r, n]) => <span key={r}><WareIcon ware={r} /> {WARES[r].name} <span class="dim">{RICH(n)}</span></span>)}</p>
      )}
      <ColonySection {...ctx} id={id} />
      {stations.some((x) => x.modules.length > 0) && <button class="link more" onClick={() => game.read({ kind: 'system', id })}>Open its books</button>}
      <h2>Stations</h2>
      {!stations.length && <p class="dim">None yet.</p>}
      <ul class="rows">
        {stations.map((x) => (
          <li key={x.id}><button class="row go" onClick={() => visit(ctx, { kind: 'station', id: x.id })}>
            <b style={{ color: hueOf(x.owner) }}>{x.name}</b>
            <span class="dim">{x.owner === 'swarm' ? 'Growing' : x.owner === 'pirate' ? 'Pirate haven' : moduleNames(w, x.id) || 'Under construction'}</span>
          </button></li>
        ))}
        {gates.map((l) => (
          <li key={l.id}><button class="row go" onClick={() => visit(ctx, { kind: 'gate', link: l.id, at: id })}><b style={{ color: '#ffc36b' }}>Dead gate</b><span class="dim">{cmd.gateSite(w, l.id) ? 'Being woken' : 'Nobody knows where it goes'}</span></button></li>
        ))}
      </ul>
      {navy.length > 0 && <SendWings {...ctx} id={id} note={s.owner === null ? 'Holding it for a while makes it yours' : s.owner === 'player' ? 'To defend it' : hostileTo(w, s.owner) ? 'This means a fight' : 'A visit. Nobody will shoot.'} />}
      {(w.stats.trips >= 5 || stations.some((x) => x.owner === 'player')) && (
        <section class={beckon === 'build' ? 'beckon-box' : ''}>
          <h2>Build a station</h2>
          {no ? <p class="dim">{no}</p> : (
            <>
              <p class="dim">{s.owner === 'player' ? 'This is your space, so everything runs 15% faster.' : s.owner === null ? 'Nobody holds this system. The first station here makes it yours.' : 'You would be leasing the space.'} Choose what it starts with.</p>
              <ModulePicker {...ctx} sector={id} base={cmd.stationCost(w)} run={(m) => {
                const r = cmd.buildStation(w, id, m);
                if (!r) {
                  const built = w.stations[w.stations.length - 1]!;
                  game.select({ kind: 'station', id: built.id });
                  stage.rig.look(built.x, built.y, 220);
                }
                return r;
              }} />
            </>
          )}
        </section>
      )}
    </>
  );
}

/* ---------- gates ---------- */

function GateCard({ game, link, at }: Ctx & { link: string; at: SectorId }) {
  const w = game.world;
  const project = cmd.gateSite(w, link)?.project;
  const terms = cmd.gateTerms(w, link);
  if (w.lit.includes(link)) return <><h1>The gate at {nameOf(w, at)}</h1><p>Burning, for the first time in longer than anyone wrote down.</p></>;
  return (
    <>
      <h1>The dead gate</h1>
      <p>{link === GATE ? 'Older than the port that grew up beside it. One lamp still flickers. Nobody has ever paid to find out why.' : 'It points away from everything. The lamps on this one were not worn out. They were removed.'}</p>
      {project ? (
        <>
          <h2>Waking it</h2>
          <ProjectList project={project} />
          <p class="dim">Only your own ships will go near it. Order pilots to “My stations”.</p>
        </>
      ) : (
        <>
          <h2>To wake it</h2>
          <ul class="stock">
            {WARE_IDS.filter((id) => terms.goods[id]).map((id) => <li key={id}><WareIcon ware={id} /><span>{WARES[id].name}</span><em>{terms.goods[id]}</em></li>)}
          </ul>
          {link !== GATE && !w.hive.awake && <p class="warn">Whatever took the lamps may still be on the other side.</p>}
          <Buy game={game} label="Hire engineers" detail="Then deliver the goods" cost={terms.credits} run={() => cmd.wakeGate(w, link)} />
        </>
      )}
    </>
  );
}
