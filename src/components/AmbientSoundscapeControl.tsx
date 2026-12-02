import { Building2, Sparkles, Trees, VolumeX, AudioLines } from 'lucide-react';
import {
  SOUNDSCAPE_PRESETS,
  type SoundscapeId,
} from '../lib/ambientSoundscape';

interface AmbientSoundscapeControlProps {
  activeSoundscape: SoundscapeId;
  onSelectSoundscape: (id: SoundscapeId) => void;
  isMuted: boolean;
}

const ICONS: Record<SoundscapeId, typeof Trees> = {
  off: VolumeX,
  forest: Trees,
  urban: Building2,
  space: Sparkles,
};

export function AmbientSoundscapeControl({
  activeSoundscape,
  onSelectSoundscape,
  isMuted,
}: AmbientSoundscapeControlProps) {
  return (
    <div
      role="group"
      aria-label="Ambient Soundscape"
      className="flex flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-[#090B0E]/82 p-1"
    >
      <span className="hidden items-center gap-1.5 px-2 text-[11px] font-medium text-[#9BA3B0] xl:inline-flex">
        <AudioLines className="h-3.5 w-3.5 text-[#E59A38]" />
        <span>Soundscape</span>
      </span>
      {SOUNDSCAPE_PRESETS.map((preset) => {
        const Icon = ICONS[preset.id];
        const isActive = activeSoundscape === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            tabIndex={-1}
            title={preset.description}
            aria-label={preset.label}
            aria-pressed={isActive}
            onClick={(e) => {
              e.currentTarget.blur();
              onSelectSoundscape(preset.id);
            }}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isActive
                ? preset.id === 'off'
                  ? 'bg-white/15 text-[#F4F5F7]'
                  : isMuted
                    ? 'border border-[#E59A38]/40 bg-[#E59A38]/15 text-[#F4F5F7]'
                    : 'bg-[#E59A38] text-[#090B0E] font-semibold'
                : 'text-[#C6CDD8] hover:bg-white/8 hover:text-[#F4F5F7]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{preset.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
