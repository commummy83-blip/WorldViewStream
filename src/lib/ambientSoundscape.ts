export type SoundscapeId = 'off' | 'forest' | 'urban' | 'space';

export interface SoundscapePreset {
  id: SoundscapeId;
  label: string;
  shortLabel: string;
  description: string;
}

export const SOUNDSCAPE_PRESETS: SoundscapePreset[] = [
  {
    id: 'off',
    label: 'Soundscape Off',
    shortLabel: 'Off',
    description: 'Silence ambient background soundtrack',
  },
  {
    id: 'forest',
    label: 'Forest Canopy',
    shortLabel: 'Forest',
    description: 'Gentle pine wind and airy woodland harmonics',
  },
  {
    id: 'urban',
    label: 'Urban Rain',
    shortLabel: 'Urban',
    description: 'Soft city rainfall and warm distant nocturnal hum',
  },
  {
    id: 'space',
    label: 'Deep Space',
    shortLabel: 'Deep Space',
    description: 'Slow resonant cosmic drift and harmonic shimmer',
  },
];

export function resolveSoundscapeForPrompt(prompt: string): SoundscapeId {
  const lower = prompt.toLowerCase();
  if (/\b(space|orbit|nebula|cosmos|cosmic|starfield|galaxy|station|lunar|mars)\b/.test(lower)) {
    return 'space';
  }
  if (/\b(city|urban|street|neon|alley|subway|downtown|cafe|rainy|traffic|skyscraper)\b/.test(lower)) {
    return 'urban';
  }
  if (/\b(forest|pine|ridge|garden|moss|courtyard|wood|cedar|jungle|grove|trail)\b/.test(lower)) {
    return 'forest';
  }
  return 'forest';
}

export class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeTrackNodes: Array<{ stop?: () => void; disconnect: () => void }> = [];
  private chimeTimer: number | null = null;
  private currentId: SoundscapeId = 'off';
  private muted = false;
  private volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createPinkNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private teardownActiveTrack() {
    if (this.chimeTimer !== null) {
      window.clearInterval(this.chimeTimer);
      this.chimeTimer = null;
    }
    for (const node of this.activeTrackNodes) {
      try {
        node.stop?.();
      } catch {
        // Ignore already-stopped oscillator/buffer nodes
      }
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    }
    this.activeTrackNodes = [];
  }

  private updateMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted || this.currentId === 'off' ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.18);
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    this.updateMasterGain();
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    this.updateMasterGain();
  }

  public getSoundscape(): SoundscapeId {
    return this.currentId;
  }

  public setSoundscape(id: SoundscapeId) {
    if (id === this.currentId && (id === 'off' || this.activeTrackNodes.length > 0)) {
      return;
    }
    this.currentId = id;
    this.teardownActiveTrack();

    if (id === 'off') {
      this.updateMasterGain();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    if (id === 'forest') {
      this.startForestTrack(ctx, this.masterGain, this.noiseBuffer);
    } else if (id === 'urban') {
      this.startUrbanTrack(ctx, this.masterGain, this.noiseBuffer);
    } else if (id === 'space') {
      this.startSpaceTrack(ctx, this.masterGain, this.noiseBuffer);
    }

    this.updateMasterGain();
  }

  private startForestTrack(ctx: AudioContext, dest: GainNode, noiseBuf: AudioBuffer) {
    // Wind through pines: softly LFO-swept bandpass pink noise
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 540;
    filter.Q.value = 1.4;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 210;
    lfo.connect(lfoGain).connect(filter.frequency);

    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.42;

    noise.connect(filter).connect(bedGain).connect(dest);
    noise.start();
    lfo.start();
    this.activeTrackNodes.push(noise, filter, lfo, lfoGain, bedGain);

    // Occasional soft woodland pentatonic harmonic droplets
    const notes = [523.25, 587.33, 659.25, 783.99, 880.0];
    this.chimeTimer = window.setInterval(() => {
      if (this.muted || this.currentId !== 'forest' || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = notes[Math.floor(Math.random() * notes.length)];
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(0.055, now + 0.08);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
      osc.connect(env).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.45);
    }, 2900);
  }

  private startUrbanTrack(ctx: AudioContext, dest: GainNode, noiseBuf: AudioBuffer) {
    // Steady street rain hiss + distant low boulevard hum
    const rain = ctx.createBufferSource();
    rain.buffer = noiseBuf;
    rain.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1100;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.22;
    rain.connect(rainFilter).connect(rainGain).connect(dest);

    const humOsc = ctx.createOscillator();
    humOsc.type = 'triangle';
    humOsc.frequency.value = 73.42; // D2 warm traffic/building hum
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 170;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.28;
    humOsc.connect(humFilter).connect(humGain).connect(dest);

    rain.start();
    humOsc.start();
    this.activeTrackNodes.push(rain, rainFilter, rainGain, humOsc, humFilter, humGain);
  }

  private startSpaceTrack(ctx: AudioContext, dest: GainNode, noiseBuf: AudioBuffer) {
    // Cosmic fifths drone + slow drifting filter shimmer
    const droneA = ctx.createOscillator();
    droneA.type = 'sine';
    droneA.frequency.value = 55; // A1

    const droneB = ctx.createOscillator();
    droneB.type = 'sine';
    droneB.frequency.value = 82.41; // E2

    const shimmer = ctx.createOscillator();
    shimmer.type = 'triangle';
    shimmer.frequency.value = 220; // A3
    const shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'lowpass';
    shimmerFilter.frequency.value = 340;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(shimmerFilter.frequency);

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.28;
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.075;

    const air = ctx.createBufferSource();
    air.buffer = noiseBuf;
    air.loop = true;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 260;
    airFilter.Q.value = 2.8;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.14;

    droneA.connect(droneGain).connect(dest);
    droneB.connect(droneGain);
    shimmer.connect(shimmerFilter).connect(shimmerGain).connect(dest);
    air.connect(airFilter).connect(airGain).connect(dest);

    droneA.start();
    droneB.start();
    shimmer.start();
    lfo.start();
    air.start();
    this.activeTrackNodes.push(
      droneA,
      droneB,
      shimmer,
      shimmerFilter,
      lfo,
      lfoGain,
      droneGain,
      shimmerGain,
      air,
      airFilter,
      airGain,
    );
  }

  public dispose() {
    this.teardownActiveTrack();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
    this.currentId = 'off';
  }
}
