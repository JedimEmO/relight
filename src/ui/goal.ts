import type { Game, PanelId, Selection } from '../game';
import type { World } from '../sim/types';
import * as cmd from '../sim/commands';
import { RANKS, WORKS, rankAt } from '../sim/colonies';
import { workersOf } from '../sim/crew';
import { FACTIONS, POWERS, SHIP_STATS, TUNING } from '../sim/data';
import { marketShare, peaceNeeded } from '../sim/step';
import { has } from '../sim/tech';
import { heldBy } from '../sim/war';
import { pending } from '../sim/yards';

/** What to do next. `beckon` names the control on screen that would do it. */
export interface Goal { text: string; why: string; select?: Selection; panel?: PanelId; star?: string; beckon?: string }

export const GATE = 'lantern|hollow';

/** Panels turn up when there is something in them. */
export function unlocked({ world: w, wardrobe }: Game): PanelId[] {
  const met = Object.values(w.sectors).some((s) => s.discovered && s.owner && s.owner !== 'free' && s.owner !== 'player');
  const ids: [PanelId, boolean][] = [
    ['company', true], ['economy', w.stats.trips > 0], ['research', w.insight > 0 || w.tech.length > 1], ['powers', met],
    ['navy', cmd.playerStations(w).length > 0 || cmd.navyShips(w).length > 0 || w.hive.awake], ['endings', w.lit.includes(GATE) || w.victory.length > 0],
    ['finery', w.stats.revenue >= 20_000 || w.finery.own.length > 0 || wardrobe.finished.length > 0],
  ];
  return ids.filter(([, on]) => on).map(([id]) => id);
}

/** The ending this company is heading for, judged by what it has done so far, and the next step on that road. */
export function leaning(w: World): Goal | null {
  const friends = POWERS.filter((p) => w.powers[p].standing >= TUNING.friendAt);
  const held = heldBy(w, 'player').length;
  const nests = w.stations.filter((s) => s.owner === 'swarm').length;
  const share = marketShare(w);
  const cold = POWERS.find((p) => !friends.includes(p));
  const roads: [number, Goal][] = [
    [share / TUNING.exchange, w.rival.bought
      ? { text: `Make half of everything. You make ${Math.round(share * 100)}%`, why: 'More stations, and more modules in the ones you have. The Economy panel shows what is short.', panel: 'economy' }
      : has(w, 'buyout') ? { text: 'Buy out Palehand', why: 'Nobody can own the market while somebody else is in it.', panel: 'company' } : { text: 'Learn to buy out a rival', why: 'There is a star for it, among the Scales.', panel: 'research', star: 'buyout' }],
    [held / TUNING.dominion, { text: `Hold ${TUNING.dominion} systems. You hold ${held}`, why: 'Settle what is empty, and wear a power down until it signs a system over.', panel: 'navy' }],
    [friends.length / 4, cold
      ? { text: `Win over the ${FACTIONS[cold].short}`, why: 'They are the ones who do not count you a friend yet. Deliveries, treaties and what their ruler wants all help.', panel: 'powers' }
      : { text: `Keep the peace for ${peaceNeeded(w)} minutes`, why: 'Envoys cool a quarrel before it becomes a war.', panel: 'powers' }],
    [w.stats.prizes / TUNING.toll, w.pirates.terms !== 'kin'
      ? { text: 'Buy in with the pirates', why: 'Raiders who mean it have a chair at the haven.', panel: 'endings' }
      : { text: `Take ${TUNING.toll} cargoes. You have taken ${w.stats.prizes}`, why: 'And wear two powers down until they sign your peace.', panel: 'navy' }],
    // Two nests at the start of every game, and warships are the only answer to them.
    [w.hive.awake && nests < 2 ? 0.7 : 0, { text: nests ? 'Burn the last nest' : 'Light the dark systems', why: nests ? 'The Swarm grows from it. Send the fleet.' : 'Nothing is left to come through. Every dead gate can burn.', panel: 'endings' }],
  ];
  const [near, goal] = roads.reduce((a, b) => (b[0] > a[0] ? b : a));
  return near >= 0.4 ? goal : null;
}

export function goalFor(game: Game): Goal | null {
  const w = game.world;
  const ships = cmd.playerShips(w);
  const first = ships[0]!;
  const helm = ships.find((s) => !s.pilot);
  const picked = (id: number) => game.selection?.kind === 'ship' && game.selection.id === id;
  if (w.stats.trips === 0) {
    if (first.phase !== 'idle') return { text: `${first.name} is on its way`, why: 'Follow it, or look around the port. Drag to move the map and scroll to zoom.' };
    return picked(first.id)
      ? { text: 'Pick a deal', why: 'You pay for the goods when they sell, so you cannot go broke.', beckon: 'deal' }
      : { text: 'Make your first delivery', why: `Start by selecting your ship, ${first.name}.`, select: { kind: 'ship', id: first.id }, beckon: 'ship' };
  }
  const unseen = cmd.scoutable(w);
  if (!ships.some((s) => s.pilot)) {
    if (w.stats.trips >= 2 && Object.values(w.sectors).filter((s) => s.discovered).length < 3 && unseen.length) {
      return { text: 'Chart a neighbouring system', why: 'More stations mean better deals, and pilots need them. Any system marked Uncharted will do.', select: { kind: 'sector', id: unseen[0]! }, beckon: 'uncharted' };
    }
    return w.credits >= cmd.pilotCost(w)
      ? { text: 'Hire a pilot', why: 'A pilot trades around the clock, even while you are away.', select: { kind: 'ship', id: first.id }, beckon: 'pilot' }
      : { text: 'Earn enough to hire a pilot', why: 'A pilot finds and flies deals without you.', select: { kind: 'ship', id: first.id } };
  }
  if (w.tech.length < 2 && !w.plan.length && w.insight >= 5) return { text: 'Light your first star', why: 'Charting, contracts and strange encounters earn insight. Pick a star next to one that burns, or plan a way to one far off.', panel: 'research', beckon: 'research' };
  const coming = pending(w, 'player')[0];
  if (ships.length < 3 && coming) return { text: `Your ${SHIP_STATS[coming.kind].name.toLowerCase()} is being built`, why: 'It takes hull plate, engines and machinery. The yard has to get them first, like everybody else.', panel: 'company' };
  if (ships.length < 3) return { text: `Grow to three ships`, why: 'Powers are at war, and short of nearly everything.', panel: 'company', beckon: 'buy' };
  const charted = Object.values(w.sectors).filter((s) => s.discovered).length;
  if (unseen.length && charted < 14) {
    return { text: 'Chart more of the map', why: `Your pilots trade with every station you have found.${helm ? ` ${helm.name} has no pilot, so it has the time.` : ' One of them can take the detour.'}`, select: { kind: 'sector', id: unseen[0]! }, beckon: 'uncharted' };
  }
  const stations = cmd.playerStations(w);
  if (!stations.length) return { text: 'Build your first station', why: 'Pick a system with something to dig, or build at Lantern Rest. Powers lease space to those they trust.', select: { kind: 'sector', id: 'lantern' }, beckon: 'build' };
  const open = stations.filter((s) => s.modules.length);
  const led = open.find((s) => s.manager);
  if (open[0] && !led && w.hands.length) return { text: `Find somebody to run ${open[0].name}`, why: 'A manager puts ships to work for the station, and learns as it grows.', select: { kind: 'station', id: open[0].id }, beckon: 'manager' };
  if (led && open.length < 4 && !open.some((s) => workersOf(w, s).length)) return { text: `Give ${led.manager!.name} a ship`, why: 'Post one at the station, under Crew. It fetches what runs low and sells what piles up.', select: { kind: 'station', id: led.id }, beckon: 'workers' };
  if (!w.lit.includes(GATE)) {
    return cmd.gateSite(w, GATE)
      ? { text: 'Feed the gate', why: 'Order some pilots to “My stations”. They bring fuel, alloy and circuits.', select: { kind: 'gate', link: GATE, at: 'lantern' } }
      : { text: 'Find out about the dead gate', why: 'It has hung over Lantern Rest all this time.', select: { kind: 'gate', link: GATE, at: 'lantern' } };
  }
  if (!w.sectors.hollow!.discovered) return { text: 'See what is on the other side', why: 'Send a ship without a pilot through the gate.', select: { kind: 'sector', id: 'hollow' }, beckon: 'uncharted' };
  if (w.sectors.hollow!.owner !== 'player') return { text: 'Settle Hollow Star', why: 'The richest fields anywhere, and nobody else has a claim.', select: { kind: 'sector', id: 'hollow' }, beckon: 'build' };
  if (heldBy(w, 'player').some((id) => w.sectors[id]!.claimant && w.sectors[id]!.claimant !== 'player')) return { text: 'One of your systems is being taken', why: 'Warships can hold it. So can a bastion with arms on its shelf.', panel: 'navy' };
  const small = heldBy(w, 'player').find((id) => rankAt(w, id) >= 1 && !w.colonies[id]!.focus) ?? heldBy(w, 'player').find((id) => rankAt(w, id) >= 2 && !w.colonies[id]!.governor);
  if (small) return { text: `Decide what becomes of ${w.galaxy.sectors[small]!.name}`, why: rankAt(w, small) >= 2 ? 'It is a town now, and it wants a governor.' : 'Enough people live there for it to be good at something.', select: { kind: 'sector', id: small } };
  if (!heldBy(w, 'player').some((id) => rankAt(w, id) >= 2)) return { text: 'Grow a town', why: 'People move to your own systems if there is a habitat, and food, fuel and circuits to run it.', select: { kind: 'sector', id: heldBy(w, 'player').sort((a, b) => w.colonies[b]!.people - w.colonies[a]!.people)[0]! } };
  const great = heldBy(w, 'player').find((id) => cmd.mayRaise(w, id) === null);
  if (great && !Object.keys(w.works).length) return { text: `Raise ${WORKS[w.colonies[great]!.focus!].name}`, why: `${w.galaxy.sectors[great]!.name} is a city now, and a city can build one thing nobody else has.`, select: { kind: 'sector', id: great } };
  if (w.victory.length) return null;
  const road = leaning(w);
  if (road && !w.crown && !cmd.crownSite(w)) return road;
  if (!has(w, 'crown')) return { text: 'Decide how this ends', why: 'There are six ways, and you can have more than one.', panel: 'endings' };
  if (!cmd.crownSite(w)) return { text: 'Raise the Crown', why: 'Hollow Star was never finished. You know how to finish it.', panel: 'endings' };
  if (w.crown < TUNING.crown.length) return { text: `Finish the Crown, ring ${w.crown + 1} of ${TUNING.crown.length}`, why: rankAt(w, 'hollow') > w.crown ? 'It takes more than you have ever moved. Order pilots to “My stations”.' : `The ring needs hands. Hollow Star has to become a ${RANKS[w.crown + 1]!.name.toLowerCase()} first.`, panel: 'endings' };
  return null;
}
