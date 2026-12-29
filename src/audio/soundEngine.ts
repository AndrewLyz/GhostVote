/**
 * Singleton Web Audio API engine with:
 * - DynamicsCompressorNode on master output (prevents clipping/distortion)
 * - Autoplay policy unlock on first user gesture
 * - Smooth BGM ducking during high-impact SFX (countdown / drumroll / fanfare)
 * - Cached white-noise AudioBuffer for percussive drums & confetti pops
 * - Page visibilitychange pause/resume so audio never leaks in background tabs
 */

type UnlockListener = (unlocked: boolean) => void;
type VisibilityListener = (visible: boolean) => void;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private unlocked = false;
  private unlockListeners = new Set<UnlockListener>();
  private visibilityListeners = new Set<VisibilityListener>();
  private gestureBound = false;
  private visibilityBound = false;
  private duckResetTimer: number | null = null;
  private bgmBaseVolume = 0.24;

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

  public getSfxOutput(): GainNode | null {
    return this.sfxGain;
  }

  public getBgmOutput(): GainNode | null {
    return this.bgmGain;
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

  private ensureGraph(): AudioContext | null {
    if (!this.isSupported()) return null;
    if (this.ctx) return this.ctx;

    const w = window as Window & { webkitAudioContext?: typeof AudioContext };
    const AudioCtx = window.AudioContext || w.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.005, ctx.currentTime);
    compressor.release.setValueAtTime(0.14, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.9, ctx.currentTime);

    const sfxGain = ctx.createGain();
    sfxGain.gain.setValueAtTime(0.82, ctx.currentTime);

    const bgmGain = ctx.createGain();
    bgmGain.gain.setValueAtTime(this.bgmBaseVolume, ctx.currentTime);

    sfxGain.connect(masterGain);
    bgmGain.connect(masterGain);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    this.ctx = ctx;
    this.sfxGain = sfxGain;
    this.bgmGain = bgmGain;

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
    this.bgmBaseVolume = Math.max(0.02, Math.min(0.6, volume));
    if (this.ctx && this.bgmGain && this.duckResetTimer === null) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(this.bgmBaseVolume, now, 0.25);
    }
  }

  /**
   * Temporarily lowers BGM gain so important SFX (countdown / drumroll / fanfare)
   * cut through cleanly without muddiness.
   */
  public duckBgm(durationMs = 1400, ratio = 0.22): void {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const ducked = Math.max(0.015, this.bgmBaseVolume * ratio);

    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setTargetAtTime(ducked, now, 0.04);

    if (this.duckResetTimer !== null) {
      window.clearTimeout(this.duckResetTimer);
    }
    this.duckResetTimer = window.setTimeout(() => {
      this.duckResetTimer = null;
      if (this.ctx && this.bgmGain) {
        const restoreAt = this.ctx.currentTime;
        this.bgmGain.gain.cancelScheduledValues(restoreAt);
        this.bgmGain.gain.setTargetAtTime(this.bgmBaseVolume, restoreAt, 0.35);
      }
    }, durationMs);
  }
}

export const soundEngine = new SoundEngine();
