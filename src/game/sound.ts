export type Song = 'pond' | 'grove' | 'foundry' | 'dream' | 'spire' | 'boss';
const SONG: Record<Song, string> = {
  pond: 'bgm_act1_mire', grove: 'bgm_act2_3_canopy', foundry: 'bgm_act4_foundry', dream: 'bgm_act5_mirage', spire: 'bgm_act6_7_spire', boss: 'bgm_boss_duel',
};
const FX = ['step_moss', 'step_scale', 'step_water', 'step_glass', 'land_soft', 'dash_whoosh', 'hit_impact', 'flesh_thud', 'shell_crack', 'metal_deflect', 'slam_boom', 'echo_bell', 'bash_charge', 'bash_launch', 'byte_pickup'] as const;
export type FxName = (typeof FX)[number];

/** Recorded foley for texture, small synthesised layers for weight and for notes that answer the player. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private musicTone!: BiquadFilterNode;
  private fx!: GainNode;
  private verb!: GainNode;
  private bank = new Map<string, AudioBuffer>();
  private song: { name: Song; el: HTMLAudioElement; g: GainNode } | null = null;
  private want: Song | null = null;
  private last = new Map<string, number>();
  private noiseBuf!: AudioBuffer;
  musicVol = 0.7;
  fxVol = 0.85;
  muted = false;

  /** Browsers only allow sound after a gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    const c = (this.ctx = new C());
    this.master = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;
    this.master.connect(comp).connect(c.destination);
    this.musicTone = c.createBiquadFilter();
    this.musicTone.type = 'lowpass';
    this.musicTone.frequency.value = 18000;
    this.music = c.createGain();
    this.music.connect(this.musicTone).connect(this.master);
    this.fx = c.createGain();
    this.fx.connect(this.master);
    const conv = c.createConvolver();
    const n = c.sampleRate * 1.9;
    const ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
    }
    conv.buffer = ir;
    this.verb = c.createGain();
    this.verb.gain.value = 0.22;
    this.verb.connect(conv).connect(this.master);
    this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.levels();
    for (const f of FX)
      fetch(`/assets/audio/sfx/${f}.mp3`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => this.bank.set(f, b)).catch(() => {});
    if (this.want) this.play(this.want);
  }
  levels(music = this.musicVol, fx = this.fxVol, muted = this.muted) {
    this.musicVol = music;
    this.fxVol = fx;
    this.muted = muted;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.05);
    this.music.gain.setTargetAtTime(music * 0.62, t, 0.1);
    this.fx.gain.setTargetAtTime(fx, t, 0.05);
  }
  play(name: Song | null, fade = 1.6) {
    this.want = name;
    const c = this.ctx;
    if (!c || this.song?.name === name) return;
    const old = this.song;
    if (old) {
      old.g.gain.cancelScheduledValues(c.currentTime);
      old.g.gain.setTargetAtTime(0, c.currentTime, fade / 3);
      setTimeout(() => {
        old.el.pause();
        old.el.src = '';
      }, fade * 1000 + 700);
    }
    this.song = null;
    if (!name) return;
    const el = new Audio(`/assets/audio/bgm/${SONG[name]}.mp3`);
    el.loop = true;
    el.preload = 'auto';
    const g = c.createGain();
    g.gain.value = 0;
    c.createMediaElementSource(el).connect(g).connect(this.music);
    g.gain.setTargetAtTime(1, c.currentTime + 0.1, fade / 2);
    this.song = { name, el, g };
    void el.play().catch(() => {});
  }
  /** Muffle the music: under water, while time is held, in a dream. */
  tone(hz: number, t = 0.12) {
    if (this.ctx) this.musicTone.frequency.setTargetAtTime(hz, this.ctx.currentTime, t);
  }
  pause(on: boolean) {
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else void this.ctx.resume();
    if (this.song) on ? this.song.el.pause() : void this.song.el.play().catch(() => {});
  }
  fxPlay(name: FxName, vol = 1, rate = 1, spread = 0.08, wet = 0, gap = 0.035) {
    const c = this.ctx,
      b = this.bank.get(name);
    if (!c || !b) return;
    const now = c.currentTime;
    if (now - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, now);
    const s = c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 2 * spread);
    const g = c.createGain();
    g.gain.value = vol;
    s.connect(g).connect(this.fx);
    if (wet) {
      const w = c.createGain();
      w.gain.value = wet;
      g.connect(w).connect(this.verb);
    }
    s.start();
  }
  /** A pitched drop: the body of a blow. */
  thump(f0 = 150, f1 = 44, dur = 0.16, vol = 0.7) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator(),
      g = c.createGain();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.3);
    o.connect(g).connect(this.fx);
    o.start(t);
    o.stop(t + dur * 1.4);
  }
  /** Air: swings, gusts, debris. */
  air(from: number, to: number, dur = 0.12, vol = 0.3, q = 1.1) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.fx);
    s.start(t, Math.random() * 0.6, dur + 0.05);
  }
  /** Glass notes. The world's scale is D major pentatonic, so any order sounds right. */
  note(step: number, vol = 0.2, dur = 0.9, wait = 0) {
    const c = this.ctx;
    if (!c) return;
    const S = [0, 2, 4, 7, 9];
    const semi = S[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5);
    const f = 293.66 * Math.pow(2, semi / 12);
    const t = c.currentTime + wait;
    for (const [m, v] of [[1, 1], [2.01, 0.34], [3.98, 0.1]]) {
      const o = c.createOscillator(),
        g = c.createGain();
      o.type = 'sine';
      o.frequency.value = f * m;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / m ** 0.4);
      o.connect(g);
      g.connect(this.fx);
      g.connect(this.verb);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  }
}
