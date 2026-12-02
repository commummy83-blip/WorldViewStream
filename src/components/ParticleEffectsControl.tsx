import { CloudOff, CloudRain, Flame, Snowflake, Sparkles } from 'lucide-react';
import {
  PARTICLE_EFFECT_PRESETS,
  type ParticleEffectId,
} from '../lib/particleEffects';

interface ParticleEffectsControlProps {
  activeEffect: ParticleEffectId;
  onSelectEffect: (id: ParticleEffectId) => void;
}

const ICONS: Record<ParticleEffectId, typeof Snowflake> = {
  off: CloudOff,
  snow: Snowflake,
  rain: CloudRain,
  embers: Flame,
};

export function ParticleEffectsControl({
  activeEffect,
  onSelectEffect,
}: ParticleEffectsControlProps) {
  return (
    <div
      role="group"
      aria-label="Particle Effects"
      className="flex flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-[#090B0E]/82 p-1"
    >
      <span className="hidden items-center gap-1.5 px-2 text-[11px] font-medium text-[#9BA3B0] xl:inline-flex">
        <Sparkles className="h-3.5 w-3.5 text-[#E59A38]" />
        <span>Particles</span>
      </span>
      {PARTICLE_EFFECT_PRESETS.map((preset) => {
        const Icon = ICONS[preset.id];
        const isActive = activeEffect === preset.id;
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
              onSelectEffect(preset.id);
            }}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isActive
                ? preset.id === 'off'
                  ? 'bg-white/15 text-[#F4F5F7]'
                  : 'bg-[#E59A38] font-semibold text-[#090B0E]'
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
