/** The instruments, all of them oscillators and noise. Times are in seconds on the context's clock. */
export class Band {
  private noise: AudioBuffer;

  constructor(readonly ctx: BaseAudioContext, readonly dry: AudioNode, readonly wet: AudioNode) {
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** A gain that swells, holds and lets go, wired to both outputs. */
  private voice(t: number, attack: number, hold: number, release: number, gain: number, room: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    g.connect(this.dry);
    const send = this.ctx.createGain();
    send.gain.value = room;
    g.connect(send).connect(this.wet);
    return g;
  }
  private osc(type: OscillatorType, freq: number, t: number, end: number, to: AudioNode, cents = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = cents;
    o.connect(to);
    o.start(t);
    o.stop(end);
    return o;
  }

  pad(notes: number[], t: number, length: number, gain: number, bright = 700): void {
    const end = t + length + 2.2;
    const g = this.voice(t, 1.6, Math.max(0, length - 1.6), 2.1, gain, 1);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(bright * 0.6, t);
    f.frequency.linearRampToValueAtTime(bright, t + length * 0.6);
    f.connect(g);
    for (const n of notes) for (const cents of [-6, 6]) this.osc('sawtooth', hz(n), t, end, f, cents);
  }

  /** An electric piano: one sine bending another, less as it fades. */
  keys(note: number, t: number, length: number, gain: number, bite = 1.4): void {
    const end = t + length + 0.1;
    const g = this.voice(t, 0.008, 0, length, gain, 0.7);
    const body = this.osc('sine', hz(note), t, end, g);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(hz(note) * bite, t);
    depth.gain.exponentialRampToValueAtTime(1, t + Math.min(length, 0.7));
    this.osc('sine', hz(note) * 2, t, end, depth);
    depth.connect(body.frequency);
  }

  bell(note: number, t: number, length: number, gain: number): void {
    const end = t + length + 0.1;
    const g = this.voice(t, 0.004, 0, length, gain, 1.3);
    const body = this.osc('sine', hz(note), t, end, g);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(hz(note) * 1.1, t);
    depth.gain.exponentialRampToValueAtTime(1, t + length * 0.6);
    this.osc('sine', hz(note) * 3.5, t, end, depth);
    depth.connect(body.frequency);
  }

  pluck(note: number, t: number, length: number, gain: number, bright = 2600): void {
    const g = this.voice(t, 0.005, 0, length, gain, 0.6);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(bright, t);
    f.frequency.exponentialRampToValueAtTime(220, t + length * 0.8);
    f.connect(g);
    this.osc('sawtooth', hz(note), t, t + length + 0.1, f, -4);
    this.osc('triangle', hz(note), t, t + length + 0.1, f, 4);
  }

  bass(note: number, t: number, length: number, gain: number): void {
    const g = this.voice(t, 0.02, length * 0.4, length * 0.6, gain, 0.15);
    this.osc('triangle', hz(note), t, t + length + 0.1, g);
    this.osc('sine', hz(note), t, t + length + 0.1, g);
  }

  drum(t: number, gain: number, freq = 84, length = 0.55): void {
    const g = this.voice(t, 0.004, 0, length, gain, 0.5);
    const o = this.osc('sine', freq * 1.9, t, t + length + 0.1, g);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(freq * 0.7, t + length);
  }

  hiss(t: number, length: number, gain: number, freq: number, q = 0.7, attack = 0.003): void {
    const g = this.voice(t, attack, 0, length, gain, 0.4);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(g);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.connect(f);
    src.start(t, Math.random());
    src.stop(t + attack + length + 0.1);
  }

  /** Voices without words: saws through the two bands that make an “ah”. */
  choir(notes: number[], t: number, length: number, gain: number): void {
    const end = t + length + 1.7;
    const g = this.voice(t, 0.7, Math.max(0, length - 0.7), 1.5, gain, 1.4);
    for (const [freq, q, level] of [[620, 3.5, 1], [1080, 5, 0.6], [2600, 6, 0.16]] as const) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const l = this.ctx.createGain();
      l.gain.value = level;
      f.connect(l).connect(g);
      for (const n of notes) for (const cents of [-9, 7]) {
        const o = this.osc('sawtooth', hz(n), t, end, f, cents);
        const shake = this.ctx.createGain();
        shake.gain.value = 7;
        this.osc('sine', 4.7 + cents * 0.05, t, end, shake).connect(shake);
        shake.connect(o.detune);
      }
    }
  }
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)]!;

/** Plays bar `n` from `t` and says how long it is. */
export type Score = (band: Band, n: number, t: number) => number;

/*
 * Every piece keeps to the notes of A major, in one mode or another.
 * The chimes for money, battles and discoveries are in A, so whatever happens lands in tune.
 */

/** A waltz in A. Sixteen bars of tune, then sixteen where the band thinks about it. */
const lamplight: Score = (b, n, t) => {
  const beat = 60 / 80;
  const [Amaj, Fsm, D, E, Csm, Bm] = [[57, 61, 64, 68], [54, 61, 64, 69], [50, 61, 66, 69], [52, 59, 62, 66], [49, 59, 64, 68], [47, 62, 66, 69]];
  const chords = [Amaj, Fsm, D, E, Csm, Fsm, Bm, E, Amaj, Fsm, D, E, Csm, Fsm, E, Amaj];
  const tune: [number, number][][] = [
    [[73, 2], [76, 1]], [[73, 1], [69, 2]], [[66, 1], [69, 1], [73, 1]], [[71, 3]], [[68, 2], [71, 1]], [[69, 1], [66, 2]], [[62, 1], [66, 1], [69, 1]], [[68, 3]],
    [[73, 2], [76, 1]], [[78, 1], [76, 2]], [[74, 1], [73, 1], [69, 1]], [[71, 2], [68, 1]], [[64, 1], [68, 1], [71, 1]], [[69, 3]], [[66, 1], [71, 1], [68, 1]], [[69, 3]],
  ];
  const chord = chords[n % 16]!;
  // A hair late now and then, as hands are.
  const loose = () => Math.random() * 0.018;
  b.bass(chord[0]! - 12, t, beat * 2.4, 0.075);
  for (const k of [1, 2]) for (const note of chord.slice(1)) b.keys(note, t + k * beat + loose(), 1.3, 0.017, 0.7);
  if (n % 2 === 0) b.pad(chord.slice(1), t, beat * 6, 0.0065, 640);
  b.hiss(t + beat * 2 + loose(), 0.16, 0.006, 5200);
  if (n % 32 < 16) {
    let at = t;
    for (const [note, beats] of tune[n % 16]!) {
      b.keys(note + 12, at + loose(), 0.9 + beats * 0.6, 0.043, 1.1);
      if (n % 64 >= 32) b.bell(note + 24, at + loose(), 1.6, 0.007);
      at += beats * beat;
    }
  } else if (Math.random() < 0.7) {
    const from = Math.floor(Math.random() * 3);
    for (let k = from; k < 3; k++) b.keys(pick(chord.slice(1)) + 12, t + (k + pick([0, 0, 0.5])) * beat + loose(), 1.6, 0.026, 0.9);
  }
  return beat * 3;
};

/** D with a raised fourth, a hundred and eight to the minute, and always something being unloaded. */
const market: Score = (b, n, t) => {
  const beat = 60 / 108;
  const chords = [[50, 57, 64, 66, 69], [47, 54, 61, 62, 69], [54, 57, 61, 64, 71], [52, 56, 59, 66, 71]];
  const chord = chords[Math.floor(n / 2) % 4]!;
  const verse = Math.floor(n / 8) % 4;
  const steps = [0, 2, 3, 4, 2, 3, 1, 4];
  steps.forEach((k, i) => {
    if (verse === 3 && i % 2) return;
    b.pluck(chord[k]! + 12, t + i * beat * 0.5, 0.42, (i % 4 === 0 ? 0.034 : 0.022) * (verse ? 1 : 0.8), 1500 + 700 * Math.sin(n * 0.7 + i * 0.4));
  });
  b.bass(chord[0]! - 12, t, beat * 1.3, 0.08);
  b.bass(chord[0]! - 12, t + beat * 1.5, beat * 0.4, 0.055);
  b.bass(chord[n % 2 ? 1 : 0]! - 12, t + beat * 3, beat * 0.8, 0.06);
  if (n % 2 === 0) b.pad(chord.slice(1, 4), t, beat * 8, 0.005, 900);
  if (verse) for (let i = 0; i < 8; i++) b.hiss(t + i * beat * 0.5, 0.05, i % 2 ? 0.012 : 0.005, 7200, 1);
  if (verse > 0 && verse < 3) {
    b.drum(t, 0.07, 58, 0.3);
    b.drum(t + beat * 2.5, 0.045, 58, 0.25);
  }
  // A phrase of four bars, called out over the stalls.
  const call: [number, number][][] = [[[78, 0], [80, 1], [81, 1.5], [78, 3]], [[76, 0.5], [73, 2]], [[74, 0], [76, 1], [78, 1.5], [81, 2.5]], [[80, 0]]];
  if (verse === 1 || verse === 2) for (const [note, at] of call[n % 4]!) b.bell(note + (verse === 2 && n % 8 >= 4 ? 12 : 0), t + at * beat, 1.5, n % 8 >= 4 ? 0.013 : 0.017);
  return beat * 4;
};

/** C sharp, and a long way between things. */
const far: Score = (b, n, t) => {
  const length = 11;
  const chords = [[37, 44, 56], [38, 45, 57, 61], [35, 42, 54, 59], [37, 44, 52, 56], [33, 45, 52, 61], [38, 42, 57, 62]];
  const chord = chords[n % chords.length]!;
  b.pad(chord, t, length, 0.011, 300 + 160 * ((n * 2) % 3));
  b.bass(chord[0]! - 12 < 26 ? chord[0]! : chord[0]! - 12, t, length * 1.1, 0.06);
  b.hiss(t + Math.random() * 3, 6, 0.0055, pick([340, 520, 760]), 4, 4);
  const lights = [68, 69, 73, 76, 80, 81, 85];
  for (let i = 0, at = 1 + Math.random() * 3; at < length && i < 4; i++, at += 1.6 + Math.random() * 3.4) {
    const note = pick(lights);
    b.bell(note, t + at, 6, 0.02);
    // Something answers, from further off.
    if (Math.random() < 0.45) b.bell(pick(lights) - 12, t + at + 0.9, 6, 0.007);
  }
  return length;
};

/** F sharp minor. Two bars that go round and round, and drums that come and go. */
const ledger: Score = (b, n, t) => {
  const beat = 60 / 126;
  const roots = [42, 42, 38, 38, 47, 47, 49, 49];
  const root = roots[n % 8]!;
  const verse = Math.floor(n / 8) % 4;
  const figure = [0, 0, 7, 0, 0, 3, 0, 7];
  // A major third over D; the others are minor. That keeps it in the key.
  const third = root === 38 ? 4 : 3;
  figure.forEach((step, i) => b.pluck(root + 12 + (step === 3 ? third : step), t + i * beat * 0.5, 0.26, i % 4 === 0 ? 0.046 : 0.03, 700 + 260 * verse + (i === 0 ? 500 : 0)));
  b.bass(root, t, beat * 3.4, 0.07);
  if (verse !== 0) {
    b.drum(t, 0.19, 52, 0.7);
    b.drum(t + beat * 1.5, 0.1, 60, 0.5);
    b.drum(t + beat * 3, 0.13, 52, 0.6);
    if (n % 2) for (const [i, k] of [3.25, 3.5, 3.75].entries()) b.drum(t + beat * k, 0.05 + i * 0.03, 92, 0.25);
  }
  if (verse >= 2 && n % 2 === 0) {
    const chord = { 42: [54, 57, 61, 66], 38: [54, 57, 62, 66], 47: [54, 59, 62, 66], 49: [56, 59, 61, 68] }[root]!;
    b.pad(chord, t, beat * 8, 0.011, 1000);
    b.choir([chord[3]! + (verse === 3 ? 12 : 0)], t, beat * 7, 0.016);
  }
  if (verse === 3) for (let i = 1; i < 8; i += 2) b.hiss(t + i * beat * 0.5, 0.07, 0.014, 4200, 1);
  return beat * 4;
};

/** A hymn in A: eight bars that climb, and a rest while the hall empties. */
const relight: Score = (b, n, t) => {
  const beat = 60 / 58;
  const chords = [[45, 57, 64, 69, 73], [44, 59, 64, 68, 71], [42, 57, 61, 69, 73], [38, 57, 62, 66, 74], [49, 57, 64, 69, 76], [38, 57, 66, 69, 78], [40, 56, 64, 71, 76], [45, 57, 64, 69, 81]];
  const verse = Math.floor(n / 8) % 4;
  const chord = chords[n % 8]!;
  const long = beat * 4;
  b.bass(chord[0]!, t, long * 1.05, 0.075);
  b.pad(chord.slice(1, 4), t, long, 0.009, verse === 3 ? 420 : 760);
  if (verse !== 3) b.choir(chord.slice(verse ? 1 : 2), t, long * 0.96, verse === 2 ? 0.014 : 0.0115);
  if (verse >= 1) chord.slice(1).forEach((note, i) => b.keys(note + 12, t + i * beat * 0.5, 3, 0.017, 0.6));
  if (verse === 2) {
    b.bell(chord[4]! + 12, t, 5, 0.017);
    b.drum(t, 0.13, 48, 1.1);
    b.drum(t + beat * 2, 0.06, 48, 0.9);
  }
  if (verse === 3 && n % 2 === 0) b.bell(chord[4]! + 12, t + beat, 6, 0.014);
  return long;
};

export const SCORES: Record<string, Score> = { lamplight, market, far, ledger, relight };
