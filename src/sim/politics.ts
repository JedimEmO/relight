import { DIG, FACTIONS, POWERS, TEMPER, TUNING, WARES, WARE_IDS } from './data';
import { mark, spend } from './books';
import { atWar, buys, fillOf, hostileTo, isPower, isSite, overrun, refresh, shiftStanding, trustedBy, warsOf } from './economy';
import { report } from './events';
import { defOf, nameOf } from './nav';
import { pick, random } from './rng';
import { TEMPERS } from './rulers';
import { lore, spared, has } from './stars';
import type { PowerId, RawId, Signal, World } from './types';
import { heldBy } from './war';
import { freeSlot, makeStation, yardOf } from './world';
import { voidOrders } from './yards';

const pair = (a: PowerId, b: PowerId) => `The ${FACTIONS[a].short} and the ${FACTIONS[b].short}`;

/** Whose home a system was, whatever flag is over it now. */
function homeOf(w: World, id: string): PowerId | null {
  if (defOf(w, id).region !== 'power') return null;
  const owner = w.sectors[`${id.slice(0, 2)}-capital`]!.owner;
  return isPower(owner) ? owner : null;
}

/** Enough dark systems and the powers put everything else aside. It lasts exactly as long as it has to. */
function alarm(w: World, signals: Signal[]): void {
  const dark = heldBy(w, 'swarm').length;
  if (!w.hive.pact && dark >= 6) {
    w.hive.pact = true;
    for (const r of w.relations) if (r.war) Object.assign(r, { war: false, heat: 40, since: w.tick });
    report(w, signals, 'peace', `${dark} systems have gone dark. The four powers have agreed to shoot at the Swarm and not each other.`);
    mark(w, 'peace', 'The four powers stopped fighting each other to face the Swarm.');
  } else if (w.hive.pact && dark <= 4) {
    w.hive.pact = false;
    report(w, signals, 'peace', 'The Swarm is back in its corner. The four powers remember that they do not like each other.');
  }
}

/** Systems taken by force before the powers start to talk, and before they act on it. */
export const LEAGUE = [3, 5] as const;
export const seized = (w: World) => w.seized.filter((id) => w.sectors[id]!.owner === 'player').length;
export const inLeague = (w: World) => (w.league === 2 ? POWERS.filter((p) => w.powers[p].feud) : []);

/** Somebody who takes system after system is everyone's problem. Only powers that trust the player stay out of it. */
function league(w: World, signals: Signal[]): void {
  const n = seized(w);
  if (w.league === 0 && n >= LEAGUE[0]) {
    w.league = 1;
    report(w, signals, 'danger', `You hold ${n} systems that used to be somebody’s. The other powers have started writing to each other. Those who trust you will stay out of it.`);
  }
  if (w.league !== 1 || n < LEAGUE[1] || w.hive.pact) return;
  const members = POWERS.filter((p) => w.powers[p].feud || !trustedBy(w, p));
  if (members.length < 2) return;
  w.league = 2;
  for (const p of members) {
    const power = w.powers[p];
    if (!power.feud) {
      power.feud = true;
      shiftStanding(w, p, -60);
    }
    power.fleet.restUntil = Math.min(power.fleet.restUntil, w.tick + 240);
  }
  for (const r of w.relations) if (members.includes(r.a) && members.includes(r.b)) Object.assign(r, { war: false, heat: 20, since: w.tick });
  report(w, signals, 'war', `${members.length} powers are in league against you: the ${members.map((p) => FACTIONS[p].short).join(', the ')}. Each will leave it when it signs your peace, or when you buy one.`);
  mark(w, 'war', 'The powers formed a league against you.');
}

function relations(w: World, signals: Signal[]): void {
  if (w.hive.pact) return;
  const allies = inLeague(w);
  for (const r of w.relations) {
    if (allies.includes(r.a) && allies.includes(r.b)) continue;
    if (r.war) {
      r.heat -= 1.1 + (w.hive.awake ? 0.6 : 0);
      if (r.heat > 0) continue;
      Object.assign(r, { war: false, heat: 15, since: w.tick });
      report(w, signals, 'peace', `${pair(r.a, r.b)} have signed a peace.`);
      mark(w, 'peace', `${pair(r.a, r.b)} made peace.`);
      // A treaty that leaves nobody standing is only a pause, so some systems go home.
      for (const p of [r.a, r.b]) {
        const lost = Object.keys(w.sectors).filter((id) => homeOf(w, id) === p && w.sectors[id]!.owner === (p === r.a ? r.b : r.a));
        while (lost.length && heldBy(w, p).length < 3) {
          const id = lost.pop()!;
          for (const s of w.stations) if (s.sector === id && s.owner === w.sectors[id]!.owner) {
            s.owner = p;
            voidOrders(w, s);
            refresh(w, s);
          }
          Object.assign(w.sectors[id]!, { owner: p, since: w.tick, claim: 0, claimant: null });
          report(w, signals, 'peace', `${nameOf(w, id)} goes back to the ${FACTIONS[p].short} under the treaty.`, id);
        }
      }
    } else {
      // With the Swarm loose, old quarrels cool.
      r.heat += (w.hive.awake ? 0.25 : 0.75) * random(w) * 2 * TEMPER[r.a] * TEMPER[r.b] * TEMPERS[w.powers[r.a].ruler.temper].heat * TEMPERS[w.powers[r.b].ruler.temper].heat * (w.quirks.includes('grudge') ? 1.4 : 1) * spared(w, 'calm');
      r.heat = Math.max(0, r.heat);
      if (r.heat < 100) continue;
      r.heat = 100;
      if (warsOf(w, r.a).length || warsOf(w, r.b).length) {
        r.heat = 88;
        continue;
      }
      Object.assign(r, { war: true, heat: 100, since: w.tick });
      for (const p of [r.a, r.b]) w.powers[p].fleet.restUntil = Math.min(w.powers[p].fleet.restUntil, w.tick + 120);
      report(w, signals, 'war', `${pair(r.a, r.b)} are at war.`);
      mark(w, 'war', `${pair(r.a, r.b)} went to war.`);
    }
  }
}

/** A power with money and an empty system puts something in it. */
function settleSpace(w: World, signals: Signal[]): void {
  for (const p of POWERS) {
    const power = w.powers[p];
    if (power.treasury < 15000 || random(w) > 0.12) continue;
    const bare = heldBy(w, p).filter((id) => !w.stations.some((s) => s.sector === id && s.owner === p) && freeSlot(w, id) !== null);
    if (!bare.length) continue;
    const id = pick(w, bare);
    const raws = Object.keys(defOf(w, id).fields) as RawId[];
    if (!raws.length) continue;
    const yard = yardOf(w, p)!;
    power.treasury -= 9000;
    const name = `${pick(w, ['Outer', 'New', 'Far', 'Little', 'Second'])} ${yard.name.replace(/^The /, '')}`;
    const s = makeStation(w, name, p, id, freeSlot(w, id)!, raws.slice(0, 2).map((r) => DIG[r]));
    spend(w, id, 'building', 'alloy', 50);
    signals.push({ type: 'built', station: s.id });
    report(w, signals, 'build', `The ${FACTIONS[p].short} have opened ${s.name} in ${nameOf(w, id)}.`, id);
  }
}

function contracts(w: World, signals: Signal[]): void {
  w.contracts = w.contracts.filter((c) => {
    const s = w.stations.find((k) => k.id === c.station);
    return w.tick < c.expires && s && s.owner !== 'player' && !overrun(w, s) && !hostileTo(w, s.owner);
  });
  if (w.tick < 480 || w.contracts.length >= 4 || random(w) > 0.35) return;
  const options = w.stations.flatMap((s) => {
    if (s.owner === 'player' || s.owner === 'rival' || s.owner === 'swarm' || isSite(s) || overrun(w, s) || !w.sectors[s.sector]!.discovered || hostileTo(w, s.owner)) return [];
    if (w.contracts.some((c) => c.station === s.id)) return [];
    return WARE_IDS.filter((k) => buys(s, k) && fillOf(s, k) < 0.35).map((ware) => ({ s, ware }));
  });
  if (!options.length) return;
  const { s, ware } = pick(w, options);
  const { base, tier, name } = WARES[ware];
  const size = [0, 80, 60, 30][tier]! * (w.tick > 7200 ? 2 : 1);
  const need = Math.min(size, Math.floor(s.cap[ware] / 10) * 10);
  const reward = Math.round(((need * base * 0.9 + 400) * Math.max(0.2, 1 + lore(w, 'contract'))) / 50) * 50;
  w.contracts.push({ id: w.nextId++, station: s.id, ware, need, got: 0, theirs: 0, reward, insight: 1 + tier + lore(w, 'lore'), expires: w.tick + 1500 });
  report(w, signals, 'trade', `${s.name} in ${nameOf(w, s.sector)} is short of ${name.toLowerCase()} and will pay a bonus for ${need}.`, s.sector);
}

export const allAtPeace = (w: World) => w.relations.every((r) => !r.war);

/** Once a minute. */
export function stepPolitics(w: World, signals: Signal[]): void {
  alarm(w, signals);
  league(w, signals);
  relations(w, signals);
  settleSpace(w, signals);
  contracts(w, signals);
  for (const p of POWERS) {
    const power = w.powers[p];
    if (power.standing < 0 && !power.feud) power.standing = Math.min(0, power.standing + 0.4);
    // Friends forget, slowly.
    else if (power.standing > TUNING.trustedAt) power.standing -= 0.08;
    if (has(w, 'darkpact')) shiftStanding(w, p, -0.15);
    // Court, clerks and pensions. Hoards shrink, so treasuries stay worth fighting over.
    power.treasury -= Math.max(0, power.treasury - 25000) * 0.03;
    // A war with the player wears on, faster with the shops shut.
    const was = power.strain;
    power.strain = Math.max(0, power.strain + w.blockades.filter((id) => w.sectors[id]!.owner === p).length * 3.5 * (1 + lore(w, 'strain'))
      // A court with nothing left but its palace thinks about it hard.
      + (hostileTo(w, p) && heldBy(w, p).length <= 1 ? 5 : 0) - (hostileTo(w, p) ? 0.5 : 2));
    if (hostileTo(w, p) && was < 100 && power.strain >= 100) report(w, signals, 'peace', `The ${FACTIONS[p].short} have had enough. They are asking what peace would cost.`);
    power.strain = Math.min(120, power.strain);
  }
  // A truce that only holds while something is eating everyone is not peace.
  w.peaceSince = allAtPeace(w) && !w.hive.pact ? (w.peaceSince ?? w.tick) : null;
}

export { atWar, TUNING };
