import type { ShotEvent } from '../physics/simulation';

type Impact = 'cue' | ShotEvent['kind'];
type Effect = Impact | 'victory';

// Duration, transient noise, and damped resonances (Hz, weight, decay in seconds).
const impacts = {
  cue: { duration: .042, noise: .23, modes: [[510, .62, .006], [1130, .25, .003]] },
  ball: { duration: .028, noise: .38, modes: [[1740, .58, .0035], [3240, .28, .002]] },
  rail: { duration: .050, noise: .15, modes: [[230, .65, .008], [640, .22, .004]] },
  pocket: { duration: .098, noise: .24, modes: [[270, .58, .012], [930, .28, .005]] },
};

function makeImpact(context: AudioContext, effect: Impact) {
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

function makeCelebration(context: AudioContext) {
  const duration = .56;
  const buffer = context.createBuffer(1, Math.ceil(duration * context.sampleRate), context.sampleRate);
  const samples = buffer.getChannelData(0);
  // A confetti pop followed by a spray of increasingly soft crackles.
  for (let i = 0; i < samples.length; i++) {
    const t = i / context.sampleRate;
    const pop = .65 * Math.sin(2 * Math.PI * (165 * t + 2.8 * (1 - Math.exp(-t / .009)))) * Math.exp(-t / .022);
    const fizz = (2 * Math.random() - 1) * (.5 * Math.exp(-t / .024) + .09 * Math.exp(-t / .17));
    samples[i] = (pop + fizz) * Math.min(1, t / .001, (duration - t) / .035);
  }
  let t = .045;
  while (t < .46) {
    const start = Math.floor(t * context.sampleRate), weight = .32 * Math.exp(-t / .25);
    for (let i = 0; i < .016 * context.sampleRate; i++) {
      const age = i / context.sampleRate;
      samples[start + i] += (2 * Math.random() - 1) * weight * Math.exp(-age / .0028) * Math.min(1, age / .0007);
    }
    t += .012 + Math.random() * .029;
  }
  return buffer;
}

function makeSpinLoop(context: AudioContext) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(2.3 * rate), rate);
  const samples = buffer.getChannelData(0);
  // Dense, steady noise without discrete impacts or periodic modulation.
  const highPass = 1 - Math.exp(-2 * Math.PI * 650 / rate);
  const lowPass = 1 - Math.exp(-2 * Math.PI * 2800 / rate);
  for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  let rumble = 0, band = 0, hiss = 0;
  // Warm the filter with the end of the raw loop so it wraps without a click.
  for (let i = -Math.ceil(.04 * rate); i < samples.length; i++) {
    const noise = samples[i < 0 ? samples.length + i : i];
    rumble += highPass * (noise - rumble);
    band += lowPass * (noise - rumble - band);
    hiss += lowPass * (band - hiss);
    if (i >= 0) samples[i] = .9 * hiss;
  }
  return buffer;
}

export function spinMix(contactSpeed: number, travelSpeed: number) {
  // Faster slip brightens the friction noise without changing its pitch or looping rate.
  const strength = contactSpeed / (contactSpeed + .02);
  const audibility = Math.min(1, contactSpeed / .018);
  const presence = .42 + .58 / (1 + (travelSpeed / .16) ** 2);
  return { gain: .021 * strength * audibility * presence, cutoff: 900 + 1200 * strength };
}

export class ShotSounds {
  private context?: AudioContext;
  private limiter?: DynamicsCompressorNode;
  private buffers: Partial<Record<Effect, AudioBuffer>> = {};
  private spinBuffer?: AudioBuffer;
  private spinVoice?: { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode };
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

  celebrate() {
    this.play('victory', 1);
  }

  updateSpin(contactSpeed: number, travelSpeed = 0) {
    const context = this.context;
    if (contactSpeed < .0008 || !this.enabled || context?.state !== 'running') {
      const voice = this.spinVoice;
      if (!voice) return;
      this.spinVoice = undefined;
      const now = voice.source.context.currentTime;
      voice.gain.gain.setTargetAtTime(0, now, .012);
      voice.source.stop(now + .06);
      return;
    }
    const { gain: volume, cutoff } = spinMix(contactSpeed, travelSpeed);
    if (!this.spinVoice) {
      const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
      source.buffer = this.spinBuffer ??= makeSpinLoop(context);
      source.loop = true;
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      filter.Q.value = -3;
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.output(context));
      source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
      source.start();
      this.spinVoice = { source, filter, gain };
    }
    this.spinVoice.gain.gain.setTargetAtTime(volume, context.currentTime, .12);
    this.spinVoice.filter.frequency.setTargetAtTime(cutoff, context.currentTime, .12);
  }

  private output(context: AudioContext) {
    if (!this.limiter) {
      this.limiter = context.createDynamicsCompressor();
      this.limiter.threshold.value = -15;
      this.limiter.attack.value = .001;
      this.limiter.connect(context.destination);
    }
    return this.limiter;
  }

  private play(effect: Effect, strength: number) {
    const context = this.context;
    // Bound overlapping clicks on a full-power break and leave headroom in the mix.
    if (!this.enabled || context?.state !== 'running' || this.voices >= 24) return;
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = this.buffers[effect] ??= effect === 'victory' ? makeCelebration(context) : makeImpact(context, effect);
    if (effect !== 'victory') source.playbackRate.value = .94 + Math.random() * .12;
    gain.gain.value = .12 * Math.min(1, strength) ** .65;
    source.connect(gain).connect(this.output(context));
    source.onended = () => { this.voices--; source.disconnect(); gain.disconnect(); };
    source.start();
    this.voices++;
  }
}
