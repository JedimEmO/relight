import { Fragment } from 'preact';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { Page } from '../game';
import { GOODS, MONEY, PLACE, grain, lately, quote, worthOf, type Span } from '../sim/books';
import { playerShips } from '../sim/commands';
import { USES, WARES, WARE_IDS } from '../sim/data';
import { askPrice, available, bidPrice, isSite, mayTrade, room } from '../sim/economy';
import { nameOf, sectorIds } from '../sim/nav';
import type { Run, SectorId, Use, WareId, World } from '../sim/types';
import { count, heldLine, hueOf, list, Meter, num, visit, type Ctx } from './bits';
import { WARE_COLOR, WareIcon } from './icons';
import { ago, Plot, Spark, type Moment, type Series } from './plot';

const USE: Record<Use, [label: string, hue: string]> = {
  people: ['People', '#8f7be0'], industry: ['Industry', '#4fb0c6'], building: ['Building', '#e0b040'], war: ['War', '#f0604c'],
};
const USE_AT: Record<Use, number> = { people: GOODS.people, industry: GOODS.industry, building: GOODS.building, war: GOODS.war };
const MADE = '#fff8e6';
const ASKS = '#5fb3c4';
const PAYS = '#ffdf94';

const place = (w: World, id: SectorId, ware: WareId): Run | undefined => w.books.places[`${id}:${ware}`];
const priced = (column: number) => (r: number[]) => r[column]! || null;
const plain = (column: number) => (r: number[]) => r[column]!;
/** Small amounts keep a decimal, or a fab's two circuits a minute would read as nothing. */
const flow = (n: number) => (n < 0.05 ? '' : n < 10 ? `${+n.toFixed(1)}` : num(n));

/** Ore at 7.5 and ore at 8.4 are different days. */
const price = (n: number) => (n < 20 ? n.toFixed(1) : num(n));

/** What share of the goods that were wanted never came. */
const unmet = (used: number, missed: number) => (missed > 0.3 ? missed / (used + missed) : 0);
function state(w: World, ware: WareId): 'scarce' | 'short' | 'steady' | 'plenty' {
  const run = w.books.goods[ware];
  const gap = unmet(USES.reduce((n, u) => n + lately(run, USE_AT[u]), 0), lately(run, GOODS.short));
  const full = lately(run, GOODS.stock) / Math.max(1, lately(run, GOODS.cap));
  return gap > 0.3 ? 'scarce' : gap > 0.1 ? 'short' : full > 0.7 ? 'plenty' : 'steady';
}
const lacks = (w: World, id: SectorId) => WARE_IDS.filter((k) => unmet(lately(place(w, id, k), PLACE.used), lately(place(w, id, k), PLACE.short)) > 0.15);
const makes = (w: World, id: SectorId) => WARE_IDS.filter((k) => lately(place(w, id, k), PLACE.made) > 0.05);

/** Now against the start of the hour, as a share. */
function drift(run: Run, column: number): number {
  const seen = run.hour.map((r) => r[column]!).filter((v) => v > 0);
  if (seen.length < 6) return 0;
  const mean = (v: number[]) => v.reduce((n, x) => n + x, 0) / v.length;
  return mean(seen.slice(-3)) / mean(seen.slice(0, 3)) - 1;
}
const Drift = ({ by }: { by: number }) => (Math.abs(by) < 0.01 ? <small class="drift">level</small> : <small class="drift">{by > 0 ? 'up' : 'down'} {Math.round(Math.abs(by) * 100)}%</small>);

/* ---------- the panel ---------- */

type Order = 'output' | 'needs' | 'trade';

export function Economy(ctx: Ctx) {
  const { game, sound } = ctx;
  const w = game.world;
  const [tab, turn] = useState<'goods' | 'systems'>(game.page?.kind === 'system' ? 'systems' : 'goods');
  if (w.books.minutes < 2) return <p>The first figures come in after two minutes of trading.</p>;
  const open = (page: Page) => { sound.click(); game.read(same(game.page, page) ? null : page); };
  return (
    <>
      <button class={game.page?.kind === 'company' ? 'row go on' : 'row go'} onClick={() => open({ kind: 'company' })}><b>Your company’s money</b><span class="dim">What earns, and where it goes</span></button>
      <div class="tabs" role="tablist">
        {(['goods', 'systems'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { sound.click(); turn(t); }}>{t === 'goods' ? 'Goods' : 'Systems'}</button>)}
      </div>
      {tab === 'goods' ? <GoodsList {...ctx} open={open} /> : <SystemsList {...ctx} open={open} />}
    </>
  );
}

const same = (a: Page | null, b: Page) => a?.kind === b.kind && (a as { id?: string }).id === (b as { id?: string }).id;

function GoodsList({ game, open }: Ctx & { open: (p: Page) => void }) {
  const w = game.world;
  const rows = WARE_IDS.map((ware) => {
    const run = w.books.goods[ware];
    return { ware, run, made: lately(run, GOODS.made), missed: lately(run, GOODS.short), uses: USES.map((u) => [u, lately(run, USE_AT[u])] as const) };
  });
  const sum = (uses: (typeof rows)[number]['uses']) => uses.reduce((n, [, v]) => n + v, 0);
  // Engines come in twos and ice in hundreds, so each group has a scale of its own, and bars grow with the square root.
  const groups = ([[1, 'Raw'], [2, 'Refined'], [3, 'Finished']] as const).map(([tier, title]) => {
    const list = rows.filter((r) => WARES[r.ware].tier === tier);
    const peak = Math.max(1, ...list.map((r) => Math.max(r.made, sum(r.uses) + r.missed)));
    return { title, list, wide: (n: number) => `${Math.sqrt(n / peak) * 100}%` };
  });
  const rate = (n: number) => (n > 0.04 && n < 9.95 ? n.toFixed(1) : num(n));
  return (
    <>
      <p class="legend">{USES.map((u) => <span key={u}><i style={{ background: USE[u][1] }} />{USE[u][0]}</span>)}<span><i class="hatched" />Went without</span></p>
      {groups.map(({ title, list, wide }) => <Fragment key={title}><h2>{title}</h2><ul class="wares">
        {list.map(({ ware, run, made, uses, missed }) => {
          const page: Page = { kind: 'ware', id: ware };
          const on = same(game.page, page);
          const used = sum(uses);
          const how = state(w, ware);
          return (
            <li key={ware}>
              <button class={on ? 'row go on' : 'row go'} aria-pressed={on} onClick={() => open(page)}>
                <b><WareIcon ware={ware} size={18} />{WARES[ware].name}<em class={how}>{how}</em></b>
                <span class="flow"><small>made</small><i class="bar"><i style={{ width: wide(made), background: WARE_COLOR[ware] }} /></i><small>{rate(made)}</small></span>
                <span class="flow"><small>used</small><i class="bar">
                  <i class="split" style={{ width: wide(used + missed) }}>
                    {uses.filter(([, v]) => v > 0).map(([u, v]) => <i key={u} style={{ flexGrow: v, background: USE[u][1] }} />)}
                    {missed > 0.05 && <i class="hatched" style={{ flexGrow: missed }} />}
                  </i>
                </i><small>{rate(used)}</small></span>
                <span class="worth"><Spark values={run.hour.map(priced(GOODS.bid))} hue={WARE_COLOR[ware]} /><strong>{price(quote(run, GOODS.bid) || quote(run, GOODS.ask))}</strong><Drift by={drift(run, GOODS.bid)} /></span>
              </button>
            </li>
          );
        })}
      </ul></Fragment>)}
      <p class="dim">Units a minute across the whole galaxy, and what buyers pay with the last hour behind it. Select a good for its books. The map shows its prices meanwhile.</p>
    </>
  );
}

function SystemsList({ game, open }: Ctx & { open: (p: Page) => void }) {
  const w = game.world;
  const [order, by] = useState<Order>('output');
  const rows = sectorIds(w.galaxy).filter((id) => w.sectors[id]!.discovered).map((id) => ({
    id, output: worthOf(w, id, PLACE.made), needs: worthOf(w, id, PLACE.short), trade: worthOf(w, id, PLACE.came) + worthOf(w, id, PLACE.left),
  })).filter((r) => r.output + r.needs + r.trade > 0).sort((a, b) => b[order] - a[order]);
  const top = Math.max(1, ...rows.map((r) => r[order]));
  const says: Record<Order, string> = {
    output: 'Goods made, in credits a minute at list price.', needs: 'Goods people waited for and never got, in credits a minute. This is where to sell.',
    trade: 'Goods shipped in and out, in credits a minute.',
  };
  return (
    <>
      <div class="chips">{([['output', 'Output'], ['needs', 'Shortages'], ['trade', 'Trade']] as const).map(([id, label]) => <button key={id} class={order === id ? 'chip on' : 'chip'} aria-pressed={order === id} onClick={() => by(id)}>{label}</button>)}</div>
      <p class="dim under">{says[order]}</p>
      <ul class="rows places">
        {rows.map((r) => {
          const page: Page = { kind: 'system', id: r.id };
          const [out, want] = [makes(w, r.id), lacks(w, r.id)];
          return (
            <li key={r.id}>
              <button class={same(game.page, page) ? 'row go on' : 'row go'} onClick={() => open(page)}>
                <b style={{ color: hueOf(w.sectors[r.id]!.owner) }}>{nameOf(w, r.id)}<em>{num(r[order])}</em></b>
                <Meter value={r[order] / top} label={`${num(r[order])} credits a minute`} hue={order === 'needs' ? '#d9d0ee' : hueOf(w.sectors[r.id]!.owner)} />
                <span class="dim">
                  {out.length > 0 && <>Makes {out.map((k) => <WareIcon key={k} ware={k} size={14} />)}</>}
                  {want.length > 0 && <i class="wanting">Lacks {want.map((k) => <WareIcon key={k} ware={k} size={14} />)}</i>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/* ---------- the book beside it ---------- */

const SPANS: [Span, string][] = [['hour', 'Last hour'], ['shift', '6 hours'], ['whole', 'Whole game']];

/** What every page needs to draw a chart. */
interface Desk { rows: (run: Run | undefined) => number[][]; columns: number; minutes: number; marks: { back: number; kind: string }[]; moment: Moment }

export function Ledger(ctx: Ctx) {
  const { game, sound } = ctx;
  const w = game.world;
  const [back, point] = useState<number | null>(null);
  const { page, span } = game;
  if (!page || game.panel !== 'economy' || w.books.minutes < 2) return null;
  const minutes = grain(w.books, span);
  const desk: Desk = {
    rows: (run) => run?.[span] ?? [], columns: w.books.money[span].length, minutes, moment: { back, point },
    marks: w.books.marks.map((m) => ({ back: (w.tick - m.tick) / 60 / minutes, kind: m.kind })),
  };
  const near = back === null ? [] : w.books.marks.filter((m) => Math.abs((w.tick - m.tick) / 60 / minutes - back) <= Math.max(0.6, desk.columns / 70));
  const Body = { ware: WarePage, system: SystemPage, company: CompanyPage }[page.kind];
  return (
    <section class="ledger panel" aria-label="Books">
      <button class="close" aria-label="Close" onClick={() => game.read(null)}><svg viewBox="0 0 12 12"><path d="M2 2L10 10M10 2L2 10" /></svg></button>
      <div class="scroll" key={`${page.kind}${(page as { id?: string }).id ?? ''}`}>
        <Body {...ctx} desk={desk} page={page as never}>
          <div class="span">
            <div class="tabs" role="tablist" aria-label="How far back">
              {SPANS.map(([id, label]) => <button key={id} role="tab" aria-selected={span === id} onClick={() => { sound.click(); game.span = id; point(null); game.changed(); }}>{label}</button>)}
            </div>
            <p aria-live="off">{back === null ? <span class="dim">{desk.marks.some((m) => m.back < desk.columns) ? 'Point at a chart. The small triangles are wars and peaces.' : 'Point at a chart to read a moment.'}</span> : <><b>{ago(back * minutes)}</b>{near.length > 0 && <>. {near.map((m) => m.text).join(' ')}</>}</>}</p>
          </div>
          {desk.columns < 3 && <p class="dim">Nothing to draw this far back yet. The next figures come in {count(Math.max(1, minutes - (w.books.minutes % minutes)), 'minute')}.</p>}
        </Body>
      </div>
    </section>
  );
}

const Fact = ({ name, children }: { name: string; children: ComponentChildren }) => <div><dt>{name}</dt><dd>{children}</dd></div>;

function WarePage({ children, desk, page, ...ctx }: Ctx & { desk: Desk; page: { id: WareId }; children: ComponentChildren }) {
  const { game } = ctx;
  const w = game.world;
  const ware = page.id;
  const run = w.books.goods[ware];
  const rows = desk.rows(run);
  const used = USES.reduce((n, u) => n + lately(run, USE_AT[u]), 0);
  const [made, missed, stock] = [lately(run, GOODS.made), lately(run, GOODS.short), run.hour[run.hour.length - 1]![GOODS.stock]!];
  const chart = { columns: desk.columns, minutes: desk.minutes, moment: desk.moment, marks: desk.marks };
  const uses: Series[] = USES.map((u) => ({ label: USE[u][0], hue: USE[u][1], of: plain(USE_AT[u]) }));
  const known = sectorIds(w.galaxy).filter((id) => w.sectors[id]!.discovered);
  const systems = known.map((id) => {
    const r = place(w, id, ware);
    return { id, r, made: lately(r, PLACE.made), used: lately(r, PLACE.used), short: lately(r, PLACE.short), came: lately(r, PLACE.came), left: lately(r, PLACE.left) };
  }).filter((s) => s.made + s.used + s.short + s.came + s.left > 0).sort((a, b) => b.made + b.used + b.short - (a.made + a.used + a.short));
  const hidden = sectorIds(w.galaxy).filter((id) => !w.sectors[id]!.discovered && place(w, id, ware)).length;
  const gap = unmet(used, missed);
  return (
    <>
      <h1><WareIcon ware={ware} size={24} />{WARES[ware].name}</h1>
      <p>{WARES[ware].about} {gap > 0.1 ? `There is not enough to go round: ${Math.round(gap * 100)}% of what people wanted lately never came.` : made > used * 1.1 ? 'More is made than used, so shelves are filling.' : made < used * 0.9 ? 'More is used than made, so shelves are emptying.' : 'About as much is made as is used.'}</p>
      <dl class="facts">
        <Fact name="Buyers pay">{price(quote(run, GOODS.bid))} <Drift by={drift(run, GOODS.bid)} /></Fact>
        <Fact name="Made a minute">{num(made)}</Fact>
        <Fact name="Used a minute">{num(used)}</Fact>
        <Fact name="In store">{num(stock)} {used >= 1 && <small>{num(stock / used)} min of use</small>}</Fact>
      </dl>
      {children}
      <Plot title="Price" unit="credits each, averaged over every station" rows={rows} {...chart} floor={false} height={132}
        lines={[{ label: 'Buyers pay', hue: PAYS, of: priced(GOODS.bid) }, { label: 'Sellers ask', hue: ASKS, of: priced(GOODS.ask) }]} />
      <Plot title="Supply and demand" unit="units a minute. The line is what was made, the stack is what was wanted." rows={rows} {...chart} height={160}
        lines={[{ label: 'Made', hue: MADE, of: plain(GOODS.made) }]} stack={[...uses, { label: 'Went without', hue: '#d9d0ee', hatched: true, of: plain(GOODS.short) }]} />
      <Plot title="In store" unit="units on every shelf in the galaxy" rows={rows} {...chart} height={92} fill lines={[{ label: WARES[ware].name, hue: WARE_COLOR[ware], of: plain(GOODS.stock) }]} />
      <Runs {...ctx} ware={ware} />
      <h2>System by system</h2>
      <div class="sheet">
        <table>
          <thead><tr><th>System</th><th>Made</th><th>Used</th><th>Went without</th><th>In store</th><th>Sells at</th><th>Pays</th><th>Last hour</th></tr></thead>
          <tbody>
            {systems.map((s) => {
              const now = s.r!.hour[s.r!.hour.length - 1]!;
              const paying = now[PLACE.bid]! > 0;
              return (
                <tr key={s.id}>
                  <th><button class="link" style={{ color: hueOf(w.sectors[s.id]!.owner) }} onClick={() => game.read({ kind: 'system', id: s.id, ware })}>{nameOf(w, s.id)}</button></th>
                  <td>{flow(s.made)}</td><td>{flow(s.used)}</td><td class={unmet(s.used, s.short) > 0.15 ? 'keen' : ''}>{flow(s.short)}</td>
                  <td>{now[PLACE.cap]! > 0 && <Meter value={now[PLACE.stock]! / now[PLACE.cap]!} label={`${num(now[PLACE.stock]!)} of ${num(now[PLACE.cap]!)}`} hue={WARE_COLOR[ware]} />}</td>
                  <td>{now[PLACE.ask]! > 0 && price(now[PLACE.ask]!)}</td><td>{paying && price(now[PLACE.bid]!)}</td>
                  <td><Spark values={s.r!.hour.map(priced(paying ? PLACE.bid : PLACE.ask))} hue={paying ? PAYS : ASKS} width={64} height={18} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="dim">Units a minute over the last ten minutes.{hidden > 0 && ` ${count(hidden, 'system')} you have not charted ${hidden === 1 ? 'deals' : 'deal'} in it too.`}</p>
    </>
  );
}

/** Where to buy and sell it right now. */
function Runs({ ware, ...ctx }: Ctx & { ware: WareId }) {
  const w = ctx.game.world;
  const open = w.stations.filter((s) => !isSite(s) && w.sectors[s.sector]!.discovered && mayTrade(w, 'player', s));
  const sellers = open.filter((s) => available(s, ware) >= 5).map((s) => ({ s, at: askPrice(s, ware, 10) })).sort((a, b) => a.at - b.at).slice(0, 4);
  const buyers = open.filter((s) => s.owner !== 'player' && room(s, ware) >= 5).map((s) => ({ s, at: bidPrice(s, ware, 10) })).sort((a, b) => b.at - a.at).slice(0, 4);
  const column = (title: string, items: typeof sellers, none: string) => (
    <div>
      <h2>{title}</h2>
      {!items.length && <p class="dim">{none}</p>}
      <ul class="rows">{items.map(({ s, at }) => (
        <li key={s.id}><button class="row go slim" onClick={() => visit(ctx, { kind: 'station', id: s.id })}><span><b style={{ color: hueOf(s.owner) }}>{s.name}</b><small class="dim">{nameOf(w, s.sector)}</small></span><em>{price(at)}</em></button></li>
      ))}</ul>
    </div>
  );
  return <div class="pair">{column('Cheapest now', sellers, 'Nobody you can trade with has any to sell.')}{column('Pays most now', buyers, 'Nobody you can trade with has room for more.')}</div>;
}

function SystemPage({ children, desk, page, ...ctx }: Ctx & { desk: Desk; page: { id: SectorId; ware?: WareId }; children: ComponentChildren }) {
  const { game } = ctx;
  const w = game.world;
  const { id } = page;
  const goods = WARE_IDS.map((k) => {
    const r = place(w, id, k);
    return { k, r, made: lately(r, PLACE.made), used: lately(r, PLACE.used), short: lately(r, PLACE.short), came: lately(r, PLACE.came), left: lately(r, PLACE.left) };
  }).filter((g) => g.r);
  if (!goods.length) return <><h1 style={{ color: hueOf(w.sectors[id]!.owner) }}>{nameOf(w, id)}</h1><p>Nobody makes, uses or trades anything here yet.</p></>;
  const busiest = [...goods].sort((a, b) => (b.made + b.used + b.short) * WARES[b.k].base - (a.made + a.used + a.short) * WARES[a.k].base)[0]!.k;
  const ware = page.ware && goods.some((g) => g.k === page.ware) ? page.ware : busiest;
  const run = place(w, id, ware);
  const rows = desk.rows(run);
  const chart = { columns: desk.columns, minutes: desk.minutes, moment: desk.moment, marks: desk.marks };
  const name = (k: WareId) => WARES[k].name.toLowerCase();
  const [out, want] = [makes(w, id), lacks(w, id)];
  const seen = run!.hour.some((r) => r[PLACE.ask]! > 0);
  const pays = run!.hour.some((r) => r[PLACE.bid]! > 0);
  const quoted: Series[] = [...(pays ? [{ label: 'Pays', hue: PAYS, of: priced(PLACE.bid) }] : []), ...(seen ? [{ label: 'Sells at', hue: ASKS, of: priced(PLACE.ask) }] : [])];
  return (
    <>
      <h1 style={{ color: hueOf(w.sectors[id]!.owner) }}>{nameOf(w, id)}</h1>
      <p>{heldLine(w, id)}. {out.length ? `Makes ${list(out.map(name))}.` : 'Makes nothing at the moment.'} {want.length ? <span class="keen">Not getting enough {list(want.map(name))}.</span> : 'It gets what it needs.'} <button class="link" onClick={() => visit(ctx, { kind: 'sector', id })}>Show it on the map</button></p>
      <dl class="facts">
        <Fact name="Makes">{num(worthOf(w, id, PLACE.made))}</Fact>
        <Fact name="Uses">{num(worthOf(w, id, PLACE.used))}</Fact>
        <Fact name="Ships out">{num(worthOf(w, id, PLACE.left))}</Fact>
        <Fact name="Brings in">{num(worthOf(w, id, PLACE.came))}</Fact>
      </dl>
      <p class="dim">Credits a minute at list price, over the last ten minutes.</p>
      <div class="sheet spaced">
        <table>
          <thead><tr><th>Good</th><th>Made</th><th>Used</th><th>Went without</th><th>Shipped out</th><th>Brought in</th><th>In store</th><th>Price</th></tr></thead>
          <tbody>
            {goods.map(({ k, r, ...g }) => {
              const now = r!.hour[r!.hour.length - 1]!;
              return (
                <tr key={k} class={k === ware ? 'on' : ''}>
                  <th><button class="link" aria-pressed={k === ware} onClick={() => game.read({ kind: 'system', id, ware: k })}><WareIcon ware={k} />{WARES[k].name}</button></th>
                  <td>{flow(g.made)}</td><td>{flow(g.used)}</td><td class={unmet(g.used, g.short) > 0.15 ? 'keen' : ''}>{flow(g.short)}</td><td>{flow(g.left)}</td><td>{flow(g.came)}</td>
                  <td>{now[PLACE.cap]! > 0 && <Meter value={now[PLACE.stock]! / now[PLACE.cap]!} label={`${num(now[PLACE.stock]!)} of ${num(now[PLACE.cap]!)}`} hue={WARE_COLOR[k]} />}</td>
                  <td>{(now[PLACE.bid]! || now[PLACE.ask]!) > 0 && price(now[PLACE.bid]! || now[PLACE.ask]!)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h2 class="topic"><WareIcon ware={ware} size={18} />{WARES[ware].name} in {nameOf(w, id)} <button class="link" onClick={() => game.read({ kind: 'ware', id: ware })}>Everywhere</button></h2>
      {children}
      <Plot title="Supply and demand" unit="units a minute. The line is what was made, the stack is what was wanted." rows={rows} {...chart} height={140}
        lines={[{ label: 'Made', hue: MADE, of: plain(PLACE.made) }]} stack={[{ label: 'Used', hue: USE.industry[1], of: plain(PLACE.used) }, { label: 'Went without', hue: '#d9d0ee', hatched: true, of: plain(PLACE.short) }]} />
      <Plot title="Trade" unit="units a minute, to and from other systems" rows={rows} {...chart} height={110}
        lines={[{ label: 'Shipped out', hue: PAYS, of: plain(PLACE.left) }, { label: 'Brought in', hue: '#a896e6', of: plain(PLACE.came) }]} />
      {quoted.length > 0 && <Plot title="Price" unit="credits each" rows={rows} {...chart} height={110} floor={false} lines={quoted} />}
      <Plot title="In store" unit="units" rows={rows} {...chart} height={92} fill lines={[{ label: WARES[ware].name, hue: WARE_COLOR[ware], of: plain(PLACE.stock) }]} />
    </>
  );
}

const CAME: [number, string][] = [[MONEY.sales, 'Selling goods'], [MONEY.taxes, 'Taxes'], [MONEY.bonuses, 'Contract bonuses'], [MONEY.ships, 'Building ships for others'], [MONEY.other, 'Prizes, treaties and gifts']];
const WENT: [number, string][] = [[MONEY.goods, 'Buying goods'], [MONEY.offices, 'Running stations'], [MONEY.crews, 'Paying crews'], [MONEY.fees, 'Tolls and fees'], [MONEY.invested, 'Building, buying and repairs']];
const IN = '#ffdf94';
const OUT = '#ff7a68';

function CompanyPage({ children, desk, ...ctx }: Ctx & { desk: Desk; page: unknown; children: ComponentChildren }) {
  const w = ctx.game.world;
  const rows = desk.rows(w.books.money);
  const cash = desk.rows(w.books.earned);
  const mean = (all: number[][], c: number) => all.reduce((n, r) => n + r[c]!, 0) / Math.max(1, all.length);
  const adds = (from: [number, string][]) => (r: number[]) => from.reduce((n, [c]) => n + r[c]!, 0);
  const top = Math.max(1, ...[...CAME, ...WENT].map(([c]) => mean(rows, c)));
  const chart = { columns: desk.columns, minutes: desk.minutes, moment: desk.moment, marks: desk.marks };
  const share = (title: string, from: [number, string][], hue: string) => (
    <div>
      <h2>{title}<em>{num(from.reduce((n, [c]) => n + mean(rows, c), 0))}</em></h2>
      <ul class="shares">{from.map(([c, label]) => { const v = mean(rows, c); return <li key={c} class={v < 0.5 ? 'none' : ''}><span>{label}</span><em>{num(v)}</em><Meter value={v / top} label={`${label}: ${num(v)} a minute`} hue={hue} /></li>; })}</ul>
    </div>
  );
  const goods = WARE_IDS.map((k, i) => ({ k, i, net: mean(cash, i) })).filter((g) => cash.some((r) => r[g.i] !== 0)).sort((a, b) => b.net - a.net);
  const ships = playerShips(w).filter((s) => s.trips > 0).sort((a, b) => b.earned - a.earned);
  return (
    <>
      <h1>Your company’s money</h1>
      {children}
      <Plot title="In and out" unit="credits a minute, with building and buying left out" rows={rows} {...chart} height={140}
        lines={[{ label: 'Coming in', hue: IN, of: adds(CAME) }, { label: 'Running costs', hue: OUT, of: adds(WENT.slice(0, -1)) }]} />
      <Plot title="In the bank" unit="credits" rows={rows} {...chart} height={100} fill lines={[{ label: 'Balance', hue: IN, of: plain(MONEY.balance) }]} />
      <div class="pair">{share('Where it comes from', CAME, IN)}{share('Where it goes', WENT, OUT)}</div>
      <p class="dim">Credits a minute, averaged over {SPANS.find(([id]) => id === ctx.game.span)![1].toLowerCase().replace('6 hours', 'the last 6 hours').replace(/^(last hour|whole game)$/, 'the $1')}.</p>
      {goods.length > 0 && (
        <>
          <h2>What each good earns</h2>
          <div class="sheet"><table>
            <thead><tr><th>Good</th><th>Credits a minute</th><th>Over time</th></tr></thead>
            <tbody>{goods.map(({ k, i, net }) => (
              <tr key={k}><th><button class="link" onClick={() => ctx.game.read({ kind: 'ware', id: k })}><WareIcon ware={k} />{WARES[k].name}</button></th><td class={net < 0 ? 'warn' : ''}>{num(net)}</td><td><Spark values={cash.map((r) => r[i]!)} hue={WARE_COLOR[k]} width={150} /></td></tr>
            ))}</tbody>
          </table></div>
          <p class="dim">Sales less purchases. A minus is something you buy for your own stations.</p>
        </>
      )}
      {ships.length > 0 && (
        <>
          <h2>Best ships</h2>
          <div class="sheet"><table>
            <thead><tr><th>Ship</th><th>Pilot</th><th>Deliveries</th><th>Earned</th><th>Each trip</th></tr></thead>
            <tbody>{ships.slice(0, 8).map((s) => (
              <tr key={s.id}><th><button class="link" onClick={() => visit(ctx, { kind: 'ship', id: s.id })}>{s.name}</button></th><td>{s.pilot?.name ?? 'none'}</td><td>{num(s.trips)}</td><td>{num(s.earned)}</td><td>{num(s.earned / s.trips)}</td></tr>
            ))}</tbody>
          </table></div>
        </>
      )}
    </>
  );
}
