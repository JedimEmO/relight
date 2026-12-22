/**
 * A single-stroke alphabet drawn for this game: chart lettering, for the title
 * and the names of places. Glyphs sit on a 14-unit line.
 */
const GLYPHS: Record<string, [width: number, path: string]> = {
  a: [10, 'M0 14L5 0L10 14'],
  b: [9.5, 'M0 0V14H6A3.5 3.5 0 0 0 6 7H0M5.5 7A3.5 3.5 0 0 0 5.5 0H0'],
  c: [10, 'M10 1.5A6.5 6.5 0 1 0 10 12.5'],
  d: [10, 'M0 0V14H3A7 7 0 0 0 3 0Z'],
  e: [8.5, 'M8.5 0H0V14H8.5M0 7H6.5'],
  f: [8.5, 'M8.5 0H0V14M0 7H6.5'],
  g: [10, 'M10 1.5A6.5 6.5 0 1 0 10 12.5V7.5H6.5'],
  h: [9, 'M0 0V14M9 0V14M0 7H9'],
  i: [0, 'M0 0V14'],
  j: [6, 'M6 0V10.5A3.4 3.4 0 0 1 0 12'],
  k: [9, 'M0 0V14M8.5 0L0 8M3 5.4L9 14'],
  l: [7.5, 'M0 0V14H7.5'],
  m: [11, 'M0 14V0L5.5 8L11 0V14'],
  n: [9.5, 'M0 14V0L9.5 14V0'],
  o: [13, 'M6.5 0.2A6.5 6.8 0 1 0 6.5 13.8A6.5 6.8 0 1 0 6.5 0.2'],
  p: [9, 'M0 14V0H5A4 4 0 0 1 5 8H0'],
  q: [13, 'M6.5 0.2A6.5 6.8 0 1 0 6.5 13.8A6.5 6.8 0 1 0 6.5 0.2M8.5 9.5L13 14'],
  r: [9, 'M0 14V0H5A4 4 0 0 1 5 8H0M4.5 8L9 14'],
  s: [8.5, 'M8 1.4C5.5 -0.8 0.4 -0.2 0.4 3.4C0.4 7.4 8.4 6.2 8.4 10.4C8.4 14.4 2.6 14.8 0 12.2'],
  t: [10, 'M0 0H10M5 0V14'],
  u: [9, 'M0 0V9.5A4.5 4.5 0 0 0 9 9.5V0'],
  v: [10, 'M0 0L5 14L10 0'],
  w: [14, 'M0 0L3.5 14L7 3L10.5 14L14 0'],
  x: [9, 'M0 0L9 14M9 0L0 14'],
  y: [10, 'M0 0L5 7.5L10 0M5 7.5V14'],
  z: [9, 'M0 0H9L0 14H9'],
  '’': [1, 'M1 0L0 3'],
};
const GAP = 4.6;
const SPACE = 8;

/** Where each stroke of a line of text goes, for whoever draws it. */
export function strokes(text: string): { width: number; parts: [x: number, path: string][] } {
  let x = 0;
  const parts: [number, string][] = [];
  for (const ch of text.toLowerCase()) {
    const glyph = GLYPHS[ch];
    if (!glyph) {
      x += SPACE;
      continue;
    }
    parts.push([x, glyph[1]]);
    x += glyph[0] + GAP;
  }
  return { width: x - GAP, parts };
}

export function Lettering({ text, size, weight = 1.35 }: { text: string; size: number; weight?: number }) {
  const { width, parts } = strokes(text);
  const k = size / 14;
  return (
    <svg class="lettering" role="img" aria-label={text} width={(width + 2) * k} height={16 * k} viewBox={`-1 -1 ${width + 2} 16`} style={{ strokeWidth: weight }}>
      {parts.map(([x, d]) => <path key={x} d={d} transform={`translate(${x} 0)`} />)}
    </svg>
  );
}
