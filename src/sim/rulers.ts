import { FACTIONS, POWERS, WARES } from './data';
import { atWar, buys, isPower, openChart, relationOf, shiftStanding, warsOf } from './economy';
import { report } from './events';
import { defOf, hops, nameOf, sectorIds } from './nav';
import { between, pick, random } from './rng';
import type { PowerId, Ruler, SectorId, Signal, TemperId, TreatyId, Treaty, Want, WareId, World } from './types';
import { has, lore } from './stars';
import { heldBy } from './war';

/** Somebody sits on every throne, and wants something. Help them get it and they owe you. */

export const TEMPERS: Record<TemperId, { name: string; about: string; heat: number; gifts: number }> = {
  proud: { name: 'Proud', about: 'Gifts impress them half as much, and quarrels build faster.', heat: 1.35, gifts: 0.5 },
  greedy: { name: 'Greedy', about: 'Gifts count double.', heat: 1, gifts: 2 },
  weary: { name: 'Weary', about: 'Their quarrels build at half the pace.', heat: 0.5, gifts: 1 },
  curious: { name: 'Curious', about: 'They pay their debts in insight as well.', heat: 0.9, gifts: 1 },
  fierce: { name: 'Fierce', about: 'Their quarrels build half as fast again.', heat: 1.5, gifts: 1 },
};
const NAMES: Record<PowerId, string[]> = {
  compact: ['Marshal Brandt Ossery', 'Forgemaster Ilse Kruk', 'Speaker Aldous Venn', 'Marshal Tamar Hale', 'Forgemaster Joss Reyk'],
  wrights: ['Harbourmistress Neve Calloway', 'Admiral Sorley Finn', 'The Old Pilot', 'Tidecaller Maren Obi', 'Admiral Una Skerry'],
  orchid: ['Empress Liang Vey', 'The Regent Aurelio', 'Princess Damaris Vey', 'The Dowager Xiu', 'Emperor Corvin Vey'],
  choir: ['First Voice Abelard', 'Mother Concordance', 'The Second Tenor', 'First Voice Ismene', 'Precentor Hollis'],
};

function want(w: World, p: PowerId, last?: Want['kind']): Want {
  const others = POWERS.filter((q) => q !== p);
  const options: Want[] = [];
  const lacks = [...new Set(w.stations.filter((s) => s.owner === p).flatMap((s) => (Object.keys(WARES) as WareId[]).filter((k) => buys(s, k))))];
  if (lacks.length) {
    const ware = pick(w, lacks);
    options.push({ kind: 'goods', ware, need: [0, 500, 300, 120][WARES[ware].tier]!, got: 0 });
  }
  const foe = [...others].sort((a, b) => relationOf(w, p, b).heat - relationOf(w, p, a).heat)[0]!;
  if (heldBy(w, foe).length > 2) options.push({ kind: 'humble', foe, need: heldBy(w, foe).length - 1, got: 0 });
  options.push({ kind: 'quiet', need: 20, got: 0 });
  if (w.stations.some((s) => s.owner === 'pirate')) options.push({ kind: 'hunt', need: 5, got: 0 });
  const chart = openChart(w);
  const near = sectorIds(w.galaxy).filter((id) => {
    const { region, core } = defOf(w, id);
    return !core && (region === 'open' || region === 'power') && w.sectors[id]!.owner !== p && heldBy(w, p).some((h) => (hops(w.galaxy, h, id, chart)?.length ?? 99) <= 2);
  });
  if (near.length) options.push({ kind: 'claim', sector: pick(w, near), need: 1, got: 0 });
  if (w.hive.awake && heldBy(w, 'swarm').length > 3) options.push({ kind: 'dark', need: heldBy(w, 'swarm').length - 2, got: 0 });
  else if (w.lit.length < 5) options.push({ kind: 'gate', need: w.lit.length + 1, got: 0 });
  return pick(w, options.length > 1 ? options.filter((o) => o.kind !== last) : options);
}

export function newRuler(w: World, p: PowerId, last?: Ruler): Ruler {
  return {
    name: pick(w, NAMES[p].filter((n) => n !== last?.name)), temper: pick(w, Object.keys(TEMPERS) as TemperId[]),
    want: want(w, p), until: w.tick + Math.round(between(w, 6000, 11000) * (has(w, 'kingmaker') ? 0.5 : 1)),
  };
}

export function wantText(w: World, p: PowerId): string {
  const { want: x } = w.powers[p].ruler;
  switch (x.kind) {
    case 'goods': return `Wants ${x.need} ${WARES[x.ware!].name.toLowerCase()} from you, delivered to any of their stations.`;
    case 'humble': return `Wants the ${FACTIONS[x.foe!].short} cut down to ${x.need} systems. They hold ${heldBy(w, x.foe!).length}.`;
    case 'quiet': return `Wants ${x.need} minutes without a war of their own.`;
    case 'hunt': return `Wants ${x.need} corsairs shot down by your ships.`;
    case 'claim': return `Wants ${nameOf(w, x.sector!)} under their flag.${w.sectors[x.sector!]!.owner === 'player' ? ' You could give it to them.' : ''}`;
    case 'dark': return `Wants the Swarm beaten back to ${x.need} systems. It holds ${heldBy(w, 'swarm').length}.`;
    case 'gate': return 'Wants to see another dead gate burn.';
  }
}
/** Wants that fill up over time have something to show for it. */
export const wantMeter = (w: World, p: PowerId): number | null => {
  const { want: x } = w.powers[p].ruler;
  return x.kind === 'goods' || x.kind === 'quiet' || x.kind === 'hunt' ? x.got / x.need : null;
};

function met(w: World, p: PowerId, x: Want): boolean {
  switch (x.kind) {
    case 'humble': return heldBy(w, x.foe!).length <= x.need;
    case 'claim': return w.sectors[x.sector!]!.owner === p;
    case 'dark': return heldBy(w, 'swarm').length <= x.need;
    case 'gate': return w.lit.length >= x.need;
    default: return x.got >= x.need;
  }
}

/** Books goods the player brought, against what the ruler asked for and what was signed. */
export function oblige(w: World, to: string, ware: WareId, qty: number): void {
  if (!isPower(to as PowerId)) return;
  const p = to as PowerId;
  const { want: x } = w.powers[p].ruler;
  if (x.kind === 'goods' && x.ware === ware) x.got += qty;
  const deal = treaty(w, p, 'supply');
  if (deal && deal.ware === ware) deal.got += qty;
}
export function hunted(w: World): void {
  for (const p of POWERS) if (w.powers[p].ruler.want.kind === 'hunt') w.powers[p].ruler.want.got++;
}

/* ---------- treaties ---------- */

export const TREATIES: Record<TreatyId, { name: string; at: number; about: string }> = {
  supply: { name: 'Supply deal', at: 10, about: 'Bring them one kind of goods every quarter of an hour. They pay a bonus each time, and mind if you are late.' },
  ports: { name: 'Open ports', at: 25, about: 'Build in their space for a quarter less, and run there as fast as at home. Whoever they are fighting likes you less.' },
  embargo: { name: 'Embargo', at: 0, about: 'You stop trading with the power they like least. One is grateful every minute, the other is not.' },
  defence: { name: 'Defence pact', at: 45, about: 'Their fleet comes when the Swarm or an enemy of theirs attacks your systems. Costs 80 credits a minute.' },
};
export const TREATY_IDS = Object.keys(TREATIES) as TreatyId[];
export const SUPPLY_SECONDS = 900;

export const treaty = (w: World, p: PowerId, kind: TreatyId): Treaty | undefined => w.treaties.find((t) => t.power === p && t.kind === kind);
export const embargoed = (w: World, p: string | null) => w.treaties.some((t) => t.kind === 'embargo' && t.foe === p);

/** What would be written into a treaty if it were signed now. */
export function draft(w: World, p: PowerId, kind: TreatyId): Treaty {
  const t: Treaty = { power: p, kind, since: w.tick, got: 0, need: 0, due: 0 };
  if (kind === 'embargo') t.foe = POWERS.filter((q) => q !== p).sort((a, b) => Number(atWar(w, p, b)) - Number(atWar(w, p, a)) || relationOf(w, p, b).heat - relationOf(w, p, a).heat)[0]!;
  if (kind === 'supply') {
    // Whatever they are shortest of, in a size that takes a ship or two.
    const short = new Map<WareId, number>();
    for (const s of w.stations) if (s.owner === p) for (const k of Object.keys(WARES) as WareId[]) if (buys(s, k)) short.set(k, (short.get(k) ?? 0) + s.cap[k] - s.stock[k]);
    t.ware = [...short].sort((a, b) => b[1] * WARES[b[0]].base - a[1] * WARES[a[0]].base)[0]?.[0] ?? 'fuel';
    t.need = Math.round([0, 200, 120, 40][WARES[t.ware].tier]! * (w.origin === 'heir' ? 0.8 : 1));
    t.due = w.tick + SUPPLY_SECONDS;
  }
  return t;
}
export const supplyPay = (w: World, t: Treaty) => Math.round(((t.need * WARES[t.ware!].base * 0.45 + 600) * (1 + lore(w, 'supply')) * (w.origin === 'heir' ? 1.5 : 1)) / 50) * 50;

function honour(w: World, signals: Signal[]): void {
  w.treaties = w.treaties.filter((t) => {
    const name = FACTIONS[t.power].short;
    const power = w.powers[t.power];
    if (power.feud || power.standing < -10) {
      report(w, signals, 'peace', `The ${name} have torn up your ${TREATIES[t.kind].name.toLowerCase()}.`);
      return false;
    }
    if (t.kind === 'embargo') {
      shiftStanding(w, t.power, 0.3 * (1 - power.standing / 100));
      if (!w.powers[t.foe!].feud) shiftStanding(w, t.foe!, -0.35);
    }
    if (t.kind === 'ports') for (const q of warsOf(w, t.power)) shiftStanding(w, q, -0.12);
    if (t.kind === 'defence') {
      w.credits = Math.max(0, w.credits - 80);
      w.stats.goodsCost += 80;
    }
    if (t.kind === 'supply' && (t.got >= t.need || w.tick >= t.due)) {
      const kept = t.got >= t.need;
      if (kept) {
        const pay = supplyPay(w, t);
        w.credits += pay;
        w.stats.revenue += pay;
        w.insight += 1;
        shiftStanding(w, t.power, 3);
        t.missed = 0;
      } else {
        shiftStanding(w, t.power, -6);
        t.missed = (t.missed ?? 0) + 1;
        report(w, signals, 'danger', `The ${name} waited for their ${WARES[t.ware!].name.toLowerCase()}. ${t.missed > 1 ? 'The deal is off.' : 'Once more and the deal is off.'}`);
        if (t.missed > 1) return false;
      }
      t.got = 0;
      t.due = w.tick + SUPPLY_SECONDS;
    }
    return true;
  });
}

/* ---------- favours ---------- */

const FAVOURS = { credits: 15000, insight: 25 };
export const favourOf = (w: World, what: keyof typeof FAVOURS) => Math.round(FAVOURS[what] * (1 + lore(w, 'favour')));
export const mostFavours = (w: World) => 3 + lore(w, 'favours');
/** Where a power's fleet would go if the player asked. */
export function plea(w: World, p: PowerId): SectorId | null {
  const chart = openChart(w);
  const home = heldBy(w, p);
  const far = (id: SectorId) => Math.min(...home.map((h) => hops(w.galaxy, h, id, chart)?.length ?? 99));
  const goals = sectorIds(w.galaxy).filter((id) => {
    const { owner, discovered } = w.sectors[id]!;
    if (!discovered || defOf(w, id).core || defOf(w, id).region === 'dark') return false;
    return owner === 'swarm' || (isPower(owner) && atWar(w, p, owner) && w.powers[owner].feud);
  }).filter((id) => far(id) < 99);
  return goals.sort((a, b) => far(a) - far(b))[0] ?? null;
}

/** Once a minute. */
export function stepRulers(w: World, signals: Signal[]): void {
  honour(w, signals);
  for (const p of POWERS) {
    const power = w.powers[p];
    const { ruler } = power;
    if (ruler.want.kind === 'quiet') ruler.want.got = warsOf(w, p).length ? 0 : ruler.want.got + 1;
    const name = FACTIONS[p].short;
    if (met(w, p, ruler.want)) {
      const { kind } = ruler.want;
      // They thank whoever did it. For things that simply happened, a little less.
      const ours = kind === 'goods' || kind === 'hunt' || kind === 'gate';
      if (!power.feud) {
        shiftStanding(w, p, ours ? 16 : 8);
        if (power.standing > 0) {
          power.favours = Math.min(mostFavours(w), power.favours + 1);
          w.insight += ruler.temper === 'curious' ? 18 : 6;
          report(w, signals, 'peace', `${ruler.name} has what they wanted. The ${name} owe you a favour.`);
        }
      }
      ruler.want = want(w, p, kind);
    }
    if (w.tick < ruler.until) continue;
    const old = ruler.name;
    power.ruler = newRuler(w, p, ruler);
    power.standing *= 0.8;
    report(w, signals, 'peace', `${old} is gone. ${power.ruler.name} now speaks for the ${name}${random(w) < 0.5 ? ', and has other plans' : ''}.`);
  }
}
