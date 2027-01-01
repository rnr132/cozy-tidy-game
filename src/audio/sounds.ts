import type { Cue } from '../view/director';

interface Note {
  /** Start, seconds from now. */
  at: number;
  /** Pitch in hertz, and the pitch it slides to. */
  from: number;
  to?: number;
  length: number;
  gain: number;
  wave?: OscillatorType;
}

const SCORES: Record<Cue, Note[]> = {
  tap: [{ at: 0, from: 520, to: 760, length: 0.07, gain: 0.12 }],
  blocked: [
    { at: 0, from: 190, to: 160, length: 0.06, gain: 0.2 },
    { at: 0.08, from: 170, to: 140, length: 0.07, gain: 0.18 },
  ],
  // A wooden knock: a short low thud with a brighter click on top.
  binLand: [
    { at: 0, from: 240, to: 150, length: 0.1, gain: 0.3 },
    { at: 0, from: 900, to: 620, length: 0.035, gain: 0.08, wave: 'triangle' },
  ],
  trayLand: [{ at: 0, from: 330, to: 250, length: 0.09, gain: 0.2 }],
  binComplete: [
    { at: 0.05, from: 523, length: 0.22, gain: 0.15, wave: 'triangle' },
    { at: 0.14, from: 659, length: 0.22, gain: 0.15, wave: 'triangle' },
    { at: 0.23, from: 784, length: 0.38, gain: 0.17, wave: 'triangle' },
  ],
  undo: [{ at: 0, from: 620, to: 380, length: 0.14, gain: 0.13 }],
  won: [
    { at: 0, from: 392, length: 0.5, gain: 0.13, wave: 'triangle' },
    { at: 0.15, from: 523, length: 0.5, gain: 0.13, wave: 'triangle' },
    { at: 0.3, from: 659, length: 0.5, gain: 0.13, wave: 'triangle' },
    { at: 0.5, from: 784, length: 1.1, gain: 0.15, wave: 'triangle' },
    { at: 0.5, from: 523, length: 1.1, gain: 0.1 },
  ],
  lost: [
    { at: 0.05, from: 392, length: 0.3, gain: 0.14, wave: 'triangle' },
    { at: 0.3, from: 311, length: 0.6, gain: 0.14, wave: 'triangle' },
  ],
};

/** All sounds are made here from simple tones. Trouble with audio never reaches the game. */
export class Sounds {
  private context: AudioContext | null = null;
  private on = true;

  setOn(on: boolean): void {
    this.on = on;
  }

  /** Phones only allow sound after a touch, and may take it away again, such as during a call. */
  unlock(): void {
    try {
      this.context ??= new AudioContext();
      if (this.context.state !== 'running') this.context.resume().catch(() => {});
    } catch {
      this.context = null;
    }
  }

  play(cue: Cue): void {
    const c = this.context;
    if (!this.on || !c || c.state !== 'running') return;
    try {
      // Repeated landings vary a little, so a quick run does not sound mechanical.
      const bend = cue === 'binLand' || cue === 'trayLand' || cue === 'tap' ? 0.94 + Math.random() * 0.14 : 1;
      for (const note of SCORES[cue]) {
        const start = c.currentTime + note.at;
        const tone = c.createOscillator();
        const level = c.createGain();
        tone.type = note.wave ?? 'sine';
        tone.frequency.setValueAtTime(note.from * bend, start);
        if (note.to) tone.frequency.exponentialRampToValueAtTime(note.to * bend, start + note.length);
        level.gain.setValueAtTime(0, start);
        level.gain.linearRampToValueAtTime(note.gain, start + 0.008);
        level.gain.exponentialRampToValueAtTime(0.0001, start + note.length);
        tone.connect(level).connect(c.destination);
        tone.start(start);
        tone.stop(start + note.length + 0.02);
      }
    } catch {
      // Silence is fine.
    }
  }
}
