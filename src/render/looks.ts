import * as THREE from 'three';

/** Company colours. Each stays clear of every other flag on the map. */
export const COLOURS: Record<string, string> = {
  lamp: '#ffdf94', honey: '#ffb52e', bronze: '#c9a24a', fathom: '#38c6ff', dusk: '#a56bff', fern: '#45cc3e',
};

/** Paint: writes what a hull is multiplied by, and returns how brightly its lights burn. */
type Paint = (hue: THREE.Color, heading: number, time: number, out: THREE.Color) => number;
const WHITE = new THREE.Color('#ffffff');
export const PAINTS: Record<string, Paint> = {
  bare: (hue, _h, _t, out) => (out.copy(WHITE).lerp(hue, 0.42), 1),
  coat: (hue, _h, _t, out) => (out.copy(hue).multiplyScalar(1.25), 1),
  night: (hue, _h, _t, out) => (out.setRGB(0.1, 0.1, 0.14).lerp(hue, 0.05), 1.9),
  pearl: (_hue, h, t, out) => (out.setHSL((((h + t * 0.05) / (Math.PI * 2)) % 1 + 1) % 1, 0.55, 0.78).multiplyScalar(1.5), 1.1),
  gilt: (_hue, _h, _t, out) => (out.setRGB(2.3, 1.45, 0.42), 1.2),
  parade: (_hue, _h, _t, out) => (out.setRGB(1.9, 1.9, 2), 1.1),
};

/** A wake: `s` runs from 0 at the engines to 1 at the end. Writes the colour, and returns the width. */
type Wake = (s: number, time: number, id: number, hue: THREE.Color, out: THREE.Color) => number;
const c = (hex: string) => new THREE.Color(hex);
const [EMBER, COAL, GREEN, SEA, VIOLET, BLOOD] = [c('#ffd070'), c('#ff2a08'), c('#4dff9a'), c('#38c6ff'), c('#a56bff'), c('#ff1030')];
const FLAGS = [c('#ff7350'), c('#3fd9b8'), c('#ee6fd0'), c('#6d94ff')];
const cool = (s: number) => (1 - s) * (1 - s);
export const WAKES: Record<string, Wake> = {
  plain: (s, _t, _i, hue, out) => (out.copy(hue).multiplyScalar(cool(s)), 1 - s),
  comet: (s, _t, _i, hue, out) => (out.copy(WHITE).lerp(hue, Math.min(1, s * 2.4)).multiplyScalar(1.5 * (1 - s)), s < 0.12 ? 1.5 : 1.3 * (1 - s) ** 1.6 + 0.15),
  beads: (s, t, i, hue, out) => {
    const on = Math.max(0, Math.sin(s * 34 - t * 5 + i)) ** 2;
    out.copy(hue).multiplyScalar((0.12 + on * 1.7) * (1 - s));
    return (0.35 + on) * (1.1 - s * 0.6);
  },
  ember: (s, t, i, _hue, out) => (out.copy(EMBER).lerp(COAL, Math.min(1, s * 1.7)).multiplyScalar(1.35 * cool(s) * (0.85 + 0.3 * Math.sin(t * 23 + s * 40 + i))), (1 - s) * 1.15),
  aurora: (s, t, i, _hue, out) => {
    const at = (Math.sin(s * 5 - t * 1.7 + i) + 1) / 2;
    out.copy(GREEN).lerp(at < 0.5 ? SEA : VIOLET, Math.abs(at - 0.5) * 2 * Math.min(1, s * 3)).multiplyScalar(1.25 * (1 - s));
    return (1 - s) * (1.35 + 0.5 * Math.sin(s * 11 - t * 3 + i));
  },
  flags: (s, _t, _i, _hue, out) => (out.copy(FLAGS[Math.min(3, Math.floor(s * 4))]!).multiplyScalar(1.4 * (1 - s * 0.8)), 1.2 - s * 0.8),
  blood: (s, _t, _i, _hue, out) => (out.copy(BLOOD).multiplyScalar(1.7 * (1 - s) ** 1.4), 1.5 * (1 - s) ** 0.7),
};

/** Ring lamps, the light inside, and the lane between. */
export const GATES: Record<string, { swirl: string; lane: string; lamp: string }> = {
  violet: { swirl: '#8f7dff', lane: '#6b57f2', lamp: '#ffffff' },
  deep: { swirl: '#2fd6b0', lane: '#1c9c94', lamp: '#7dffc8' },
  rose: { swirl: '#ff7fb0', lane: '#c2467e', lamp: '#ffa9b8' },
  crownlight: { swirl: '#ffb347', lane: '#b8742a', lamp: '#ffd070' },
};

/** `pull` draws the corners of the map away from the powers' own hues, towards `far`. */
export const SKIES: Record<string, { mid: number[]; far: number[]; pull: number; base: number[]; gas: number; stars: number }> = {
  dusklands: { mid: [0.085, 0.04, 0.165], far: [0, 0, 0], pull: 0, base: [0.0065, 0.0045, 0.014], gas: 1, stars: 1 },
  tide: { mid: [0.018, 0.1, 0.13], far: [0.02, 0.13, 0.17], pull: 0.65, base: [0.003, 0.008, 0.014], gas: 1.1, stars: 1.5 },
  forge: { mid: [0.18, 0.052, 0.024], far: [0.23, 0.085, 0.03], pull: 0.65, base: [0.012, 0.005, 0.004], gas: 1.15, stars: 0.8 },
  ink: { mid: [0.032, 0.032, 0.052], far: [0.03, 0.034, 0.05], pull: 0.8, base: [0.002, 0.002, 0.005], gas: 0.4, stars: 2 },
  morning: { mid: [0.21, 0.105, 0.09], far: [0.27, 0.15, 0.1], pull: 0.55, base: [0.014, 0.008, 0.014], gas: 1.15, stars: 0.85 },
};
