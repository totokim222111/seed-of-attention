/**
 * v2 Interactive Audio Engine ("첫 물방울 4음 모티프 + 지면별 발소리 + 우선순위 혼합 + 탭 복귀")
 *
 * - BGM: ACID310 + YuE2-3B 48kHz masters, never restarts on minor style nudges;
 *   only transitions cleanly across distinct rooms/bosses and waits for player actions
 *   in the first 90s instead of running ahead of the player!
 * - First 90s Four-Note Droplet Motif (D5 -> F#5 -> A5 -> C#6):
 *     Note 0: First 1 B droplet hits black water
 *     Note 1: Player's first jump
 *     Note 2: Underwater reflection's delayed echo jump
 *     Opening: Whale eye opens -> low cello drone blossoms into upper strings
 *     Note 3: Saved for the very last 15s when the tiny 1 B seed rings the 4th note!
 * - SFX: MiniMax H3 extracted foley (surface-specific footsteps, shell crack, dull thud,
 *   metallic deflect, droplet bell chime, dash, slam, echo) with polyphony cap & danger priority.
 */

export type BgmKeyV2 = 'act1' | 'act2_3' | 'act4' | 'act5' | 'act6_7' | 'boss';

export type SfxKeyV2 =
  | 'step_moss'
  | 'step_water'
  | 'step_scale'
  | 'step_glass'
  | 'step_stone'
  | 'swing_air'
  | 'shell_crack'
  | 'flesh_thud'
  | 'metal_deflect'
  | 'echo_bell'
  | 'echo_launch'
  | 'dash_whoosh'
  | 'slam_boom'
  | 'gp_cleave'
  | 'gem_slice'
  | 'claude_cast'
  | 'claude_nova'
  | 'byte_pickup'
  | 'jump_takeoff'
  | 'land_soft'
  | 'danger_telegraph'
  | 'hurt'
  | 'evolve';

const BGM_URLS: Record<BgmKeyV2, string> = {
  act1: 'assets/audio/bgm/bgm_act1_mire.mp3',
  act2_3: 'assets/audio/bgm/bgm_act2_3_canopy.mp3',
  act4: 'assets/audio/bgm/bgm_act4_foundry.mp3',
  act5: 'assets/audio/bgm/bgm_act5_mirage.mp3',
  act6_7: 'assets/audio/bgm/bgm_act6_7_spire.mp3',
  boss: 'assets/audio/bgm/bgm_boss_duel.mp3',
};

const SFX_URLS: Partial<Record<SfxKeyV2, string>> = {
  step_moss: 'assets/audio/sfx/step_moss.mp3',
  step_water: 'assets/audio/sfx/step_water.mp3',
  step_scale: 'assets/audio/sfx/step_scale.mp3',
  step_glass: 'assets/audio/sfx/step_glass.mp3',
  step_stone: 'assets/audio/sfx/step_scale.mp3',
  swing_air: 'assets/audio/sfx/dash_whoosh.mp3',
  shell_crack: 'assets/audio/sfx/shell_crack.mp3',
  flesh_thud: 'assets/audio/sfx/flesh_thud.mp3',
  metal_deflect: 'assets/audio/sfx/metal_deflect.mp3',
  echo_bell: 'assets/audio/sfx/echo_bell.mp3',
  echo_launch: 'assets/audio/sfx/bash_launch.mp3',
  dash_whoosh: 'assets/audio/sfx/dash_whoosh.mp3',
  slam_boom: 'assets/audio/sfx/slam_boom.mp3',
  gp_cleave: 'assets/audio/sfx/gp_slash.mp3',
  gem_slice: 'assets/audio/sfx/gem_slash.mp3',
  claude_cast: 'assets/audio/sfx/claude_cast.mp3',
  claude_nova: 'assets/audio/sfx/claude_nova.mp3',
  byte_pickup: 'assets/audio/sfx/byte_pickup.mp3',
  land_soft: 'assets/audio/sfx/land_soft.mp3',
};

const VOICE_URLS: Record<string, string> = {
  chatjip_awake: 'assets/audio/voice/chatjip_awake.mp3',
  chatjip_skill: 'assets/audio/voice/chatjip_skill.mp3',
  gemhwang_awake: 'assets/audio/voice/gemhwang_awake.mp3',
  gemhwang_skill: 'assets/audio/voice/gemhwang_skill.mp3',
  claude_awake: 'assets/audio/voice/claude_awake.mp3',
  claude_skill: 'assets/audio/voice/claude_skill.mp3',
  gp_final: 'assets/audio/voice/gp_final.mp3',
  gem_final: 'assets/audio/voice/gem_final.mp3',
  claude_final: 'assets/audio/voice/claude_final.mp3',
};

const SFX_GAIN_MULT: Partial<Record<SfxKeyV2, number>> = {
  claude_cast: 3.4,   // +10.6 dB loudness parity with gp_cleave & gem_slice (source peak -20.2 dBFS -> -9.6 dBFS)
  echo_launch: 1.45,
};

// The signature 4-note waterdrop motif (D5, F#5, A5, C#6) woven through intro, echo bells, and final 15s!
const DROPLET_MOTIF_HZ = [587.33, 739.99, 880.0, 1108.73];

export class AudioEngineV2 {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmBusGain: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private bgmMuffled = false;
  private bgmTargetCutoff = 20000;
  private bgmPlaybackRate = 1.0;
  private orbPitchStep = 0;
  private orbLastAt = 0;
  private sfxBuffers = new Map<string, AudioBuffer>();
  private voiceBuffers = new Map<string, AudioBuffer>();
  private bgmBuffers = new Map<BgmKeyV2, AudioBuffer>();
  private bgmLoading = new Set<BgmKeyV2>();
  private loading = new Set<string>();
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmGain: GainNode | null = null;
  private currentBgm: BgmKeyV2 | null = null;
  private pendingBgmKey: BgmKeyV2 | null = null;
  private bgmHoldingForIntro = false;

  public bgmVolume = 0.45;
  public sfxVolume = 0.78;
  public voiceVolume = 0.92;
  private muted = false;

  private activeVoices = 0;
  private readonly maxConcurrentSfx = 8;
  private lastPlayedAt = new Map<string, number>();
  private activeVoiceNode: AudioBufferSourceNode | null = null;
  private fadeTimers = new Set<number>();
  public playedAssetsLog = new Set<string>();

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.suspendForBackground();
      } else {
        this.resumeIfNeeded();
      }
    });
    // Cleanly tear down Web Audio synchronously before tab closes or hides
    // (Zero HTMLAudioElement media pipeline -> avoids Electron host audible-tab races!)
    window.addEventListener('pagehide', () => this.disposeAll());
    window.addEventListener('beforeunload', () => this.disposeAll());
    window.addEventListener('unload', () => this.disposeAll());
  }

  public suspendForBackground(): void {
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
      } catch {
        // ignore
      }
    }
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  public disposeAll(): void {
    for (const id of this.fadeTimers) {
      window.clearInterval(id);
    }
    this.fadeTimers.clear();
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
      } catch {
        // ignore
      }
    }
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {
        // ignore
      }
      this.bgmSource = null;
    }
    if (this.bgmGain) {
      try {
        this.bgmGain.disconnect();
      } catch {
        // ignore
      }
      this.bgmGain = null;
    }
    if (this.activeVoiceNode) {
      try {
        this.activeVoiceNode.stop();
        this.activeVoiceNode.disconnect();
      } catch {
        // ignore
      }
      this.activeVoiceNode = null;
    }
    if (this.ctx) {
      const c = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.bgmBusGain = null;
      this.bgmFilter = null;
      void c.close().catch(() => {});
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
      this.bgmBusGain = this.ctx.createGain();
      this.bgmBusGain.gain.value = this.muted ? 0 : this.bgmVolume;
      this.bgmFilter = this.ctx.createBiquadFilter();
      this.bgmFilter.type = 'lowpass';
      this.bgmFilter.frequency.value = 20000;
      this.bgmFilter.Q.value = 0.8;
      this.bgmBusGain.connect(this.bgmFilter);
      this.bgmFilter.connect(this.masterGain);
      this.preload();
    }
    this.resumeIfNeeded();
    if (this.pendingBgmKey && !this.bgmHoldingForIntro) {
      const k = this.pendingBgmKey;
      this.pendingBgmKey = null;
      this.playBgm(k);
    }
  }

  public resumeIfNeeded(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (this.masterGain && this.ctx) {
          this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
        }
      }).catch(() => {});
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
    }
  }

  public applySettings(s: { bgmVolume: number; sfxVolume: number; voiceVolume: number; muted: boolean }): void {
    this.bgmVolume = s.bgmVolume;
    this.sfxVolume = s.sfxVolume;
    this.voiceVolume = s.voiceVolume;
    this.muted = s.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(s.muted ? 0 : 1, this.ctx.currentTime);
    }
    if (this.bgmBusGain && this.ctx) {
      this.bgmBusGain.gain.setValueAtTime(s.muted ? 0 : this.bgmVolume, this.ctx.currentTime);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(m ? 0 : 1, this.ctx.currentTime);
    }
    if (this.bgmBusGain && this.ctx) {
      this.bgmBusGain.gain.setValueAtTime(m ? 0 : this.bgmVolume, this.ctx.currentTime);
    }
  }

  private preload(): void {
    for (const [k, url] of Object.entries(SFX_URLS)) {
      if (url) void this.loadBuf(k, url, this.sfxBuffers);
    }
    for (const [k, url] of Object.entries(VOICE_URLS)) {
      void this.loadBuf(k, url, this.voiceBuffers);
    }
  }

  private async loadBuf(key: string, url: string, target: Map<string, AudioBuffer>): Promise<void> {
    if (!this.ctx || target.has(key) || this.loading.has(url)) return;
    this.loading.add(url);
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      target.set(key, buf);
    } catch {
      // Fallback stays silent/clean
    } finally {
      this.loading.delete(url);
    }
  }

  /** Hold BGM silent during opening 0-30s until the whale eye opens! Music never runs ahead of player. */
  public holdBgmForFirst90s(): void {
    this.bgmHoldingForIntro = true;
    this.stopCurrentBgm(0.3);
  }

  public releaseIntroBgm(key: BgmKeyV2 = 'act1'): void {
    this.bgmHoldingForIntro = false;
    this.playBgm(key);
  }

  private stopCurrentBgm(fadeSec = 0.45): void {
    const src = this.bgmSource;
    const gain = this.bgmGain;
    this.bgmSource = null;
    this.bgmGain = null;
    if (!src || !gain || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      src.stop(now + fadeSec + 0.05);
    } catch {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
  }

  /** Dynamically trims leading & trailing MP3 silence (> -42 dBFS) so BGM loops seamlessly with zero dead gap! */
  private computeTrimmedLoopBounds(buf: AudioBuffer): { loopStart: number; loopEnd: number } {
    const sr = buf.sampleRate || 48000;
    const len = buf.length;
    if (len < sr * 2) return { loopStart: 0, loopEnd: buf.duration };
    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
    const thresh = 0.008; // -42 dBFS
    const stride = 64;
    let firstIdx = 0;
    for (let i = 0; i < len; i += stride) {
      const a = Math.abs(ch0[i]) + (ch1 ? Math.abs(ch1[i]) : 0);
      if (a >= thresh) {
        firstIdx = Math.max(0, i - Math.floor(sr * 0.02));
        break;
      }
    }
    let lastIdx = len - 1;
    for (let i = len - 1; i > firstIdx; i -= stride) {
      const a = Math.abs(ch0[i]) + (ch1 ? Math.abs(ch1[i]) : 0);
      if (a >= thresh) {
        lastIdx = Math.min(len - 1, i + Math.floor(sr * 0.03));
        break;
      }
    }
    const loopStart = Math.max(0, firstIdx / sr);
    const loopEnd = Math.min(buf.duration, Math.max(loopStart + 1.5, lastIdx / sr));
    return { loopStart, loopEnd };
  }

  public setBgmVariantRate(rate: number): void {
    const clamped = Math.max(0.85, Math.min(1.15, rate));
    this.bgmPlaybackRate = clamped;
    if (this.bgmSource && this.ctx) {
      try {
        this.bgmSource.playbackRate.setTargetAtTime(clamped, this.ctx.currentTime, 0.12);
      } catch {
        // ignore
      }
    }
  }

  private startDecodedBgm(key: BgmKeyV2, buf: AudioBuffer): void {
    if (!this.ctx || !this.bgmBusGain) return;
    if (this.currentBgm !== key || this.bgmHoldingForIntro) return;
    this.stopCurrentBgm(0.5);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const { loopStart, loopEnd } = this.computeTrimmedLoopBounds(buf);
    src.loop = true;
    src.loopStart = loopStart;
    src.loopEnd = loopEnd;
    src.playbackRate.value = this.bgmPlaybackRate;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(1.0, now + 0.7);
    src.connect(g);
    g.connect(this.bgmBusGain);
    src.start(now, loopStart);
    this.bgmSource = src;
    this.bgmGain = g;
    this.playedAssetsLog.add(`bgm:${BGM_URLS[key]}`);
  }

  public stopBgm(fadeSec = 0.25): void {
    this.currentBgm = null;
    this.pendingBgmKey = null;
    this.stopCurrentBgm(fadeSec);
  }

  public playBgm(key: BgmKeyV2): void {
    if (this.bgmHoldingForIntro && key === 'act1') {
      this.currentBgm = key;
      return;
    }
    if (!this.ctx || !this.bgmBusGain) {
      this.pendingBgmKey = key;
      this.currentBgm = key;
      return;
    }
    if (this.currentBgm === key && this.bgmSource) {
      return;
    }

    this.currentBgm = key;
    const cached = this.bgmBuffers.get(key);
    if (cached) {
      this.startDecodedBgm(key, cached);
      return;
    }

    if (this.bgmLoading.has(key)) return;
    this.bgmLoading.add(key);
    const url = BGM_URLS[key];
    void fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr && this.ctx ? this.ctx.decodeAudioData(arr) : null))
      .then((buf) => {
        if (!buf) return;
        this.bgmBuffers.set(key, buf);
        if (this.currentBgm === key && !this.bgmHoldingForIntro) {
          this.startDecodedBgm(key, buf);
        }
      })
      .catch(() => {})
      .finally(() => {
        this.bgmLoading.delete(key);
      });
  }

  /** Smoothly sweeps BGM low-pass filter (updates whenever EITHER active state OR target cutoff frequency changes!) */
  public setBgmMuffle(active: boolean, cutoffHz = 680): void {
    if (!this.ctx || !this.bgmFilter) return;
    const nextCutoff = active ? Math.max(280, cutoffHz) : 20000;
    if (this.bgmMuffled === active && Math.abs(this.bgmTargetCutoff - nextCutoff) < 2) return;
    this.bgmMuffled = active;
    this.bgmTargetCutoff = nextCutoff;
    try {
      const now = this.ctx.currentTime;
      this.bgmFilter.frequency.cancelScheduledValues(now);
      this.bgmFilter.frequency.setValueAtTime(Math.max(200, this.bgmFilter.frequency.value), now);
      this.bgmFilter.frequency.exponentialRampToValueAtTime(nextCutoff, now + (active ? 0.12 : 0.28));
    } catch {
      // ignore
    }
  }

  /** Crystalline dual-harmonic steel-bell chord on Golden Orb PARRY! */
  public playParryChime(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    for (const [freq, delay, vol] of [
      [1174.66, 0, 0.16],
      [1760.0, 0.015, 0.14],
      [2349.32, 0.032, 0.1],
    ]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, t + delay);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.linearRampToValueAtTime(vol * this.sfxVolume, t + delay + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0006, t + delay + 0.55);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(t + delay);
      o.stop(t + delay + 0.58);
    }
  }

  /** v13 Layered Tactile Hit-Crunch Punch (tight sub-bass thump + crisp snap OR hollow metallic armor clink!) */
  public playImpactCrunch(heavy = false, armorGlance = false): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    if (armorGlance) {
      // Hollow metallic clink clearly signaling armored boss state -> exploit pattern to break!
      for (const [freq, vol] of [
        [940, 0.12],
        [1560, 0.09],
      ]) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq, t);
        o.frequency.exponentialRampToValueAtTime(freq * 0.88, t + 0.09);
        g.gain.setValueAtTime(vol * this.sfxVolume, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.1);
        o.connect(g);
        g.connect(this.masterGain);
        o.start(t);
        o.stop(t + 0.11);
      }
      return;
    }
    // Tight punchy sub-bass transient ("퍽!")
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(heavy ? 168 : 138, t);
    sub.frequency.exponentialRampToValueAtTime(heavy ? 38 : 48, t + (heavy ? 0.095 : 0.06));
    sg.gain.setValueAtTime((heavy ? 0.26 : 0.18) * this.sfxVolume, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.11 : 0.072));
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.12);

    // Crisp upper-mid bite transient ("짝!")
    const bite = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    bite.type = 'sawtooth';
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(heavy ? 2200 : 2800, t);
    filt.Q.value = 1.6;
    bite.frequency.setValueAtTime(heavy ? 520 : 680, t);
    bite.frequency.exponentialRampToValueAtTime(140, t + 0.045);
    bg.gain.setValueAtTime((heavy ? 0.16 : 0.11) * this.sfxVolume, t);
    bg.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);
    bite.connect(filt);
    filt.connect(bg);
    bg.connect(this.masterGain);
    bite.start(t);
    bite.stop(t + 0.06);
  }

  /** v13 Thrilling Counter-Shatter Chord when exploiting a Boss's signature mechanic! */
  public playCounterShatter(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    this.playImpactCrunch(true, false);
    const t = this.ctx.currentTime;
    for (const [freq, delay, vol] of [
      [783.99, 0.0, 0.14],
      [1174.66, 0.025, 0.15],
      [1567.98, 0.055, 0.12],
    ]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, t + delay);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.linearRampToValueAtTime(vol * this.sfxVolume, t + delay + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + delay + 0.42);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(t + delay);
      o.stop(t + delay + 0.45);
    }
  }

  /** Deep sub-bass drop + resonant crystal shatter on Boss STAGGER BREAK! */
  public playBreakShatter(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Sub-bass impact drop
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, t);
    sub.frequency.exponentialRampToValueAtTime(36, t + 0.42);
    sg.gain.setValueAtTime(0.28 * this.sfxVolume, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.5);
    // Shimmering fracture chord
    for (const [freq, delay] of [
      [587.33, 0.01],
      [880.0, 0.04],
      [1318.5, 0.075],
    ]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t + delay);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.linearRampToValueAtTime(0.13 * this.sfxVolume, t + delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0006, t + delay + 0.65);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(t + delay);
      o.stop(t + delay + 0.7);
    }
  }

  /** Warm ascending pentatonic chime on Focus Mend heal completion */
  public playHealShimmer(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((freq, i) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      const st = t + i * 0.055;
      o.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.14 * this.sfxVolume, st + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, st + 0.6);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(st);
      o.stop(st + 0.64);
    });
  }

  /** Classic Metroidvania discovery motif when breaking a secret cracked wall! */
  public playSecretDiscovery(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 659.25, 880.0, 987.77, 1479.98];
    notes.forEach((freq, i) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'triangle';
      const st = t + i * 0.085;
      o.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.15 * this.sfxVolume, st + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0008, st + 0.75);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(st);
      o.stop(st + 0.8);
    });
  }

  /** Subtle low-HP heartbeat double-thump for close-call boss drama */
  public playLowHpHeartbeat(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    for (const [off, peak] of [
      [0, 0.16],
      [0.19, 0.11],
    ]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(64, t + off);
      o.frequency.exponentialRampToValueAtTime(38, t + off + 0.14);
      g.gain.setValueAtTime(peak * this.sfxVolume, t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.16);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(t + off);
      o.stop(t + off + 0.18);
    }
  }

  /** Ascending musical chime pitch when absorbing consecutive magnetic byte orbs */
  public playOrbAbsorb(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = performance.now();
    if (now - this.orbLastAt > 900) this.orbPitchStep = 0;
    else this.orbPitchStep = Math.min(10, this.orbPitchStep + 1);
    this.orbLastAt = now;
    const buf = this.sfxBuffers.get('byte_pickup');
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.94 + this.orbPitchStep * 0.048;
      const g = this.ctx.createGain();
      g.gain.value = this.sfxVolume * 0.42;
      src.connect(g);
      g.connect(this.masterGain);
      src.start();
      return;
    }
    this.playDropletNote(this.orbPitchStep % 4, 0.32);
  }

  /** Tactile controller & mobile haptics (light hit / heavy break / parry / heal) */
  public triggerHaptic(kind: 'light' | 'medium' | 'heavy' | 'parry' | 'break'): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        const pat =
          kind === 'break'
            ? [32, 24, 54]
            : kind === 'parry'
              ? [22, 16, 28]
              : kind === 'heavy'
                ? [26]
                : kind === 'medium'
                  ? [14]
                  : [8];
        navigator.vibrate(pat);
      }
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads && pads[0] as unknown as {
        vibrationActuator?: { playEffect?: (type: string, params: Record<string, number>) => Promise<void> };
      } | null;
      if (pad?.vibrationActuator?.playEffect) {
        const strong = kind === 'break' ? 0.85 : kind === 'parry' ? 0.65 : kind === 'heavy' ? 0.5 : 0.2;
        const weak = kind === 'break' ? 0.9 : kind === 'parry' ? 0.8 : 0.35;
        const duration = kind === 'break' ? 220 : kind === 'parry' ? 120 : kind === 'heavy' ? 90 : 45;
        void pad.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
      }
    } catch {
      // ignore unsupported platforms
    }
  }

  /** Play one note of the signature 4-note waterdrop motif (0..3) synchronized to player actions */
  public playDropletNote(noteIndex: number, volScale = 1, delayedHarmonic = false): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const freq = DROPLET_MOTIF_HZ[Math.max(0, Math.min(3, noteIndex))];
    const t = this.ctx.currentTime + (delayedHarmonic ? 0.04 : 0);
    const osc = this.ctx.createOscillator();
    const harm = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    harm.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    harm.frequency.setValueAtTime(freq * 2, t);
    const v = 0.22 * this.sfxVolume * volScale;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(v, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 1.15);

    const hGain = this.ctx.createGain();
    hGain.gain.value = 0.22;

    osc.connect(gain);
    harm.connect(hGain);
    hGain.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    harm.start(t);
    osc.stop(t + 1.2);
    harm.stop(t + 1.2);
  }

  /** Deep whale cello swell when the colossal eye opens in the first 90s */
  public playWhaleEyeAwaken(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    for (const [freq, delay, dur] of [
      [73.42, 0, 2.8],     // Low D2 whale bass
      [146.83, 0.25, 2.6], // D3 cello octave
      [220.0, 0.55, 2.5],  // A3 fifth
      [369.99, 0.85, 2.4], // F#4 upper string bloom!
    ]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = freq < 160 ? 'sawtooth' : 'triangle';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(freq < 160 ? 280 : 1200, t + delay);
      o.frequency.setValueAtTime(freq, t + delay);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.linearRampToValueAtTime(0.09 * this.sfxVolume, t + delay + 0.65);
      g.gain.exponentialRampToValueAtTime(0.0008, t + delay + dur);
      o.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      o.start(t + delay);
      o.stop(t + delay + dur + 0.05);
    }
  }

  public playVoice(voiceKey: string): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const buf = this.voiceBuffers.get(voiceKey);
    if (!buf) {
      const url = VOICE_URLS[voiceKey];
      if (url) void this.loadBuf(voiceKey, url, this.voiceBuffers);
      return;
    }
    if (this.activeVoiceNode) {
      try {
        this.activeVoiceNode.stop();
      } catch {
        // ignore
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = this.voiceVolume;
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
    this.activeVoiceNode = src;
    this.playedAssetsLog.add(`voice:${VOICE_URLS[voiceKey] ?? voiceKey}`);
  }

  public playFootstep(surface: 'moss' | 'water' | 'scale' | 'glass' | 'stone'): void {
    const key: SfxKeyV2 =
      surface === 'water'
        ? 'step_water'
        : surface === 'glass'
          ? 'step_glass'
          : surface === 'scale' || surface === 'stone'
            ? 'step_scale'
            : 'step_moss';
    this.playSfx(key, 0.14, 0.42, false);
  }

  public playSfx(key: SfxKeyV2, rateJitter = 0.09, volScale = 1, highPriority = false): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = performance.now();
    const minGap = key.startsWith('step_') ? 185 : highPriority ? 18 : 42;
    if (now - (this.lastPlayedAt.get(key) ?? 0) < minGap) return;
    if (!highPriority && this.activeVoices >= this.maxConcurrentSfx) return;
    this.lastPlayedAt.set(key, now);

    const buf = this.sfxBuffers.get(key);
    if (buf) {
      this.activeVoices++;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * rateJitter;
      const g = this.ctx.createGain();
      const mult = SFX_GAIN_MULT[key] ?? 1.0;
      g.gain.value = Math.min(2.6, this.sfxVolume * volScale * mult);
      src.connect(g);
      g.connect(this.masterGain);
      src.onended = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
      src.start();
      this.playedAssetsLog.add(`sfx:${SFX_URLS[key] ?? key}`);
      return;
    }

    // Crisp minimal acoustic fallback for unbuffered / danger / takeoff cues
    this.playAcousticCue(key, volScale);
  }

  private playAcousticCue(key: SfxKeyV2, volScale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const v = 0.14 * this.sfxVolume * volScale;
    if (key === 'danger_telegraph') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(520, t);
      o.frequency.exponentialRampToValueAtTime(840, t + 0.11);
      g.gain.setValueAtTime(v * 1.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    } else if (key === 'jump_takeoff') {
      o.type = 'sine';
      o.frequency.setValueAtTime(280, t);
      o.frequency.exponentialRampToValueAtTime(560, t + 0.11);
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    } else if (key === 'hurt') {
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(175, t);
      o.frequency.exponentialRampToValueAtTime(64, t + 0.18);
      g.gain.setValueAtTime(v * 1.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    } else {
      o.type = 'sine';
      o.frequency.setValueAtTime(480, t);
      o.frequency.exponentialRampToValueAtTime(320, t + 0.09);
      g.gain.setValueAtTime(v * 0.7, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    }
    o.connect(g);
    g.connect(this.masterGain);
    o.start(t);
    o.stop(t + 0.22);
  }
}
