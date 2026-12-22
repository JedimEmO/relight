import type { Signal } from '../sim/types';
import { Band, SCORES } from './scores';

/** Seconds a piece gets before a shuffle moves on. */
const TURN = 260;

/** Everything heard is synthesised here; there are no audio files. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private wet!: GainNode;
  private lastChime = 0;
  private lastBoom = 0;
  muted = false;
  /** What should be playing: one piece, or several in turn. */
  private wish = { piece: 'home', turns: null as string[] | null };
  private playing: { piece: string; since: number; stop: () => void } | null = null;

  constructor() {
    // Reading storage throws where the browser blocks it.
    try { this.muted = localStorage.getItem('relight.muted') === '1'; } catch { /* plays with sound */ }
  }

  /** Browsers only allow sound after a gesture. */
  wake(): void {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.5;
    const limit = ctx.createDynamicsCompressor();
    this.out.connect(limit).connect(ctx.destination);
    const hall = ctx.createConvolver();
    const n = ctx.sampleRate * 4;
    const tail = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = tail.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2;
    }
    hall.buffer = tail;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.5;
    this.wet.connect(hall).connect(this.out);
    this.follow();
    setInterval(() => this.follow(), 5000);
  }

  toggle(): void {
    this.muted = !this.muted;
    try { localStorage.setItem('relight.muted', this.muted ? '1' : '0'); } catch { /* forgotten on reload */ }
    if (this.ctx) this.out.gain.linearRampToValueAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime + 0.3);
  }

  /** Chooses the music. With `turns` it moves on to another of them every few minutes. */
  tune(piece: string, turns: string[] | null = null): void {
    this.wish = { piece, turns: turns && turns.length > 1 ? turns : null };
    if (this.ctx) this.follow();
  }

  private follow(): void {
    const ctx = this.ctx!;
    const { piece, turns } = this.wish;
    let next = piece;
    if (turns) {
      const now = this.playing;
      const stay = now && turns.includes(now.piece) && ctx.currentTime - now.since < TURN;
      next = stay ? now.piece : turns[((now ? turns.indexOf(now.piece) : Math.floor(Math.random() * turns.length)) + 1) % turns.length]!;
    }
    if (this.playing?.piece === next) return;
    this.playing?.stop();
    const score = SCORES[next];
    this.playing = { piece: next, since: ctx.currentTime, stop: score ? this.perform(score) : this.pad() };
  }

  /** Writes a score out a little ahead of the clock, bar by bar. */
  private perform(score: (typeof SCORES)[string]): () => void {
    const ctx = this.ctx!;
    const [dry, wet] = [ctx.createGain(), ctx.createGain()];
    dry.connect(this.out);
    wet.connect(this.wet);
    const band = new Band(ctx, dry, wet);
    let [n, at] = [0, ctx.currentTime + 1.2];
    const write = () => {
      // A tab that slept has missed some bars. Pick up from here.
      if (at < ctx.currentTime) at = ctx.currentTime + 0.1;
      while (at < ctx.currentTime + 3) at += score(band, n++, at);
    };
    write();
    const timer = setInterval(write, 500);
    return () => {
      clearInterval(timer);
      for (const g of [dry, wet]) g.gain.setTargetAtTime(0, ctx.currentTime, 0.7);
      setTimeout(() => [dry, wet].forEach((g) => g.disconnect()), 6000);
    };
  }

  /** The first piece: four chords that breathe. */
  private pad(): () => void {
    const ctx = this.ctx!;
    const chords = [[110, 164.8, 220, 277.2], [92.5, 138.6, 220, 277.2], [73.4, 146.8, 220, 329.6], [82.4, 164.8, 207.7, 246.9]];
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const breath = ctx.createOscillator();
    const depth = ctx.createGain();
    breath.frequency.value = 0.045;
    depth.gain.value = 190;
    breath.connect(depth).connect(filter.frequency);
    breath.start();
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, ctx.currentTime);
    level.gain.linearRampToValueAtTime(0.055, ctx.currentTime + 6);
    filter.connect(level);
    level.connect(this.out);
    level.connect(this.wet);
    const voices = chords[0]!.flatMap((f, i) => [-5, 6].map((cents) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      o.detune.value = cents;
      o.connect(filter);
      o.start();
      return { o, i };
    }));
    let at = 0;
    const timer = setInterval(() => {
      at = (at + 1) % chords.length;
      for (const { o, i } of voices) o.frequency.setTargetAtTime(chords[at]![i]!, ctx.currentTime, 1.6);
    }, 17000);
    return () => {
      clearInterval(timer);
      level.gain.cancelScheduledValues(ctx.currentTime);
      level.gain.setTargetAtTime(0, ctx.currentTime, 0.9);
      for (const o of [breath, ...voices.map((v) => v.o)]) o.stop(ctx.currentTime + 7);
    };
  }

  private note(freq: number, at: number, length: number, gain: number, type: OscillatorType = 'sine'): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = ctx.currentTime + at;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g);
    g.connect(this.out);
    g.connect(this.wet);
    o.start(t);
    o.stop(t + length + 0.1);
  }

  private rumble(at: number, length: number, gain: number, from: number, to: number): void {
    const ctx = this.ctx!;
    const n = Math.floor(ctx.sampleRate * length);
    const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    const g = ctx.createGain();
    const t = ctx.currentTime + at;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(f).connect(g);
    g.connect(this.out);
    g.connect(this.wet);
    src.start(t);
  }

  click(): void {
    if (this.ctx) this.note(880, 0, 0.09, 0.04, 'triangle');
  }

  learn(): void {
    if (this.ctx) [659.3, 880, 1108.7, 1480].forEach((f, i) => this.note(f, i * 0.07, 1.4, 0.05, 'triangle'));
  }

  private pulse: GainNode | null = null;
  /** A slow heartbeat under the music while something is being fought over in view. */
  tension(level: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.pulse) {
      if (!level) return;
      const [o, beat, depth, filter] = [ctx.createOscillator(), ctx.createOscillator(), ctx.createGain(), ctx.createBiquadFilter()];
      const gate = ctx.createGain();
      this.pulse = ctx.createGain();
      this.pulse.gain.value = 0;
      o.type = 'sawtooth';
      o.frequency.value = 55;
      filter.type = 'lowpass';
      filter.frequency.value = 170;
      beat.type = 'sine';
      beat.frequency.value = 1.6;
      gate.gain.value = 0.5;
      depth.gain.value = 0.5;
      beat.connect(depth).connect(gate.gain);
      o.connect(filter).connect(gate).connect(this.pulse).connect(this.out);
      o.start();
      beat.start();
    }
    this.pulse.gain.setTargetAtTime(level * 0.16, ctx.currentTime, 1.2);
  }

  play(signals: Signal[]): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const scale = [440, 554.4, 659.3, 740, 880, 1108.7, 1318.5];
    for (const s of signals) {
      switch (s.type) {
        case 'income':
          if (s.amount > 0 && ctx.currentTime - this.lastChime > 0.25) {
            this.lastChime = ctx.currentTime;
            const i = Math.min(scale.length - 1, Math.floor(Math.log2(1 + s.amount / 60)));
            this.note(scale[i]!, 0, 0.9, 0.07);
            this.note(scale[i]! * 1.5, 0.07, 1.1, 0.045);
          }
          break;
        case 'explosion':
          if (ctx.currentTime - this.lastBoom > 0.12) {
            this.lastBoom = ctx.currentTime;
            this.rumble(0, 1.3, 0.12, 600, 50);
          }
          break;
        case 'boarded':
          // Yours rings up, theirs falls away.
          (s.by === 'player' ? [330, 440, 659.3] : [440, 349.2, 261.6]).forEach((f, i) => this.note(f, i * 0.08, 0.7, 0.05, 'triangle'));
          break;
        case 'claim':
        case 'discover':
          [0, 2, 4, 6].forEach((k, i) => this.note(scale[k]!, i * 0.12, 1.8, 0.07, 'triangle'));
          break;
        case 'built':
          [0, 2, 4].forEach((k, i) => this.note(scale[k]! / 2, i * 0.09, 1.6, 0.1, 'triangle'));
          break;
        case 'capture':
          this.note(146.8, 0, 2.4, 0.13, 'sawtooth');
          this.note(110, 0.35, 2.8, 0.13, 'sawtooth');
          break;
        case 'contract':
          [659.3, 880].forEach((f, i) => this.note(f, i * 0.1, 1, 0.05, 'triangle'));
          break;
        case 'work':
        case 'statue':
        case 'crown':
          this.rumble(0, 4, 0.3, 900, 40);
          [110, 220, 277.2, 329.6, 440, 554.4].forEach((f, i) => this.note(f, 0.3 + i * 0.16, 5, 0.09, i < 2 ? 'sawtooth' : 'triangle'));
          break;
        case 'victory':
          [[220, 277.2, 329.6], [246.9, 311.1, 370], [277.2, 329.6, 440], [440, 554.4, 659.3, 880]].forEach((chord, k) =>
            chord.forEach((f, i) => this.note(f, k * 0.75 + i * 0.05, k === 3 ? 8 : 2.4, 0.08, 'triangle')));
          break;
        case 'event':
          if (s.event.kind === 'swarm') [116.5, 123.5, 174.6].forEach((f, i) => this.note(f, i * 0.2, 4, 0.08, 'sawtooth'));
          break;
        case 'ignite':
          this.rumble(0, 2.2, 0.05, 60, 900);
          this.rumble(1.7, 5, 0.5, 1800, 35);
          [110, 164.8, 220, 277.2, 440, 554.4, 659.3, 880].forEach((f, i) => this.note(f, 1.7 + i * 0.09, 7, 0.1, i < 4 ? 'sawtooth' : 'sine'));
          break;
      }
    }
  }
}
