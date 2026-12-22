import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { num } from './bits';

/** One thing drawn from a row of figures. Null leaves a gap. */
export interface Series { label: string; hue: string; of: (row: number[]) => number | null; hatched?: boolean }
/** Every chart in a book points at the same moment, counted in rows back from now. */
export interface Moment { back: number | null; point: (back: number | null) => void }

const GUTTER = 36;
const FOOT = 16;

export const ago = (minutes: number) => (minutes < 1 ? 'Now' : minutes < 90 ? `${Math.round(minutes)} min ago` : `${(minutes / 60).toFixed(1).replace('.0', '')} h ago`);
const short = (n: number) => (Math.abs(n) >= 1e6 ? `${+(n / 1e6).toFixed(1)}m` : Math.abs(n) >= 10000 ? `${+(n / 1000).toFixed(0)}k` : Math.abs(n) >= 1000 ? `${+(n / 1000).toFixed(1)}k` : `${+n.toFixed(1)}`);

/** Round numbers that take in both ends, three or four of them. */
function ticks(low: number, high: number): number[] {
  const rough = Math.max(high - low, 1e-6) / 3;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((k) => k * size >= rough)! * size;
  const out: number[] = [];
  for (let v = Math.floor(low / step + 1e-9) * step; ; v += step) {
    out.push(+v.toFixed(6));
    if (v >= high - step * 1e-6) return out;
  }
}

function path(points: ([x: number, y: number] | null)[]): string {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (p) d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    pen = !!p;
  }
  return d;
}

function useWidth(first: number): [ref: { current: HTMLElement | null }, width: number] {
  const ref = useRef<HTMLElement>(null);
  const [width, set] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new ResizeObserver(() => el.clientWidth && set(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

let ids = 0;

/** Lines over a stack of areas, on one scale. `columns` is how many rows the longest run has, so a late one starts late. */
export function Plot({ title, unit, rows, columns, minutes, height = 120, stack = [], lines = [], floor = true, fill = false, marks = [], moment }: {
  title: string; unit: string; rows: number[][]; columns: number; minutes: number; height?: number; stack?: Series[]; lines?: Series[];
  /** Start the scale at zero. Prices do not: what matters is how they move. */
  floor?: boolean;
  /** Tint what lies under the only line. */
  fill?: boolean;
  marks?: { back: number; kind: string }[]; moment: Moment;
}) {
  const [box, width] = useWidth(560);
  const [id] = useState(() => `hatch${ids++}`);
  const { back, point } = moment;
  const H = height - FOOT;
  const n = Math.max(2, columns);
  const x = (i: number) => GUTTER + ((i + n - rows.length) / (n - 1)) * (width - GUTTER - 5);

  const tops: number[][] = [];
  rows.forEach((r) => {
    let sum = 0;
    tops.push(stack.map((s) => (sum += s.of(r) ?? 0)));
  });
  const values = [...rows.flatMap((r) => lines.map((l) => l.of(r))).filter((v) => v !== null), ...tops.map((t) => t[t.length - 1] ?? 0).filter(() => stack.length > 0)];
  let [low, high] = values.length ? [Math.min(...values), Math.max(...values)] : [0, 1];
  if (floor) [low, high] = [Math.min(0, low), Math.max(high, 1)];
  else if (high - low < high * 0.12) [low, high] = [low - high * 0.06, high + high * 0.06];
  const scale = ticks(low, high);
  const [bottom, top] = [scale[0]!, scale[scale.length - 1]!];
  const y = (v: number) => 5 + (1 - (v - bottom) / (top - bottom)) * (H - 5);

  const at = rows.length - 1 - Math.min(back ?? 0, rows.length - 1);
  const row = rows[at];
  const known = back === null || back < rows.length;
  const drawn = lines.map((l) => ({ ...l, dots: rows.map((r, i) => { const v = l.of(r); return v === null ? null : ([x(i), y(v)] as [number, number]); }) }));
  const seek = (e: PointerEvent) => {
    const left = (e.currentTarget as Element).getBoundingClientRect().left;
    point(Math.max(0, Math.min(n - 1, Math.round((n - 1) * (1 - (e.clientX - left - GUTTER) / (width - GUTTER - 5))))));
  };
  const key = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
    if (!by) return;
    // The map listens for the same keys.
    e.stopPropagation();
    e.preventDefault();
    point(Math.max(0, Math.min(n - 1, (back ?? 0) + by)));
  };
  const legend = [...lines, ...stack];
  return (
    <figure class="plot" ref={box as never}>
      <figcaption>{title}<small>{unit}</small></figcaption>
      <ul class="keys">
        {legend.map((s) => {
          const v = row && known ? s.of(row) : null;
          return (
            <li key={s.label}><i class={lines.includes(s) ? 'stroke' : s.hatched ? 'hatched' : ''} style={{ '--hue': s.hue }} />{s.label}<b>{v === null ? 'none' : v < 10 && v > 0 ? +v.toFixed(1) : num(v)}</b></li>
          );
        })}
      </ul>
      <svg width={width} height={height} tabIndex={0} role="img" aria-label={`${title}. ${legend.map((s) => `${s.label} ${num((row && s.of(row)) ?? 0)}`).join(', ')}`}
        onPointerMove={seek} onPointerDown={seek} onPointerLeave={() => point(null)} onBlur={() => point(null)} onKeyDown={key}>
        <defs>
          <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.6" height="5" fill="#d9d0ee" /></pattern>
        </defs>
        {scale.map((v) => <g key={v} class={v === 0 ? 'grid zero' : 'grid'}><line x1={GUTTER} x2={width - 5} y1={y(v)} y2={y(v)} /><text x={GUTTER - 7} y={y(v) + 3.5} text-anchor="end">{short(v)}</text></g>)}
        {[1, 0.5].map((k) => <text key={k} class="when" x={GUTTER + (1 - k) * (width - GUTTER - 5)} y={height - 2} text-anchor={k === 1 ? 'start' : 'middle'}>{ago(k * (n - 1) * minutes)}</text>)}
        <text class="when" x={width - 5} y={height - 2} text-anchor="end">Now</text>
        {rows.length > 1 && stack.map((s, k) => {
          const upper = rows.map((_, i) => [x(i), y(tops[i]![k]!)] as [number, number]);
          const lower = rows.map((_, i) => [x(i), y(k ? tops[i]![k - 1]! : 0)] as [number, number]).reverse();
          if (!rows.some((r) => (s.of(r) ?? 0) > 0)) return null;
          return <path key={s.label} class="area" d={`${path([...upper, ...lower])}Z`} fill={s.hatched ? `url(#${id})` : s.hue} />;
        })}
        {fill && drawn.length === 1 && rows.length > 1 && <path class="gap" d={`${path([...drawn[0]!.dots, [x(rows.length - 1), y(bottom)], [x(0), y(bottom)]])}Z`} fill={drawn[0]!.hue} />}
        {drawn.map((l) => <path key={l.label} class="line" d={path(l.dots)} stroke={l.hue} />)}
        {marks.map((m, i) => { const mx = x(rows.length - 1 - m.back); return mx >= GUTTER && <path key={i} class={`mark ${m.kind}`} d={`M${mx - 4} ${H + 1}h8l-4 -7z`} />; })}
        {back !== null && (
          <g class="cursor">
            <line x1={x(rows.length - 1 - back)} x2={x(rows.length - 1 - back)} y1={2} y2={H} />
            {known && drawn.map((l) => l.dots[at] && <circle key={l.label} cx={l.dots[at]![0]} cy={l.dots[at]![1]} r={4} fill={l.hue} />)}
          </g>
        )}
      </svg>
    </figure>
  );
}

/** A line small enough to sit in a row. Its scale is its own. */
export function Spark({ values, hue, width = 70, height = 22 }: { values: (number | null)[]; hue: string; width?: number; height?: number }) {
  const real = values.filter((v) => v !== null);
  if (real.length < 3) return <svg class="spark" width={width} height={height} aria-hidden="true" />;
  const [low, high] = [Math.min(...real), Math.max(...real)];
  // A tenth of a credit should not look like a crash.
  const reach = Math.max(high - low, high * 0.15, 1e-6);
  const mid = (low + high) / 2;
  const dots = values.map((v, i) => (v === null ? null : ([2 + (i / (values.length - 1)) * (width - 6), height / 2 - ((v - mid) / reach) * (height - 6)] as [number, number])));
  const end = dots[dots.length - 1];
  return (
    <svg class="spark" width={width} height={height} aria-hidden="true">
      <path d={path(dots)} stroke={hue} />
      {end && <circle cx={end[0]} cy={end[1]} r={2} fill={hue} />}
    </svg>
  );
}
