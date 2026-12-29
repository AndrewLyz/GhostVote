import * as Tone from 'tone';
import type { EventTheme } from '../domain/types';
import {
  getBgmCandidatePath,
  getSfxCandidatePaths,
  SFX_FILE_MAP,
  type SfxFileKey,
} from './audioManifest';

type UnlockListener = (unlocked: boolean) => void;
type VisibilityListener = (visible: boolean) => void;

export interface SfxInstruments {
  tapPluck: Tone.PluckSynth;
  tapSynth: Tone.Synth;
  polyLush: Tone.PolySynth;
  fanfareBrass: Tone.PolySynth;
  kick: Tone.MembraneSynth;
  metal: Tone.MetalSynth;
  noisePop: Tone.NoiseSynth;
  noiseFilter: Tone.Filter;
  riserSynth: Tone.NoiseSynth;
  riserFilter: Tone.Filter;
}

export interface BgmInstruments {
  kick: Tone.MembraneSynth;
  clap: Tone.NoiseSynth;
  hat: Tone.MetalSynth;
  bass: Tone.MonoSynth;
  chords: Tone.PolySynth;
  chordFilter: Tone.Filter;
  arp: Tone.PluckSynth;
  lead: Tone.Synth;
  leadFilter: Tone.Filter;
}

type BufferCacheEntry =
  | { status: 'loading'; promise: Promise<Tone.ToneAudioBuffer | null> }
  | { status: 'ready'; buffer: Tone.ToneAudioBuffer }
  | { status: 'missing' };

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Hybrid Singleton Tone.js Audio Engine:
 * - Prefers real MP3 assets in `public/audio/` (theme-specific -> common)
 * - Seamlessly falls back to Tone.js synthesized SFX & 4-track BGM when files are absent
 * - Routes BOTH real MP3 players and Tone.js synths through the same Master Bus:
 *   [sfxMasterGain, bgmDuckGain] -> Reverb + PingPongDelay -> Compressor -> Limiter(-1)
 * - Supports live 0–100% independent SFX & BGM volume sliders, Ducking, and visibility pause
 */
class AudioEngine {
  private initialized = false;
  private initPromise: Promise<boolean> | null = null;
  private unlocked = false;

  private unlockListeners = new Set<UnlockListener>();
  private visibilityListeners = new Set<VisibilityListener>();
  private gestureBound = false;
  private visibilityBound = false;

  private sfxMasterGain: Tone.Gain | null = null;
  private sfxSampleBus: Tone.Gain | null = null;
  private bgmDuckGain: Tone.Gain | null = null;
  private bgmSidechainGain: Tone.Gain | null = null;
  private sfxInstruments: SfxInstruments | null = null;
  private bgmInstruments: BgmInstruments | null = null;

  /** Volume state (0..1 user scalar) */
  private sfxUserGain = 0.8;
  private bgmUserGain = 0.6;
  private bgmThemeBase = 0.32;
  private isSampleBgmActive = false;

  /** Sample MP3 buffer cache & active sample BGM player */
  private bufferCache = new Map<string, BufferCacheEntry>();
  private activeBgmPlayer: Tone.Player | null = null;
  private activeBgmTheme: EventTheme | null = null;

  private duckResetTimer: number | null = null;
  private lastEventTime = 0;

  public isUnlocked(): boolean {
    return this.unlocked && this.initialized;
  }

  public safeNow(offsetSec = 0): number {
    const candidate = Tone.now() + offsetSec;
    const safe = Math.max(candidate, this.lastEventTime + 0.002);
    this.lastEventTime = safe;
    return safe;
  }

  public getSfxInstruments(): SfxInstruments | null {
    return this.initialized ? this.sfxInstruments : null;
  }

  public getBgmInstruments(): BgmInstruments | null {
    return this.initialized ? this.bgmInstruments : null;
  }

  public async unlock(): Promise<boolean> {
    if (this.unlocked && this.initialized) {
      if (Tone.getContext().state !== 'running') {
        await Tone.start().catch(() => {});
      }
      return Tone.getContext().state === 'running';
    }
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        // Must invoke Tone.start() synchronously inside the user gesture stack (iOS Safari requirement)
        const startPromise = Tone.start();
        if (!this.initialized) {
          this.buildGraphSync();
        }
        await startPromise;
        const rawCtx = Tone.getContext().rawContext as AudioContext;
        if (rawCtx && rawCtx.state === 'suspended') {
          await rawCtx.resume();
        }
        this.unlocked = Tone.getContext().state === 'running';
        this.notifyUnlock();
        return this.unlocked;
      } catch {
        return false;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  private buildGraphSync(): void {
    const reduced = prefersReducedMotion();

    // 1. Master Output Bus: Compressor -> Limiter(-1 dB) -> Destination
    const limiter = new Tone.Limiter(-1).toDestination();
    const compressor = new Tone.Compressor({
      threshold: -14,
      ratio: 5,
      attack: 0.005,
      release: 0.14,
    }).connect(limiter);
    const masterGain = new Tone.Gain(0.95).connect(compressor);

    // 2. Spatial FX: Non-blocking Reverb + PingPongDelay (never blocks iOS Safari unlock!)
    const reverbReturn = new Tone.Gain(reduced ? 0.12 : 0.28).connect(masterGain);
    const reverbInput = new Tone.Gain(1);
    try {
      const reverb = new Tone.Reverb({
        decay: reduced ? 0.55 : 1.35,
        preDelay: 0.015,
        wet: 1,
      });
      reverbInput.connect(reverb);
      void reverb
        .generate()
        .then(() => {
          reverb.connect(reverbReturn);
        })
        .catch(() => {
          // Graceful dry fallback if OfflineAudioContext is restricted on mobile Safari
        });
    } catch {
      // Ignore reverb init failure on restricted mobile browsers
    }

    const delayReturn = new Tone.Gain(reduced ? 0.0 : 0.18).connect(masterGain);
    const pingPongDelay = new Tone.PingPongDelay({
      delayTime: '8n',
      feedback: 0.22,
      wet: 1,
    }).connect(delayReturn);

    // 3. SFX Master Volume Bus (Warmth filter + Bus Limiter keeps all SFX evenly leveled!)
    const sfxMasterGain = new Tone.Gain(this.perceptualGain(this.sfxUserGain)).connect(
      masterGain
    );
    const sfxWarmth = new Tone.Filter({
      type: 'lowpass',
      frequency: 5400,
      Q: 0.7,
    }).connect(sfxMasterGain);
    const sfxLimiter = new Tone.Limiter(-6).connect(sfxWarmth);

    const sfxBus = new Tone.Gain(0.82).connect(sfxLimiter);
    const sfxReverbSend = new Tone.Gain(reduced ? 0.08 : 0.22).connect(reverbInput);
    sfxBus.connect(sfxReverbSend);

    const sfxLushBus = new Tone.Gain(0.8).connect(sfxLimiter);
    const sfxLushReverb = new Tone.Gain(reduced ? 0.14 : 0.36).connect(reverbInput);
    const sfxLushDelay = new Tone.Gain(reduced ? 0.0 : 0.24).connect(pingPongDelay);
    sfxLushBus.connect(sfxLushReverb);
    sfxLushBus.connect(sfxLushDelay);

    // Real MP3 SFX bus (direct + tiny room cohesion)
    const sfxSampleBus = new Tone.Gain(0.95).connect(sfxLimiter);
    const sfxSampleReverb = new Tone.Gain(reduced ? 0.0 : 0.1).connect(reverbInput);
    sfxSampleBus.connect(sfxSampleReverb);

    // 4. BGM Bus (Ducking Gain controls BOTH real MP3 BGM and Tone.js synth BGM)
    const bgmDuckGain = new Tone.Gain(this.computeEffectiveBgmGain()).connect(
      masterGain
    );
    const bgmWarmth = new Tone.Filter({
      type: 'lowpass',
      frequency: 6200,
      Q: 0.7,
    }).connect(bgmDuckGain);
    const bgmReverbSend = new Tone.Gain(reduced ? 0.06 : 0.16).connect(reverbInput);
    bgmDuckGain.connect(bgmReverbSend);

    const bgmBus = new Tone.Gain(1).connect(bgmWarmth);
    const bgmSidechainGain = new Tone.Gain(1).connect(bgmBus);

    // 5. Singleton SFX Instruments Pool (carefully leveled so no SFX jumps in loudness)
    const tapPluck = new Tone.PluckSynth({
      attackNoise: 0.9,
      dampening: 3200,
      resonance: 0.85,
    }).connect(sfxBus);
    tapPluck.volume.value = -8;

    const tapSynth = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.005, decay: 0.09, sustain: 0.0, release: 0.06 },
    }).connect(sfxBus);
    tapSynth.volume.value = -9;

    const polyLush = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.01, decay: 0.24, sustain: 0.18, release: 0.55 },
    }).connect(sfxLushBus);
    polyLush.maxPolyphony = 12;
    polyLush.volume.value = -9;

    const fanfareFilter = new Tone.Filter({
      type: 'lowpass',
      frequency: 3100,
      Q: 1.2,
    }).connect(sfxLushBus);
    const fanfareBrass = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'fatsawtooth', count: 2, spread: 14 },
      envelope: { attack: 0.018, decay: 0.22, sustain: 0.5, release: 0.75 },
    }).connect(fanfareFilter);
    fanfareBrass.maxPolyphony = 10;
    fanfareBrass.volume.value = -11;

    const kick = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 4,
      envelope: { attack: 0.004, decay: 0.18, sustain: 0, release: 0.07 },
    }).connect(sfxBus);
    kick.volume.value = -9;

    const metal = new Tone.MetalSynth({
      envelope: { attack: 0.002, decay: 0.09, release: 0.04 },
      harmonicity: 5.1,
      modulationIndex: 22,
      resonance: 2600,
      octaves: 1.0,
    }).connect(sfxBus);
    metal.volume.value = -19;

    const noiseFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 1500,
      Q: 1.3,
    }).connect(sfxLushBus);
    const noisePop = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.004, decay: 0.12, sustain: 0, release: 0.05 },
    }).connect(noiseFilter);
    noisePop.volume.value = -12;

    const riserFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 500,
      Q: 2.2,
    }).connect(sfxLushBus);
    const riserSynth = new Tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.12, decay: 0.5, sustain: 0, release: 0.08 },
    }).connect(riserFilter);
    riserSynth.volume.value = -13;

    // 6. Singleton BGM Instruments Pool (fallback synthesis)
    const bgmKick = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 4.5,
      envelope: { attack: 0.004, decay: 0.18, sustain: 0, release: 0.06 },
    }).connect(bgmBus);
    bgmKick.volume.value = -5;

    const bgmClapFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 1450,
      Q: 1.5,
    }).connect(bgmBus);
    const bgmClap = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.004, decay: 0.11, sustain: 0, release: 0.04 },
    }).connect(bgmClapFilter);
    bgmClap.volume.value = -12;

    const bgmHat = new Tone.MetalSynth({
      envelope: { attack: 0.002, decay: 0.045, release: 0.02 },
      harmonicity: 5.5,
      modulationIndex: 32,
      resonance: 6000,
      octaves: 1.1,
    }).connect(bgmBus);
    bgmHat.volume.value = -24;

    const bgmBass = new Tone.MonoSynth({
      oscillator: { type: 'sawtooth' },
      filter: { type: 'lowpass', Q: 3, rolloff: -24 },
      envelope: { attack: 0.008, decay: 0.16, sustain: 0.35, release: 0.08 },
      filterEnvelope: {
        attack: 0.008,
        decay: 0.14,
        sustain: 0.25,
        release: 0.08,
        baseFrequency: 180,
        octaves: 2.4,
      },
    }).connect(bgmSidechainGain);
    bgmBass.volume.value = -10;

    const chordFilter = new Tone.Filter({
      type: 'lowpass',
      frequency: 1600,
      Q: 1.2,
    }).connect(bgmSidechainGain);
    const bgmChords = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'fatsawtooth', count: 2, spread: 14 },
      envelope: { attack: 0.04, decay: 0.35, sustain: 0.45, release: 0.55 },
    }).connect(chordFilter);
    bgmChords.maxPolyphony = 10;
    bgmChords.volume.value = -15;

    const bgmArp = new Tone.PluckSynth({
      attackNoise: 0.8,
      dampening: 3200,
      resonance: 0.9,
    }).connect(bgmBus);
    bgmArp.volume.value = -13;

    const leadFilter = new Tone.Filter({
      type: 'lowpass',
      frequency: 2400,
      Q: 2,
    }).connect(bgmBus);
    const bgmLead = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.008, decay: 0.16, sustain: 0.1, release: 0.22 },
    }).connect(leadFilter);
    bgmLead.volume.value = -15;

    this.sfxMasterGain = sfxMasterGain;
    this.sfxSampleBus = sfxSampleBus;
    this.bgmDuckGain = bgmDuckGain;
    this.bgmSidechainGain = bgmSidechainGain;
    this.sfxInstruments = {
      tapPluck,
      tapSynth,
      polyLush,
      fanfareBrass,
      kick,
      metal,
      noisePop,
      noiseFilter,
      riserSynth,
      riserFilter,
    };
    this.bgmInstruments = {
      kick: bgmKick,
      clap: bgmClap,
      hat: bgmHat,
      bass: bgmBass,
      chords: bgmChords,
      chordFilter,
      arp: bgmArp,
      lead: bgmLead,
      leadFilter,
    };

    this.initialized = true;
    this.bindVisibilityHandler();
  }

  // ===========================================================================
  // Real MP3 Asset Loader & Cache (zero errors on missing files)
  // ===========================================================================

  private async loadAudioBuffer(url: string): Promise<Tone.ToneAudioBuffer | null> {
    const cached = this.bufferCache.get(url);
    if (cached) {
      if (cached.status === 'ready') return cached.buffer;
      if (cached.status === 'missing') return null;
      return cached.promise;
    }

    const promise = (async (): Promise<Tone.ToneAudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          this.bufferCache.set(url, { status: 'missing' });
          return null;
        }
        const contentType = res.headers.get('content-type') ?? '';
        // Guard against SPA HTML fallback returning index.html with 200 OK
        if (contentType.includes('text/html')) {
          this.bufferCache.set(url, { status: 'missing' });
          return null;
        }
        const arrayBuf = await res.arrayBuffer();
        const decoded = await Tone.getContext().rawContext.decodeAudioData(
          arrayBuf.slice(0)
        );
        const toneBuf = new Tone.ToneAudioBuffer(decoded);
        this.bufferCache.set(url, { status: 'ready', buffer: toneBuf });
        return toneBuf;
      } catch {
        this.bufferCache.set(url, { status: 'missing' });
        return null;
      }
    })();

    this.bufferCache.set(url, { status: 'loading', promise });
    return promise;
  }

  /** Preloads theme-specific + common MP3 assets in the background (best-effort) */
  public preloadThemeAudio(theme: EventTheme, includeBgm = true): void {
    if (!this.initialized) return;
    const keys = Object.keys(SFX_FILE_MAP) as SfxFileKey[];
    keys.forEach((key) => {
      const [themeUrl, commonUrl] = getSfxCandidatePaths(theme, key);
      void this.loadAudioBuffer(themeUrl).then((buf) => {
        if (!buf) {
          void this.loadAudioBuffer(commonUrl);
        }
      });
    });

    if (includeBgm) {
      void this.loadAudioBuffer(getBgmCandidatePath(theme));
    }
  }

  /**
   * Plays a preloaded real MP3 SFX if available (theme -> common).
   * Returns `true` if played via MP3, or `false` to trigger Tone.js synth fallback.
   */
  public playSampleSfx(
    theme: EventTheme,
    key: SfxFileKey,
    playbackRate = 1.0
  ): boolean {
    if (!this.initialized || !this.sfxSampleBus) return false;
    const candidates = getSfxCandidatePaths(theme, key);

    for (const url of candidates) {
      const entry = this.bufferCache.get(url);
      if (entry?.status === 'ready') {
        try {
          const player = new Tone.Player({
            url: entry.buffer,
            playbackRate,
          }).connect(this.sfxSampleBus);
          player.onstop = () => {
            player.dispose();
          };
          player.start(this.safeNow());
          return true;
        } catch {
          return false;
        }
      }
      if (!entry) {
        // Trigger background load for subsequent plays while falling back immediately
        void this.loadAudioBuffer(url);
      }
    }

    return false;
  }

  /**
   * Attempts to start a real looping `audio/<theme>/bgm.mp3`.
   * Returns `true` if MP3 BGM started, or `false` to use Tone.js synthesized BGM.
   */
  public async startSampleBgm(theme: EventTheme): Promise<boolean> {
    if (!this.initialized || !this.bgmDuckGain) return false;

    const url = getBgmCandidatePath(theme);
    const buffer = await this.loadAudioBuffer(url);
    if (!buffer) {
      this.stopSampleBgm();
      return false;
    }

    if (
      this.activeBgmPlayer &&
      this.activeBgmTheme === theme &&
      this.activeBgmPlayer.state === 'started'
    ) {
      return true;
    }

    this.stopSampleBgm();

    const player = new Tone.Player({
      url: buffer,
      loop: true,
      fadeIn: 0.45,
      fadeOut: 0.45,
    }).connect(this.bgmDuckGain);

    this.activeBgmPlayer = player;
    this.activeBgmTheme = theme;
    this.isSampleBgmActive = true;
    this.applyBgmGain(0.25);
    player.start(this.safeNow());
    return true;
  }

  public stopSampleBgm(): void {
    this.isSampleBgmActive = false;
    this.activeBgmTheme = null;
    if (this.activeBgmPlayer) {
      try {
        this.activeBgmPlayer.stop();
        this.activeBgmPlayer.dispose();
      } catch {
        // Ignore already-disposed player
      }
      this.activeBgmPlayer = null;
    }
  }

  // ===========================================================================
  // Autoplay Unlock, Visibility & Volume / Ducking Controls
  // ===========================================================================

  public bindAutoUnlock(): void {
    if (typeof window === 'undefined' || this.gestureBound) return;
    this.gestureBound = true;

    const handleGesture = () => {
      this.unlock().then((ok) => {
        if (ok) {
          window.removeEventListener('click', handleGesture, true);
          window.removeEventListener('touchend', handleGesture, true);
          window.removeEventListener('keydown', handleGesture, true);
        }
      });
    };

    window.addEventListener('click', handleGesture, true);
    window.addEventListener('touchend', handleGesture, true);
    window.addEventListener('keydown', handleGesture, true);
  }

  private bindVisibilityHandler(): void {
    if (typeof document === 'undefined' || this.visibilityBound) return;
    this.visibilityBound = true;

    document.addEventListener('visibilitychange', () => {
      const visible = document.visibilityState === 'visible';
      if (!visible) {
        Tone.getTransport().pause();
        if (this.activeBgmPlayer && this.activeBgmPlayer.state === 'started') {
          this.activeBgmPlayer.stop();
        }
      }
      this.visibilityListeners.forEach((cb) => cb(visible));
    });
  }

  public subscribeUnlock(listener: UnlockListener): () => void {
    this.unlockListeners.add(listener);
    listener(this.isUnlocked());
    return () => {
      this.unlockListeners.delete(listener);
    };
  }

  public subscribeVisibility(listener: VisibilityListener): () => void {
    this.visibilityListeners.add(listener);
    return () => {
      this.visibilityListeners.delete(listener);
    };
  }

  private notifyUnlock(): void {
    const state = this.isUnlocked();
    this.unlockListeners.forEach((cb) => cb(state));
  }

  /** Perceptual volume curve so 0–100% sliders feel smooth and even to human ears */
  private perceptualGain(linear01: number): number {
    const clamped = Math.max(0, Math.min(1, linear01));
    return Math.pow(clamped, 1.55);
  }

  private computeEffectiveBgmGain(): number {
    const multiplier = this.isSampleBgmActive ? 0.65 : 1.0;
    const scaled = this.perceptualGain(this.bgmUserGain) / this.perceptualGain(0.6);
    return Math.max(0, Math.min(0.75, this.bgmThemeBase * scaled * multiplier));
  }

  private applyBgmGain(rampSec = 0.2): void {
    if (this.bgmDuckGain && this.duckResetTimer === null) {
      this.bgmDuckGain.gain.rampTo(this.computeEffectiveBgmGain(), rampSec);
    }
  }

  public setSfxVolume(volumePercent: number): void {
    this.sfxUserGain = Math.max(0, Math.min(1, volumePercent / 100));
    if (this.sfxMasterGain) {
      this.sfxMasterGain.gain.rampTo(
        this.perceptualGain(this.sfxUserGain),
        0.08
      );
    }
  }

  public setBgmUserVolume(volumePercent: number): void {
    this.bgmUserGain = Math.max(0, Math.min(1, volumePercent / 100));
    this.applyBgmGain(0.12);
  }

  public setBgmBaseVolume(volume: number): void {
    this.bgmThemeBase = Math.max(0.03, Math.min(0.65, volume));
    this.applyBgmGain(0.25);
  }

  public duckBgm(durationMs = 1800, ratio = 0.2): void {
    if (!this.bgmDuckGain) return;
    const base = this.computeEffectiveBgmGain();
    const ducked = Math.max(0.01, base * ratio);
    this.bgmDuckGain.gain.rampTo(ducked, 0.05);

    if (this.duckResetTimer !== null) {
      window.clearTimeout(this.duckResetTimer);
    }
    this.duckResetTimer = window.setTimeout(() => {
      this.duckResetTimer = null;
      this.applyBgmGain(0.45);
    }, durationMs);
  }

  public triggerSidechainPump(time: number, depth = 0.22, releaseSec = 0.24): void {
    if (!this.bgmSidechainGain) return;
    const param = this.bgmSidechainGain.gain;
    param.cancelScheduledValues(time);
    param.setValueAtTime(depth, time);
    param.exponentialRampToValueAtTime(1.0, time + releaseSec);
  }

  public resetSidechain(): void {
    if (!this.bgmSidechainGain) return;
    this.bgmSidechainGain.gain.rampTo(1.0, 0.08);
  }
}

export const audioEngine = new AudioEngine();
