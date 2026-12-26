import type { ShotEvent } from '../physics/simulation';

type Effect = 'cue' | ShotEvent['kind'];

// Duration, transient noise, and damped resonances (Hz, weight, decay in seconds).
const impacts = {
  cue: { duration: .042, noise: .23, modes: [[510, .62, .006], [1130, .25, .003]] },
  ball: { duration: .028, noise: .38, modes: [[1740, .58, .0035], [3240, .28, .002]] },
  rail: { duration: .050, noise: .15, modes: [[230, .65, .008], [640, .22, .004]] },
  pocket: { duration: .098, noise: .24, modes: [[270, .58, .012], [930, .28, .005]] },
};

function makeImpact(context: AudioContext, effect: Effect) {
  const { duration, noise, modes } = impacts[effect];
  const buffer = context.createBuffer(1, Math.ceil(duration * context.sampleRate), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / context.sampleRate;
    let signal = (Math.random() * 2 - 1) * noise * Math.exp(-t / .0008);
    for (const [hz, weight, decay] of modes) signal += weight * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / decay);
    // A second, lower tap represents the ball landing inside the pocket.
    const drop = t - .024;
    if (effect === 'pocket' && drop > 0) signal += .39 * Math.sin(2 * Math.PI * 160 * drop) * Math.exp(-drop / .013);
    samples[i] = Math.min(1, t / .00018, (duration - t) / .003) * signal;
  }
  return buffer;
}

export class ShotSounds {
  private context?: AudioContext;
  private limiter?: DynamicsCompressorNode;
  private buffers: Partial<Record<Effect, AudioBuffer>> = {};
  private voices = 0;
  enabled = true;

  // Called from a button gesture so browser autoplay rules don't block the shot.
  unlock() {
    if (!this.enabled || typeof AudioContext === 'undefined') return;
    try {
      const context = this.context ??= new AudioContext();
      if (context.state !== 'running') void context.resume().catch(() => {});
    } catch { /* Audio is optional; the table still plays silently. */ }
  }

  cue(power: number) {
    if (power > 0) this.play('cue', power);
  }

  contact({ kind, speed }: ShotEvent) {
    if (speed === undefined) return;
    // Even a slow ball gathers speed as it drops into the pocket.
    const strength = kind === 'pocket' ? .16 + speed / 5 : speed / 4;
    this.play(kind, strength);
  }

  private play(effect: Effect, strength: number) {
    const context = this.context;
    // Bound overlapping clicks on a full-power break and leave headroom in the mix.
    if (!this.enabled || context?.state !== 'running' || this.voices >= 24) return;
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = this.buffers[effect] ??= makeImpact(context, effect);
    source.playbackRate.value = .94 + Math.random() * .12;
    gain.gain.value = .12 * Math.min(1, strength) ** .65;
    if (!this.limiter) {
      this.limiter = context.createDynamicsCompressor();
      this.limiter.threshold.value = -15;
      this.limiter.attack.value = .001;
      this.limiter.connect(context.destination);
    }
    source.connect(gain).connect(this.limiter);
    source.onended = () => { this.voices--; source.disconnect(); gain.disconnect(); };
    source.start();
    this.voices++;
  }
}
