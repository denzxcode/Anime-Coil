import type { CharacterId } from "./simulation";
import type { UltimateCue, UltimateKind } from './ultimate-presentation';
import type { MapId } from './maps';
import {
  DEFAULT_AUDIO,
  DEFAULT_MUSIC_VOLUME,
  volume,
  type AudioChannel,
  type AudioPreferences,
} from "./audio-settings";

export type MusicMode = "none" | "lobby" | "battle";
const MUSIC_TRACK_FILE: Record<Exclude<MusicMode, "none">, string> = {
  lobby: "lobby-kyoto-cyber",
  battle: "battle-shonen-shamisen",
};

type Clip = CharacterId | "purple" | "spirit" | "fox" | "skybreaker";
export type SfxStemId =
  | "fox-rush-cast"
  | "ki-cannon-fire"
  | "ki-cannon-impact"
  | "elastic-twist"
  | "infinity-veil"
  | "graze-surge"
  | "combat-hit-confirm"
  | "combat-wall-slam"
  | "convergence-burst"
  | "ult-aftermath-fire"
  | "ult-aftermath-void"
  | "orb-collect-1"
  | "orb-collect-2"
  | "ui-select"
  | "ult-fox-charge"
  | "ult-fox-detonation"
  | "ult-spirit-detonation"
  | "ult-skybreaker-detonation"
  | "ult-purple-detonation"
  | "shrine-dusk-ambience";

const SFX_STEM_IDS: readonly SfxStemId[] = [
  "fox-rush-cast",
  "ki-cannon-fire",
  "ki-cannon-impact",
  "elastic-twist",
  "infinity-veil",
  "graze-surge",
  "combat-hit-confirm",
  "combat-wall-slam",
  "convergence-burst",
  "ult-aftermath-fire",
  "ult-aftermath-void",
  "orb-collect-1",
  "orb-collect-2",
  "ui-select",
  "ult-fox-charge",
  "ult-fox-detonation",
  "ult-spirit-detonation",
  "ult-skybreaker-detonation",
  "ult-purple-detonation",
  "shrine-dusk-ambience",
];

// Japanese Yo pentatonic scale (D5 -> G6) for pleasant, non-fatiguing orb streaks.
const YO_SCALE = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66, 1318.51, 1567.98] as const;

export class AudioEngine {
  prefs: AudioPreferences = { ...DEFAULT_AUDIO };
  unavailable = false;
  missingClips = new Set<string>();
  private ctx?: AudioContext;
  private master?: GainNode;
  private limiter?: DynamicsCompressorNode;
  private captureDest?: MediaStreamAudioDestinationNode;
  private channels?: Record<AudioChannel, GainNode>;
  private musicBus?: GainNode;
  private musicBuffers = new Map<Exclude<MusicMode, "none">, Promise<AudioBuffer | undefined>>();
  private musicActive?: { mode: Exclude<MusicMode, "none">; source: AudioBufferSourceNode; gain: GainNode };
  private musicMode: MusicMode = "none";
  private musicToken = 0;
  private musicDucked = false;
  musicVolume = DEFAULT_MUSIC_VOLUME;
  private buffers = new Map<Clip, Promise<AudioBuffer | undefined>>();
  private sfxBuffers = new Map<SfxStemId, AudioBuffer>();
  private sfxLoads = new Map<SfxStemId, Promise<AudioBuffer | undefined>>();
  private sfxPackEnabled = false;
  private voice?: AudioBufferSourceNode;
  private effects = new Set<OscillatorNode>();
  private noise?: AudioBuffer;
  private wind?: { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode };
  private ambience?: { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; map: MapId };
  private boostWhooshes = new Set<AudioBufferSourceNode>();
  private sfxBursts = new Set<AudioBufferSourceNode>();
  private boostActive = false;
  private windReleaseAt = 0;
  private lastFormImpact = 0;
  private voiceToken = 0;
  private hidden = false;
  private lastCollect = -1;
  private lastElimination = -1;
  private lastCombatImpact = -1;
  private lastChime = 0;

  constructor(
    private contextFactory: () => AudioContext = () => new AudioContext(),
    private fetcher: typeof fetch = (...args) => fetch(...args),
  ) {}

  get enabled() {
    return this.prefs.enabled;
  }
  set enabled(on: boolean) {
    this.prefs.enabled = on;
    if (!on) { this.stopVoices(); this.stopBoost(true); this.stopAmbience(); this.stopMusic(); }
    else if (this.musicMode !== "none") { this.setMusicMode(this.musicMode); }
    this.applyVolumes();
  }

  setMusicVolume(value: number) {
    this.musicVolume = volume(value, this.musicVolume);
    if (this.musicVolume === 0) this.stopMusic();
    else if (this.enabled && !this.hidden && this.musicMode !== "none" && !this.musicActive) {
      this.setMusicMode(this.musicMode);
    }
    this.applyVolumes();
  }

  setMusicDucked(ducked: boolean) {
    if (this.musicDucked === ducked) return;
    this.musicDucked = ducked;
    this.applyVolumes();
  }

  setVolume(channel: AudioChannel, value: number) {
    this.prefs[channel] = volume(value, this.prefs[channel]);
    if (channel === "voices" && this.prefs.voices === 0) this.stopVoices();
    if (channel === "effects" && this.prefs.effects === 0) { this.stopBoost(true); this.stopAmbience(); }
    this.applyVolumes();
  }

  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = this.contextFactory();
        this.master = this.ctx.createGain();
        // Soft dynamics limiter prevents clipping in crowded fights & ultimates (< -1.5 dB peak).
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-12, this.ctx.currentTime);
          comp.knee.setValueAtTime(12, this.ctx.currentTime);
          comp.ratio.setValueAtTime(8, this.ctx.currentTime);
          comp.attack.setValueAtTime(0.003, this.ctx.currentTime);
          comp.release.setValueAtTime(0.12, this.ctx.currentTime);
          this.master.connect(comp);
          comp.connect(this.ctx.destination);
          this.limiter = comp;
        } else {
          this.master.connect(this.ctx.destination);
        }
        this.channels = {
          effects: this.ctx.createGain(),
          voices: this.ctx.createGain(),
        };
        Object.values(this.channels).forEach((g) => g.connect(this.master!));
        this.musicBus = this.ctx.createGain();
        this.musicBus.connect(this.master!);
        for (const clip of [
          "ember",
          "nova",
          "cloud",
          "eclipse",
          "purple",
          "spirit",
          "fox",
          "skybreaker",
        ] as const)
          void this.load(clip);
        this.applyVolumes();
      }
      if (!this.hidden) void this.ctx.resume().catch(() => {});
    } catch {
      this.unavailable = true;
    }
  }

  /** Opt-in MediaStream tap of master output for synchronized live gameplay audio+video review recordings. */
  captureStream(): MediaStream | undefined {
    this.unlock();
    if (!this.ctx || typeof this.ctx.createMediaStreamDestination !== 'function') return undefined;
    if (!this.captureDest) {
      this.captureDest = this.ctx.createMediaStreamDestination();
      (this.limiter ?? this.master)?.connect(this.captureDest);
    }
    return this.captureDest.stream;
  }

  private load(clip: Clip): Promise<AudioBuffer | undefined> {
    if (!this.buffers.has(clip))
      this.buffers.set(
        clip,
        (async () => {
          try {
            const response = await this.fetcher(
              `${import.meta.env?.BASE_URL ?? "/"}audio/${clip}.wav`,
            );
            if (!response.ok) throw new Error("Audio missing");
            return await this.ctx!.decodeAudioData(
              await response.arrayBuffer(),
            );
          } catch (error) {
            console.warn(`Could not load audio: ${clip}`, error);
            this.missingClips.add(clip);
            return undefined;
          }
        })(),
      );
    return this.buffers.get(clip)!;
  }

  /** Opt-in preload of the mastered CC0-1.0 wide-stereo foley SFX stems (100% CC0 + local DSP). */
  preloadSfxPack(): Promise<void> {
    this.sfxPackEnabled = true;
    if (!this.ctx) return Promise.resolve();
    return Promise.all(
      SFX_STEM_IDS.map((id) => {
        if (!this.sfxLoads.has(id)) {
          this.sfxLoads.set(
            id,
            (async () => {
              try {
                const response = await this.fetcher(
                  `${import.meta.env?.BASE_URL ?? "/"}audio/sfx-v21/${id}.wav`,
                );
                if (!response.ok) return undefined;
                const decoded = await this.ctx!.decodeAudioData(await response.arrayBuffer());
                this.sfxBuffers.set(id, decoded);
                return decoded;
              } catch {
                return undefined;
              }
            })(),
          );
        }
        return this.sfxLoads.get(id)!;
      }),
    ).then(() => {});
  }

  private playSfxStem(id: SfxStemId, level: number, delay = 0, playbackRate = 1): boolean {
    if (!this.sfxPackEnabled || !this.ctx || !this.channels || !this.enabled || this.hidden || this.prefs.effects === 0) return false;
    const buffer = this.sfxBuffers.get(id);
    if (!buffer) return false;
    const t = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    if (playbackRate !== 1 && source.playbackRate) source.playbackRate.setValueAtTime(playbackRate, t);
    gain.gain.setValueAtTime(level, t);
    source.connect(gain);
    gain.connect(this.channels.effects);
    this.sfxBursts.add(source);
    source.onended = () => {
      this.sfxBursts.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    source.start(t);
    return true;
  }

  private applyVolumes() {
    if (!this.ctx || !this.master || !this.channels) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.enabled ? 1 : 0, t, 0.03);
    this.channels.effects.gain.setTargetAtTime(this.prefs.effects, t, 0.03);
    this.channels.voices.gain.setTargetAtTime(this.prefs.voices, t, 0.03);
    if (this.musicBus) {
      const duck = this.musicDucked ? 0.22 : 1.0;
      this.musicBus.gain.setTargetAtTime(this.musicVolume * duck, t, 0.08);
    }
  }

  private loadMusic(mode: Exclude<MusicMode, "none">): Promise<AudioBuffer | undefined> {
    if (!this.musicBuffers.has(mode)) {
      this.musicBuffers.set(
        mode,
        (async () => {
          const base = `${import.meta.env?.BASE_URL ?? "/"}audio/music/${MUSIC_TRACK_FILE[mode]}`;
          for (const ext of [".mp3", ".wav"]) {
            try {
              const res = await this.fetcher(`${base}${ext}`);
              if (!res.ok) continue;
              return await this.ctx!.decodeAudioData(await res.arrayBuffer());
            } catch {
              /* try next format */
            }
          }
          return undefined;
        })(),
      );
    }
    return this.musicBuffers.get(mode)!;
  }

  private stopMusic() {
    this.musicToken++;
    const cur = this.musicActive;
    this.musicActive = undefined;
    if (!cur) return;
    cur.source.onended = null;
    try { cur.source.stop(); } catch {}
    cur.source.disconnect();
    cur.gain.disconnect();
  }

  /** Seamless looping anime soundtrack controller (lobby vs high-energy battle). Never runs on unlock(). */
  setMusicMode(mode: MusicMode) {
    this.musicMode = mode;
    if (mode === "none" || !this.ctx || !this.musicBus || !this.enabled || this.hidden || this.musicVolume === 0) {
      this.stopMusic();
      return;
    }
    if (this.musicActive?.mode === mode) return;
    this.stopMusic();
    const token = ++this.musicToken;
    void this.loadMusic(mode).then((buffer) => {
      if (
        !buffer ||
        token !== this.musicToken ||
        this.musicMode !== mode ||
        !this.ctx ||
        !this.musicBus ||
        !this.enabled ||
        this.hidden ||
        this.musicVolume === 0
      ) {
        return;
      }
      const t = this.ctx.currentTime;
      const source = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.setTargetAtTime(1.0, t, 0.35);
      source.connect(gain);
      gain.connect(this.musicBus);
      this.musicActive = { mode, source, gain };
      source.start(t);
    });
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    if (hidden) {
      this.resetTransient();
      this.stopMusic();
      void this.ctx?.suspend().catch(() => {});
    } else {
      void this.ctx?.resume().catch(() => {});
      if (this.musicMode !== "none") this.setMusicMode(this.musicMode);
    }
  }

  stopVoices() {
    this.voiceToken++;
    const old = this.voice;
    this.voice = undefined;
    if (old) {
      old.onended = null;
      try {
        old.stop();
      } catch {}
      old.disconnect();
    }
    this.applyVolumes();
  }

  private stopAmbience() {
    const amb = this.ambience;
    this.ambience = undefined;
    if (!amb) return;
    amb.source.onended = null;
    try { amb.source.stop(); } catch {}
    amb.source.disconnect();
    amb.filter.disconnect();
    amb.gain.disconnect();
  }

  /** Subtle procedural match ambience (Shibuya night rain or Shrine night wind). Never runs on unlock(). */
  setAmbience(active: boolean, map: MapId = 'shibuya') {
    if (!active || !this.ctx || !this.channels || !this.enabled || this.hidden || this.prefs.effects === 0) {
      this.stopAmbience();
      return;
    }
    const t = this.ctx.currentTime;
    if (this.ambience && this.ambience.map !== map) this.stopAmbience();
    if (!this.ambience) {
      const source = this.ctx.createBufferSource();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const shrineBed = map === 'shrine' && this.sfxPackEnabled ? this.sfxBuffers.get('shrine-dusk-ambience') : undefined;
      source.buffer = shrineBed ?? this.noiseBuffer();
      source.loop = true;
      filter.type = shrineBed ? 'lowpass' : map === 'shrine' ? 'bandpass' : 'lowpass';
      filter.frequency.setValueAtTime(shrineBed ? 12000 : map === 'shrine' ? 420 : 620, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.setTargetAtTime(shrineBed ? 0.14 : map === 'shrine' ? 0.011 : 0.014, t, 0.45);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.channels.effects);
      source.start(t);
      this.ambience = { source, filter, gain, map };
      this.lastChime = t;
    }
    // Gentle nocturnal shrine wind-chime harmonic every ~9.5s in shrine mode
    if (map === 'shrine' && t - this.lastChime > 9.5) {
      this.lastChime = t;
      this.tone(1174.66, 1170, 0.72, 0.011, 'sine');
      this.tone(1760, 1752, 0.55, 0.006, 'sine', 0.08);
    }
  }

  resetTransient() {
    this.stopBoost(true);
    this.stopAmbience();
    this.stopVoices();
    this.lastElimination = -1;
    this.lastCombatImpact = -1;
    this.lastChime = 0;
    for (const source of this.sfxBursts) {
      try { source.stop(); } catch {}
    }
    this.sfxBursts.clear();
    for (const o of this.effects) {
      try {
        o.stop();
      } catch {}
    }
    this.effects.clear();
  }

  private noiseBuffer() {
    if (this.noise) return this.noise;
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * .5), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    let seed = 47329;
    for (let i = 0; i < samples.length; i++) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      samples[i] = (seed / 2147483648 - 1) * .5;
    }
    this.noise = buffer;
    return buffer;
  }

  private noiseBurst(freqStart: number, freqEnd: number, duration: number, level: number, filterType: BiquadFilterType = 'bandpass', delay = 0, isBoost = false) {
    if (!this.ctx || !this.channels || this.prefs.effects === 0) return;
    const t = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.noiseBuffer();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + Math.min(0.035, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.channels.effects);
    const bucket = isBoost ? this.boostWhooshes : this.sfxBursts;
    bucket.add(source);
    source.onended = () => {
      bucket.delete(source);
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    source.start(t);
    source.stop(t + duration + 0.02);
  }

  private whoosh(fox: boolean) {
    this.noiseBurst(320, fox ? 1750 : 1300, 0.24, fox ? 0.085 : 0.06, 'bandpass', 0, true);
  }

  private stopWindNow() {
    const wind = this.wind; this.wind = undefined; this.windReleaseAt = 0;
    if (!wind) return;
    wind.source.onended = null;
    try { wind.source.stop(); } catch {}
    wind.source.disconnect(); wind.filter.disconnect(); wind.gain.disconnect();
  }

  stopBoost(immediate = false) {
    this.boostActive = false;
    if (immediate) {
      this.stopWindNow();
      for (const source of this.boostWhooshes) { try { source.stop(); } catch {} }
      this.boostWhooshes.clear();
      return;
    }
    if (this.wind && !this.windReleaseAt && this.ctx) {
      this.wind.gain.gain.setTargetAtTime(.0001, this.ctx.currentTime, .065);
      this.windReleaseAt = this.ctx.currentTime + .3;
    }
  }

  setBoost(active: boolean, fox: boolean, intensity: number) {
    if (!this.ctx || !this.channels || !this.enabled || this.hidden || this.prefs.effects === 0) { this.stopBoost(true); return; }
    if (!active) {
      this.stopBoost();
      if (this.windReleaseAt && this.ctx.currentTime >= this.windReleaseAt) this.stopWindNow();
      return;
    }
    const t = this.ctx.currentTime;
    if (!this.wind) {
      const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
      source.buffer = this.noiseBuffer(); source.loop = true;
      filter.type = 'lowpass';
      gain.gain.setValueAtTime(.0001, t);
      source.connect(filter); filter.connect(gain); gain.connect(this.channels.effects);
      source.start(t);
      this.wind = { source, filter, gain };
    }
    this.windReleaseAt = 0;
    if (!this.boostActive) this.whoosh(fox);
    this.boostActive = true;
    this.wind.filter.frequency.setTargetAtTime(fox ? 1150 : 840, t, .07);
    this.wind.gain.gain.setTargetAtTime((fox ? .044 : .03) * Math.max(.3, Math.min(1, intensity)), t, .06);
  }

  /** Synchronized kinetic-loading chime; honors audio settings and skips silently if locked. */
  loadingCue(stage: 'step' | 'ready') {
    if (!this.ctx || this.ctx.state !== 'running' || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    if (stage === 'step') {
      this.tone(440, 660, 0.08, 0.022, 'sine');
    } else {
      this.tone(587.33, 880, 0.16, 0.032, 'triangle');
      this.tone(1174.66, 1318.51, 0.24, 0.02, 'sine', 0.05);
      this.noiseBurst(900, 2400, 0.14, 0.024, 'bandpass');
    }
  }

  /** Combo-scaled orb pickup using CC0-1.0 crystalline foley stems (falling back to Yo pentatonic synth). */
  collect(streak = 0, isDrop = false) {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    const t = this.ctx.currentTime;
    if (t - this.lastCollect < 0.068) return;
    this.lastCollect = t;
    const rate = 0.96 + Math.min(8, Math.max(0, streak)) * 0.038;
    if (this.playSfxStem(isDrop || streak % 2 === 1 ? 'orb-collect-2' : 'orb-collect-1', isDrop ? 0.34 : 0.26, 0, rate)) {
      return;
    }
    const noteIndex = Math.min(YO_SCALE.length - 1, Math.max(0, streak % YO_SCALE.length));
    const base = YO_SCALE[noteIndex];
    const shimmer = isDrop ? 1.5 : 1.25;
    this.tone(base, base * shimmer, isDrop ? 0.13 : 0.085, isDrop ? 0.062 : 0.052, 'sine');
    if (isDrop || streak >= 6) {
      this.tone(base * 1.5, base * 2.0, 0.11, 0.022, 'triangle', 0.02);
    }
  }

  /** Crisp celebratory harmonic cue on reaching a new Coil Flow tier. */
  comboTierUp(tier: 'flow' | 'surge' | 'overdrive' | 'transcendent') {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    const root = tier === 'transcendent' ? 880 : tier === 'overdrive' ? 784 : tier === 'surge' ? 659 : 587;
    this.tone(root, root * 1.5, 0.18, 0.035, 'triangle');
    this.tone(root * 1.5, root * 2, 0.22, 0.022, 'sine', 0.05);
  }

  private lastGraze = -1;
  /** Crisp electric near-miss Graze Surge zip cue (scales brightness with intensity). */
  graze(intensity = 1) {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    const t = this.ctx.currentTime;
    if (t - this.lastGraze < 0.1) return;
    this.lastGraze = t;
    const clamped = Math.max(0.75, Math.min(1.6, intensity));
    const rate = 0.98 + (clamped - 0.75) * 0.22;
    if (this.playSfxStem('graze-surge', Math.min(0.64, 0.56 * clamped), 0, rate)) {
      this.noiseBurst(3200, 5600, 0.055, 0.022, 'highpass');
      return;
    }
    this.tone(920 * clamped, 1880 * clamped, 0.085, 0.052, 'triangle');
    this.tone(1380 * clamped, 2320 * clamped, 0.1, 0.03, 'sine', 0.02);
    this.noiseBurst(2600, 5400, 0.075, 0.035, 'highpass');
  }

  /** Resonant chime & harmonic surge for Spirit Convergence arena events. */
  convergence(stage: 'telegraph' | 'burst') {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    if (stage === 'telegraph') {
      this.tone(392, 587.33, 0.44, 0.042, 'sine');
      this.tone(784, 1174.66, 0.38, 0.026, 'triangle', 0.07);
      this.noiseBurst(1200, 2800, 0.22, 0.024, 'bandpass', 0.05);
    } else {
      this.playSfxStem('convergence-burst', 0.62);
      this.tone(587.33, 880, 0.34, 0.056, 'triangle');
      this.tone(880, 1318.51, 0.44, 0.038, 'sine', 0.04);
      this.noiseBurst(1800, 440, 0.24, 0.048, 'bandpass');
    }
  }

  /** Crisp combat feel cues for hit-confirm, heavy knockback, and wall-slam events. */
  combatImpact(kind: 'hit-confirm' | 'knockback' | 'wall-slam', intensity = 1) {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    const t = this.ctx.currentTime;
    if (t - this.lastCombatImpact < 0.065) return;
    this.lastCombatImpact = t;
    const power = Math.max(0.6, Math.min(1.5, intensity));
    if (kind === 'wall-slam') {
      if (!this.playSfxStem('combat-wall-slam', Math.min(0.76, 0.62 * power), 0, 0.96)) {
        this.tone(165, 38, 0.26, 0.11 * power, 'triangle');
        this.tone(420, 95, 0.14, 0.052 * power, 'sine', 0.02);
        this.noiseBurst(1100, 140, 0.22, 0.08 * power, 'lowpass');
      }
      return;
    }
    if (kind === 'knockback') {
      if (!this.playSfxStem('combat-wall-slam', Math.min(0.66, 0.52 * power), 0, 1.12)) {
        this.tone(240, 62, 0.19, 0.095 * power, 'triangle');
        this.noiseBurst(1400, 240, 0.16, 0.068 * power, 'bandpass');
      }
      return;
    }
    if (!this.playSfxStem('combat-hit-confirm', Math.min(0.66, 0.54 * power), 0, 0.98 + (power - 0.6) * 0.14)) {
      this.tone(360, 110, 0.13, 0.078 * power, 'triangle');
      this.tone(1180, 1560, 0.1, 0.028 * power, 'sine', 0.015);
      this.noiseBurst(2800, 720, 0.085, 0.05 * power, 'highpass');
    }
  }

  /** Character-specific dissipating post-explosion aftermath audio (crackles, settling rumble, void shimmer). */
  aftermath(kind: UltimateKind) {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    if (kind === 'fox') {
      // Settling magma rumble + drifting ember crackle tail.
      this.tone(68, 32, 2.2, 0.055, 'sine', 0.45);
      this.noiseBurst(1800, 260, 1.4, 0.042, 'bandpass', 0.55);
      this.noiseBurst(2900, 750, 0.55, 0.025, 'highpass', 1.25);
      this.noiseBurst(2400, 620, 0.48, 0.02, 'highpass', 1.85);
      this.playSfxStem('ult-aftermath-fire', 0.54, 0.32);
    } else if (kind === 'spirit') {
      // Ionized plasma hum & descending crystalline harmonics.
      this.tone(140, 58, 2.0, 0.048, 'sine', 0.5);
      this.tone(987, 523, 1.5, 0.022, 'sine', 0.75);
      this.noiseBurst(2200, 380, 1.35, 0.036, 'bandpass', 0.65);
      this.playSfxStem('ult-aftermath-void', 0.5, 0.32);
    } else if (kind === 'skybreaker') {
      // Settling rubble cascade + stylized elastic air-release.
      this.tone(110, 42, 1.7, 0.052, 'triangle', 0.45);
      this.noiseBurst(950, 160, 1.25, 0.05, 'lowpass', 0.55);
      this.tone(420, 185, 0.32, 0.024, 'sine', 1.15);
      this.playSfxStem('ult-aftermath-fire', 0.48, 0.32);
    } else {
      // Hollow Purple void erasure resonance & sub-bass reality snap-back.
      this.tone(54, 28, 2.4, 0.06, 'sine', 0.45);
      this.tone(660, 220, 1.8, 0.024, 'sine', 0.7);
      this.noiseBurst(1500, 190, 1.6, 0.038, 'bandpass', 0.6);
      this.playSfxStem('ult-aftermath-void', 0.56, 0.32);
    }
  }

  private async speak(clip: Clip) {
    this.stopVoices();
    const token = this.voiceToken;
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.voices === 0)
      return;
    const buffer = await this.load(clip);
    if (
      !buffer ||
      token !== this.voiceToken ||
      !this.enabled ||
      this.hidden ||
      !this.ctx ||
      !this.channels
    )
      return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.channels.voices);
    this.voice = source;
    source.onended = () => {
      source.disconnect();
      if (this.voice === source) {
        this.voice = undefined;
        this.applyVolumes();
      }
    };
    this.applyVolumes();
    source.start();
  }

  skill(character: CharacterId, ultimate?: "purple" | "spirit" | "fox" | "skybreaker") {
    if (!this.ctx || !this.enabled || this.hidden) return;
    void this.speak(ultimate ?? character);
    if (ultimate === "skybreaker") {
      // Conqueror's-Haki thunder-crack + elastic tension swell synchronized with skybreaker.wav.
      this.tone(190, 560, .42, .076, "triangle");
      this.tone(360, 180, .5, .042, "sine", .06);
      this.noiseBurst(2600, 320, 0.24, 0.068, 'bandpass', 0.02);
    } else if (ultimate === "fox") {
      this.stopAmbience();
      if (!this.playSfxStem('ult-fox-charge', 0.68, 0.12)) {
        this.tone(75, 155, .65, .09, "triangle");
        this.tone(310, 95, .5, .038, "sine", .08);
        this.tone(420, 780, .38, .022, "sine", .1);
      }
    } else if (ultimate === "spirit") {
      [196, 294, 392, 587].forEach((f, i) =>
        this.tone(f, f * 2, 2.8 - i * 0.2, 0.048, "sine", i * 0.2));
    } else if (ultimate === "purple") {
      this.tone(95, 360, 1.7, 0.105, "sine");
      this.tone(180, 520, 1.7, 0.068, "sine", 0.1);
    } else if (character === "ember") {
      if (!this.playSfxStem('fox-rush-cast', 0.66)) {
        for (let i = 0; i < 4; i++)
          this.tone(
            720 + i * 120,
            1040 + i * 115,
            0.16,
            0.058,
            "triangle",
            i * 0.05,
          );
      }
    } else if (character === "nova") {
      this.tone(210, 860, .28, .082, "sine");
      this.tone(420, 1380, .28, .046, "triangle");
      this.noiseBurst(1600, 3600, 0.16, 0.036, 'bandpass');
    } else if (character === "cloud") {
      if (!this.playSfxStem('elastic-twist', 0.66)) {
        this.tone(140, 840, .12, .098, "triangle");
        this.tone(840, 190, .2, .078, "sine", .11);
        this.tone(190, 460, .15, .058, "triangle", .28);
      }
    } else {
      if (!this.playSfxStem('infinity-veil', 0.62)) {
        [660, 880, 1320].forEach((f, i) =>
          this.tone(f, f * 0.99, 0.8, 0.045, "sine", i * 0.075),
        );
      }
    }
  }

  ultimateCue(kind: UltimateKind, cue: UltimateCue) {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    if (kind === 'skybreaker') {
      if (cue === 'windup') {
        this.tone(120, 680, 1.15, .048, 'sine');
        this.tone(220, 105, .12, .058, 'triangle', .02);
        this.tone(240, 110, .11, .044, 'triangle', .23);
      }
      if (cue === 'throw') {
        this.tone(820, 70, .55, .08, 'triangle');
        this.tone(145, 38, .42, .065, 'sine', .04);
      }
      if (cue === 'release') {
        this.tone(170, 650, .16, .038, 'sine');
        this.tone(650, 190, .24, .032, 'triangle', .12);
      }
    } else if (kind === 'fox') {
      if (cue === 'gather') {
        this.tone(85, 310, 1.5, .062, 'sine');
        this.tone(210, 520, 1.4, .028, 'triangle');
        this.tone(58, 94, 1.2, .03, 'triangle', .12);
      }
      if (cue === 'launch') {
        this.tone(680, 55, .62, .09, 'triangle');
        this.tone(130, 42, .58, .065, 'sine');
      }
      if (cue === 'silence' && this.channels) {
        // 04a Panel 3 & 04b: 0.20s Dead Silence Singularity drop right before Fox impact frames!
        const t = this.ctx.currentTime;
        const g = this.channels.effects.gain;
        const level = Math.max(0.0001, this.prefs.effects);
        g.setValueAtTime(level, t);
        g.exponentialRampToValueAtTime(0.0001, t + 0.03);
        g.setValueAtTime(0.0001, t + 0.19);
        g.exponentialRampToValueAtTime(level, t + 0.215);
        if (this.musicBus && this.musicVolume > 0) {
          const mg = this.musicBus.gain;
          mg.setValueAtTime(Math.max(0.0001, this.musicVolume * 0.22), t);
          mg.exponentialRampToValueAtTime(0.0001, t + 0.025);
          mg.setValueAtTime(0.0001, t + 0.20);
          mg.exponentialRampToValueAtTime(Math.max(0.0001, this.musicVolume * 0.22), t + 0.35);
        }
      }
      if (cue === 'release') this.tone(320, 140, .6, .035, 'sine');
    } else if (kind === 'purple' && cue === 'converge') {
      this.tone(260, 740, .5, .058, 'sine');
      this.tone(520, 160, .5, .049, 'triangle', .06);
    } else if (kind === 'purple' && cue === 'compress') {
      this.tone(250, 52, .52, .074, 'triangle');
      this.tone(1150, 390, .36, .028, 'sine', .04);
    } else if (kind === 'spirit' && cue === 'throw') {
      this.tone(460, 80, .55, .078, 'triangle');
      this.tone(820, 270, .4, .028, 'sine', .08);
    }
  }

  cannon(stage: "fire" | "impact", intensity = 1) {
    if (!this.ctx || !this.enabled || this.hidden) return;
    const power = Math.max(0.7, Math.min(1.5, intensity));
    if (stage === "fire") {
      if (!this.playSfxStem('ki-cannon-fire', 0.66)) {
        this.tone(1140, 185, .17, .095, "triangle");
        this.tone(440, 88, .15, .048, "sine");
        this.noiseBurst(2400, 460, 0.13, 0.068, 'bandpass');
      }
    } else {
      const heavy = power >= 1.2;
      const played = this.playSfxStem('ki-cannon-impact', Math.min(0.76, 0.7 * power));
      if (played) {
        this.playSfxStem(heavy ? 'combat-wall-slam' : 'combat-hit-confirm', heavy ? 0.52 : 0.36, 0.015, heavy ? 0.96 : 1.06);
      } else {
        this.tone(240, 50, .22, .125 * power, "triangle");
        this.tone(880, 220, .12, .046 * power, "sine");
        this.noiseBurst(1050, 140, 0.18, 0.09 * power, 'lowpass');
      }
    }
  }

  transformation(kind: "nine-tail" | "skybreaker", stage: "start" | "launch" | "impact" | "end") {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0) return;
    const now = this.ctx.currentTime;
    if (stage === "impact") {
      if (now - this.lastFormImpact < .12) return;
      this.lastFormImpact = now;
    }
    if (stage === "start" && kind === "nine-tail") {
      this.tone(210, 660, .38, .075, "sine");
      this.tone(520, 1180, .24, .04, "triangle", .06);
    } else if (stage === "start") {
      if (kind === 'skybreaker') {
        this.tone(140, 740, .16, .065, 'sine');
        this.tone(740, 185, .20, .04, 'triangle', .14);
      } else {
        this.tone(150, 440, .28, .08, 'triangle');
        this.tone(720, 260, .22, .035, 'sine', .04);
      }
    } else if (stage === "launch") {
      this.tone(kind === "skybreaker" ? 620 : 440, 150, .12, .045, "triangle");
    } else if (stage === "impact") {
      this.tone(kind === "nine-tail" ? 190 : 145, 52, .18, .075, "triangle");
      this.tone(820, 310, .1, .034, "sine", .025);
    } else {
      this.tone(kind === "nine-tail" ? 540 : 420, 220, .22, .035, "sine");
    }
  }

  elimination(count: number, intensity = 1) {
    if (!this.ctx || !this.enabled || this.hidden || this.prefs.effects === 0 || count < 1) return;
    const t = this.ctx.currentTime;
    if (t - this.lastElimination < .09) return;
    this.lastElimination = t;
    const power = Math.max(0.75, Math.min(1.45, intensity + (count > 1 ? 0.15 : 0)));
    // Layer crisp CC0 ink-slash / multi-KO slam stem when SFX pack is active.
    this.playSfxStem(
      count >= 2 || power >= 1.25 ? 'combat-wall-slam' : 'combat-hit-confirm',
      Math.min(0.68, 0.52 * power),
      0,
      count >= 3 ? 0.92 : count === 2 ? 1.04 : 1.0,
    );
    // Crisp anime ink-slash KO hit: punchy low thump, brush snap, bright harmonic spark.
    this.tone(count > 3 ? 260 : 340, 82, .18, Math.min(0.105, (count > 3 ? .076 : .084) * power), "triangle");
    this.tone(820, 270, .09, .048 * power, "triangle");
    this.tone(count >= 2 ? 1174 : 1046, count >= 2 ? 1568 : 1396, .16, .028 * power, "sine", .03);
    this.noiseBurst(2600, 540, 0.11, 0.06 * power, 'highpass');
  }

  play(type: "collect" | "death" | "respawn" | "select" | "blast", ultimate?: "purple" | "spirit" | "fox" | "skybreaker") {
    if (!this.ctx || !this.enabled || this.hidden) return;
    const t = this.ctx.currentTime;
    if (type === "collect") {
      if (t - this.lastCollect < 0.075) return;
      this.lastCollect = t;
      this.tone(780, 1170, 0.09, 0.06);
    }
    if (type === "select") {
      if (!this.playSfxStem('ui-select', 0.34)) this.tone(540, 740, 0.075, 0.052, 'triangle');
    }
    if (type === "death") {
      this.tone(220, 82, 0.5, 0.085, "triangle");
      this.noiseBurst(640, 120, 0.28, 0.065, 'lowpass');
    }
    if (type === "respawn") {
      this.tone(520, 880, .24, .043, "sine");
      this.tone(780, 1170, .28, .026, "sine", .045);
    }
    if (type === "blast" && ultimate === "skybreaker") {
      if (!this.playSfxStem('ult-skybreaker-detonation', 0.84)) {
        this.tone(420, 48, .85, .14, "triangle");
        this.tone(112, 25, 1.2, .12, "sine", .05);
        this.tone(980, 120, .2, .045, "triangle", .07);
        this.noiseBurst(1200, 110, 0.55, 0.11, 'lowpass');
      }
    } else if (type === "blast" && ultimate === "fox") {
      if (!this.playSfxStem('ult-fox-detonation', 0.86)) {
        this.tone(170, 30, 1.1, .16, "triangle");
        this.tone(74, 26, 1.3, .10, "sine");
        this.tone(620, 120, .25, .045, "triangle");
        this.tone(190, 48, .52, .047, "triangle", .18);
        this.tone(880, 230, .12, .018, "triangle", .31);
        this.tone(710, 140, .16, .015, "triangle", .46);
        this.noiseBurst(1600, 95, 0.65, 0.11, 'lowpass');
      }
    } else if (type === "blast" && ultimate === "spirit") {
      if (!this.playSfxStem('ult-spirit-detonation', 0.84)) {
        this.tone(180, 34, 1.5, .2, "triangle");
        this.tone(440, 110, .7, .09, "sine");
        this.tone(85, 42, 1.1, .055, 'sine', .15);
        [523, 659, 784].forEach((f, i) => this.tone(f, f * .75, 1.4, .04, "sine", .25 + i * .12));
        this.noiseBurst(1900, 180, 0.6, 0.095, 'bandpass');
      }
    } else if (type === "blast") {
      if (!this.playSfxStem('ult-purple-detonation', 0.84)) {
        this.tone(120, 24, 1.8, 0.18, "triangle");
        this.tone(62, 28, 1.7, 0.17);
        this.tone(980, 150, .28, .05, 'triangle');
        this.noiseBurst(1400, 90, 0.65, 0.11, 'lowpass');
      }
    }
  }

  private tone(
    from: number,
    to: number,
    duration: number,
    level: number,
    type: OscillatorType = "sine",
    delay = 0,
  ) {
    if (!this.ctx || !this.channels || this.prefs.effects === 0) return;
    const t = this.ctx.currentTime + delay,
      o = this.ctx.createOscillator(),
      g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g);
    g.connect(this.channels.effects);
    this.effects.add(o);
    o.onended = () => {
      this.effects.delete(o);
      o.disconnect();
      g.disconnect();
    };
    o.start(t);
    o.stop(t + duration + 0.02);
  }
}
