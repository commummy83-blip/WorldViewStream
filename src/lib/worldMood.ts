export type WorldMoodId = 'natural' | 'noir' | 'sepia' | 'cyberpunk' | 'golden';

export interface WorldMoodPreset {
  id: WorldMoodId;
  label: string;
  description: string;
  cssFilter: string;
  overlayGradient?: string;
}

export const WORLD_MOOD_PRESETS: WorldMoodPreset[] = [
  {
    id: 'natural',
    label: 'Natural',
    description: 'True-to-scene lighting and balanced color.',
    cssFilter: 'none',
  },
  {
    id: 'noir',
    label: 'Noir',
    description: 'High-contrast monochrome cinema.',
    cssFilter: 'grayscale(100%) contrast(1.28) brightness(0.92)',
    overlayGradient:
      'radial-gradient(circle at center, transparent 48%, rgba(5, 7, 10, 0.35) 100%)',
  },
  {
    id: 'sepia',
    label: 'Sepia',
    description: 'Warm archival amber tone.',
    cssFilter: 'sepia(82%) contrast(1.08) brightness(0.95) saturate(1.15)',
    overlayGradient:
      'linear-gradient(180deg, rgba(120, 74, 24, 0.1) 0%, rgba(46, 26, 10, 0.18) 100%)',
  },
  {
    id: 'cyberpunk',
    label: 'Cyberpunk',
    description: 'Neon magenta and electric cyan shift.',
    cssFilter: 'contrast(1.22) saturate(1.65) hue-rotate(-18deg) brightness(0.96)',
    overlayGradient:
      'linear-gradient(135deg, rgba(236, 72, 153, 0.16) 0%, rgba(34, 211, 238, 0.14) 100%)',
  },
  {
    id: 'golden',
    label: 'Golden Hour',
    description: 'Warm sunlit dusk atmosphere.',
    cssFilter: 'sepia(28%) saturate(1.38) contrast(1.06) brightness(1.02)',
    overlayGradient:
      'linear-gradient(180deg, rgba(245, 158, 11, 0.14) 0%, rgba(180, 83, 9, 0.08) 100%)',
  },
];

const WORLD_MOOD_STORAGE_KEY = 'wayfinder.worldMood.v1';

export function isValidWorldMoodId(value: unknown): value is WorldMoodId {
  return (
    value === 'natural' ||
    value === 'noir' ||
    value === 'sepia' ||
    value === 'cyberpunk' ||
    value === 'golden'
  );
}

export function getWorldMoodPreset(id: WorldMoodId): WorldMoodPreset {
  return WORLD_MOOD_PRESETS.find((preset) => preset.id === id) ?? WORLD_MOOD_PRESETS[0];
}

export function loadWorldMood(storage?: Pick<Storage, 'getItem'> | null): WorldMoodId {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return 'natural';
    const raw = store.getItem(WORLD_MOOD_STORAGE_KEY);
    return isValidWorldMoodId(raw) ? raw : 'natural';
  } catch {
    return 'natural';
  }
}

export function saveWorldMood(
  moodId: WorldMoodId,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return;
    store.setItem(WORLD_MOOD_STORAGE_KEY, moodId);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
