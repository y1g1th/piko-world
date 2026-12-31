// Procedural cheerful Web Audio synthesizer — zero external audio dependencies!
class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getOrCreateContext(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    return this.ctx;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.getOrCreateContext();
    if (ctx) {
      const st = ctx.state as string;
      if (st === 'suspended' || st === 'interrupted') {
        ctx.resume().catch(() => {});
      }
    }
    return ctx;
  }

  public unlock(): void {
    const ctx = this.getOrCreateContext();
    if (!ctx) return;
    const st = ctx.state as string;
    if (st === 'suspended' || st === 'interrupted') {
      try {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.onended = () => {
          try {
            src.disconnect();
          } catch {
            // Ignore already-disconnected node
          }
        };
        src.start(0);
      } catch {
        // Ignore silent buffer unlock failures
      }
      ctx.resume().catch(() => {});
    }
  }

  public suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  public resume(): void {
    if (!this.muted && this.ctx) {
      const st = this.ctx.state as string;
      if (st === 'suspended' || st === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }
    }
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
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };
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

  click() {
    this.playTone(760, 0.05, 'triangle', 0.11, 520);
  }

  private chordIdx = 0;
  guitarChord() {
    const chords = [
      [261.63, 329.63, 392.0, 523.25], // C
      [196.0, 246.94, 293.66, 392.0],  // G
      [220.0, 261.63, 329.63, 440.0],  // Am
      [174.61, 220.0, 261.63, 349.23]  // F
    ];
    const notes = chords[this.chordIdx++ % chords.length];
    notes.forEach((freq, i) => {
      this.playTone(freq, 0.42, 'triangle', 0.11, freq * 0.995, i * 0.045);
    });
  }

  whistle() {
    this.playTone(2300, 0.11, 'sine', 0.1, 2750, 0);
    this.playTone(2650, 0.12, 'sine', 0.1, 2350, 0.1);
    this.playTone(2450, 0.18, 'sine', 0.11, 2850, 0.2);
  }

  siren() {
    this.playTone(620, 0.35, 'sawtooth', 0.07, 940, 0);
    this.playTone(940, 0.35, 'sawtooth', 0.07, 620, 0.35);
    this.playTone(620, 0.35, 'sawtooth', 0.07, 940, 0.7);
  }

  bellDing() {
    this.playTone(1318.5, 0.35, 'sine', 0.15);
    this.playTone(2637.0, 0.22, 'sine', 0.07);
  }

  ovenSizzle() {
    this.playTone(420, 0.16, 'triangle', 0.12, 680, 0);
    this.playTone(680, 0.22, 'sine', 0.14, 960, 0.16);
  }

  xrayScan() {
    this.playTone(260, 0.25, 'sine', 0.1, 680, 0);
    this.playTone(680, 0.25, 'sine', 0.1, 260, 0.26);
    this.playTone(180, 0.09, 'triangle', 0.14, 140, 0.55);
    this.playTone(180, 0.09, 'triangle', 0.14, 140, 0.72);
  }

  cameraShutter() {
    this.playTone(1200, 0.05, 'square', 0.09, 320, 0);
    this.playTone(880, 0.08, 'triangle', 0.1, 1320, 0.08);
  }

  jailClang() {
    this.playTone(190, 0.22, 'square', 0.09, 120, 0);
    this.playTone(510, 0.14, 'triangle', 0.08, 320, 0.02);
  }

  healChime() {
    this.playTone(523.25, 0.15, 'sine', 0.13, undefined, 0);
    this.playTone(659.25, 0.15, 'sine', 0.13, undefined, 0.08);
    this.playTone(1046.5, 0.28, 'sine', 0.14, undefined, 0.16);
  }

  munch() {
    this.playTone(280, 0.08, 'triangle', 0.13, 180, 0);
    this.playTone(340, 0.09, 'triangle', 0.13, 220, 0.11);
  }

  pianoMelody() {
    const notes = [523.25, 659.25, 783.99, 659.25, 880.0, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.28, 'sine', 0.13, undefined, i * 0.11);
    });
  }

  secretReveal() {
    const notes = [293.66, 369.99, 440.0, 587.33, 880.0];
    notes.forEach((n, i) => {
      this.playTone(n, 0.34, 'triangle', 0.15, undefined, i * 0.09);
    });
  }

  slideWhoosh() {
    this.playTone(880, 0.65, 'sine', 0.13, 240, 0);
    this.playTone(620, 0.55, 'triangle', 0.09, 180, 0.08);
  }

  waterSplash() {
    this.playTone(360, 0.18, 'sawtooth', 0.08, 120, 0);
    this.playTone(540, 0.24, 'sine', 0.11, 220, 0.06);
    this.playTone(720, 0.16, 'triangle', 0.09, 340, 0.12);
  }

  ufoHover() {
    this.playTone(520, 0.25, 'sine', 0.1, 780, 0);
    this.playTone(780, 0.25, 'sine', 0.1, 460, 0.22);
    this.playTone(460, 0.28, 'sine', 0.1, 860, 0.44);
  }

  arcadeWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1318.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.14, 'square', 0.07, undefined, i * 0.075);
    });
  }

  doorSwing() {
    this.playTone(310, 0.12, 'sine', 0.08, 420, 0);
  }

  doorbell() {
    this.playTone(659.25, 0.28, 'sine', 0.16);
    this.playTone(523.25, 0.42, 'sine', 0.15, undefined, 0.22);
  }

  lockToggle(locked: boolean) {
    this.playTone(locked ? 420 : 580, 0.08, 'square', 0.09, locked ? 240 : 760);
  }

  thunder() {
    this.playTone(92, 0.48, 'sawtooth', 0.11, 44, 0);
    this.playTone(68, 0.55, 'triangle', 0.12, 34, 0.14);
  }

  schoolBell() {
    for (let i = 0; i < 6; i++) {
      this.playTone(1180 + (i % 2) * 140, 0.09, 'square', 0.07, undefined, i * 0.085);
    }
  }

  cashRegister() {
    this.playTone(880, 0.08, 'square', 0.08, 1320, 0);
    this.playTone(1760, 0.28, 'sine', 0.13, undefined, 0.09);
  }

  magicSparkle() {
    const notes = [659.25, 880, 1174.66, 1567.98, 2093];
    notes.forEach((n, i) => {
      this.playTone(n, 0.18, 'sine', 0.11, n * 1.06, i * 0.055);
    });
  }

  turboBoost() {
    this.playTone(180, 0.36, 'sawtooth', 0.09, 640, 0);
    this.playTone(260, 0.32, 'triangle', 0.11, 880, 0.05);
    this.playTone(1046.5, 0.18, 'sine', 0.1, 1318.5, 0.14);
  }
}

export const sound = new SoundEngine();
