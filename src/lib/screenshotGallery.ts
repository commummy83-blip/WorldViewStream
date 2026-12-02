import type { BiomeId } from '../game/worldPalette';
import type { StorageLike } from './recentWorlds';

export interface GalleryScreenshot {
  id: string;
  title: string;
  prompt: string;
  biome: BiomeId;
  dataUrl: string;
  capturedAt: number;
}

export const GALLERY_STORAGE_KEY = 'wayfinder.gallery.v1';
export const MAX_GALLERY_ITEMS = 8;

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

export function pushGalleryScreenshot(
  existing: GalleryScreenshot[],
  candidate: Omit<GalleryScreenshot, 'id' | 'capturedAt'> & {
    id?: string;
    capturedAt?: number;
  },
  maxItems = MAX_GALLERY_ITEMS,
): GalleryScreenshot[] {
  if (!candidate.dataUrl || !candidate.dataUrl.startsWith('data:image/')) {
    return existing.slice(0, maxItems);
  }
  const now = candidate.capturedAt ?? Date.now();
  const next: GalleryScreenshot = {
    id: candidate.id || `shot-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: candidate.title.trim() || 'Captured World',
    prompt: candidate.prompt.trim(),
    biome: candidate.biome,
    dataUrl: candidate.dataUrl,
    capturedAt: now,
  };
  return [next, ...existing].slice(0, Math.max(1, maxItems));
}

export function removeGalleryScreenshot(
  existing: GalleryScreenshot[],
  id: string,
): GalleryScreenshot[] {
  return existing.filter((item) => item.id !== id);
}

export function loadGalleryScreenshots(
  storage: StorageLike | null = getDefaultStorage(),
): GalleryScreenshot[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(GALLERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is GalleryScreenshot => {
        if (!item || typeof item !== 'object') return false;
        const rec = item as Record<string, unknown>;
        return (
          typeof rec.id === 'string' &&
          typeof rec.title === 'string' &&
          typeof rec.dataUrl === 'string' &&
          rec.dataUrl.startsWith('data:image/') &&
          typeof rec.capturedAt === 'number'
        );
      })
      .slice(0, MAX_GALLERY_ITEMS);
  } catch {
    return [];
  }
}

export function saveGalleryScreenshots(
  entries: GalleryScreenshot[],
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      GALLERY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_GALLERY_ITEMS)),
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function downscaleCanvasToJpeg(
  source: HTMLCanvasElement | HTMLVideoElement,
  targetWidth = 640,
  targetHeight = 360,
): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return null;
  }
}
