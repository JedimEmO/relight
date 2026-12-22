import type { WareId } from '../sim/types';

const SHAPES: Record<WareId, [color: string, path: string]> = {
  ore: ['#d58a62', 'M3 9L1.5 5.5L5 2L10 1.8L13.5 5L12.5 10.5L8 13L4 12ZM5 2L7 6L3 9M7 6L12.5 10.5'],
  ice: ['#a9e2f7', 'M7.5 .8L12 5L7.5 14L3 5ZM3 5H12M7.5 .8L6 5L7.5 14L9 5Z'],
  silicon: ['#efdcb2', 'M7.5 1L13 4.2V10.8L7.5 14L2 10.8V4.2ZM2 4.2L7.5 7.4L13 4.2M7.5 7.4V14'],
  gas: ['#c9a6f5', 'M2 5C4 2.5 6 7 8 5C10 3 11.5 6 13.5 4.5M1.5 8.5C4 6 6 10.5 8.5 8.5C10.5 7 11.5 9.5 13.5 8M3 12C5 9.8 7 13.6 9 12C10.3 11 11.2 12.4 12.5 11.6'],
  crystal: ['#7ff0f5', 'M5 14L2.5 6.5L5 1L7.5 6.5ZM10.5 14L8.5 8.5L10.5 4.5L13 8.5ZM5 1V14M10.5 4.5V14M2.5 6.5H7.5M8.5 8.5H13'],
  alloy: ['#d3d1e2', 'M4 3.5H11L14 11.5H1ZM4 3.5L5 8.5H10L11 3.5M5 8.5L1 11.5M10 8.5L14 11.5'],
  fuel: ['#6ff0c8', 'M4 3H11V13H4ZM6 1H9V3M4 9.5H11M4 6.5H11'],
  food: ['#b9ea7e', 'M7.5 14V6M7.5 8C3.5 8 2 5.5 2 2.5C5.5 2.5 7.5 4.5 7.5 8ZM7.5 10.5C11 10.5 13 8.5 13 5C9.5 5 7.5 7 7.5 10.5Z'],
  polymers: ['#ffb36b', 'M4.5 1.5L7.5 3.2V6.6L4.5 8.3L1.5 6.6V3.2ZM10.5 6.7L13.5 8.4V11.8L10.5 13.5L7.5 11.8V8.4ZM7.5 6.6V8.4'],
  circuits: ['#f7a3ec', 'M4 4H11V11H4ZM6.2 6.2H8.8V8.8H6.2ZM5.5 4V1.5M9.5 4V1.5M5.5 11V13.5M9.5 11V13.5M4 5.5H1.5M4 9.5H1.5M11 5.5H13.5M11 9.5H13.5'],
  lenses: ['#8fc4ff', 'M7.5 1C11 4.5 11 10.5 7.5 14C4 10.5 4 4.5 7.5 1ZM1 7.5H4.9M10.1 4.5L13.8 2.8M10.4 7.5H14M10.1 10.5L13.8 12.2'],
  medicine: ['#ff9dba', 'M5.5 1.5H9.5V5.5H13.5V9.5H9.5V13.5H5.5V9.5H1.5V5.5H5.5Z'],
  luxuries: ['#ffd76a', 'M3 2H12L11 6.5C10.5 8.6 9 9.5 7.5 9.5S4.5 8.6 4 6.5ZM7.5 9.5V13M4.5 13.2H10.5M3.4 4.5H11.6'],
  machinery: ['#c3cfa0', 'M7.5 4.7A2.8 2.8 0 1 0 7.5 10.3A2.8 2.8 0 1 0 7.5 4.7M7.5 1V3M7.5 12V14M1 7.5H3M12 7.5H14M2.9 2.9L4.3 4.3M10.7 10.7L12.1 12.1M2.9 12.1L4.3 10.7M10.7 4.3L12.1 2.9'],
  engines: ['#ff9a5a', 'M2 4.5H8L10 2.5V12.5L8 10.5H2ZM10 4.5L14 2M10 7.5H14.2M10 10.5L14 13M4.5 4.5V10.5'],
  emitters: ['#78e0c0', 'M7.5 13.5V8.5M4.5 13.5H10.5M5.8 8.5H9.2L7.5 6ZM3.8 9A5 5 0 1 1 11.2 9M1.6 10.6A8 7.5 0 1 1 13.4 10.6'],
  hulls: ['#9db8e8', 'M1.5 4L7.5 1L13.5 4L12.5 10L7.5 14L2.5 10ZM7.5 1V14M1.5 4L7.5 7L13.5 4'],
  arms: ['#ff8573', 'M7.5 1L13.5 7L7.5 4.6L1.5 7ZM7.5 6L13.5 12L7.5 9.6L1.5 12Z'],
};
export const WARE_COLOR = Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, v[0]])) as Record<WareId, string>;

export function WareIcon({ ware, size = 16 }: { ware: WareId; size?: number }) {
  const [color, path] = SHAPES[ware];
  return (
    <svg class="ware" width={size} height={size} viewBox="0 0 15 15" aria-hidden="true" style={{ stroke: color, fill: `${color}2e` }}>
      <path d={path} />
    </svg>
  );
}

const SIGNS = {
  company: 'M3 14L10 11L17 14L10 4ZM10 4V11',
  economy: 'M3 16V11M8 16V6M13 16V9M18 16V3M1 18H19',
  research: 'M10 2A5.5 5.5 0 0 1 13 12V14H7V12A5.5 5.5 0 0 1 10 2M7.5 17H12.5',
  powers: 'M4 18V3M4 3L16 5.5L12.5 8.5L16 12L4 12.5',
  navy: 'M10 2L13 9L18 13L12 13L10 18L8 13L2 13L7 9Z',
  endings: 'M10 6A4 4 0 1 0 10 14A4 4 0 1 0 10 6M10 1V3M10 17V19M1 10H3M17 10H19M3.6 3.6L5 5M15 15L16.4 16.4M3.6 16.4L5 15M15 5L16.4 3.6',
  finery: 'M10 1.5V4M6 4H14L16 8V13L14 17H6L4 13V8ZM10 8V13',
  map: 'M2 7V2H7M13 2H18V7M18 13V18H13M7 18H2V13',
  home: 'M3 10L10 3L17 10M5.5 8.5V17H14.5V8.5',
  watch: 'M1.5 10C5 4.5 15 4.5 18.5 10C15 15.5 5 15.5 1.5 10ZM10 7A3 3 0 1 0 10 13A3 3 0 1 0 10 7',
  swords: 'M3 3L13 13M17 3L7 13M10.8 15.2L15.2 10.8M9.2 15.2L4.8 10.8M13.5 13.5L16.5 16.5M6.5 13.5L3.5 16.5',
  tick: 'M4 10.5L8 14.5L16 5.5',
  ask: 'M6.5 7A3.5 3.5 0 1 1 11.5 10.2C10.4 10.8 10 11.4 10 12.7M10 15.8V16',
} as const;
export type SignId = keyof typeof SIGNS;

export const Sign = ({ id, size = 20 }: { id: SignId; size?: number }) => (
  <svg class="sign" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true"><path d={SIGNS[id]} /></svg>
);
