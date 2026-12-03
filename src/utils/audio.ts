/**
 * Zero-asset Web Audio API synthesizer for instant fighting-game audio feedback.
 * Lets players hear Perfect / Success / Shortcut / Fail / Charge Ready / Cancel Window
 * without taking their eyes off the screen or input history.
 */
class TrainerAudioEngine {
  private ctx: AudioContext | null = null;
  private unlocked = false;

  /**
   * Synchronously unlocks Web Audio inside a user touch/click/key gesture.
   * Required on iOS Safari so tones played from requestAnimationFrame are audible.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (!this.unlocked) {
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch {
        // Ignore if browser blocks silent unlock buffer
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
    }

    const peak = Math.max(0.001, Math.min(0.4, volume * 0.25));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public playPerfect(enabled: boolean, volume: number): void {
    if (!enabled) return;
    this.tone(880, 0.09, 'triangle', volume, 0);
    this.tone(1318.5, 0.16, 'sine', volume, 0.055);
  }

  public playSuccess(enabled: boolean, volume: number): void {
    if (!enabled) return;
    this.tone(659.25, 0.08, 'triangle', volume, 0);
    this.tone(987.77, 0.12, 'triangle', volume, 0.05);
  }

  public playShortcut(enabled: boolean, volume: number): void {
    if (!enabled) return;
    this.tone(587.33, 0.08, 'sine', volume * 0.85, 0);
    this.tone(739.99, 0.12, 'sine', volume * 0.85, 0.055);
  }

  public playFail(enabled: boolean, volume: number): void {
    if (!enabled) return;
    this.tone(196, 0.11, 'sawtooth', volume * 0.55, 0, 140);
    this.tone(146.8, 0.14, 'sawtooth', volume * 0.45, 0.06, 110);
  }

  public playChargeReady(enabled: boolean, volume: number): void {
    if (!enabled) return;
    this.tone(1046.5, 0.07, 'sine', volume * 0.65, 0);
  }

  public playCancelOpen(enabled: boolean, volume: number): void {
    if (!enabled) return;
    this.tone(520, 0.04, 'square', volume * 0.35, 0, 620);
  }

  public playChallengeComplete(enabled: boolean, volume: number): void {
    if (!enabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, idx === notes.length - 1 ? 0.28 : 0.1, 'triangle', volume, idx * 0.075);
    });
  }
}

export const audioEngine = new TrainerAudioEngine();
