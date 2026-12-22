/**
 * Plays the game headless with a plain bot and prints when it hits each milestone.
 * Usage: npm run balance -- [seed] [hours] [style] [origin] [verbose]
 * Styles: trader (Exchange), builder (Crown, few stations), diplomat (Concord), warlord (Dominion), slayer (Dawn), privateer, idle.
 */
import { FACTIONS, MODULES, MOST_MARKS, specsFor, POWERS, TUNING, WARES, WARE_IDS, isWarship } from '../src/sim/data';
import { buys, findDeals, hostileTo, sells, isPower, relationOf, trustedBy } from '../src/sim/economy';
import { RANKS, rankAt, roomAt } from '../src/sim/colonies';
import * as cmd from '../src/sim/commands';
import { berthsOf, offerFor, workersOf } from '../src/sim/crew';
import { scarcest } from '../src/sim/rival';
import { orderPrice, pending, yardsFor } from '../src/sim/yards';
import { TREATIES, treaty } from '../src/sim/rulers';
import { incomeRate, marketShare, overheadOf, step, wagesOf } from '../src/sim/step';
import { STORIES } from '../src/sim/stories';
import { STARS, STAR_IDS, closed, mayLight, routeTo, starCost } from '../src/sim/stars';
import { upNext } from '../src/sim/study';
import { campaignFoes, drillFor, pointless } from '../src/sim/fleets';
import { slotsOf } from '../src/sim/tech';
import type { FactionId, ModuleId, OriginId, Signal, Station, Stock, TreatyId } from '../src/sim/types';
import { heldBy, strength, warshipsOf } from '../src/sim/war';
import { createWorld } from '../src/sim/world';

const seed = Number(process.argv[2] ?? 1);
const hours = Number(process.argv[3] ?? 3);
const style = process.argv[4] ?? 'trader';
const origin = (process.argv[5] ?? { warlord: 'privateer', slayer: 'privateer', privateer: 'privateer', diplomat: 'heir', builder: 'steward' }[style] ?? 'captain') as OriginId;
const verbose = process.argv[6] === 'verbose';
const armed = ['warlord', 'slayer', 'privateer'].includes(style);

const w = createWorld(seed, origin);
const marks: string[] = [];
const seen = new Set<string>();
const mark = (key: string) => {
  if (seen.has(key)) return;
  seen.add(key);
  marks.push(`${(w.tick / 60).toFixed(0).padStart(4)}m  ${key}  (${Math.round(w.credits)} cr, ${Math.round(incomeRate(w))}/min, ${Math.round(w.insight)} insight)`);
};

/** What to build next, in order: raw goods first, then whatever sells for most. */
const WISH: ModuleId[] = ['smelter', 'observatory', 'refinery', 'farm', 'fab', 'habitat', 'observatory', 'platers', 'civilyard', 'machine', 'engine', 'habitat', 'atelier', 'lens', 'clinic', 'fab', 'foundry', 'polymer', 'emitter', 'habitat', 'platers'];
/** The road each style takes through the stars. What is left of the insight goes to whatever is nearest. */
const ROAD: Record<string, string[]> = {
  trader: ['holds', 'brokers', 'ledgers', 'lean', 'machine', 'civilyard', 'engine', 'exchange', 'buyout', 'lens', 'emitter', 'insurance', 'hub', 'annex', 'oneledger', 'timetable'],
  builder: ['welcome', 'atelier', 'lean', 'machine', 'laboratory', 'crown', 'lens', 'polymer', 'clinic', 'specs', 'annex', 'engine', 'citadel', 'cathedral'],
  diplomat: ['envoys', 'clerks', 'laboratory', 'holds', 'brokers', 'council', 'etiquette', 'summit', 'amnesty', 'neutral'],
  warlord: ['raids', 'drydock', 'foundry', 'bastion', 'lancers', 'campaigns', 'logistics', 'tenders', 'wings2', 'machine', 'cruisers', 'siegetrain', 'lean', 'veterans', 'bigships'],
  slayer: ['raids', 'drydock', 'foundry', 'lancers', 'campaigns', 'tenders', 'wings2', 'logistics', 'swarmlore', 'choirwatch', 'machine', 'cruisers', 'veterans'],
  privateer: ['raids', 'drydock', 'smuggling', 'cutters', 'ghostcrews', 'foundry', 'blockades', 'logistics', 'marque', 'runners', 'blackflag'],
  idle: [],
};
/** Aims for one thing at a time, answers forks as they come, and never sits on insight. */
function study(): void {
  const next = upNext(w);
  if (next?.asks) return cmd.decide(w, next.id, ((seed + next.id.length) % 2) as 0 | 1);
  if (next && closed(w, next.id) !== 'taught') return;
  if (next) cmd.forgo(w, next.id);
  const goal = ROAD[style]!.find((id) => !w.tech.includes(id) && closed(w, id) === null && routeTo(w, id));
  const near = goal ?? STAR_IDS.filter((id) => mayLight(w, id) && STARS[id]!.kind !== 'key').sort((a, b) => starCost(w, a) - starCost(w, b))[0];
  if (near) cmd.aimFor(w, near);
}

/** Tall styles put their money into the stations they have. NO_CREW plays without any of this, to compare. */
function crew(stations: Station[]): void {
  if (process.env.NO_CREW) return;
  const tall = style === 'builder' || style === 'diplomat' ? 1 : 0;
  for (const s of stations) {
    if (!s.modules.length) continue;
    const m = s.manager;
    if (!m) {
      const best = [...w.hands].sort((a, b) => b.level - a.level)[0];
      if (best && w.credits > cmd.managerFee(w, best) * 2 && cmd.hireManager(w, s.id, best.name) === null) mark(`manager ${stations.filter((x) => x.manager).length}`);
      continue;
    }
    const offer = offerFor(m);
    if (offer) { cmd.choosePerk(w, s.id, offer[w.tick % 2]!); mark(`manager at level ${m.level}`); }
    if (workersOf(w, s).length < Math.min(berthsOf(w, s), 2 + tall)) {
      const free = cmd.playerShips(w).filter((k) => k.pilot && k.post === undefined);
      if (free.length > 2) cmd.postShip(w, free[free.length - 1]!.id, s.id);
    }
    if (s.project || w.credits < 40000 / (1 + tall)) continue;
    if (!cmd.mayExpand(w, s) && w.credits > cmd.expandCost(w, s) * 1.5) { if (cmd.expand(w, s.id) === null) mark(`expanded to size ${(s.size ?? 0) + 1}`); }
    else {
      const at = s.modules.findIndex((x) => (x.mark ?? 0) < MOST_MARKS);
      if (at >= 0 && w.credits > cmd.upgradeTerms(w, s, s.modules[at]!).credits * 2 && cmd.upgradeModule(w, s.id, at, specsFor(s.modules[at]!.id)[w.tick % 2]) === null) mark(`improved to mark ${(s.modules[at]!.mark ?? 0) + 1}`);
    }
  }
}

let lastScout = -1;
function bot(): void {
  const ships = cmd.playerShips(w);
  const idle = ships.find((s) => !s.pilot && s.phase === 'idle');
  const unseen = cmd.scoutable(w);
  if (idle) {
    const eager = ships.length > 1 || (w.stats.trips >= 3 && w.stats.trips % 3 === 0 && seen.size < 40 && lastScout !== w.stats.trips);
    if (unseen[0] && eager && !idle.cargo) lastScout = w.stats.trips;
    if (unseen[0] && eager && !idle.cargo) cmd.scout(w, idle.id, unseen[0]);
    else {
      const d = findDeals(w, idle, 1)[0];
      if (d) cmd.trade(w, idle.id, d.ware, d.from.id, d.to.id);
    }
  }
  if (w.story) {
    const { choices } = STORIES[w.story.id]!;
    if (cmd.answerStory(w, 0)) cmd.answerStory(w, choices.length - 1);
  }
  study();
  const lit = w.tech.filter((id) => STARS[id]).length;
  for (const n of [5, 10, 20, 40, 60, 80, 100, 120, 150, 180, 210]) if (lit >= n) mark(`${n} stars lit`);
  // Nobody left without a pilot: one of the others makes the trip.
  if (!idle && unseen[0] && ships.length > 3 && !ships.some((s) => !s.pilot || s.phase === 'scouting')) { const go = ships.find((s) => s.phase === 'idle' && !s.cargo); if (go) cmd.scout(w, go.id, unseen[0]); }
  const discovered = Object.values(w.sectors).filter((s) => s.discovered).length;
  for (const n of [4, 10, 20, 24, 30]) if (discovered >= n) mark(`charted ${n}`);
  // Keep one ship without a pilot while there is still something to find.
  const keep = unseen.length && ships.length > 1 ? 1 : 0;
  const unpiloted = ships.filter((s) => !s.pilot);
  if (unpiloted.length > keep && cmd.hirePilot(w, unpiloted[0]!.id) === null) mark(`pilot ${ships.filter((s) => s.pilot).length}`);
  const stations = cmd.playerStations(w);
  const want = Math.min(34, 3 + stations.length * 2);
  const coming = pending(w, 'player').length;
  for (const n of [2, 3, 5, 10, 20, 30]) if (ships.length >= n) mark(`ship ${n}`);
  if (ships.length + coming < want && coming < 3) {
    const yard = yardsFor(w)[0];
    const big = ships.length > 4 && yard && w.credits > orderPrice(w, yard, 'hauler') * 1.4;
    if (yard) cmd.orderShips(w, big ? 'hauler' : 'freighter', 1, ships.length > 2 ? { task: { order: 'free' } } : {});
    return;
  }
  if (style === 'trader' && w.tech.includes('buyout') && !w.rival.bought && stations.length > 5 && cmd.buyRival(w) === null) mark('bought the rival');
  const sites = w.stations.filter((s) => s.owner === 'player' && ((s.project && !['work', 'crown', 'gate'].includes(s.project.kind)) || s.queue.length)).length;
  if (stations.length && !w.lit.includes('lantern|hollow')) {
    if (!cmd.gateSite(w, 'lantern|hollow')) {
      if (cmd.wakeGate(w, 'lantern|hollow') === null) mark('inner gate started');
      else if (stations.length >= 2) return;
    }
  } else if (w.sectors.hollow!.discovered && w.sectors.hollow!.owner === null) {
    if (!stations.some((s) => s.sector === 'hollow') && cmd.buildStation(w, 'hollow', 'mine') === null) mark('hollow station placed');
    return;
  }
  if (!armed && style !== 'trader' && w.tech.includes('crown') && w.sectors.hollow!.owner === 'player' && !cmd.crownSite(w) && w.crown < TUNING.crown.length) {
    if (cmd.raiseCrown(w) === null) mark('crown started');
    return;
  }
  const outer = w.galaxy.links.find((l) => l.dormant && l.id !== 'lantern|hollow' && !w.lit.includes(l.id) && w.sectors[l.a]!.discovered);
  if (outer && w.lit.includes('lantern|hollow') && stations.length >= 5 && !cmd.crownSite(w) && !w.stations.some((s) => s.project?.kind === 'gate')) if (cmd.wakeGate(w, outer.id) === null) mark(`outer gate started`);

  // Tall or wide: what an extra station adds has to beat what it costs to run.
  const most = style === 'trader' ? 60 : style === 'builder' ? 12 : 24;
  if (sites < (style === 'trader' && w.credits > 200000 ? 6 : 2)) {
    const grow = stations.find((s) => !s.project && s.modules.length && s.modules.length < slotsOf(w, s));
    if (armed && stations.length >= 2 && !stations.some((s) => s.modules.some((m) => m.id === 'drydock') || s.project?.module === 'drydock')) {
      const at = stations.find((s) => !s.project && s.modules.length && s.modules.length < 4);
      if (at && cmd.addModule(w, at.id, 'drydock') === null) mark('drydock placed');
      return;
    }
    // Every other module answers a shortage, the way a player reading the Economy panel would.
    const built = stations.reduce((n, s) => n + s.modules.length, 0);
    const can = WISH.filter((id) => !cmd.untaught(w, id));
    const next = (built % 2 ? scarcest(w).map(([, id]) => id).find((id) => !cmd.untaught(w, id)) : undefined) ?? can[Math.floor(built / 2) % can.length]!;
    // Homes first where the player holds the system: the Crown needs a city around Hollow Star.
    const homes = (id: string) => stations.filter((s) => s.sector === id).reduce((n, s) => n + s.modules.filter((m) => m.id === 'habitat').length + Number(s.project?.module === 'habitat'), 0);
    const bare = heldBy(w, 'player').find((id) => homes(id) < (id === 'hollow' || (armed && id === heldBy(w, 'player')[0]) || (armed && w.tick > 14400) ? 3 : 1) && stations.some((s) => s.sector === id));
    if (bare && stations.length >= 2) {
      const at = stations.find((s) => s.sector === bare && !s.project && s.modules.length && !cmd.addModule(w, s.id, 'habitat'));
      if (at || stations.some((s) => s.sector === bare && s.project)) return;
      if (!cmd.mayBuildIn(w, bare)) cmd.buildStation(w, bare, 'habitat');
    } else if (grow && stations.length >= 2) cmd.addModule(w, grow.id, next);
    else if (stations.length < most) {
      const spots = Object.keys(w.sectors).filter((id) => !cmd.mayBuildIn(w, id)).sort((a, b) => Number(w.sectors[b]!.owner === null) - Number(w.sectors[a]!.owner === null));
      // Wherever it can dig, if it digs. A known spot for something else beats waiting.
      const id = spots.find((x) => !cmd.moduleFits(w, x, next)) ?? spots[0];
      if (id && cmd.buildStation(w, id, next) === null) mark(`station ${stations.length + 1} placed in ${w.galaxy.sectors[id]!.name}`);
    }
  }
  for (const s of w.stations) if (s.owner === 'player' && s.modules.length && !s.project) mark('station open');
  for (const id of heldBy(w, 'player')) {
    const c = w.colonies[id];
    if (!c) continue;
    if (!c.focus) cmd.setFocus(w, id, armed ? 'stronghold' : (['works', 'market', 'archive'] as const)[id.length % 3]!);
    if ((style !== 'builder' || w.crown >= TUNING.crown.length) && !cmd.raiseWork(w, id)) mark(`great work begun: ${c.focus}`);
    if (!c.governor && w.court[0]) cmd.appoint(w, id, w.court[0].name);
    for (let r = 1; r <= rankAt(w, id); r++) mark(`${RANKS[r]!.name} ${w.galaxy.sectors[id]!.name}`);
  }
  crew(stations);
  const builds = sites > 0;
  ships.forEach((s, i) => cmd.setOrder(w, s.id, (builds || cmd.crownSite(w)) && i % 2 === 0 ? 'build' : 'free'));

  // Give rulers what they want when it is cheap, and call in what they owe.
  for (const p of POWERS) {
    const { favours, standing, feud, strain } = w.powers[p];
    if (favours && cmd.callFavour(w, p, style === 'diplomat' ? 'insight' : 'credits', []) === null) mark(`first favour called in`);
    if (strain >= 100 && cmd.dictate(w, p, style === 'warlord' ? 'system' : 'tribute', []) === null) mark(`${p} signed our peace`);
    if (armed || feud) continue;
    for (const k of ['ports', 'supply', ...(style === 'diplomat' ? ['defence'] : [])] as TreatyId[]) if (standing >= TREATIES[k].at && !treaty(w, p, k) && cmd.sign(w, p, k) === null) mark(`signed ${k}`);
  }
  if (armed) {
    const navy = cmd.navyShips(w);
    const dock = stations.find((s) => s.modules.some((m) => m.id === 'drydock'));
    const homeWing = w.navy.wings[0]!;
    // A wing with some of everything that can be built, a little larger as the company grows.
    const n = Math.min(3, 1 + Math.floor(w.tick / 5400));
    const some = style === 'privateer' ? { cutter: 3 * n, frigate: 2 * n } : { frigate: 3 * n, lancer: 2 * n, destroyer: n, cutter: n, tender: Math.min(2, n), cruiser: Math.max(0, n - 1) };
    if (dock) cmd.setRoll(w, homeWing.id, some, true);
    for (const x of w.navy.wings) {
      const drill = drillFor(x.commander);
      if (drill) cmd.chooseDrill(w, x.id, drill[w.tick % 2]!);
    }
    if (navy.length) mark('first warship');
    const nests = w.stations.filter((s) => s.owner === 'swarm');
    const [home] = w.navy.wings;
    if (style === 'privateer' && navy.length >= 2) {
      const mark2 = POWERS.filter((p) => heldBy(w, p).some((id) => w.sectors[id]!.discovered)).sort((a, b) => strength(warshipsOf(w, a)) - strength(warshipsOf(w, b)))[0];
      const at = mark2 && heldBy(w, mark2).find((id) => w.sectors[id]!.discovered && !w.galaxy.sectors[id]!.core);
      // Raid the weakest until it signs, then the next.
      if (at && w.tick % 1200 === 0) cmd.stationNavy(w, at);
      if (mark2 && navy.length >= 12 && !w.powers[mark2].feud && w.stats.prizes > 120) { cmd.declareFeud(w, mark2, []); mark('feud declared'); }
      if (home!.order !== 'raid') cmd.orderWing(w, home!.id, 'raid');
      if (w.stats.prizes) mark('first prize');
      if (w.stats.prizes >= 100) mark('100 prizes');
      if (w.pirates.terms !== 'kin' && cmd.dealWithPirates(w, 'kin') === null) mark('bought in with the pirates');
    } else if (style === 'slayer' && navy.length >= 8) {
      // Nests first, then whatever is still dark.
      const goal = nests.map((s) => s.sector).find((id) => w.sectors[id]!.discovered) ?? heldBy(w, 'swarm').find((id) => w.sectors[id]!.discovered) ?? cmd.scoutable(w).find((id) => w.galaxy.sectors[id]!.region === 'dark');
      if (campaignFoes(w).includes('swarm') && !pointless(w, 'campaign', home!.at)) { if (home!.foe !== 'swarm' && cmd.startCampaign(w, home!.id, 'swarm') === null) mark('campaign against the Swarm'); }
      else if (goal && w.sectors[home!.at]!.owner !== 'swarm') cmd.stationNavy(w, goal);
      if (nests.length < 2) mark('burned a nest');
      if (!nests.length) mark('burned the last nest');
    } else if (style === 'warlord' && navy.length >= 9) {
      const rich = POWERS.filter((p) => heldBy(w, p).some((id) => w.sectors[id]!.discovered && !w.galaxy.sectors[id]!.core));
      const foe = rich.find((p) => w.powers[p].feud) ?? rich.sort((a, b) => strength(warshipsOf(w, a)) - strength(warshipsOf(w, b)))[0] ?? [...POWERS].sort((a, b) => strength(warshipsOf(w, a)) - strength(warshipsOf(w, b)))[0]!;
      const goal = Object.keys(w.sectors).find((id) => w.sectors[id]!.discovered && !w.galaxy.sectors[id]!.core && (w.sectors[id]!.owner === foe || w.sectors[id]!.owner === null || w.sectors[id]!.owner === 'swarm'));
      if (home!.order === 'campaign') { /* It finds its own way. */ }
      else if (w.powers[foe].feud && !pointless(w, 'campaign', home!.at) && campaignFoes(w).includes(foe)) { if (cmd.startCampaign(w, home!.id, foe) === null) mark(`campaign against ${foe}`); }
      else if (goal && w.sectors[w.navy.wings[0]!.at]!.owner !== foe) {
        if (w.sectors[goal]!.owner === foe && !w.powers[foe].feud) { cmd.declareFeud(w, foe, []); mark('feud declared'); }
        cmd.stationNavy(w, goal);
      }
    }
  }
  if (style === 'diplomat' && w.tick % 60 === 0) {
    for (const p of POWERS) if (w.powers[p].standing < TUNING.friendAt + 5 && w.credits > 25000) cmd.sendGift(w, p);
    for (const r of w.relations) if ((r.war || r.heat > 60) && trustedBy(w, r.a) && trustedBy(w, r.b) && w.credits > 20000) cmd.sendEnvoy(w, r.a, r.b, 'cool');
  }
}

const started = performance.now();
const log: string[] = [];
const use: Record<string, Stock> = {};
let fights = 0;
let shots = '';
let learned = 0;
let before = 0;
let goods = '';
for (let t = 0; t < hours * 3600; t++) {
  const signals: Signal[] = [];
  before = w.insight;
  step(w, signals);
  learned += Math.max(0, w.insight - before);
  for (const s of signals) {
    if (s.type === 'capture') {
      fights++;
      if (s.from === 'player') mark('lost a system');
      if (s.by === 'player' && s.from) mark(`took a system from ${s.from}`);
    }
    if (s.type === 'ignite') mark(`LIT ${s.link} by ${s.by}`);
    if (s.type === 'victory') mark(`VICTORY ${s.id}`);
    if (s.type === 'crown') mark(`crown stage ${s.stage}`);
    if (s.type === 'event' && ['peace', 'swarm'].includes(s.event.kind)) log.push(`${(w.tick / 60).toFixed(0)}m ${s.event.text}`);
    if (s.type === 'event' && / are at war\.$/.test(s.event.text)) log.push(`${(w.tick / 60).toFixed(0)}m ${s.event.text}`);
  }
  if (w.tick % 60 === 0) for (const [k, stock] of Object.entries(w.ledger[w.ledger.length - 1]!)) {
    const sum = (use[k] ??= Object.fromEntries(WARE_IDS.map((x) => [x, 0])) as Stock);
    for (const x of WARE_IDS) sum[x] += stock[x];
  }
  if (w.tick % 3600 === 0) {
    const last = w.ledger.slice(-30);
    const per = (use: 'made' | 'short') => (k: (typeof WARE_IDS)[number]) => last.reduce((n, f) => n + f[use][k], 0) / last.length;
    const used = (k: (typeof WARE_IDS)[number]) => last.reduce((n, f) => n + f.people[k] + f.industry[k] + f.building[k] + f.war[k], 0) / last.length;
    const fill = (k: (typeof WARE_IDS)[number], who: typeof buys) => { const at = w.stations.filter((s) => who(s, k)); return Math.round((100 * at.reduce((n, s) => n + s.stock[k] / s.cap[k], 0)) / Math.max(1, at.length)); };
    goods += `${w.tick / 3600}h ${WARE_IDS.map((k) => `${k} ${per('made')(k).toFixed(1)}-${used(k).toFixed(1)} short ${per('short')(k).toFixed(1)} shelf ${fill(k, sells)}/${fill(k, buys)}`).join(' | ')}\n   haulers ${[...POWERS, 'free' as const].map((p) => `${p.slice(0, 3)} ${w.ships.filter((s) => s.owner === p && !isWarship(s.kind)).length}+${pending(w, p).length}`).join(' ')}, sold by us ${w.stats.sold}\n`;
  }
  if (w.tick % 1800 === 0) {
    const owners = (['compact', 'wrights', 'orchid', 'choir', 'swarm', 'player'] as FactionId[]).map((f) => `${f.slice(0, 3)} ${heldBy(w, f).length}s ${warshipsOf(w, f).length}w${isPower(f) ? ` ${Math.round(w.powers[f].treasury / 1000)}k sup${Math.round(w.powers[f].fleet.supply * 100)}` : ''}`).join(' | ');
    shots += `${(w.tick / 60).toFixed(0).padStart(4)}m ${owners} | ${Math.round(incomeRate(w))}/min | ${(learned / 30).toFixed(1)} insight | ${heldBy(w, 'player').map((id) => { const c = w.colonies[id]; return c ? `${id} ${c.people.toFixed(0)}/${roomAt(w, id)} fed ${c.fed.toFixed(1)}` : id; }).join(', ')}\n`;
  }
  if (w.tick % 1800 === 0) learned = 0;
  if (w.tick % 4 === 0 && style !== 'idle') bot();
}
const ms = performance.now() - started;
console.log(`\n=== seed ${seed}, ${hours}h, ${style}: ${ms.toFixed(0)} ms (${((ms * 1000) / w.tick).toFixed(0)} us/tick)`);
console.log(marks.join('\n'));
console.log(shots + `end: ${Math.round(w.credits)} cr, ${w.stats.trips} trips, ${w.stats.contracts} contracts, ${cmd.playerShips(w).length} ships, ${cmd.playerStations(w).length} stations, standing ${POWERS.map((p) => Math.round(w.powers[p].standing)).join('/')}, captures ${fights}, prizes ${w.stats.prizes}, share ${Math.round(marketShare(w) * 100)}%, overhead ${overheadOf(w)}, wages ${wagesOf(w)}, workers ${w.ships.filter((s) => s.post !== undefined).length}, manager levels ${cmd.playerStations(w).map((s) => s.manager?.level ?? '-').join('')}, sizes ${cmd.playerStations(w).map((s) => s.size ?? 0).join('')}, marks ${cmd.playerStations(w).reduce((n, s) => n + s.modules.reduce((k, m) => k + (m.mark ?? 0), 0), 0)}, quirks ${w.quirks}`);
console.log(goods);
if (verbose) console.log(`per minute: ${WARE_IDS.map((x) => `${x} +${(use.made![x] / hours / 60).toFixed(0)} (ppl ${(use.people![x] / hours / 60).toFixed(0)} ind ${(use.industry![x] / hours / 60).toFixed(0)} war ${(use.war![x] / hours / 60).toFixed(1)} bld ${(use.building![x] / hours / 60).toFixed(0)})`).join('; ')}`);
for (const s of w.stations) if (s.owner === 'player' && s.project) console.log(`building ${s.name} in ${s.sector}: ${WARE_IDS.filter((k) => s.project!.need[k]).map((k) => `${k} ${Math.round(s.project!.got[k] ?? 0)}/${s.project!.need[k]} (+${s.incoming[k]})`).join(', ')}`);
if (verbose) {
  console.log(log.join('\n'));
  for (const s of w.stations) console.log(`${s.name.padEnd(20)} ${w.galaxy.sectors[s.sector]!.name.padEnd(15)} ${s.owner.padEnd(8)} ${WARE_IDS.filter((x) => s.cap[x]).map((x) => `${x} ${Math.round(s.stock[x])}/${s.cap[x]}`).join('  ')}  ${s.modules.map((m) => m.id + (m.running ? '+' : '-')).join(' ')}`);
}
void [FACTIONS, MODULES, WARES, hostileTo, relationOf];
if (process.env.WORLD_OUT) (await import('node:fs')).writeFileSync(process.env.WORLD_OUT, JSON.stringify(w));
