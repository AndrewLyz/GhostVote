import * as Tone from 'tone';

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

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Singleton Tone.js Audio Engine:
 * - Instantiates instruments and FX buses strictly once (never per render / route change)
 * - Master Bus: [sfxBus, bgmBus -> duckGain] -> Reverb (pre-warmed) + PingPongDelay -> Compressor -> Limiter(-1)
 * - Handles browser Autoplay Policy via Tone.start()
 * - Handles smooth BGM Ducking (rampTo) and Neon Sidechain pumping
 * - Automatically pauses Tone.Transport on document visibilitychange
 */
class AudioEngine {
  private initialized = false;
  private initPromise: Promise<boolean> | null = null;
  private unlocked = false;

  private unlockListeners = new Set<UnlockListener>();
  private visibilityListeners = new Set<VisibilityListener>();
  private gestureBound = false;
  private visibilityBound = false;

  private bgmDuckGain: Tone.Gain | null = null;
  private bgmSidechainGain: Tone.Gain | null = null;
  private sfxInstruments: SfxInstruments | null = null;
  private bgmInstruments: BgmInstruments | null = null;

  private bgmBaseVolume = 0.28;
  private duckResetTimer: number | null = null;
  private lastEventTime = 0;

  public isUnlocked(): boolean {
    return this.unlocked && this.initialized;
  }

  /**
   * Returns a strictly monotonic Tone audio timestamp so rapid taps/clicks
   * never throw Tone.js's "Start time must be strictly greater" error.
   */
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
    if (this.unlocked && this.initialized) return true;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        await Tone.start();
        if (!this.initialized) {
          await this.buildGraph();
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

  private async buildGraph(): Promise<void> {
    const reduced = prefersReducedMotion();

    // 1. Master Output Bus: Compressor -> Limiter(-1 dB) -> Destination
    const limiter = new Tone.Limiter(-1).toDestination();
    const compressor = new Tone.Compressor({
      threshold: -14,
      ratio: 5,
      attack: 0.005,
      release: 0.14,
    }).connect(limiter);
    const masterGain = new Tone.Gain(0.92).connect(compressor);

    // 2. Spatial FX: Pre-warmed Reverb + PingPongDelay
    const reverb = new Tone.Reverb({
      decay: reduced ? 0.55 : 1.45,
      preDelay: 0.015,
      wet: 1,
    });
    await reverb.generate();

    const reverbReturn = new Tone.Gain(reduced ? 0.12 : 0.3).connect(masterGain);
    reverb.connect(reverbReturn);

    const delayReturn = new Tone.Gain(reduced ? 0.0 : 0.2).connect(masterGain);
    const pingPongDelay = new Tone.PingPongDelay({
      delayTime: '8n',
      feedback: 0.24,
      wet: 1,
    }).connect(delayReturn);

    // 3. SFX Buses (Dry + Lush)
    const sfxBus = new Tone.Gain(0.88).connect(masterGain);
    const sfxReverbSend = new Tone.Gain(reduced ? 0.08 : 0.22).connect(reverb);
    sfxBus.connect(sfxReverbSend);

    const sfxLushBus = new Tone.Gain(0.84).connect(masterGain);
    const sfxLushReverb = new Tone.Gain(reduced ? 0.14 : 0.42).connect(reverb);
    const sfxLushDelay = new Tone.Gain(reduced ? 0.0 : 0.28).connect(pingPongDelay);
    sfxLushBus.connect(sfxLushReverb);
    sfxLushBus.connect(sfxLushDelay);

    // 4. BGM Bus (with Ducking Gain + Sidechain Sub-Bus)
    const bgmDuckGain = new Tone.Gain(this.bgmBaseVolume).connect(masterGain);
    const bgmReverbSend = new Tone.Gain(reduced ? 0.06 : 0.2).connect(reverb);
    bgmDuckGain.connect(bgmReverbSend);

    const bgmBus = new Tone.Gain(1).connect(bgmDuckGain);
    const bgmSidechainGain = new Tone.Gain(1).connect(bgmBus);

    // 5. Singleton SFX Instruments Pool
    const tapPluck = new Tone.PluckSynth({
      attackNoise: 1.1,
      dampening: 3800,
      resonance: 0.88,
    }).connect(sfxBus);
    tapPluck.volume.value = -4;

    const tapSynth = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.005, decay: 0.08, sustain: 0.0, release: 0.06 },
    }).connect(sfxBus);
    tapSynth.volume.value = -8;

    const polyLush = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.012, decay: 0.28, sustain: 0.15, release: 0.65 },
    }).connect(sfxLushBus);
    polyLush.maxPolyphony = 12;
    polyLush.volume.value = -7;

    const fanfareFilter = new Tone.Filter({
      type: 'lowpass',
      frequency: 3400,
      Q: 1.5,
    }).connect(sfxLushBus);
    const fanfareBrass = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'fatsawtooth', count: 2, spread: 16 },
      envelope: { attack: 0.02, decay: 0.25, sustain: 0.55, release: 0.9 },
    }).connect(fanfareFilter);
    fanfareBrass.maxPolyphony = 10;
    fanfareBrass.volume.value = -9;

    const kick = new Tone.MembraneSynth({
      pitchDecay: 0.045,
      octaves: 5,
      envelope: { attack: 0.004, decay: 0.22, sustain: 0, release: 0.08 },
    }).connect(sfxBus);
    kick.volume.value = -4;

    const metal = new Tone.MetalSynth({
      envelope: { attack: 0.002, decay: 0.12, release: 0.05 },
      harmonicity: 5.1,
      modulationIndex: 28,
      resonance: 3400,
      octaves: 1.2,
    }).connect(sfxBus);
    metal.volume.value = -16;

    const noiseFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 1600,
      Q: 1.4,
    }).connect(sfxLushBus);
    const noisePop = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.004, decay: 0.14, sustain: 0, release: 0.05 },
    }).connect(noiseFilter);
    noisePop.volume.value = -7;

    const riserFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 500,
      Q: 2.8,
    }).connect(sfxLushBus);
    const riserSynth = new Tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.12, decay: 0.52, sustain: 0, release: 0.08 },
    }).connect(riserFilter);
    riserSynth.volume.value = -10;

    // 6. Singleton BGM Instruments Pool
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

  public bindAutoUnlock(): void {
    if (typeof window === 'undefined' || this.gestureBound) return;
    this.gestureBound = true;

    const handleGesture = () => {
      this.unlock().then((ok) => {
        if (ok) {
          window.removeEventListener('pointerdown', handleGesture, true);
          window.removeEventListener('keydown', handleGesture, true);
          window.removeEventListener('touchstart', handleGesture, true);
        }
      });
    };

    window.addEventListener('pointerdown', handleGesture, true);
    window.addEventListener('keydown', handleGesture, true);
    window.addEventListener('touchstart', handleGesture, true);
  }

  private bindVisibilityHandler(): void {
    if (typeof document === 'undefined' || this.visibilityBound) return;
    this.visibilityBound = true;

    document.addEventListener('visibilitychange', () => {
      const visible = document.visibilityState === 'visible';
      if (!visible) {
        Tone.getTransport().pause();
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

  public setBgmBaseVolume(volume: number): void {
    this.bgmBaseVolume = Math.max(0.03, Math.min(0.65, volume));
    if (this.bgmDuckGain && this.duckResetTimer === null) {
      this.bgmDuckGain.gain.rampTo(this.bgmBaseVolume, 0.25);
    }
  }

  /** Smoothly ducks BGM bus during countdown / drumroll / winner fanfare */
  public duckBgm(durationMs = 1800, ratio = 0.2): void {
    if (!this.bgmDuckGain) return;
    const ducked = Math.max(0.015, this.bgmBaseVolume * ratio);
    this.bgmDuckGain.gain.rampTo(ducked, 0.05);

    if (this.duckResetTimer !== null) {
      window.clearTimeout(this.duckResetTimer);
    }
    this.duckResetTimer = window.setTimeout(() => {
      this.duckResetTimer = null;
      this.bgmDuckGain?.gain.rampTo(this.bgmBaseVolume, 0.45);
    }, durationMs);
  }

  /** Simulates classic EDM/Synthwave Sidechain pumping on each Kick hit */
  public triggerSidechainPump(time: number, depth = 0.22, releaseSec = 0.24): void {
    if (!this.bgmSidechainGain) return;
    const param = this.bgmSidechainGain.gain;
    param.cancelScheduledValues(time);
    param.setValueAtTime(depth, time);
    param.exponentialRampToValueAtTime(1.0, time + releaseSec);
  }

  /** Reset Sidechain gain to unity when not in pumping mode */
  public resetSidechain(): void {
    if (!this.bgmSidechainGain) return;
    this.bgmSidechainGain.gain.rampTo(1.0, 0.08);
  }
}

export const audioEngine = new AudioEngine();
