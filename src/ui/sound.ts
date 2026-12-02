/** Tiny synthesized cues. Muted by default; nothing is downloaded. */
export class Sound {
  private ctx: AudioContext | null = null;
  enabled = false;

  toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) this.blip('ok');
    return this.enabled;
  }

  blip(kind: 'tick' | 'ok' | 'warn' | 'refuse' | 'done'): void {
    if (!this.enabled) return;
    try {
      this.ctx ??= new AudioContext();
      const ctx = this.ctx;
      const notes: Record<typeof kind, [number, number, OscillatorType]> = {
        tick: [1320, 0.04, 'sine'],
        ok: [880, 0.09, 'sine'],
        warn: [392, 0.12, 'triangle'],
        refuse: [196, 0.18, 'triangle'],
        done: [1046.5, 0.22, 'sine'],
      };
      const [freq, dur, type] = notes[kind];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (kind === 'done') osc.frequency.exponentialRampToValueAtTime(freq * 1.5, ctx.currentTime + dur);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur + 0.02);
    } catch {
      this.enabled = false;
    }
  }
}
