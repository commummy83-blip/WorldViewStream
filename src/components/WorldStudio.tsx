import React, { useRef, useState } from 'react';
import { ImagePlus, ArrowRight, X, Compass, Gamepad2, Images, Palette } from 'lucide-react';
import type { PreparedReferenceImage } from '../lib/imagePrep';
import type { RecentWorldEntry } from '../lib/recentWorlds';
import { CURATED_WORLDS, type WorldPreset } from '../lib/worldLogic';
import {
  getWorldMoodPreset,
  WORLD_MOOD_PRESETS,
  type WorldMoodId,
} from '../lib/worldMood';
import { RecentlyExploredSidebar } from './RecentlyExploredSidebar';

interface WorldStudioProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  selectedPreset: WorldPreset;
  onSelectPreset: (preset: WorldPreset) => void;
  worldMood: WorldMoodId;
  onWorldMoodChange: (mood: WorldMoodId) => void;
  recentWorlds: RecentWorldEntry[];
  onSelectRecentWorld: (entry: RecentWorldEntry) => void;
  onRemoveRecentWorld: (id: string) => void;
  onClearRecentWorlds: () => void;
  galleryCount: number;
  onOpenGallery: () => void;
  referenceImage: PreparedReferenceImage | null;
  onUploadFile: (file: File) => Promise<void>;
  onSeedFromPresetPhoto: (preset: WorldPreset) => Promise<void>;
  onClearReferenceImage: () => void;
  onEnterWorld: () => void;
  onGenerate3DGame: () => void;
  validationError: string | null;
  isPreparingImage: boolean;
  isBuildingGame: boolean;
}

export function WorldStudio({
  prompt,
  onPromptChange,
  selectedPreset,
  onSelectPreset,
  worldMood,
  onWorldMoodChange,
  recentWorlds,
  onSelectRecentWorld,
  onRemoveRecentWorld,
  onClearRecentWorlds,
  galleryCount,
  onOpenGallery,
  referenceImage,
  onUploadFile,
  onSeedFromPresetPhoto,
  onClearReferenceImage,
  onEnterWorld,
  onGenerate3DGame,
  validationError,
  isPreparingImage,
  isBuildingGame,
}: WorldStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const backdropSrc = referenceImage?.previewUrl || selectedPreset.imageUrl;
  const moodPreset = getWorldMoodPreset(worldMood);

  const handleFileSelection = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    await onUploadFile(file);
  };

  return (
    <main className="relative min-h-screen w-full overflow-x-hidden bg-[#090B0E] text-[#F4F5F7]">
      {/* Full-bleed atmospheric backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0" data-world-mood={moodPreset.id}>
        {!failedImages[backdropSrc] ? (
          <img
            src={backdropSrc}
            alt={selectedPreset.title}
            referrerPolicy="no-referrer"
            onError={() => setFailedImages((prev) => ({ ...prev, [backdropSrc]: true }))}
            style={{ filter: moodPreset.cssFilter }}
            className="h-full w-full object-cover opacity-55 transition-all duration-500"
          />
        ) : (
          <div className="h-full w-full bg-[#0E131A]" />
        )}
        {moodPreset.overlayGradient && (
          <div
            className="absolute inset-0 transition-opacity duration-500"
            style={{ background: moodPreset.overlayGradient }}
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(95deg, rgba(9,11,14,0.95) 0%, rgba(9,11,14,0.82) 48%, rgba(9,11,14,0.45) 100%), linear-gradient(180deg, rgba(9,11,14,0.45) 0%, rgba(9,11,14,0.15) 45%, rgba(9,11,14,0.92) 100%)',
          }}
        />
      </div>

      {/* Main content stage */}
      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1440px] flex-col justify-between px-6 py-8 md:px-10 md:py-10">
        {/* Bespoke inline SVG emblem + Wordmark */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <svg
              width="32"
              height="32"
              viewBox="0 0 32 32"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="1.5"
                y="1.5"
                width="29"
                height="29"
                rx="6"
                stroke="#E59A38"
                strokeWidth="1.5"
                fill="#11151B"
              />
              <path
                d="M7 22L13.5 11.5L18.5 17.5L22 13L25 22H7Z"
                stroke="#F4F5F7"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <circle cx="22.5" cy="9.5" r="2" fill="#E59A38" />
            </svg>
            <span className="font-display text-xl font-bold tracking-wide text-[#F4F5F7] whitespace-nowrap">
              Wayfinder
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-[#A3AAB5] sm:inline">
              Interactive 3D Explorer · No API Key Needed
            </span>
            <button
              type="button"
              aria-label={`Open gallery (${galleryCount})`}
              onClick={onOpenGallery}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#11151B]/90 px-3 py-1.5 text-xs font-medium text-[#E8ECF2] transition-colors hover:border-[#E59A38]/70 hover:text-white whitespace-nowrap"
            >
              <Images className="h-3.5 w-3.5 text-[#E59A38]" />
              <span>Gallery</span>
              <span className="font-mono tabular-nums text-[#9BA3B0]">({galleryCount})</span>
            </button>
          </div>
        </div>

        {/* Split Stage: Composer Left + Curated World Cards Center + Recently Explored Sidebar Right */}
        <div className="my-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12 xl:gap-9">
          {/* Left Column: World Composer */}
          <section className="lg:col-span-6 xl:col-span-5" aria-label="World Composer">
            <h1
              className="font-display text-4xl font-bold leading-[1.06] tracking-tight text-[#F4F5F7] sm:text-5xl"
              style={{ textWrap: 'balance' }}
            >
              Step inside any scene or photograph.
            </h1>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-[#B6BEC9]">
              Describe a first-person world or drop in a reference photo, then walk around live in 3D or generate a game from the view.
            </p>

            <div className="mt-6 space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="world-prompt-input"
                    className="text-sm font-medium text-[#E2E6EC]"
                  >
                    Scene Description
                  </label>
                  <span className="font-mono text-xs tabular-nums text-[#8F98A6]">
                    {prompt.length} chars
                  </span>
                </div>
                <textarea
                  id="world-prompt-input"
                  rows={4}
                  value={prompt}
                  onChange={(e) => onPromptChange(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      onEnterWorld();
                    }
                  }}
                  placeholder="Describe a first-person POV path, lighting, weather, and physical surface sounds..."
                  className="w-full resize-none rounded-lg border border-white/15 bg-[#11151B]/95 px-4 py-3 text-sm leading-relaxed text-[#F4F5F7] placeholder-[#6E7785] transition-colors focus:border-[#E59A38] focus:outline-none"
                />
              </div>

              {/* Photo Upload Dropzone */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-sm font-medium text-[#E2E6EC]">
                    Starting Photo Seed (Optional)
                  </span>
                  {referenceImage ? (
                    <span className="font-mono text-xs tabular-nums text-[#E59A38]">
                      {(referenceImage.byteSize / 1024).toFixed(1)} KB / 45 KB max
                    </span>
                  ) : (
                    <span className="text-xs text-[#8F98A6]">
                      Auto-cropped to 16:9 JPEG
                    </span>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  id="reference-photo-input"
                  type="file"
                  accept="image/*"
                  tabIndex={-1}
                  aria-hidden="true"
                  className="sr-only"
                  onChange={(e) => {
                    void handleFileSelection(e.target.files);
                    e.target.value = '';
                  }}
                />

                {referenceImage ? (
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/15 bg-[#11151B]/95 p-3 sm:flex-nowrap sm:gap-4">
                    <img
                      src={referenceImage.previewUrl}
                      alt="Prepared 16:9 scene seed"
                      style={{ filter: moodPreset.cssFilter }}
                      className="h-16 w-28 shrink-0 rounded object-cover transition-all duration-300"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#F4F5F7]">
                        {referenceImage.filename}
                      </p>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-[#9BA3B0]">
                        {referenceImage.width}x{referenceImage.height} ·{' '}
                        {(referenceImage.byteSize / 1024).toFixed(1)} KB ready
                      </p>
                    </div>
                    <div className="ml-auto flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-medium text-[#E2E6EC] transition-colors hover:border-white/30 hover:bg-white/5 whitespace-nowrap shrink-0"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        aria-label="Remove starting photo"
                        onClick={onClearReferenceImage}
                        className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 text-[#A3AAB5] transition-colors hover:border-white/30 hover:text-[#F4F5F7] shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      void handleFileSelection(e.dataTransfer.files);
                    }}
                    className={`flex items-center justify-between gap-4 rounded-lg border border-dashed px-4 py-3 transition-colors ${
                      isDragging
                        ? 'border-[#E59A38] bg-[#E59A38]/10'
                        : 'border-white/20 bg-[#11151B]/85'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ImagePlus className="h-5 w-5 shrink-0 text-[#A3AAB5]" />
                      <span className="truncate text-sm text-[#B6BEC9]">
                        {isPreparingImage
                          ? 'Cropping and compressing to 16:9...'
                          : 'Drop a photo here or pick an image file'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isPreparingImage}
                        className="rounded-md border border-white/15 bg-[#191F28] px-3.5 py-2 text-xs font-medium text-[#F4F5F7] transition-colors hover:border-[#E59A38]/60 hover:bg-[#222A36] disabled:opacity-50 whitespace-nowrap"
                      >
                        Upload Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => void onSeedFromPresetPhoto(selectedPreset)}
                        disabled={isPreparingImage}
                        className="hidden sm:inline-flex rounded-md border border-white/15 px-3 py-2 text-xs font-medium text-[#C8CFD9] transition-colors hover:border-white/30 hover:text-white disabled:opacity-50 whitespace-nowrap"
                      >
                        Use Preset Photo
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* World Mood Color-Grading Dropdown */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label
                    htmlFor="world-mood-select"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E2E6EC]"
                  >
                    <Palette className="h-4 w-4 text-[#E59A38]" />
                    <span>World Mood</span>
                  </label>
                  <span className="truncate text-xs text-[#8F98A6]">
                    {moodPreset.description}
                  </span>
                </div>
                <select
                  id="world-mood-select"
                  aria-label="World Mood"
                  value={worldMood}
                  onChange={(e) => onWorldMoodChange(e.target.value as WorldMoodId)}
                  className="w-full rounded-lg border border-white/15 bg-[#11151B]/95 px-3.5 py-2.5 text-sm text-[#F4F5F7] transition-colors focus:border-[#E59A38] focus:outline-none"
                >
                  {WORLD_MOOD_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id} className="bg-[#11151B] text-[#F4F5F7]">
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              {validationError && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-500/40 bg-red-950/60 px-4 py-2.5 text-sm text-red-200"
                >
                  {validationError}
                </p>
              )}

              {/* Primary Start CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  data-start="true"
                  onClick={onEnterWorld}
                  disabled={isPreparingImage || isBuildingGame}
                  className="inline-flex min-h-[46px] items-center gap-2.5 rounded-lg bg-[#E59A38] px-6 py-3 font-display text-sm font-bold tracking-wide text-[#090B0E] transition-colors hover:bg-[#F0A849] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A38] disabled:opacity-50 whitespace-nowrap"
                >
                  <span>Enter World</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onGenerate3DGame}
                  disabled={isPreparingImage || isBuildingGame}
                  className="inline-flex min-h-[46px] items-center gap-2.5 rounded-lg border border-white/25 bg-[#161B23] px-5 py-3 font-display text-sm font-semibold text-[#F4F5F7] transition-colors hover:border-[#E59A38] hover:bg-[#1E2530] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A38] disabled:opacity-50 whitespace-nowrap"
                >
                  <Gamepad2 className="h-4 w-4 text-[#E59A38]" />
                  <span>{isBuildingGame ? 'Building 3D World...' : 'Generate 3D Game'}</span>
                </button>
              </div>
              <p className="text-xs text-[#9BA3B0]">
                {referenceImage
                  ? 'Image seed ready — explore live in 3D or generate an interactive first-person 3D game.'
                  : 'Explore freely in 3D or generate a playable first-person 3D game from this scene.'}
              </p>
            </div>
          </section>

          {/* Center Column: Curated Worlds Grid */}
          <section className="lg:col-span-6 xl:col-span-4" aria-label="Curated Worlds">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold tracking-wide text-[#D7DCE3]">
                Curated Worlds
              </h2>
              <span className="text-xs text-[#8F98A6]">
                Select a starting environment
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CURATED_WORLDS.map((preset) => {
                const isSelected = preset.id === selectedPreset.id;
                const imgBroken = failedImages[preset.imageUrl];
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    aria-pressed={isSelected}
                    className={`group overflow-hidden rounded-lg border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A38] ${
                      isSelected
                        ? 'border-[#E59A38] bg-[#161B23]'
                        : 'border-white/12 bg-[#11151B]/90 hover:border-white/30'
                    }`}
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#171C24]">
                      {!imgBroken ? (
                        <img
                          src={preset.imageUrl}
                          alt={preset.title}
                          referrerPolicy="no-referrer"
                          style={{ filter: moodPreset.cssFilter }}
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [preset.imageUrl]: true,
                            }))
                          }
                          className="h-full w-full object-cover transition-all duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#7E8794]">
                          <Compass className="h-6 w-6" />
                        </div>
                      )}
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(9,11,14,0) 45%, rgba(9,11,14,0.88) 100%)',
                        }}
                      />
                      <div className="absolute inset-x-3 bottom-2.5">
                        <div className="font-display text-sm font-semibold text-[#F4F5F7]">
                          {preset.title}
                        </div>
                        <div className="mt-0.5 text-xs text-[#C2C9D4]">
                          {preset.terrain}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Sidebar: Recently Explored (last 5 prompts in localStorage) */}
          <div className="lg:col-span-12 xl:col-span-3">
            <RecentlyExploredSidebar
              entries={recentWorlds}
              activePrompt={prompt}
              onSelectEntry={onSelectRecentWorld}
              onRemoveEntry={onRemoveRecentWorld}
              onClearAll={onClearRecentWorlds}
            />
          </div>
        </div>

        {/* Flat borderless bottom control hint */}
        <footer className="border-t border-white/10 pt-4 text-xs text-[#8F98A6]">
          WASD Move · Arrow Keys / Drag Look · E / Q / R / Space Shift Atmosphere · Esc Exit World
        </footer>
      </div>
    </main>
  );
}
