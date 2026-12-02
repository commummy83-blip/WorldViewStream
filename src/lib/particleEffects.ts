export type ParticleEffectId = 'off' | 'snow' | 'rain' | 'embers';

export interface ParticleEffectPreset {
  id: ParticleEffectId;
  label: string;
  shortLabel: string;
  description: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

export const PARTICLE_EFFECT_PRESETS: ParticleEffectPreset[] = [
  {
    id: 'off',
    label: 'Particles Off',
    shortLabel: 'Off',
    description: 'Clear atmosphere with no overlay particles',
  },
  {
    id: 'snow',
    label: 'Falling Snow',
    shortLabel: 'Snow',
    description: 'Drifting alpine snowflakes across the viewport',
  },
  {
    id: 'rain',
    label: 'Rainfall',
    shortLabel: 'Rain',
    description: 'Slanted rainfall streaks across the scene',
  },
  {
    id: 'embers',
    label: 'Floating Embers',
    shortLabel: 'Embers',
    description: 'Warm glowing embers rising through the air',
  },
];

export function isValidParticleEffectId(value: unknown): value is ParticleEffectId {
  return value === 'off' || value === 'snow' || value === 'rain' || value === 'embers';
}

export function getDefaultParticleCount(effect: ParticleEffectId): number {
  switch (effect) {
    case 'snow':
      return 90;
    case 'rain':
      return 130;
    case 'embers':
      return 65;
    case 'off':
    default:
      return 0;
  }
}

export function createParticles(
  effect: ParticleEffectId,
  width: number,
  height: number,
  count = getDefaultParticleCount(effect),
  rng: () => number = Math.random,
): Particle[] {
  if (effect === 'off' || count <= 0 || width <= 0 || height <= 0) {
    return [];
  }

  const particles: Particle[] = [];
  for (let i = 0; i < count; i += 1) {
    const r1 = rng();
    const r2 = rng();
    const r3 = rng();
    const r4 = rng();
    const r5 = rng();

    if (effect === 'snow') {
      particles.push({
        x: r1 * width,
        y: r2 * height,
        vx: (r3 - 0.5) * 24,
        vy: 38 + r4 * 52,
        size: 1.8 + r5 * 2.8,
        alpha: 0.45 + r3 * 0.45,
        phase: r4 * Math.PI * 2,
      });
    } else if (effect === 'rain') {
      particles.push({
        x: r1 * width,
        y: r2 * height,
        vx: -85 - r3 * 35,
        vy: 540 + r4 * 260,
        size: 10 + r5 * 12,
        alpha: 0.25 + r3 * 0.35,
        phase: 0,
      });
    } else {
      // embers
      particles.push({
        x: r1 * width,
        y: r2 * height,
        vx: (r3 - 0.5) * 28,
        vy: -(32 + r4 * 48),
        size: 1.6 + r5 * 2.4,
        alpha: 0.45 + r3 * 0.5,
        phase: r4 * Math.PI * 2,
      });
    }
  }
  return particles;
}

export function stepParticles(
  particles: Particle[],
  effect: ParticleEffectId,
  width: number,
  height: number,
  dtSeconds: number,
  elapsedSeconds = 0,
): void {
  if (effect === 'off' || width <= 0 || height <= 0) return;
  const dt = Number.isFinite(dtSeconds) ? Math.min(0.05, Math.max(0, dtSeconds)) : 0;
  if (dt === 0) return;

  for (let i = 0; i < particles.length; i += 1) {
    const p = particles[i];
    if (effect === 'snow') {
      const sway = Math.sin(elapsedSeconds * 1.4 + p.phase) * 18;
      p.x += (p.vx + sway) * dt;
      p.y += p.vy * dt;
    } else if (effect === 'embers') {
      const drift = Math.sin(elapsedSeconds * 2.1 + p.phase) * 22;
      p.x += (p.vx + drift) * dt;
      p.y += p.vy * dt;
    } else {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    if (p.x < -20) p.x += width + 40;
    if (p.x > width + 20) p.x -= width + 40;

    if (effect === 'embers') {
      if (p.y < -20) {
        p.y = height + 10;
      } else if (p.y > height + 20) {
        p.y = -10;
      }
    } else {
      if (p.y > height + 20) {
        p.y = -15;
      } else if (p.y < -20) {
        p.y = height + 10;
      }
    }
  }
}
