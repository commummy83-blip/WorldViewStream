import { Download, Images, Trash2, X } from 'lucide-react';
import {
  inferRecentWorldBiome,
} from '../lib/recentWorlds';
import {
  MAX_GALLERY_ITEMS,
  type GalleryScreenshot,
} from '../lib/screenshotGallery';

interface ScreenshotGalleryModalProps {
  screenshots: GalleryScreenshot[];
  onClose: () => void;
  onRemoveScreenshot: (id: string) => void;
  onClearAll: () => void;
}

function formatCapturedAt(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function ScreenshotGalleryModal({
  screenshots,
  onClose,
  onRemoveScreenshot,
  onClearAll,
}: ScreenshotGalleryModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090B0E]/88 p-4 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Screenshot Gallery"
        className="flex max-h-[86vh] w-full max-w-4xl flex-col rounded-xl border border-white/15 bg-[#11151B] text-[#F4F5F7]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <Images className="h-5 w-5 text-[#E59A38]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#F4F5F7]">
                Captured Gallery
              </h2>
              <p className="text-xs text-[#8F98A6]">
                Saved frames stored locally ({screenshots.length}/{MAX_GALLERY_ITEMS})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {screenshots.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#D5DCE6] transition-colors hover:border-red-400/50 hover:text-red-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear All</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Close gallery"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-[#C6CDD8] transition-colors hover:border-white/35 hover:text-[#F4F5F7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Gallery Grid / Empty State */}
        <div className="flex-1 overflow-y-auto p-6">
          {screenshots.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-white/15 py-16 text-center">
              <Images className="h-8 w-8 text-[#6E7785]" />
              <p className="mt-3 text-sm font-medium text-[#D5DCE6]">
                No captured screenshots yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-[#8F98A6]">
                Use the Camera button while exploring a world or playing in 3D to save frames here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {screenshots.map((shot) => {
                const biomeMeta = inferRecentWorldBiome(shot.prompt, shot.biome);
                const filename = `${shot.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'world'}-${shot.capturedAt}.jpg`;
                return (
                  <article
                    key={shot.id}
                    className="overflow-hidden rounded-lg border border-white/12 bg-[#0B0E13]"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#171C24]">
                      <img
                        src={shot.dataUrl}
                        alt={`Captured frame of ${shot.title}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate font-display text-sm font-semibold text-[#F4F5F7]">
                            {shot.title}
                          </h3>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${biomeMeta.badgeClass}`}
                          >
                            {biomeMeta.label} Biome
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#8F98A6]">
                          Saved {formatCapturedAt(shot.capturedAt)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <a
                          href={shot.dataUrl}
                          download={filename}
                          aria-label={`Download ${shot.title} screenshot`}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-white/15 text-[#D5DCE6] transition-colors hover:border-[#E59A38] hover:text-[#E59A38]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          aria-label={`Delete ${shot.title} screenshot`}
                          onClick={() => onRemoveScreenshot(shot.id)}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-white/15 text-[#A3AAB5] transition-colors hover:border-red-400/50 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
