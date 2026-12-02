import { Clock, Gamepad2, Trash2, X } from 'lucide-react';
import {
  inferRecentWorldBiome,
  MAX_RECENT_WORLDS,
  type RecentWorldEntry,
} from '../lib/recentWorlds';

interface RecentlyExploredSidebarProps {
  entries: RecentWorldEntry[];
  activePrompt: string;
  onSelectEntry: (entry: RecentWorldEntry) => void;
  onRemoveEntry: (id: string) => void;
  onClearAll: () => void;
}

function formatTimeAgo(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function RecentlyExploredSidebar({
  entries,
  activePrompt,
  onSelectEntry,
  onRemoveEntry,
  onClearAll,
}: RecentlyExploredSidebarProps) {
  const normalizedActive = activePrompt.trim().replace(/\s+/g, ' ').toLowerCase();

  return (
    <aside
      aria-label="Recently Explored"
      className="flex h-full flex-col rounded-xl border border-white/12 bg-[#11151B]/90 p-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#E59A38]" />
          <h2 className="font-display text-sm font-semibold tracking-wide text-[#F4F5F7]">
            Recently Explored
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-[#8F98A6]">
            {entries.length}/{MAX_RECENT_WORLDS}
          </span>
          {entries.length > 0 && (
            <button
              type="button"
              aria-label="Clear recently explored worlds"
              onClick={onClearAll}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-white/12 text-[#8F98A6] transition-colors hover:border-white/30 hover:text-[#F4F5F7]"
              title="Clear history"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <p className="max-w-[220px] text-xs leading-relaxed text-[#8F98A6]">
            Your last 5 explored or generated world prompts will stay saved here for quick access.
          </p>
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-2.5">
          {entries.map((entry) => {
            const isSelected =
              entry.prompt.trim().replace(/\s+/g, ' ').toLowerCase() === normalizedActive;
            const biomeMeta = inferRecentWorldBiome(entry.prompt, entry.presetId);
            return (
              <li
                key={entry.id}
                className={`group relative flex items-start gap-2 rounded-lg border transition-colors ${
                  isSelected
                    ? 'border-[#E59A38] bg-[#161B23]'
                    : 'border-white/10 bg-[#0D1016]/90 hover:border-white/25 hover:bg-[#151A22]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectEntry(entry)}
                  aria-label={`Load prompt: ${entry.title}`}
                  className="min-w-0 flex-1 px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A38]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-display text-xs font-semibold text-[#F4F5F7]">
                      {entry.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#7C8593]">
                      {formatTimeAgo(entry.exploredAt)}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-snug text-[#A9B2BF]">
                    {entry.prompt}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${biomeMeta.badgeClass}`}
                    >
                      {biomeMeta.label} Biome
                    </span>
                    {entry.kind === 'game' && (
                      <span className="inline-flex items-center gap-1 rounded border border-white/12 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium leading-none text-[#C6CDD8]">
                        <Gamepad2 className="h-2.5 w-2.5 text-[#E59A38]" />
                        <span>3D Game</span>
                      </span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${entry.title} from recently explored`}
                  onClick={() => onRemoveEntry(entry.id)}
                  className="mr-1.5 mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#7C8593] opacity-70 transition-colors hover:bg-white/10 hover:text-[#F4F5F7] group-hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
