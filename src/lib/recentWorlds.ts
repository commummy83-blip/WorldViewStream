import { inferBiomeFromPrompt, type BiomeId } from '../game/worldPalette';

export interface RecentWorldEntry {
  id: string;
  title: string;
  prompt: string;
  presetId?: string;
  backdropUrl?: string;
  kind?: 'explorer' | 'game';
  exploredAt: number;
}

export interface BiomeBadgeMeta {
  biome: BiomeId;
  label: string;
  badgeClass: string;
}

const BIOME_BADGE_MAP: Record<BiomeId, { label: string; badgeClass: string }> = {
  alpine: {
    label: 'Alpine',
    badgeClass: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300',
  },
  courtyard: {
    label: 'Courtyard',
    badgeClass: 'border-amber-400/35 bg-amber-500/12 text-amber-300',
  },
  coastal: {
    label: 'Coastal',
    badgeClass: 'border-sky-400/35 bg-sky-500/12 text-sky-300',
  },
  cavern: {
    label: 'Cavern',
    badgeClass: 'border-teal-400/35 bg-teal-500/12 text-teal-300',
  },
};

export function inferRecentWorldBiome(prompt: string, presetId?: string): BiomeBadgeMeta {
  const biome = inferBiomeFromPrompt(prompt, presetId);
  const meta = BIOME_BADGE_MAP[biome];
  return {
    biome,
    label: meta.label,
    badgeClass: meta.badgeClass,
  };
}

export const RECENT_WORLDS_STORAGE_KEY = 'wayfinder.recentWorlds.v1';
export const MAX_RECENT_WORLDS = 5;

export function normalizePromptKey(prompt: string): string {
  return prompt.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function deriveRecentTitle(prompt: string, explicitTitle?: string): string {
  const cleanedExplicit = explicitTitle?.trim();
  if (cleanedExplicit && cleanedExplicit !== 'Custom Scene') {
    return cleanedExplicit;
  }
  const cleanPrompt = prompt.trim().replace(/\s+/g, ' ');
  if (!cleanPrompt) return 'Untitled Scene';
  const words = cleanPrompt.split(' ').slice(0, 5).join(' ');
  return words.length < cleanPrompt.length ? `${words}…` : words;
}

export function pushRecentWorld(
  existing: RecentWorldEntry[],
  candidate: Omit<RecentWorldEntry, 'id' | 'exploredAt'> & {
    id?: string;
    exploredAt?: number;
  },
  maxItems = MAX_RECENT_WORLDS,
): RecentWorldEntry[] {
  const cleanPrompt = candidate.prompt.trim();
  if (!cleanPrompt) return existing.slice(0, maxItems);

  const key = normalizePromptKey(cleanPrompt);
  const now = candidate.exploredAt ?? Date.now();
  const nextEntry: RecentWorldEntry = {
    id: candidate.id || `rw-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: deriveRecentTitle(cleanPrompt, candidate.title),
    prompt: cleanPrompt,
    presetId: candidate.presetId,
    backdropUrl: candidate.backdropUrl,
    kind: candidate.kind,
    exploredAt: now,
  };

  const filtered = existing.filter((item) => normalizePromptKey(item.prompt) !== key);
  return [nextEntry, ...filtered].slice(0, Math.max(1, maxItems));
}

export function removeRecentWorld(
  existing: RecentWorldEntry[],
  id: string,
): RecentWorldEntry[] {
  return existing.filter((item) => item.id !== id);
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadRecentWorlds(storage: StorageLike | null = getDefaultStorage()): RecentWorldEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_WORLDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is RecentWorldEntry => {
        if (!item || typeof item !== 'object') return false;
        const rec = item as Record<string, unknown>;
        return (
          typeof rec.id === 'string' &&
          typeof rec.prompt === 'string' &&
          rec.prompt.trim().length > 0 &&
          typeof rec.title === 'string' &&
          typeof rec.exploredAt === 'number'
        );
      })
      .slice(0, MAX_RECENT_WORLDS);
  } catch {
    return [];
  }
}

export function saveRecentWorlds(
  entries: RecentWorldEntry[],
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      RECENT_WORLDS_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENT_WORLDS)),
    );
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}
