/** BGM・効果音。音源ファイルは使わず、すべて Web Audio でその場で合成する。 */

export type Track = 'title' | 'bake' | 'play' | 'result';

/** [16分音符の位置, MIDIノート, 長さ(16分)] */
type Note = [number, number, number];

// オリジナルのお囃子。ニ長調ヨナ抜き (D E F# A B)
const MELODY_A: Note[] = [
  [0, 81, 3], [3, 83, 1], [4, 81, 2], [6, 78, 2], [8, 76, 2], [10, 78, 2], [12, 74, 4],
  [16, 76, 3], [19, 78, 1], [20, 81, 2], [22, 78, 2], [24, 76, 6], [30, 78, 1], [31, 76, 1],
  [32, 74, 2], [34, 76, 2], [36, 78, 2], [38, 81, 2], [40, 83, 3], [43, 86, 1], [44, 83, 4],
  [48, 81, 2], [50, 78, 2], [52, 76, 2], [54, 78, 2], [56, 74, 6],
];
const MELODY_B: Note[] = [
  [0, 86, 3], [3, 88, 1], [4, 86, 2], [6, 83, 2], [8, 81, 4], [12, 83, 2], [14, 81, 2],
  [16, 78, 2], [18, 81, 2], [20, 83, 2], [22, 81, 2], [24, 78, 6], [30, 76, 2],
  [32, 78, 1], [33, 78, 1], [34, 81, 2], [36, 78, 1], [37, 78, 1], [38, 76, 2], [40, 74, 2], [42, 76, 2], [44, 78, 4],
  [48, 81, 2], [50, 83, 2], [52, 81, 1], [53, 78, 1], [54, 76, 2], [56, 74, 7],
];
const BASS = [50, 50, 47, 45, 50, 50, 45, 50]; // 半小節ごと
const PLUCK = [0, 7, 12, 7, 4, 7, 12, 7];

const TEMPO: Record<Track, number> = { title: 104, bake: 92, play: 144, result: 116 };

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private reverb!: GainNode;
  private noise!: AudioBuffer;
  private plucks = new Map<number, AudioBuffer>();
  private track: Track | null = null;
  private step = 0;
  private nextTime = 0;
  private sizzle: GainNode | null = null;
  muted = false;

  /** 音が出せる状態になった、または止まったとき */
  onStateChange: () => void = () => {};

  /** 音を出せる状態か。ブラウザは、画面に触れるまで音を止めていることが多い */
  get running() {
    return this.ctx?.state === 'running';
  }

  /** 自動再生が許されていなければ、ユーザー操作の中で呼ばれたときに鳴り始める */
  unlock() {
    if (!this.ctx) this.init();
    if (this.ctx!.state !== 'running' && !document.hidden) void this.ctx!.resume();
  }

  private init() {
    const ctx = (this.ctx = new AudioContext());
    ctx.onstatechange = () => this.onStateChange();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);
    this.music = ctx.createGain();
    this.music.gain.value = 0.5;
    this.music.connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const impulse = ctx.createBuffer(2, ctx.sampleRate * 1.3, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = impulse.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    const conv = ctx.createConvolver();
    conv.buffer = impulse;
    this.reverb = ctx.createGain();
    this.reverb.gain.value = 0.28;
    this.reverb.connect(conv).connect(this.master);

    window.setInterval(() => this.schedule(), 40);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void ctx.suspend();
      else void ctx.resume();
    });
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  play(track: Track | null) {
    if (track === this.track) return;
    this.track = track;
    this.step = 0;
    if (this.ctx) this.nextTime = this.ctx.currentTime + 0.08;
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.track || ctx.state !== 'running') return;
    if (this.nextTime < ctx.currentTime) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.18) {
      const sixteenth = 60 / TEMPO[this.track] / 4;
      this.playStep(this.track, this.step, this.nextTime, sixteenth);
      // 祭囃子らしく少し跳ねさせる
      this.nextTime += sixteenth * (this.step % 2 === 0 ? 1.14 : 0.86);
      this.step++;
    }
  }

  private playStep(track: Track, step: number, t: number, len: number) {
    const s = step % 128;
    const inPhrase = s % 64;
    const beat = s % 16;

    if (track !== 'bake') {
      const melody = s < 64 ? MELODY_A : MELODY_B;
      for (const [at, note, dur] of melody) {
        if (at === inPhrase) this.flute(t, note, dur * len * 0.94, track === 'play' ? 0.15 : 0.13);
      }
    } else if (inPhrase % 32 === 0) {
      this.flute(t, inPhrase === 0 ? 74 : 76, len * 10, 0.07);
    }

    const root = BASS[Math.floor(s / 8) % 8];
    if (beat % 8 === 0) this.bass(t, root - 12, len * 6);
    if (step % 2 === 0 && (track !== 'bake' || step % 4 === 0)) {
      this.pluck(t, root + PLUCK[(step / 2) % 8], beat % 4 === 0 ? 0.2 : 0.13);
    }

    if (track === 'play') {
      if ([0, 6, 8, 11, 14].includes(beat)) this.taiko(t, beat === 0 || beat === 8 ? 0.75 : 0.45);
      if ([4, 12, 13].includes(beat)) this.rim(t, 0.25);
      if (beat % 4 === 0) this.kane(t, 0.09, 0.22);
      else if (beat % 4 >= 2) this.kane(t, 0.045, 0.05);
      if (inPhrase >= 60) this.taiko(t, 0.4);
    } else if (track !== 'bake') {
      if ([0, 10].includes(beat)) this.taiko(t, 0.5);
      if ([4, 12].includes(beat)) this.rim(t, 0.16);
      if (beat === 0 || beat === 6 || beat === 8) this.kane(t, 0.05, 0.2);
    } else if (beat === 0) {
      this.taiko(t, 0.3);
    }
  }

  // ---- 楽器 ----

  private env(t: number, peak: number, attack: number, decay: number, out: AudioNode) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }

  private osc(type: OscillatorType, freq: number, t: number, end: number, out: AudioNode) {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(out);
    o.start(t);
    o.stop(end);
    return o;
  }

  private hiss(t: number, dur: number, type: BiquadFilterType, freq: number, q: number, out: AudioNode) {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    src.connect(f).connect(out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur);
    return f;
  }

  private flute(t: number, note: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.025);
    g.gain.setValueAtTime(vol * 0.85, t + Math.max(0.03, dur - 0.04));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.03);
    g.connect(this.music);
    g.connect(this.reverb);
    const f = midi(note);
    const end = t + dur + 0.05;
    const o1 = this.osc('sine', f, t, end, g);
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    g2.connect(g);
    const o2 = this.osc('triangle', f * 2, t, end, g2);
    // 篠笛らしい「打ち指」: 頭を一瞬だけ上の音から入る
    for (const [o, k] of [[o1, 1], [o2, 2]] as const) {
      o.frequency.setValueAtTime(f * k * 1.12, t);
      o.frequency.exponentialRampToValueAtTime(f * k, t + 0.035);
    }
    if (dur > 0.28) {
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(f * 0.012, t + dur);
      depth.connect(o1.frequency);
      this.osc('sine', 5.6, t, end, depth);
    }
    const breath = ctx.createGain();
    breath.gain.value = 0.16;
    breath.connect(g);
    this.hiss(t, dur + 0.03, 'bandpass', f * 1.5, 2, breath);
  }

  private pluck(t: number, note: number, vol: number) {
    const ctx = this.ctx!;
    let buffer = this.plucks.get(note);
    if (!buffer) {
      // Karplus-Strong による三味線風の撥弦音
      const period = Math.round(ctx.sampleRate / midi(note));
      buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.7), ctx.sampleRate);
      const d = buffer.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] = i < period ? Math.random() * 2 - 1
          : (d[i - period] + d[Math.max(0, i - period - 1)]) * 0.4955;
      }
      this.plucks.set(note, buffer);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.music);
    src.start(t);
  }

  private bass(t: number, note: number, dur: number) {
    this.osc('triangle', midi(note), t, t + dur + 0.1, this.env(t, 0.24, 0.01, dur, this.music));
  }

  private taiko(t: number, vol: number, out: AudioNode = this.music) {
    const o = this.osc('sine', 150, t, t + 0.5, this.env(t, vol, 0.003, 0.36, out));
    o.frequency.exponentialRampToValueAtTime(58, t + 0.12);
    this.hiss(t, 0.06, 'lowpass', 900, 0.7, this.env(t, vol * 0.5, 0.002, 0.05, out));
  }

  private rim(t: number, vol: number) {
    this.hiss(t, 0.06, 'bandpass', 2100, 4, this.env(t, vol * 2, 0.001, 0.045, this.music));
    this.osc('square', 820, t, t + 0.04, this.env(t, vol * 0.25, 0.001, 0.03, this.music));
  }

  private kane(t: number, vol: number, decay: number) {
    const g = this.env(t, vol, 0.001, decay, this.music);
    for (const f of [2310, 3490, 5120]) this.osc('triangle', f, t, t + decay + 0.02, g);
  }

  // ---- 効果音 ----

  private get now() {
    return this.ctx!.currentTime;
  }

  private slide(type: OscillatorType, from: number, to: number, dur: number, vol: number, delay = 0) {
    if (!this.ctx) return;
    const t = this.now + delay;
    const o = this.osc(type, from, t, t + dur + 0.05, this.env(t, vol, 0.006, dur, this.sfx));
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
  }

  private burst(type: BiquadFilterType, from: number, to: number, dur: number, vol: number, delay = 0, q = 1) {
    if (!this.ctx) return;
    const t = this.now + delay;
    const f = this.hiss(t, dur + 0.05, type, from, q, this.env(t, vol, 0.01, dur, this.sfx));
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
  }

  click() {
    this.slide('triangle', 620, 940, 0.09, 0.3);
  }

  grab() {
    this.slide('sine', 320, 470, 0.05, 0.16);
  }

  /** 投げた音。成否はこの音から分からないよう、常に同じ組み立てにする */
  toss(n: number) {
    const base = 380 * Math.pow(2, ([0, 2, 4, 7, 9][n % 5] + 12 * (Math.floor(n / 5) % 2)) / 12);
    this.slide('sine', base, base * 2.1, 0.13, 0.42);
    this.burst('bandpass', 700, 2600, 0.18, 0.2, 0.01);
  }

  /** 目の前で台や金具に当たった音。蓋の側の成否には使わない */
  bump(metal: boolean) {
    if (!this.ctx) return;
    this.slide('sine', metal ? 330 : 190, metal ? 210 : 90, 0.11, 0.4);
    if (metal) this.slide('triangle', 1480, 1400, 0.16, 0.08);
  }

  fizzle() {
    this.slide('sine', 300, 170, 0.14, 0.25);
  }

  pour(dur: number) {
    if (!this.ctx) return;
    for (let t = 0; t < dur; t += 0.075) {
      const f = 260 + Math.random() * 260;
      this.slide('sine', f, f * 1.7, 0.06, 0.07, t);
    }
    this.burst('lowpass', 500, 900, dur, 0.1);
  }

  clank(vol = 1) {
    if (!this.ctx) return;
    const t = this.now;
    this.taiko(t, 0.5 * vol, this.sfx);
    const g = this.env(t, 0.13 * vol, 0.001, 0.5, this.sfx);
    for (const f of [523, 1187, 1743, 2689]) this.osc('triangle', f, t, t + 0.6, g);
  }

  creak() {
    this.slide('sawtooth', 160, 300, 0.45, 0.05);
    this.burst('highpass', 3000, 5000, 0.7, 0.1, 0.1);
  }

  steam() {
    this.burst('highpass', 5200, 2600, 0.32, 0.2);
    this.slide('sine', 900, 1300, 0.12, 0.05);
  }

  setSizzle(on: boolean) {
    if (!this.ctx) return;
    if (on && !this.sizzle) {
      this.sizzle = this.ctx.createGain();
      this.sizzle.gain.value = 0.0001;
      this.sizzle.connect(this.sfx);
      this.hiss(this.now, 3600, 'bandpass', 5200, 0.6, this.sizzle);
      this.sizzle.gain.exponentialRampToValueAtTime(0.045, this.now + 0.6);
    } else if (!on && this.sizzle) {
      const node = this.sizzle;
      this.sizzle = null;
      node.gain.setTargetAtTime(0, this.now, 0.1);
      window.setTimeout(() => node.disconnect(), 800);
    }
  }

  ready() {
    if (this.ctx) this.taiko(this.now, 0.9, this.sfx);
  }

  go() {
    if (!this.ctx) return;
    this.taiko(this.now, 1, this.sfx);
    this.slide('square', 740, 1480, 0.3, 0.12);
  }

  /** 残り時間わずかの合図。最後の3秒は高く鳴らす */
  tick(last: boolean) {
    this.slide('square', last ? 1320 : 880, last ? 1310 : 870, 0.08, 0.09);
  }

  finish() {
    if (!this.ctx) return;
    this.slide('square', 1480, 1470, 0.7, 0.07);
    this.taiko(this.now, 1, this.sfx);
    this.taiko(this.now + 0.14, 1, this.sfx);
  }

  whoosh() {
    this.burst('bandpass', 300, 1500, 0.7, 0.3);
  }

  scrape() {
    this.burst('bandpass', 1800, 2900, 0.7, 0.16, 0, 3);
  }

  count(n: number) {
    const f = 440 * Math.pow(2, Math.min(n, 30) / 15);
    this.slide('triangle', f, f * 1.02, 0.12, 0.3);
    this.burst('highpass', 2500, 1800, 0.07, 0.12);
  }

  drumroll(dur: number) {
    if (!this.ctx) return;
    for (let t = 0; t < dur; t += 0.055) this.taiko(this.now + t, 0.12 + 0.25 * (t / dur), this.sfx);
  }

  fanfare(big: boolean) {
    if (!this.ctx) return;
    const notes = big ? [74, 78, 81, 86, 83, 86, 90] : [74, 76, 78, 81];
    notes.forEach((n, i) => {
      const last = i === notes.length - 1;
      this.slide('triangle', midi(n), midi(n), last ? 0.9 : 0.16, 0.26, i * 0.11);
      this.slide('square', midi(n - 12), midi(n - 12), last ? 0.7 : 0.12, 0.06, i * 0.11);
    });
    this.taiko(this.now, 0.9, this.sfx);
    this.kane(this.now + notes.length * 0.11, 0.2, 0.8);
  }

  sad() {
    [69, 68, 67, 66].forEach((n, i) => this.slide('triangle', midi(n), midi(n) * 0.98, 0.26, 0.22, i * 0.24));
  }

  firework() {
    if (!this.running) return; // 止まっている間にためると、鳴り始めに一斉に響く
    this.burst('lowpass', 420, 60, 0.9, 0.14);
  }
}

export const audio = new GameAudio();
