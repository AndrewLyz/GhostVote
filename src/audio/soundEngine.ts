/**
 * Upgraded Singleton Web Audio API Engine (zero external audio assets):
 * - Dry + Procedural Stereo Reverb (ConvolverNode) + Stereo Delay FX buses
 * - DynamicsCompressorNode on master bus to keep dense multi-track mixes punchy & distortion-free
 * - Autoplay policy unlock on first user gesture
 * - Smooth BGM ducking during countdown / drumroll / winner fanfare
 * - Cached white-noise buffer for percussive synthesis & confetti pops
 * - Automatic pause/resume on document visibilitychange
 */

type UnlockListener = (unlocked: boolean) => void;
type VisibilityListener = (visible: boolean) => void;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxDryInput: GainNode | null = null;
  private sfxWetInput: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private delayInput: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private unlocked = false;
  private unlockListeners = new Set<UnlockListener>();
  private visibilityListeners = new Set<VisibilityListener>();
  private gestureBound = false;
  private visibilityBound = false;
  private duckResetTimer: number | null = null;
  private bgmBaseVolume = 0.28;

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as Window & { webkitAudioContext?: typeof AudioContext };
    return Boolean(window.AudioContext || w.webkitAudioContext);
  }

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx?.state === 'running';
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  /** Dry SFX input (for crisp transients & bass kicks) */
  public getSfxOutput(): GainNode | null {
    return this.sfxDryInput;
  }

  /** Wet-capable SFX input (feeds both dry + stereo reverb for lush chimes & fanfares) */
  public getSfxLushOutput(): GainNode | null {
    return this.sfxWetInput;
  }

  /** Delay send input (subtle stereo echo for party/neon arpeggios & shimmers) */
  public getDelayOutput(): GainNode | null {
    return this.delayInput;
  }

  /** BGM main bus (routes through ducking gain + subtle room reverb) */
  public getBgmOutput(): GainNode | null {
    return this.bgmBus;
  }

  public getNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noiseBuffer) {
      const length = Math.floor(this.ctx.sampleRate * 1.5);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  /** Generates a warm, stereo 1.15s small-hall Impulse Response procedurally */
  private createStereoReverbIR(ctx: AudioContext): AudioBuffer {
    const durationSec = 1.15;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i += 1) {
        const t = i / length;
        // Exponential decay with soft early-reflection swell
        const env = Math.pow(1 - t, 2.7) * Math.min(1, i / (ctx.sampleRate * 0.015));
        const white = Math.random() * 2 - 1;
        // Gentle one-pole lowpass smoothing so reverb tail sounds warm, never harsh
        lp = lp * 0.62 + white * 0.38;
        data[i] = lp * env;
      }
    }
    return buffer;
  }

  private ensureGraph(): AudioContext | null {
    if (!this.isSupported()) return null;
    if (this.ctx) return this.ctx;

    const w = window as Window & { webkitAudioContext?: typeof AudioContext };
    const AudioCtx = window.AudioContext || w.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();

    // Master output compressor (glue + anti-clipping)
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-13, ctx.currentTime);
    compressor.knee.setValueAtTime(16, ctx.currentTime);
    compressor.ratio.setValueAtTime(5.5, ctx.currentTime);
    compressor.attack.setValueAtTime(0.004, ctx.currentTime);
    compressor.release.setValueAtTime(0.14, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.92, ctx.currentTime);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // Procedural Stereo Reverb Bus
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createStereoReverbIR(ctx);
    const reverbFilter = ctx.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.setValueAtTime(4200, ctx.currentTime);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.setValueAtTime(0.32, ctx.currentTime);
    convolver.connect(reverbFilter);
    reverbFilter.connect(reverbReturn);
    reverbReturn.connect(masterGain);

    // Subtle Stereo Delay Bus (240ms feedback echo, lowpassed for warmth)
    const delayInput = ctx.createGain();
    delayInput.gain.setValueAtTime(0.28, ctx.currentTime);
    const delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.setValueAtTime(0.24, ctx.currentTime);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(2600, ctx.currentTime);
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.28, ctx.currentTime);
    delayInput.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(masterGain);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);

    // SFX Dry Bus (punchy, direct)
    const sfxDryInput = ctx.createGain();
    sfxDryInput.gain.setValueAtTime(0.86, ctx.currentTime);
    sfxDryInput.connect(masterGain);

    // SFX Lush Bus (dry + generous reverb send)
    const sfxWetInput = ctx.createGain();
    sfxWetInput.gain.setValueAtTime(0.82, ctx.currentTime);
    const sfxReverbSend = ctx.createGain();
    sfxReverbSend.gain.setValueAtTime(0.42, ctx.currentTime);
    sfxWetInput.connect(masterGain);
    sfxWetInput.connect(sfxReverbSend);
    sfxReverbSend.connect(convolver);

    // BGM Bus -> Ducking Gain -> Dry + subtle Reverb Send
    const bgmBus = ctx.createGain();
    bgmBus.gain.setValueAtTime(1.0, ctx.currentTime);
    const bgmDuckGain = ctx.createGain();
    bgmDuckGain.gain.setValueAtTime(this.bgmBaseVolume, ctx.currentTime);
    const bgmReverbSend = ctx.createGain();
    bgmReverbSend.gain.setValueAtTime(0.24, ctx.currentTime);
    bgmBus.connect(bgmDuckGain);
    bgmDuckGain.connect(masterGain);
    bgmDuckGain.connect(bgmReverbSend);
    bgmReverbSend.connect(convolver);

    this.ctx = ctx;
    this.sfxDryInput = sfxDryInput;
    this.sfxWetInput = sfxWetInput;
    this.bgmBus = bgmBus;
    this.bgmDuckGain = bgmDuckGain;
    this.delayInput = delayInput;

    this.bindVisibilityHandler();
    return ctx;
  }

  public async unlock(): Promise<boolean> {
    const ctx = this.ensureGraph();
    if (!ctx) return false;

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const nowUnlocked = ctx.state === 'running';
      if (nowUnlocked !== this.unlocked) {
        this.unlocked = nowUnlocked;
        this.notifyUnlock();
      }
      return nowUnlocked;
    } catch {
      return false;
    }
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
      if (!visible && this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      } else if (visible && this.ctx && this.unlocked && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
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
    if (this.ctx && this.bgmDuckGain && this.duckResetTimer === null) {
      const now = this.ctx.currentTime;
      this.bgmDuckGain.gain.cancelScheduledValues(now);
      this.bgmDuckGain.gain.setTargetAtTime(this.bgmBaseVolume, now, 0.25);
    }
  }

  /**
   * Smoothly lowers BGM volume while high-impact SFX play, then swells back.
   */
  public duckBgm(durationMs = 1600, ratio = 0.2): void {
    if (!this.ctx || !this.bgmDuckGain) return;
    const now = this.ctx.currentTime;
    const ducked = Math.max(0.015, this.bgmBaseVolume * ratio);

    this.bgmDuckGain.gain.cancelScheduledValues(now);
    this.bgmDuckGain.gain.setTargetAtTime(ducked, now, 0.045);

    if (this.duckResetTimer !== null) {
      window.clearTimeout(this.duckResetTimer);
    }
    this.duckResetTimer = window.setTimeout(() => {
      this.duckResetTimer = null;
      if (this.ctx && this.bgmDuckGain) {
        const restoreAt = this.ctx.currentTime;
        this.bgmDuckGain.gain.cancelScheduledValues(restoreAt);
        this.bgmDuckGain.gain.setTargetAtTime(this.bgmBaseVolume, restoreAt, 0.4);
      }
    }, durationMs);
  }
}

export const soundEngine = new SoundEngine();
