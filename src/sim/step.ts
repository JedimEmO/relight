import { keepBooks, spend, tallyOf } from './books';
import { boon, cities, hasWork, rankAt, stepColonies } from './colonies';
import { WAGE, knows, learn, stepCrew, teach } from './crew';
import { CIVIL, EXTRAS, MODULES, POWERS, SIDE, SIDES, SIZES, TUNING, WARES, WARE_IDS, WARSHIP_COST, had } from './data';
import { emptyFlows, isPower, isSite, overrun, refresh, shiftStanding } from './economy';
import { report } from './events';
import { stepFinery } from './finery';
import { stepPirates } from './pirates';
import { stepRival } from './rival';
import { nameOf } from './nav';
import { stepPolitics } from './politics';
import { stepRulers } from './rulers';
import { discover, stepTrader, train } from './ships';
import { stepStories } from './stories';
import { payOf, shipsOf, train as drill } from './fleets';
import { has, lore, spared } from './stars';
import { stepPlan } from './study';
import { workRate } from './tech';
import type { ModuleId, PowerId, Signal, Station, StationModule, Stock, VictoryId, WareId, WarshipKind, World } from './types';
import { fleetCap, heldBy, stepWar, wakeSwarm, warshipsOf } from './war';
import { HAULERS, makeShip } from './world';
import { stepHouse } from './house';
import { goodsFor, launch, nextFor, secondsFor, stepStanding, stepYards } from './yards';

/** Recipes as lists, because this loop runs for every module every second. */
const list = (s: Partial<Stock>) => Object.entries(s) as [WareId, number][];
const RECIPE = Object.fromEntries(Object.entries(MODULES).map(([id, d]) => [id, { input: list(d.input), output: list(d.output), extra: list(d.extra ?? {}) }])) as Record<ModuleId, { input: [WareId, number][]; output: [WareId, number][]; extra: [WareId, number][] }>;
/** What fresh spare parts do for a module, and what they do with somebody who knows how to fit them. */
const OILED = 0.1;
const WELL_OILED = 0.2;
/** What luxuries and medicine each add to a habitat's tax. */
const COMFORT = { luxuries: 0.6, medicine: 0.2 };

/** Two observatories look at much the same sky. Every one after the first, and every laboratory, adds a little less. */
export const crowded = (w: World): number => 1 / (1 + 0.35 * Math.max(0, w.stations.reduce((n, s) => n + (s.owner === 'player' ? s.modules.filter((m) => m.id === 'observatory' || m.id === 'laboratory').length : 0), 0) - 1));

/** What each power likes to build next to frigates, and what that takes on top of a frigate's goods. */
const TASTE: Record<PowerId, { kind: WarshipKind; extra: Partial<Stock> }> = {
  compact: { kind: 'destroyer', extra: {} }, wrights: { kind: 'cutter', extra: { fuel: 4 } }, orchid: { kind: 'lancer', extra: { arms: 6 } }, choir: { kind: 'tender', extra: { fuel: 8 } },
};

function shipwright(w: World, s: Station, m: StationModule, signals: Signal[]): void {
  if (m.id === 'shipyard' && isPower(s.owner)) {
    const power = w.powers[s.owner];
    power.treasury -= WARSHIP_COST.frigate.credits;
    // A rich power with full shelves lays down something bigger.
    const extra = { hulls: 11, arms: 8, fuel: 8, engines: 3 };
    const big = power.treasury > 14000 && list(extra).every(([k, n]) => s.stock[k] >= n + 4)
      && warshipsOf(w, s.owner).filter((k) => k.kind === 'destroyer').length < 2;
    if (big) {
      power.treasury -= WARSHIP_COST.destroyer.credits - WARSHIP_COST.frigate.credits;
      for (const [k, n] of list(extra)) {
        s.stock[k] -= n;
        spend(w, s.sector, 'war', k, n);
      }
    }
    const { kind, extra: more } = TASTE[s.owner];
    const fleet = warshipsOf(w, s.owner);
    const fancy = !big && kind !== 'destroyer' && fleet.filter((k) => k.kind === kind).length < fleet.length / 3 && list(more).every(([k, n]) => s.stock[k] >= n);
    if (fancy) for (const [k, n] of list(more)) {
      s.stock[k] -= n;
      spend(w, s.sector, 'war', k, n);
    }
    // Two cutters come out of what one frigate takes.
    for (let i = fancy && kind === 'cutter' ? 2 : 1; i > 0; i--) makeShip(w, big ? 'destroyer' : fancy ? kind : 'frigate', s.owner, s, '', had(m, 'emitters') ? 'shielded' : undefined);
  } else if (m.building) {
    const order = m.building;
    delete m.building;
    launch(w, s, order, signals);
  }
}

const isSlip = (id: ModuleId) => id === 'drydock' || id === 'civilyard';

function mayStart(w: World, s: Station, m: StationModule): boolean {
  if (m.id === 'shipyard') {
    if (!isPower(s.owner)) return false;
    return w.powers[s.owner].treasury > WARSHIP_COST.frigate.credits && warshipsOf(w, s.owner).length < fleetCap(w, s.owner);
  }
  return !isSlip(m.id) || nextFor(s, m) !== undefined;
}

function produce(w: World, s: Station, signals: Signal[]): void {
  const dark = overrun(w, s);
  const rate = workRate(w, s);
  const own = s.owner === 'player';
  const slip = own ? 1 + boon(w, s.sector, 'yards') + lore(w, 'slip') : 1;
  const oil = 1 + (knows(s, 'tinkerer') ? WELL_OILED : OILED) + (own ? lore(w, 'oil') : 0);
  const comfort = own ? 1 + lore(w, 'comfort') : 1;
  for (const m of s.modules) {
    const def = MODULES[m.id];
    if (!def.cycle) continue;
    if (dark) {
      m.running = false;
      continue;
    }
    const { input, output, extra } = RECIPE[m.id];
    const speed = m.speed ?? 1;
    if (m.progress === 0) {
      // Inputs are taken when a cycle starts, so a started cycle always finishes.
      const order = isSlip(m.id) ? nextFor(s, m) : undefined;
      const thrift = m.thrift ?? 1;
      const need = order ? list(goodsFor(order.kind, order.fit)) : thrift === 1 ? input : input.map(([k, n]) => [k, n * thrift] as [WareId, number]);
      const ready = need.every(([k, n]) => s.stock[k] >= n);
      const willing = !output.some(([k]) => s.stock[k] >= s.cap[k]) && mayStart(w, s, m);
      m.running = ready && willing;
      if (!m.running) {
        // It would be working if somebody had brought the goods. That is demand too.
        if (willing) for (const [k, n] of need) if (s.stock[k] < n) {
          const missed = (n * rate * speed) / def.cycle;
          w.flows.short[k] += missed;
          tallyOf(w, s.sector).short[k] += missed;
        }
        continue;
      }
      // Each slip takes its own order, so two never build the same ship.
      if (order) m.building = s.queue.splice(s.queue.indexOf(order), 1)[0]!;
      for (const [k, n] of need) {
        s.stock[k] -= n;
        spend(w, s.sector, def.use, k, n);
      }
      // Whatever makes the work go better, if anybody has brought some.
      m.had = 0;
      for (const [k, per] of extra) {
        const n = per * thrift;
        if (s.stock[k] >= n) {
          s.stock[k] -= n;
          spend(w, s.sector, k === 'machinery' ? 'industry' : def.use, k, n);
          m.had |= 1 << (EXTRAS as readonly WareId[]).indexOf(k);
        } else {
          w.flows.short[k] += n;
          tallyOf(w, s.sector).short[k] += n;
        }
      }
    }
    m.progress += (rate * speed * (had(m, 'machinery') ? oil : 1) * (isSlip(m.id) ? slip : 1)) / (m.building ? secondsFor(m.building) : def.cycle);
    if (m.progress < 1 - 1e-9) continue;
    m.progress = 0;
    for (const [k, n] of output) {
      const made = Math.min(n * (m.rich ?? 1), Math.max(0, s.cap[k] - s.stock[k]));
      s.stock[k] += made;
      w.flows.made[k] += made;
      tallyOf(w, s.sector).made[k] += made;
      learn(w, s, k, made);
    }
    if (m.spec === 'sift') for (const [k, n] of list(SIDE[m.id]!)) {
      const found = Math.min(n, Math.max(0, s.cap[k] - s.stock[k]));
      s.stock[k] += found;
      w.flows.made[k] += found;
      tallyOf(w, s.sector).made[k] += found;
    }
    if (m.id === 'habitat') {
      // Reasons to pay more add up. They do not multiply.
      const more = (had(m, 'luxuries') ? COMFORT.luxuries * comfort : 0) + (had(m, 'medicine') ? COMFORT.medicine * comfort : 0) + (own ? lore(w, 'tax') : 0) + (m.spec === 'arcade' ? 0.6 : 0) + (knows(s, 'landlord') ? 0.25 : 0);
      const tax = TUNING.habitatTax * Math.max(0.2, 1 + more);
      if (s.owner === 'player') {
        teach(w, s, tax / 1000);
        w.credits += tax;
        w.stats.revenue += tax;
        w.till.taxes += tax;
      } else if (isPower(s.owner)) w.powers[s.owner].treasury += tax;
      else if (s.owner === 'rival') w.rival.credits += tax * 0.5;
    } else if (m.id === 'laboratory' && own) {
      w.insight += 3 * crowded(w) * (1 + lore(w, 'lab')) * (knows(s, 'curious') ? 1.25 : 1);
      teach(w, s, 0.8);
    } else if (m.id === 'academy' && own) {
      for (const wing of w.navy.wings) if (wing.post === s.sector && shipsOf(w, wing).length) drill(w, wing.commander, 0.6);
      for (const k of w.ships) if (k.post === s.id) train(w, k, signals, 0.5);
    } else if (m.id === 'observatory' && own) {
      w.insight += 1.5 * crowded(w) * (had(m, 'lenses') ? 1.5 : 1) * (m.spec === 'long' ? 1.6 : 1) * (1 + lore(w, 'watch')) * (knows(s, 'curious') ? 1.25 : 1);
      teach(w, s, 0.4);
      if (m.spec === 'salon') for (const p of POWERS) if (!w.powers[p].feud) shiftStanding(w, p, 0.08);
    }
    else if (m.id === 'shipyard' || isSlip(m.id)) shipwright(w, s, m, signals);
  }
}

/** What the next ring of the Crown takes. */
export const crownGoods = (w: World): Partial<Stock> => Object.fromEntries(list(TUNING.crown[w.crown]!).map(([k, n]) => [k, Math.round(n * spared(w, 'monument'))]));

function finishProject(w: World, s: Station, signals: Signal[]): void {
  const { project } = s;
  if (!project || WARE_IDS.some((id) => (project.got[id] ?? 0) < (project.need[id] ?? 0))) return;
  // A ring needs hands to turn it: a settlement, then a town, then a city.
  if (project.kind === 'crown' && rankAt(w, s.sector) <= w.crown) return;
  s.project = null;
  if (project.kind === 'work') {
    w.stations.splice(w.stations.indexOf(s), 1);
    w.works[project.focus!] = s.sector;
    signals.push({ type: 'work', sector: s.sector });
    report(w, signals, 'gate', `${s.name} is finished. You can see it from the next system.`, s.sector);
    return;
  }
  if (project.kind === 'gate') {
    w.stations.splice(w.stations.indexOf(s), 1);
    const link = w.galaxy.links.find((l) => l.id === project.link)!;
    if (!w.lit.includes(link.id)) w.lit.push(link.id);
    w.insight += 10;
    signals.push({ type: 'ignite', link: link.id, by: 'player' });
    report(w, signals, 'gate', `The gate in ${nameOf(w, link.a)} is burning again. Something answers from the far side.`, link.a);
    if (w.galaxy.sectors[link.b]!.region === 'dark') wakeSwarm(w, signals);
    return;
  }
  if (project.kind === 'crown') {
    w.crown++;
    signals.push({ type: 'crown', stage: w.crown });
    if (w.crown < TUNING.crown.length) {
      s.project = { kind: 'crown', need: crownGoods(w), got: {} };
      report(w, signals, 'gate', w.crown === 1 ? 'The first ring of the Crown is turning.' : 'The second ring is turning. Hollow Star is warmer than it was.', s.sector);
    } else {
      report(w, signals, 'gate', 'The Crown is whole. Hollow Star is alight.', s.sector);
    }
    return;
  }
  if (project.kind === 'expand') {
    s.size = (s.size ?? 0) + 1;
    refresh(w, s);
    signals.push({ type: 'built', station: s.id });
    report(w, signals, 'build', `${s.name} is a ${SIZES[s.size]!.name.toLowerCase()} now. It has room for more modules and more ships.`, s.sector);
    return;
  }
  if (project.kind === 'upgrade') {
    const m = s.modules[project.at!];
    if (!m) return;
    m.mark = (m.mark ?? 0) + 1;
    if (project.spec) m.spec = project.spec;
    refresh(w, s);
    signals.push({ type: 'built', station: s.id });
    report(w, signals, 'build', `${s.name} has improved its ${MODULES[m.id].name.toLowerCase()}.`, s.sector);
    return;
  }
  s.modules.push({ id: project.module!, progress: 0, running: false });
  // A new yard is open to anyone until its owner says otherwise.
  if (project.module === 'civilyard') s.open = true;
  refresh(w, s);
  signals.push({ type: 'built', station: s.id });
  const sector = w.sectors[s.sector]!;
  if (sector.owner === null && s.owner === 'player') {
    Object.assign(sector, { owner: 'player', since: w.tick, claim: 0, claimant: null });
    signals.push({ type: 'claim', sector: s.sector });
    report(w, signals, 'gate', `${s.name} is lit. ${nameOf(w, s.sector)} is yours.`, s.sector);
    return;
  }
  const what = MODULES[project.module!].name.toLowerCase();
  report(w, signals, 'build', project.kind === 'station' ? `${s.name} is open for business.` : `${s.name} has a new ${what}.`, s.sector);
}

/** Credits a minute for everybody aboard a warship. */
export const navyBill = (w: World) => Math.round(payOf(warshipsOf(w, 'player')) * spared(w, 'pay') * (w.origin === 'privateer' ? 0.5 : 1) * (hasWork(w, 'yards') ? 0.5 : 1));
function payNavy(w: World, signals: Signal[]): void {
  const navy = warshipsOf(w, 'player');
  if (!navy.length) return;
  const pay = navyBill(w);
  w.till.crews += Math.min(pay, w.credits);
  if (w.credits >= pay) w.credits -= pay;
  else {
    w.credits = 0;
    w.navy.supply *= 0.7;
    if (w.tick % 600 === 0) report(w, signals, 'danger', 'Your crews have not been paid. They fight like it.');
  }
}

const open = (w: World) => w.stations.filter((s) => s.owner === 'player' && !isSite(s) && s.modules.length > 0);
/** Offices, clerks and people who manage the people who manage them. Every station makes all of them dearer, and a large one counts for more. */
export const overheadOf = (w: World) => Math.round(TUNING.overhead * open(w).reduce((n, s, i) => n + (1 + 0.5 * (s.size ?? 0)) * (knows(s, 'solo') ? 0.5 : 1) * (i >= 4 && has(w, 'cathedral') ? 2 : 1), 0) ** 2 * spared(w, 'overhead') * (has(w, 'cottage') ? 0.4 : 1));
export const wagesOf = (w: World) => open(w).reduce((n, s) => n + (s.manager ? WAGE * (1 + s.manager.level) : 0), 0) * spared(w, 'wages');
function overhead(w: World): void {
  const due = Math.min(w.credits, overheadOf(w) + wagesOf(w));
  w.credits -= due;
  w.stats.goodsCost += due;
  w.till.offices += due;
}

/** How much of what the galaxy makes, by value, comes off the player's lines. 0..1. */
export function marketShare(w: World): number {
  let [ours, all] = [0, 0];
  for (const s of w.stations) for (const m of s.modules) {
    if (!m.running) continue;
    const value = (RECIPE[m.id].output.reduce((n, [k, q]) => n + q * WARES[k].base, 0) * (m.rich ?? 1) * (m.speed ?? 1)) / (MODULES[m.id].cycle || 1);
    all += value;
    if (s.owner === 'player') ours += value;
  }
  return all ? ours / all : 0;
}

export const peaceNeeded = (w: World) => TUNING.concordMinutes - lore(w, 'summit');
export const concordMinutes = (w: World) => (w.peaceSince === null ? 0 : (w.tick - w.peaceSince) / 60);

function victories(w: World, signals: Signal[]): void {
  const win = (id: VictoryId, text: string) => {
    if (w.victory.includes(id)) return;
    w.victory.push(id);
    signals.push({ type: 'victory', id });
    report(w, signals, 'gate', text);
  };
  if (w.crown >= TUNING.crown.length) win('crown', 'You have relit Hollow Star.');
  if (concordMinutes(w) >= peaceNeeded(w) && POWERS.every((p) => w.powers[p].standing >= TUNING.friendAt)) win('concord', 'Four powers, one table, and your name at the head of it.');
  if (heldBy(w, 'player').length >= TUNING.dominion && cities(w) >= TUNING.dominionCities) win('dominion', 'More systems fly your flag than anyone else’s.');
  if (!w.stations.some((s) => s.owner === 'swarm') && !heldBy(w, 'swarm').length) win('dawn', 'The last nest is cold. Every window on the map has a light in it.');
  if (w.stats.prizes >= TUNING.toll && w.pirates.terms === 'kin' && w.stats.dictated >= 2) win('toll', 'Everybody pays. Some in cargo, some in treaties.');
  if (w.rival.bought && marketShare(w) >= TUNING.exchange) win('exchange', 'Half of everything made out here is made by you.');
}

const CHRONICLE_ROWS = 160;
/** The older the game, the coarser its history: the record never grows past a screen's worth. */
function chronicle(w: World): void {
  const c = w.chronicle;
  if ((w.tick / 60) % c.every !== 0) return;
  c.rows.push(SIDES.map((side) => heldBy(w, side).length));
  if (c.rows.length <= CHRONICLE_ROWS) return;
  c.rows = c.rows.filter((_, i) => i % 2 === 0);
  c.every *= 2;
}

/** Advances the world by one second. */
export function step(w: World, signals: Signal[]): void {
  w.tick++;
  for (const s of [...w.stations]) {
    produce(w, s, signals);
    if (s.project) finishProject(w, s, signals);
  }
  for (const ship of w.ships) if (ship.owner === 'player' && !ship.jump && !w.sectors[ship.sector]!.discovered) discover(w, ship, signals);
  for (const ship of [...w.ships]) if (ship.phase !== 'fleet' && ship.hp > 0 && ship.kind in CIVIL) stepTrader(w, ship, signals);
  stepWar(w, signals);
  if (w.tick % 10 === 0) {
    stepStanding(w);
    stepHouse(w, signals);
  }
  if (w.plan.length) stepPlan(w, signals);
  if (w.tick % 60 === 0) {
    stepYards(w, HAULERS);
    stepPolitics(w, signals);
    stepStories(w);
    stepRival(w, signals);
    stepPirates(w, signals);
    stepRulers(w, signals);
    overhead(w);
    stepColonies(w, signals);
    stepCrew(w, signals);
    payNavy(w, signals);
    victories(w, signals);
    chronicle(w);
    w.history.push(w.stats.revenue - w.stats.goodsCost);
    stepFinery(w, signals);
    if (w.history.length > 60) w.history.shift();
    w.ledger.push(w.flows);
    if (w.ledger.length > 30) w.ledger.shift();
    keepBooks(w);
    w.flows = emptyFlows();
  }
}

/** Trading profit per minute, averaged over the last few minutes. */
export function incomeRate(w: World): number {
  const span = Math.min(5, w.history.length);
  const now = w.stats.revenue - w.stats.goodsCost;
  const then = w.history[w.history.length - 1 - span] ?? 0;
  const minutes = span + (w.tick % 60) / 60;
  return minutes > 0 ? (now - then) / minutes : 0;
}
