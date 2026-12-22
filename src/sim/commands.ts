import { GOVERNOR_FEE, RANKS, WORKS, REFOCUS, colonyAt, rankAt } from './colonies';
import { berthsOf, evict, knows, offerFor } from './crew';
import { FACTIONS, MODULES, MOST_MARKS, SHIP_NAMES, SIZES, STATION_NAMES, TUNING, isWarship, specsFor } from './data';
import { findDeals, hostileTo, isPower, isSite, openChart, overrun, refresh, relationOf, shiftStanding, trustedBy } from './economy';
import { report } from './events';
import { defOf, gateAt, linksAt, nameOf, neighbours } from './nav';
import { campaignFoes, drillFor, mostWings, newWing, pointless, shipsOf, vacancies, wingById } from './fleets';
import { havenOf } from './pirates';
import { buyoutPrice } from './rival';
import { TEMPERS, TREATIES, draft, favourOf, plea, treaty } from './rulers';
import { dropJob, flyTo, startDeal, stationById } from './ships';
import { STORIES } from './stories';
import { STARS, TAUGHT, has, lore, spared } from './stars';
import { shorthanded } from './house';
import { crownGoods } from './step';
import { buildDiscount, slotsOf } from './tech';
import type { CivilKind, DrillId, FocusId, Manager, ModuleId, PerkId, PilotOrder, PolicyId, PowerId, SectorId, Signal, SpecId, StanceId, Station, StationModule, Stock, TreatyId, WareId, WarshipKind, Wing, WingOrder, World } from './types';
import { handOver, heldBy } from './war';
import { freeSlot, makeStation } from './world';
import { bound, newPilot, orderWarships, pending, pilotCost } from './yards';

/** `null` means yes; otherwise the reason, in words the player reads. */
export type Refusal = string | null;

export const playerShips = (w: World) => w.ships.filter((s) => s.owner === 'player' && !isWarship(s.kind));
export const navyShips = (w: World) => w.ships.filter((s) => s.owner === 'player' && isWarship(s.kind));
export const playerStations = (w: World) => w.stations.filter((s) => s.owner === 'player' && !isSite(s));
export const shipById = (w: World, id: number) => w.ships.find((s) => s.id === id);

const short = (w: World, cost: number): Refusal =>
  w.credits < cost ? `Needs ${Math.ceil(cost - w.credits).toLocaleString('en')} more credits.` : null;
const nth = (base: number, owned: number) => Math.round((base * Math.max(1, owned) ** TUNING.growth) / 50) * 50;
const round50 = (n: number) => Math.round(n / 50) * 50;

export const stationCost = (w: World) => round50(nth(TUNING.stationCost, playerStations(w).length + 1) * buildDiscount(w));
export const moduleCost = (w: World, id: ModuleId) => round50(MODULES[id].cost * buildDiscount(w));

/* ---------- ships ---------- */

/** First name nobody is using, then a numbered one. */
const freeName = (w: World) => {
  const used = new Set(w.ships.map((s) => s.name));
  return SHIP_NAMES.find((n) => !used.has(n)) ?? `Hull ${w.nextId++}`;
};

export function hirePilot(w: World, shipId: number): Refusal {
  const ship = shipById(w, shipId);
  if (!ship || ship.pilot) return 'This ship already has a pilot.';
  const cost = pilotCost(w);
  const no = short(w, cost);
  if (no) return no;
  w.credits -= cost;
  ship.pilot = newPilot(w);
  return null;
}

export function setOrder(w: World, shipId: number, order: PilotOrder): void {
  const ship = shipById(w, shipId);
  if (ship?.pilot) ship.pilot.order = order;
}

/** What a ship can be told to do for good: one of the pilot's orders, a post at a station, or a post wherever hands are short. */
export type Assignment = PilotOrder | number | 'spread';
/** Hires whoever is missing and gives every ship the same orders. Stops when berths or money run out. */
export function assign(w: World, ids: number[], to: Assignment): { done: number; no: Refusal } {
  let done = 0;
  let no: Refusal = null;
  for (const id of ids) {
    const ship = shipById(w, id);
    if (!ship || isWarship(ship.kind)) continue;
    const post = to === 'spread' ? shorthanded(w)?.id : to;
    if (post === undefined) {
      no = 'Every berth is taken.';
      break;
    }
    no = ship.pilot ? null : hirePilot(w, id);
    if (!no) {
      if (typeof post === 'number') no = postShip(w, id, post);
      else {
        postShip(w, id, null);
        setOrder(w, id, post as PilotOrder);
      }
    }
    if (no) break;
    done++;
  }
  return { done, no };
}
/** How many pilots that would take, and what they cost together. */
export function crewCost(w: World, ids: number[]): number {
  const empty = ids.filter((id) => { const s = shipById(w, id); return s && !s.pilot && !isWarship(s.kind); }).length;
  return Array.from({ length: empty }, (_, i) => pilotCost(w, i)).reduce((n, k) => n + k, 0);
}

/** Tells a manager how many ships of what kind to keep. Null leaves it to the player again. */
export function keepWorkers(w: World, stationId: number, kind: CivilKind, n: number): Refusal {
  const s = stationById(w, stationId);
  if (!s || s.owner !== 'player') return 'Not your station.';
  if (!s.manager) return 'Hire a manager first.';
  // Nought is a rule of its own when the company has one for everybody.
  if (n <= 0 && !w.house.workers.n) delete s.roster;
  else s.roster = { kind, n: Math.min(n, berthsOf(w, s)) };
  return null;
}

/** Sends an idle ship on a trade picked from the board. */
export function trade(w: World, shipId: number, ware: WareId, from: number, to: number): Refusal {
  const ship = shipById(w, shipId);
  if (!ship || ship.phase !== 'idle') return 'This ship is busy.';
  const deal = findDeals(w, ship, 999).find((d) => d.ware === ware && d.from.id === from && d.to.id === to);
  if (!deal) return 'That deal is gone.';
  startDeal(w, ship, deal);
  return null;
}

export function scoutable(w: World): SectorId[] {
  const out = new Set<SectorId>();
  for (const s of Object.values(w.sectors)) {
    if (!s.discovered || hostileTo(w, s.owner)) continue;
    for (const n of neighbours(w.galaxy, s.id, w.lit)) if (!w.sectors[n]!.discovered) out.add(n);
  }
  return [...out];
}

export function scout(w: World, shipId: number, to: SectorId): Refusal {
  const ship = shipById(w, shipId);
  if (!ship || (ship.phase !== 'idle' && ship.phase !== 'toSource')) return 'This ship is busy.';
  if (!scoutable(w).includes(to)) return 'No charted road leads there yet.';
  dropJob(w, ship);
  ship.phase = 'scouting';
  const { at } = defOf(w, to);
  flyTo(w, ship, { sector: to, x: at.x, y: at.y + 20 }, openChart(w));
  return null;
}

/* ---------- stations ---------- */

/** Open ports take a quarter off whatever is built there. */
export const placeCost = (w: World, sector: SectorId, cost: number) => {
  const { owner } = w.sectors[sector]!;
  return isPower(owner) && treaty(w, owner, 'ports') ? round50(cost * 0.75) : cost;
};

export function mayBuildIn(w: World, sector: SectorId): Refusal {
  const s = w.sectors[sector]!;
  if (!s.discovered) return 'Chart this system first.';
  if (s.owner === 'swarm') return 'The Swarm holds this system.';
  if (isPower(s.owner)) {
    const { short: name } = FACTIONS[s.owner];
    if (hostileTo(w, s.owner)) return `The ${name} want you gone.`;
    const at = TUNING.trustedAt - lore(w, 'papers');
    if (w.powers[s.owner].standing < at && !treaty(w, s.owner, 'ports')) return `The ${name} only lease to those they trust. Standing ${at} needed.`;
  }
  return freeSlot(w, sector) === null ? 'No room left in this system.' : null;
}

/** What has to be learned before a module can be built. */
export const untaught = (w: World, id: ModuleId): string | null => { const star = TAUGHT[id]; return star && !has(w, star) ? star : null; };
const mayMake = (w: World, id: ModuleId): Refusal => { const star = untaught(w, id); return star && `Learn ${STARS[star]!.name.toLowerCase()} first.`; };
export function moduleFits(w: World, sector: SectorId, id: ModuleId): Refusal {
  const { needs } = MODULES[id];
  return needs && !defOf(w, sector).fields[needs] ? `No ${needs} here.` : null;
}

/** What has to be brought before a module opens. */
export const siteGoods = (w: World, id: ModuleId, more = 0): Partial<Stock> => {
  const { alloy, machinery } = MODULES[id];
  return fewer({ alloy: alloy + more, ...(machinery ? { machinery } : {}) }, spared(w, 'goods'));
};
const fewer = (goods: Partial<Stock>, k: number): Partial<Stock> => Object.fromEntries(Object.entries(goods).map(([g, n]) => [g, Math.max(1, Math.round(n * k))]));

export function buildStation(w: World, sector: SectorId, first: ModuleId): Refusal {
  const cost = placeCost(w, sector, stationCost(w) + moduleCost(w, first));
  const no = mayBuildIn(w, sector) ?? mayMake(w, first) ?? moduleFits(w, sector, first) ?? short(w, cost);
  if (no) return no;
  w.credits -= cost;
  const used = new Set(w.stations.map((s) => s.name));
  const name = STATION_NAMES.find((n) => !used.has(n)) ?? `Lamp ${w.nextId}`;
  const s = makeStation(w, name, 'player', sector, freeSlot(w, sector)!, []);
  s.project = { kind: 'station', module: first, need: siteGoods(w, first, TUNING.stationAlloy), got: {} };
  return null;
}

export function addModule(w: World, stationId: number, id: ModuleId): Refusal {
  const s = stationById(w, stationId);
  if (!s || s.owner !== 'player') return 'Not your station.';
  if (s.project) return 'Finish the current build first.';
  if (s.modules.length >= slotsOf(w, s)) return 'This station is full.';
  const cost = workCost(w, s, moduleCost(w, id));
  const no = mayMake(w, id) ?? moduleFits(w, s.sector, id) ?? short(w, cost);
  if (no) return no;
  w.credits -= cost;
  s.project = { kind: 'module', module: id, need: siteGoods(w, id), got: {} };
  return null;
}

/** What work on a station costs, after ports and whoever the manager knows. */
export const workCost = (w: World, s: Station, cost: number) => round50(placeCost(w, s.sector, cost) * (knows(s, 'builder') ? 0.8 : 1));

/** What improving a module takes. The second time is the bigger job. */
export function upgradeTerms(w: World, s: Station, m: StationModule): { credits: number; goods: Partial<Stock> } {
  const second = (m.mark ?? 0) > 0;
  return {
    credits: workCost(w, s, moduleCost(w, m.id) * (second ? 1.5 : 0.7)),
    goods: fewer(second ? { alloy: 60, machinery: 8, circuits: 20, polymers: 15 } : { alloy: 30, machinery: 3, circuits: 8 }, spared(w, 'goods')),
  };
}
export function upgradeModule(w: World, stationId: number, at: number, spec?: SpecId): Refusal {
  const s = stationById(w, stationId);
  const m = s?.modules[at];
  if (!s || !m || s.owner !== 'player') return 'Not your station.';
  if (s.project) return 'Finish the current build first.';
  const mark = m.mark ?? 0;
  if (mark >= MOST_MARKS) return 'As good as it gets.';
  if (mark === MOST_MARKS - 1 && !has(w, 'specs')) return 'Learn specialities first.';
  // The last improvement decides what the module is for, and there is no way back.
  if (mark === MOST_MARKS - 1 && !(spec && specsFor(m.id).includes(spec))) return 'Choose what it should be good at.';
  const { credits, goods } = upgradeTerms(w, s, m);
  const no = short(w, credits);
  if (no) return no;
  w.credits -= credits;
  s.project = { kind: 'upgrade', module: m.id, at, ...(mark === MOST_MARKS - 1 ? { spec } : {}), need: goods, got: {} };
  return null;
}

/** Why a station cannot grow yet, apart from money. */
export function mayExpand(w: World, s: Station): Refusal {
  const to = (s.size ?? 0) + 1;
  const next = SIZES[to];
  if (!next) return 'As big as they get.';
  if (to > 1 && has(w, 'cottage')) return 'You chose many small rooms.';
  if (to === 2 && !has(w, 'hub')) return 'Learn hubs first.';
  if (to === 3 && !has(w, 'citadel')) return 'Learn citadels first.';
  if ((s.manager?.level ?? -1) < next.level) return `Needs a manager of level ${next.level}.`;
  return s.project ? 'Finish the current build first.' : null;
}
export const expandGoods = (w: World, s: Station): Partial<Stock> => fewer(SIZES[(s.size ?? 0) + 1]?.goods ?? {}, spared(w, 'goods'));
export const expandCost = (w: World, s: Station) => workCost(w, s, (SIZES[(s.size ?? 0) + 1]?.credits ?? 0) * buildDiscount(w));
export function expand(w: World, stationId: number): Refusal {
  const s = stationById(w, stationId);
  if (!s || s.owner !== 'player' || !s.modules.length) return 'Not your station.';
  const cost = expandCost(w, s);
  const no = mayExpand(w, s) ?? short(w, cost);
  if (no) return no;
  w.credits -= cost;
  s.project = { kind: 'expand', need: expandGoods(w, s), got: {} };
  return null;
}

/* ---------- managers and workers ---------- */

const managed = (w: World) => playerStations(w).filter((s) => s.manager).length;
/** People with a record ask for more. */
export const managerFee = (w: World, m: Manager) => round50((nth(2500, managed(w) + 1) + m.level * 2000) * spared(w, 'hire'));
export function hireManager(w: World, stationId: number, name: string): Refusal {
  const s = stationById(w, stationId);
  const m = w.hands.find((k) => k.name === name);
  if (!s || s.owner !== 'player' || !s.modules.length) return 'Not your station.';
  if (!m) return 'Somebody else hired them.';
  if (s.manager) return `${s.manager.name} runs this station.`;
  const cost = managerFee(w, m);
  const no = short(w, cost);
  if (no) return no;
  w.credits -= cost;
  w.hands.splice(w.hands.indexOf(m), 1);
  s.manager = m;
  refresh(w, s);
  return null;
}
/** Lets a manager go. They look for work with everybody else, and remember what they learned. */
export function dismissManager(w: World, stationId: number): Refusal {
  const s = stationById(w, stationId);
  if (!s?.manager || s.owner !== 'player') return 'Nobody runs this station.';
  evict(w, s);
  refresh(w, s);
  return null;
}
export function choosePerk(w: World, stationId: number, perk: PerkId): Refusal {
  const s = stationById(w, stationId);
  if (!s?.manager || !offerFor(s.manager)?.includes(perk)) return 'Not on offer.';
  s.manager.perks.push(perk);
  refresh(w, s);
  return null;
}
export function setPolicy(w: World, stationId: number, policy: PolicyId): void {
  const s = stationById(w, stationId);
  if (s?.owner === 'player') s.policy = policy;
}
/** Gives a ship a post at a station, or takes it away again. It finishes the job it is on. */
export function postShip(w: World, shipId: number, stationId: number | null): Refusal {
  const ship = shipById(w, shipId);
  if (!ship || ship.owner !== 'player' || isWarship(ship.kind)) return 'This ship cannot do that.';
  if (stationId === null) {
    delete ship.post;
    return null;
  }
  const s = stationById(w, stationId);
  if (!s || s.owner !== 'player') return 'Not your station.';
  if (!s.manager) return 'Nobody there to give it work. Hire a manager first.';
  if (!ship.pilot) return 'Hire a pilot first.';
  if (ship.post !== s.id && bound(w, s) >= berthsOf(w, s)) return 'No berth left at this station.';
  ship.post = s.id;
  return null;
}

/* ---------- the fleet ---------- */

/** Sends one wing, or the first. A guard in a system nobody holds claims it. */
export function stationNavy(w: World, sector: SectorId, wingId = w.navy.wings[0]!.id): Refusal {
  if (!navyShips(w).length) return 'You have no warships yet. A drydock builds them.';
  // A wing may be the first through a gate, and charts whatever is there.
  if (!w.sectors[sector]!.discovered && !scoutable(w).includes(sector)) return 'No charted road leads there yet.';
  const wing = wingById(w, wingId);
  if (!wing) return 'That wing is gone.';
  wing.at = wing.post = sector;
  // An order that makes no sense there would leave them idle.
  if (wing.order === 'campaign' || pointless(w, wing.order, sector)) wing.order = 'guard';
  delete wing.foe;
  delete wing.phase;
  for (const s of shipsOf(w, wing)) if (s.phase === 'fleet') s.path = [];
  return null;
}

/** Gives a wing a stance, a roll to keep filled, or the choice its commander is waiting for. */
export function setStance(w: World, wingId: number, stance: StanceId): void {
  const wing = wingById(w, wingId);
  if (wing) wing.stance = stance;
}
export function setRoll(w: World, wingId: number, roll: Partial<Record<WarshipKind, number>>, refill?: boolean): void {
  const wing = wingById(w, wingId);
  if (!wing) return;
  wing.roll = Object.fromEntries(Object.entries(roll).filter(([, n]) => n > 0));
  if (refill !== undefined) wing.refill = refill;
}
export function chooseDrill(w: World, wingId: number, drill: DrillId): Refusal {
  const wing = wingById(w, wingId);
  if (!wing || !drillFor(wing.commander)?.includes(drill)) return 'Not on offer.';
  wing.commander.drills.push(drill);
  return null;
}
/** What a wing is short of, given what is on the slips for it already. */
export const lacking = (w: World, wing: Wing): WarshipKind[] =>
  vacancies(w, wing, pending(w, 'player').filter((o) => o.task?.wing === wing.id).map((o) => o.kind as WarshipKind));
/** Orders all of that at once, as far as money and slips go. */
export function fillWing(w: World, wingId: number): { done: number; no: Refusal } {
  const wing = wingById(w, wingId);
  if (!wing) return { done: 0, no: 'That wing is gone.' };
  let done = 0;
  for (const kind of lacking(w, wing)) {
    const no = orderWarships(w, kind, 1, wing.id);
    if (no) return { done, no };
    done++;
  }
  return { done, no: null };
}
/** Starts a wing on taking everything one enemy holds. */
export function startCampaign(w: World, wingId: number, foe: PowerId | 'swarm'): Refusal {
  const wing = wingById(w, wingId);
  if (!wing) return 'That wing is gone.';
  const no = pointless(w, 'campaign', wing.at);
  if (no) return no;
  if (!campaignFoes(w).includes(foe)) return 'They hold nothing you know of.';
  Object.assign(wing, { order: 'campaign', foe, phase: 'gather' });
  return null;
}
/** Moves warships to another wing, or to a new one at the same place. */
export function moveShips(w: World, ids: number[], to: number | 'new'): Refusal {
  const ships = navyShips(w).filter((s) => ids.includes(s.id));
  if (!ships.length) return 'Pick some ships first.';
  if (to === 'new' && w.navy.wings.length >= mostWings(w)) return 'Nobody left to put in charge.';
  const wing = to === 'new' ? newWing(w, wingById(w, ships[0]!.wing)?.at ?? 'lantern') : wingById(w, to);
  if (!wing) return 'That wing is gone.';
  for (const s of ships) {
    s.wing = wing.id;
    if (s.phase === 'fleet' && !s.jump) s.path = [];
  }
  return null;
}
/** An empty wing, for ships that have yet to be built. */
export function raiseWing(w: World, at: SectorId): Refusal {
  if (w.navy.wings.length >= mostWings(w)) return 'Nobody left to put in charge.';
  newWing(w, at);
  return null;
}

export function orderWing(w: World, wingId: number, order: WingOrder): Refusal {
  const wing = wingById(w, wingId);
  if (!wing) return 'That wing is gone.';
  const no = pointless(w, order, wing.at);
  if (no) return no;
  if (order === 'campaign') return startCampaign(w, wingId, campaignFoes(w)[0]!);
  wing.order = order;
  delete wing.foe;
  delete wing.phase;
  return null;
}

/** Sends half of a wing off under a new commander. */
export function splitWing(w: World, wingId: number): Refusal {
  const wing = wingById(w, wingId);
  const ships = wing ? shipsOf(w, wing) : [];
  if (ships.length < 2) return 'Takes at least two ships.';
  if (w.navy.wings.length >= mostWings(w)) return 'Nobody left to put in charge.';
  const next = newWing(w, wing!.at);
  for (const [i, s] of ships.entries()) if (i % 2) s.wing = next.id;
  return null;
}

/** Folds a wing into another. The commander with the longer record stays. */
export function joinWing(w: World, from: number, into: number): Refusal {
  const [a, b] = [wingById(w, from), wingById(w, into)];
  if (!a || !b || a === b) return 'Pick another wing.';
  for (const s of shipsOf(w, a)) s.wing = b.id;
  for (const k of Object.keys(a.roll) as WarshipKind[]) b.roll[k] = (b.roll[k] ?? 0) + a.roll[k]!;
  if (a.commander.xp > b.commander.xp) b.commander = a.commander;
  b.prizes += a.prizes;
  w.navy.wings.splice(w.navy.wings.indexOf(a), 1);
  return null;
}

/** What a power that has had enough would sign. */
export const tribute = (w: World, p: PowerId) => Math.max(8000, Math.round((w.powers[p].treasury * 0.5) / 500) * 500) * (1 + lore(w, 'tribute'));
export const cession = (w: World, p: PowerId): SectorId | undefined => heldBy(w, p).find((id) => !defOf(w, id).core);
export function dictate(w: World, p: PowerId, terms: 'tribute' | 'system', signals: Signal[]): Refusal {
  const power = w.powers[p];
  if (!hostileTo(w, p) || power.strain < 100) return 'They are not ready to give in.';
  if (terms === 'tribute') {
    const sum = tribute(w, p);
    power.treasury -= sum;
    w.credits += sum;
  } else {
    const id = cession(w, p);
    if (!id) return 'They have nothing left to give.';
    handOver(w, id, 'player', signals);
  }
  w.stats.dictated++;
  Object.assign(power, { feud: false, strain: 0, standing: Math.max(power.standing, -15) });
  report(w, signals, 'peace', `The ${FACTIONS[p].short} have signed your peace.`);
  return null;
}

/* ---------- pirates ---------- */

export const KIN = 12000;
export function dealWithPirates(w: World, terms: World['pirates']['terms']): Refusal {
  if (!havenOf(w)) return 'Nobody to talk to.';
  if (w.pirates.terms === terms) return 'Already agreed.';
  if (terms === 'kin') {
    const no = short(w, KIN);
    if (no) return no;
    w.credits -= KIN;
  }
  w.pirates.terms = terms;
  return null;
}

/* ---------- colonies ---------- */

export function setFocus(w: World, id: SectorId, focus: FocusId): Refusal {
  const c = colonyAt(w, id);
  if (!c) return 'Not your system.';
  if (rankAt(w, id) < 1) return `Needs ${RANKS[1].at},000 people.`;
  if (c.focus === focus) return 'It already does this.';
  // The first choice is free. After that there are signs to repaint.
  if (c.focus) {
    const no = short(w, REFOCUS);
    if (no) return no;
    w.credits -= REFOCUS;
  }
  c.focus = focus;
  return null;
}

export function appoint(w: World, id: SectorId, name: string): Refusal {
  const c = colonyAt(w, id);
  const g = w.court.find((k) => k.name === name);
  if (!c || !g) return 'Somebody else hired them.';
  if (rankAt(w, id) < 2) return `Needs ${RANKS[2].at},000 people.`;
  const no = short(w, GOVERNOR_FEE);
  if (no) return no;
  w.credits -= GOVERNOR_FEE;
  w.court.splice(w.court.indexOf(g), 1);
  c.governor = g;
  return null;
}

export const workSite = (w: World, id: SectorId) => w.stations.find((s) => s.sector === id && s.project?.kind === 'work');
/** Why a city cannot raise its great work yet. Null when it can. */
export function mayRaise(w: World, id: SectorId): Refusal {
  if (!has(w, 'works')) return 'Learn great works first.';
  const c = colonyAt(w, id);
  if (!c?.focus) return 'It has to be good at something first.';
  if (rankAt(w, id) < 3) return `Takes a city of ${RANKS[3].at},000.`;
  if (workSite(w, id) || w.stations.some((s) => s.project?.kind === 'work' && s.project.focus === c.focus)) return 'Already under way.';
  if (w.works[c.focus]) return `${WORKS[c.focus].name} already stands.`;
  return Object.values(w.works).includes(id) ? 'One to a city.' : null;
}
export function raiseWork(w: World, id: SectorId): Refusal {
  const no = mayRaise(w, id) ?? short(w, TUNING.workCredits);
  if (no) return no;
  w.credits -= TUNING.workCredits;
  const { focus } = w.colonies[id]!;
  const s = makeStation(w, WORKS[focus!].name, 'player', id, -1, []);
  s.y -= 44;
  s.project = { kind: 'work', focus: focus!, need: fewer(TUNING.workGoods, spared(w, 'monument')), got: {} };
  return null;
}

/* ---------- gates and the Crown ---------- */

export const gateSite = (w: World, link: string): Station | undefined => w.stations.find((s) => s.project?.kind === 'gate' && s.project.link === link);
export const dormantAt = (w: World, sector: SectorId) => linksAt(w.galaxy, sector).filter((l) => l.dormant && !w.lit.includes(l.id));

export function gateTerms(w: World, link: string): { credits: number; goods: Partial<Stock> } {
  const inner = link === 'lantern|hollow';
  const k = spared(w, 'gate') * (w.origin === 'keeper' ? 2 / 3 : 1);
  const goods = Object.fromEntries(Object.entries(inner ? TUNING.gate : TUNING.outerGate).map(([g, n]) => [g, Math.round(n * k)]));
  return { credits: round50((inner ? TUNING.gateCredits : TUNING.outerGateCredits) * k), goods };
}

export function wakeGate(w: World, link: string): Refusal {
  const l = w.galaxy.links.find((k) => k.id === link);
  if (!l || w.lit.includes(link) || gateSite(w, link)) return 'Already under way.';
  const near = w.sectors[l.a]!.discovered ? l.a : l.b;
  if (!w.sectors[near]!.discovered) return 'Chart this system first.';
  const { credits, goods } = gateTerms(w, link);
  const no = short(w, credits);
  if (no) return no;
  w.credits -= credits;
  const s = makeStation(w, `Gate at ${nameOf(w, near)}`, 'player', near, -1, []);
  ({ x: s.x, y: s.y } = gateAt(w.galaxy, near, near === l.a ? l.b : l.a));
  s.project = { kind: 'gate', link, need: goods, got: {} };
  return null;
}

/** Buys the rival outright, crews and all. */
export function buyRival(w: World): Refusal {
  if (w.rival.bought) return 'They already work for you.';
  if (!has(w, 'buyout')) return 'Learn a hostile offer first.';
  const price = buyoutPrice(w);
  const no = short(w, price);
  if (no) return no;
  w.credits -= price;
  w.rival = { credits: 0, bought: true };
  for (const s of w.stations) if (s.owner === 'rival') {
    s.owner = 'player';
    refresh(w, s);
  }
  // Whatever they had on order is not coming.
  for (const s of w.stations) s.queue = s.queue.filter((o) => o.for !== 'rival');
  for (const s of w.ships) {
    if (s.owner !== 'rival') continue;
    dropJob(w, s);
    s.cargo = null;
    s.owner = 'player';
    s.name = freeName(w);
    s.pilot = { ...newPilot(w), level: 2 + lore(w, 'veteran'), xp: TUNING.pilotLevels[1 + lore(w, 'veteran')]! };
  }
  return null;
}

export const crownSite = (w: World) => w.stations.find((s) => isSite(s) && s.name === 'The Crown');

export function raiseCrown(w: World): Refusal {
  if (crownSite(w)) return 'Already under way.';
  if (!has(w, 'crown')) return 'Research the Crown first.';
  if (w.sectors.hollow!.owner !== 'player') return 'Hold Hollow Star first.';
  const no = short(w, TUNING.crownCredits);
  if (no) return no;
  w.credits -= TUNING.crownCredits;
  const s = makeStation(w, 'The Crown', 'player', 'hollow', -1, []);
  s.y += 44;
  s.project = { kind: 'crown', need: crownGoods(w), got: {} };
  return null;
}

/* ---------- research and politics ---------- */

export const GIFT = 5000;
export const giftWorth = (w: World, p: PowerId) => Math.round(6 * Math.max(0.2, 1 + lore(w, 'gift'))) * TEMPERS[w.powers[p].ruler.temper].gifts;
export function sendGift(w: World, p: PowerId): Refusal {
  if (w.powers[p].feud) return 'Settle the feud first.';
  const no = short(w, GIFT);
  if (no) return no;
  w.credits -= GIFT;
  shiftStanding(w, p, giftWorth(w, p));
  return null;
}

export const envoyCost = (w: World) => ({ credits: round50(6000 * spared(w, 'envoy')), insight: Math.max(1, Math.round(4 * spared(w, 'envoy'))) });
/** Pushes a quarrel one way or the other. Cooling a war shortens it. */
export function sendEnvoy(w: World, a: PowerId, b: PowerId, aim: 'cool' | 'stir'): Refusal {
  const r = relationOf(w, a, b);
  const cost = envoyCost(w);
  if (aim === 'stir' && !has(w, 'stir')) return 'Learn a word in the right ear first.';
  if (aim === 'stir' && r.war) return 'They are already fighting.';
  if (w.insight < cost.insight) return `Needs ${cost.insight} insight.`;
  if (aim === 'cool' && [a, b].some((p) => !trustedBy(w, p))) return `Both sides must trust you. Standing ${TUNING.trustedAt} needed.`;
  const no = short(w, cost.credits);
  if (no) return no;
  w.credits -= cost.credits;
  w.insight -= cost.insight;
  r.heat = Math.max(0, Math.min(100, r.heat + (aim === 'cool' ? -30 : 30)));
  return null;
}

export function declareFeud(w: World, p: PowerId, signals: Signal[]): Refusal {
  if (w.powers[p].feud) return 'You are already at war.';
  w.powers[p].feud = true;
  shiftStanding(w, p, -60);
  for (const r of w.relations) {
    // Their enemies are pleased to have the help.
    if (r.war && (r.a === p || r.b === p)) shiftStanding(w, r.a === p ? r.b : r.a, 10);
  }
  report(w, signals, 'war', `You are at war with the ${FACTIONS[p].short}.`);
  return null;
}

/* ---------- treaties and favours ---------- */

export function sign(w: World, p: PowerId, kind: TreatyId): Refusal {
  if (treaty(w, p, kind)) return 'Already signed.';
  if ((kind === 'embargo' || kind === 'defence') && !has(w, kind)) return `Learn ${STARS[kind]!.name.toLowerCase()} first.`;
  if (w.powers[p].feud) return 'Settle the feud first.';
  if (w.powers[p].standing < TREATIES[kind].at) return `They want to know you better first. Standing ${TREATIES[kind].at} needed.`;
  w.treaties.push(draft(w, p, kind));
  return null;
}
export const BREAK = 12;
export function breakTreaty(w: World, p: PowerId, kind: TreatyId): Refusal {
  const t = treaty(w, p, kind);
  if (!t) return 'Nothing to break.';
  w.treaties.splice(w.treaties.indexOf(t), 1);
  shiftStanding(w, p, -BREAK);
  return null;
}

/** Calls in a debt: money, knowledge, or their fleet. */
export function callFavour(w: World, p: PowerId, what: 'credits' | 'insight' | 'fleet', signals: Signal[]): Refusal {
  const power = w.powers[p];
  if (power.favours < 1) return 'They owe you nothing.';
  if (what === 'fleet') {
    const goal = plea(w, p);
    if (!goal) return 'There is nowhere for them to go.';
    Object.assign(power.fleet, { mode: 'attack', objective: goal, restUntil: 0 });
    report(w, signals, 'war', `The ${FACTIONS[p].short} are sending their fleet to ${nameOf(w, goal)}, because you asked.`, goal);
  } else w[what] += favourOf(w, what);
  power.favours--;
  return null;
}

/** Hands a system over. Your stations stay yours, on leased ground. */
export function cede(w: World, id: SectorId, p: PowerId, signals: Signal[]): Refusal {
  const s = w.sectors[id]!;
  if (s.owner !== 'player') return 'Not your system.';
  if (w.powers[p].feud) return 'Settle the feud first.';
  Object.assign(s, { owner: p, since: w.tick, claim: 0, claimant: null });
  shiftStanding(w, p, 20);
  signals.push({ type: 'capture', sector: id, by: p, from: 'player' });
  report(w, signals, 'peace', `${nameOf(w, id)} flies the flag of the ${FACTIONS[p].short}, by your leave.`, id);
  return null;
}

export const settlement = (w: World) => round50(12000 * spared(w, 'settle'));
export function settleFeud(w: World, p: PowerId, signals: Signal[]): Refusal {
  const cost = settlement(w);
  const no = short(w, cost);
  if (no) return no;
  w.credits -= cost;
  w.powers[p].feud = false;
  w.powers[p].standing = Math.max(w.powers[p].standing, -10);
  report(w, signals, 'peace', `The ${FACTIONS[p].short} have accepted your terms.`);
  return null;
}

export function answerStory(w: World, choice: number): Refusal {
  if (!w.story) return null;
  const option = STORIES[w.story.id]?.choices[choice];
  if (!option) return 'No such answer.';
  const no = option.cost ? short(w, option.cost) : null;
  if (no) return no;
  if (option.cost) w.credits -= option.cost;
  option.take(w, w.story.sector);
  w.story = null;
  return null;
}

/** Whether a yard of the player's takes orders from anyone else. */
export function openYard(w: World, stationId: number, open: boolean): void {
  const s = stationById(w, stationId);
  if (s?.owner !== 'player') return;
  s.open = open;
  // Shutting the door on work nobody has started. They are told, and go elsewhere.
  if (!open) s.queue = s.queue.filter((o) => o.for === 'player');
}

export { cancelOrder, orderShips, orderWarships, pilotCost } from './yards';
export { aimFor, decide, forgo, research } from './study';
export { overrun };
