// Procedural cheerful Web Audio synthesizer — zero external audio dependencies!
class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    slideTo?: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  jump() {
    this.playTone(300, 0.16, 'sine', 0.12, 540);
  }

  trampoline() {
    this.playTone(220, 0.28, 'triangle', 0.18, 780);
  }

  star() {
    this.playTone(784, 0.12, 'sine', 0.14);
    this.playTone(1046.5, 0.18, 'sine', 0.14, undefined, 0.07);
  }

  fountainNote(index: number) {
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const freq = pentatonic[index % pentatonic.length];
    this.playTone(freq, 0.3, 'triangle', 0.15);
  }

  placeBlock() {
    this.playTone(440, 0.09, 'triangle', 0.13, 560);
  }

  deleteBlock() {
    this.playTone(340, 0.1, 'sine', 0.11, 200);
  }

  petHappy() {
    this.playTone(620, 0.1, 'sine', 0.12, 840);
    this.playTone(840, 0.12, 'sine', 0.12, 1020, 0.09);
  }

  chatPop() {
    this.playTone(580, 0.08, 'sine', 0.1, 720);
  }

  checkpoint() {
    this.playTone(523.25, 0.12, 'triangle', 0.14);
    this.playTone(659.25, 0.12, 'triangle', 0.14, undefined, 0.08);
    this.playTone(783.99, 0.2, 'triangle', 0.15, undefined, 0.16);
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.24, 'triangle', 0.16, undefined, i * 0.085);
    });
  }

  horn() {
    this.playTone(392, 0.18, 'sawtooth', 0.08);
    this.playTone(493.88, 0.18, 'sawtooth', 0.07);
    this.playTone(392, 0.22, 'sawtooth', 0.08, undefined, 0.22);
    this.playTone(493.88, 0.22, 'sawtooth', 0.07, undefined, 0.22);
  }
}

export const sound = new SoundEngine();
