import React, { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Square,
  RotateCcw,
  ArrowLeft,
  Send,
  AlertTriangle,
  Gamepad2,
  Camera,
  Images,
  Check,
  Keyboard,
  Sunrise,
  Sun,
  Sunset,
  Moon,
  X,
} from 'lucide-react';
import {
  AmbientSoundscapeEngine,
  resolveSoundscapeForPrompt,
  type SoundscapeId,
} from '../lib/ambientSoundscape';
import { inferBiomeFromPrompt } from '../game/worldPalette';
import { downscaleCanvasToJpeg, type GalleryScreenshot } from '../lib/screenshotGallery';
import {
  formatInGameClock,
  formatSessionTimer,
  type GenieKeyInput,
  type QuickSteerAction,
} from '../lib/worldLogic';
import { getWorldMoodPreset, type WorldMoodId } from '../lib/worldMood';
import type { ParticleEffectId } from '../lib/particleEffects';
import {
  createInitialSteerMinimapState,
  type SteerMinimapState,
} from '../lib/steerMinimap';
import {
  WorldExplorerEngine,
  type ExplorerTelemetrySnapshot,
} from '../game/WorldExplorerEngine';
import type { WorldGameBlueprint } from '../game/worldPalette';
import {
  composeVideoFilter,
  computeMotionBlurState,
} from '../lib/hudNavigation';
import { AmbientSoundscapeControl } from './AmbientSoundscapeControl';
import { CardinalCompass } from './CardinalCompass';
import { ParticleEffectsControl } from './ParticleEffectsControl';
import { ParticleOverlayCanvas } from './ParticleOverlayCanvas';
import { SteerMinimapOverlay } from './SteerMinimapOverlay';

export type ExplorerPhase = 'title' | 'connecting' | 'playing' | 'ended' | 'error';

interface WorldViewportHudProps {
  phase: ExplorerPhase;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  explorerBlueprint?: WorldGameBlueprint | null;
  onExplorerTelemetry?: (snapshot: ExplorerTelemetrySnapshot) => void;
  lastSteerCommand?: { seq: number; text: string } | null;
  worldTitle: string;
  promptUsed: string;
  previewBackdropUrl: string;
  worldMood?: WorldMoodId;
  minimapState?: SteerMinimapState;
  remainingSeconds: number;
  elapsedSeconds: number;
  activeKeys: Set<GenieKeyInput>;
  quickSteers: QuickSteerAction[];
  isMuted: boolean;
  onToggleMute: () => void;
  onStopWorld: () => void;
  onCancelConnecting: () => void;
  onRetryWorld: () => void;
  onReturnToStudio: () => void;
  onGenerate3DGame: (capturedViewUrl?: string | null) => void;
  onVirtualKeyDown: (input: GenieKeyInput) => void;
  onVirtualKeyUp: (input: GenieKeyInput) => void;
  onSteerWorld: (text: string) => Promise<boolean>;
  onSteeringInputFocusChange: (focused: boolean) => void;
  activeSteerLabel: string | null;
  errorMessage: string | null;
  galleryCount: number;
  onSaveScreenshot: (shot: Omit<GalleryScreenshot, 'id' | 'capturedAt'>) => void;
  onOpenGallery: () => void;
}

function KeyCap({
  label,
  active,
  onPressStart,
  onPressEnd,
  ariaLabel,
}: {
  label: string;
  active: boolean;
  onPressStart: () => void;
  onPressEnd: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={ariaLabel}
      aria-pressed={active}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.blur();
        onPressStart();
      }}
      onPointerUp={(e) => {
        e.currentTarget.blur();
        onPressEnd();
      }}
      onPointerLeave={onPressEnd}
      onPointerCancel={onPressEnd}
      className={`flex h-9 w-9 items-center justify-center rounded border font-mono text-xs font-semibold transition-transform duration-100 select-none ${
        active
          ? 'translate-y-0.5 border-[#E59A38] bg-[#E59A38] text-[#090B0E]'
          : 'border-white/20 bg-[#090B0E]/85 text-[#E8ECF2] hover:border-white/40'
      }`}
    >
      {label}
    </button>
  );
}

export function WorldViewportHud({
  phase,
  videoRef,
  explorerBlueprint = null,
  onExplorerTelemetry,
  lastSteerCommand = null,
  worldTitle,
  promptUsed,
  previewBackdropUrl,
  worldMood = 'natural',
  minimapState,
  elapsedSeconds,
  activeKeys,
  quickSteers,
  isMuted,
  onToggleMute,
  onStopWorld,
  onCancelConnecting,
  onRetryWorld,
  onReturnToStudio,
  onGenerate3DGame,
  onVirtualKeyDown,
  onVirtualKeyUp,
  onSteerWorld,
  onSteeringInputFocusChange,
  activeSteerLabel,
  errorMessage,
  galleryCount,
  onSaveScreenshot,
  onOpenGallery,
}: WorldViewportHudProps) {
  const [steerDraft, setSteerDraft] = useState('');
  const [captureFlash, setCaptureFlash] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [activeSoundscape, setActiveSoundscape] = useState<SoundscapeId>('off');
  const [activeParticleEffect, setActiveParticleEffect] = useState<ParticleEffectId>('off');
  const [explorerCollision, setExplorerCollision] = useState<string | null>(null);
  const soundscapeRef = useRef<AmbientSoundscapeEngine | null>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const explorerMountRef = useRef<HTMLDivElement | null>(null);
  const explorerEngineRef = useRef<WorldExplorerEngine | null>(null);
  const telemetryCallbackRef = useRef(onExplorerTelemetry);
  telemetryCallbackRef.current = onExplorerTelemetry;
  const lastCapturedViewRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<ExplorerPhase>(phase);
  const inGameClock = formatInGameClock(elapsedSeconds);
  const moodPreset = getWorldMoodPreset(worldMood);
  const resolvedMinimap = minimapState ?? createInitialSteerMinimapState();
  const motionState = computeMotionBlurState({
    isPlaying: phase === 'playing',
    activeKeys,
    activeSteerLabel,
  });
  const videoFilter = composeVideoFilter(moodPreset.cssFilter, motionState);

  // Mount local Three.js WorldExplorerEngine once per active session blueprint
  useEffect(() => {
    const container = explorerMountRef.current;
    if (!container || phase !== 'playing' || !explorerBlueprint) return;

    const engine = new WorldExplorerEngine(container, explorerBlueprint, (snapshot) => {
      setExplorerCollision(snapshot.collidedWith);
      telemetryCallbackRef.current?.(snapshot);
    });
    explorerEngineRef.current = engine;
    engine.setMuted(isMuted);

    return () => {
      lastCapturedViewRef.current = engine.captureFrameDataUrl();
      explorerEngineRef.current = null;
      setExplorerCollision(null);
      engine.dispose();
    };
    // Intentionally omit activeKeys/isMuted/elapsedSeconds so HUD updates never rebuild WebGL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, explorerBlueprint]);

  // Sync live keyboard & virtual KeyCap input to WorldExplorerEngine
  useEffect(() => {
    explorerEngineRef.current?.setActiveKeys(activeKeys);
  }, [activeKeys]);

  // Sync elapsed In-Game Time to WorldExplorerEngine atmosphere
  useEffect(() => {
    explorerEngineRef.current?.setElapsedSeconds(elapsedSeconds);
  }, [elapsedSeconds]);

  // Apply keyboard quick-steers and live steer prompts to WorldExplorerEngine
  useEffect(() => {
    if (!lastSteerCommand) return;
    explorerEngineRef.current?.applySteerCommand(lastSteerCommand.text);
  }, [lastSteerCommand]);

  // Clean up Web Audio soundscape engine on unmount
  useEffect(() => {
    const engine = new AmbientSoundscapeEngine();
    soundscapeRef.current = engine;
    return () => {
      soundscapeRef.current = null;
      engine.dispose();
    };
  }, []);

  // Sync mute state
  useEffect(() => {
    soundscapeRef.current?.setMuted(isMuted);
    explorerEngineRef.current?.setMuted(isMuted);
  }, [isMuted]);

  // Start matching thematic ambient track when exploration starts; silence when not playing
  useEffect(() => {
    const engine = soundscapeRef.current;
    if (!engine) return;

    const enteredPlaying = phase === 'playing' && prevPhaseRef.current !== 'playing';
    prevPhaseRef.current = phase;

    if (phase === 'playing') {
      if (enteredPlaying) {
        const suggested = resolveSoundscapeForPrompt(promptUsed);
        setActiveSoundscape(suggested);
        engine.setSoundscape(suggested);
      } else {
        engine.setSoundscape(activeSoundscape);
      }
    } else {
      engine.setSoundscape('off');
    }
  }, [phase, promptUsed, activeSoundscape]);

  const handleSelectSoundscape = (id: SoundscapeId) => {
    setActiveSoundscape(id);
    if (phase === 'playing') {
      soundscapeRef.current?.setSoundscape(id);
    }
  };

  const handleSteerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = steerDraft.trim();
    if (!text) return;
    const sent = await onSteerWorld(text);
    if (sent) {
      setSteerDraft('');
    }
    const inputEl = document.getElementById('live-steer-input');
    inputEl?.blur();
  };

  const handleCaptureScreenshot = async () => {
    let dataUrl: string | null = null;
    const explorerCanvas = explorerEngineRef.current?.getCanvasElement() ?? null;
    const video = videoRef?.current ?? null;
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');

    if (ctx && explorerCanvas) {
      if (moodPreset.cssFilter !== 'none') {
        ctx.filter = moodPreset.cssFilter;
      }
      ctx.drawImage(explorerCanvas, 0, 0, canvas.width, canvas.height);
      ctx.filter = 'none';
      if (particleCanvasRef.current && activeParticleEffect !== 'off') {
        ctx.drawImage(particleCanvasRef.current, 0, 0, canvas.width, canvas.height);
      }
      dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    } else if (ctx && video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      if (moodPreset.cssFilter !== 'none') {
        ctx.filter = moodPreset.cssFilter;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.filter = 'none';
      if (particleCanvasRef.current && activeParticleEffect !== 'off') {
        ctx.drawImage(particleCanvasRef.current, 0, 0, canvas.width, canvas.height);
      }
      dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    } else if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      dataUrl = downscaleCanvasToJpeg(video, 640, 360);
    }

    if (!dataUrl && previewBackdropUrl) {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Backdrop load failed'));
          el.src = previewBackdropUrl;
        });
        if (ctx) {
          if (moodPreset.cssFilter !== 'none') {
            ctx.filter = moodPreset.cssFilter;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          ctx.filter = 'none';
          if (particleCanvasRef.current && activeParticleEffect !== 'off') {
            ctx.drawImage(particleCanvasRef.current, 0, 0, canvas.width, canvas.height);
          }
          dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        }
      } catch {
        dataUrl = null;
      }
    }
    if (!dataUrl) return;
    onSaveScreenshot({
      title: worldTitle,
      prompt: promptUsed,
      biome: inferBiomeFromPrompt(promptUsed),
      dataUrl,
    });
    setCaptureFlash(true);
    window.setTimeout(() => setCaptureFlash(false), 1200);
  };

  const handleGenerateGameFromView = () => {
    const capturedFrame =
      explorerEngineRef.current?.captureFrameDataUrl() ?? lastCapturedViewRef.current;
    onGenerate3DGame(capturedFrame);
  };

  return (
    <div
      data-world-mood={moodPreset.id}
      data-motion-blur={motionState.isMoving ? 'active' : 'idle'}
      data-motion-mode={motionState.mode}
      className="relative h-screen w-screen overflow-hidden bg-[#090B0E] text-[#F4F5F7]"
    >
      {/* Interactive 3D World Explorer Canvas (Zero API Key) */}
      <div
        ref={explorerMountRef}
        data-testid="world-explorer-canvas"
        style={{
          filter: videoFilter,
          transform: `scale(${motionState.scale})`,
        }}
        className="h-full w-full transition-[filter,transform] duration-200 ease-out"
      />

      {videoRef && (
        <video
          ref={videoRef}
          data-testid="world-video"
          autoPlay
          playsInline
          muted={isMuted}
          style={{
            filter: videoFilter,
            transform: `scale(${motionState.scale})`,
          }}
          className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-0 transition-[filter,transform] duration-200 ease-out"
        />
      )}

      {/* World Mood Color-Grading Tint Layer */}
      {moodPreset.overlayGradient && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[4]"
          style={{ background: moodPreset.overlayGradient }}
        />
      )}

      {/* CSS-Based Motion Blur & Travel Speed Streaks Overlay */}
      <div
        aria-hidden="true"
        data-testid="motion-blur-overlay"
        data-motion-active={motionState.isMoving ? 'true' : 'false'}
        className={`pointer-events-none fixed inset-0 z-[5] transition-opacity duration-200 ease-out ${
          motionState.isMoving ? 'wayfinder-motion-streaks' : ''
        }`}
        style={{
          opacity: motionState.streakOpacity,
          boxShadow: motionState.isMoving
            ? 'inset 0 0 96px rgba(9, 11, 14, 0.45)'
            : 'none',
        }}
      />

      {/* Environmental Particle Effects Overlay (Snow / Rain / Embers) */}
      <ParticleOverlayCanvas
        effect={activeParticleEffect}
        active={phase === 'playing'}
        canvasRef={particleCanvasRef}
      />

      {/* Connecting State Veil */}
      {phase === 'connecting' && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#090B0E]/88 p-6">
          {previewBackdropUrl && (
            <img
              src={previewBackdropUrl}
              alt=""
              referrerPolicy="no-referrer"
              style={{ filter: moodPreset.cssFilter }}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
            />
          )}
          <div className="relative z-10 w-full max-w-md rounded-xl border border-white/15 bg-[#11151B] p-6">
            <p className="font-mono text-xs text-[#E59A38]">
              Building 3D World
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold text-[#F4F5F7]">
              {worldTitle}
            </h2>
            <p className="mt-2 line-clamp-2 text-sm text-[#B6BEC9]">
              {promptUsed}
            </p>
            <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-[#E59A38]" />
            </div>
            <div className="mt-5 flex items-center justify-between">
              <span className="text-xs text-[#8F98A6]">
                Sampling palette, terrain & scene landmarks
              </span>
              <button
                type="button"
                onClick={onCancelConnecting}
                className="rounded-md border border-white/15 px-3.5 py-1.5 text-xs font-medium text-[#E2E6EC] transition-colors hover:border-white/30 hover:bg-white/5"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Perimeter Playing HUD (pointer-events-none wrapper, no backdrop-blur over video) */}
      {phase === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
          {/* Top Perimeter Row */}
          <div className="relative flex flex-wrap items-start justify-between gap-3 lg:grid lg:grid-cols-[1fr_auto_1fr]">
            {/* Top-left: World Title, Elapsed Clock, Dynamic In-Game Time Clock & Relative Mini-Map */}
            <div className="order-1 flex flex-col items-start gap-2.5 lg:justify-self-start">
              <div className="pointer-events-auto rounded-lg border border-white/15 bg-[#090B0E]/80 px-4 py-2.5">
                <div className="flex items-baseline gap-3">
                  <span className="font-display text-base font-bold text-[#F4F5F7]">
                    {worldTitle}
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[#E59A38]">
                    {formatSessionTimer(elapsedSeconds)}
                  </span>
                </div>
                <div
                  aria-label={`In-Game Time: ${inGameClock.phaseLabel} ${inGameClock.clockText}`}
                  className="mt-1 flex items-center gap-1.5 text-xs text-[#C6CDD8]"
                >
                  {inGameClock.phaseLabel === 'Morning' && (
                    <Sunrise className="h-3.5 w-3.5 text-[#E59A38]" />
                  )}
                  {inGameClock.phaseLabel === 'Noon' && (
                    <Sun className="h-3.5 w-3.5 text-amber-300" />
                  )}
                  {inGameClock.phaseLabel === 'Evening' && (
                    <Sunset className="h-3.5 w-3.5 text-orange-400" />
                  )}
                  {inGameClock.phaseLabel === 'Midnight' && (
                    <Moon className="h-3.5 w-3.5 text-sky-300" />
                  )}
                  <span className="text-[#8F98A6]">In-Game Time</span>
                  <span className="font-medium text-[#F4F5F7]">{inGameClock.phaseLabel}</span>
                  <span className="font-mono tabular-nums text-[#A9B2BF]">
                    {inGameClock.clockText}
                  </span>
                </div>
                {activeSteerLabel && (
                  <p className="mt-1 text-xs text-[#D5DCE6]">
                    Shifting: {activeSteerLabel}
                  </p>
                )}
              </div>

              <SteerMinimapOverlay state={resolvedMinimap} />
            </div>

            {/* Top-center: Persistent Rotating Cardinal-Direction Compass */}
            <div className="order-3 flex shrink-0 items-start justify-center lg:order-2 lg:justify-self-center">
              <CardinalCompass headingRad={resolvedMinimap.headingRad} />
            </div>

            {/* Top-right: Soundscape + Particles + Camera + Gallery + Controls + Utility Buttons */}
            <div className="order-2 pointer-events-auto flex flex-col items-end gap-2 lg:order-3 lg:justify-self-end">
              <div className="flex flex-wrap items-center justify-end gap-2 lg:max-w-[590px]">
                <AmbientSoundscapeControl
                  activeSoundscape={activeSoundscape}
                  onSelectSoundscape={handleSelectSoundscape}
                  isMuted={isMuted}
                />
                <ParticleEffectsControl
                  activeEffect={activeParticleEffect}
                  onSelectEffect={setActiveParticleEffect}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Capture screenshot"
                  title="Capture screenshot to gallery"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    void handleCaptureScreenshot();
                  }}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    captureFlash
                      ? 'border-emerald-400/60 bg-emerald-950/75 text-emerald-200'
                      : 'border-white/15 bg-[#090B0E]/82 text-[#F4F5F7] hover:border-[#E59A38]/70'
                  }`}
                >
                  {captureFlash ? (
                    <Check className="h-4 w-4 text-emerald-300" />
                  ) : (
                    <Camera className="h-4 w-4 text-[#E59A38]" />
                  )}
                  <span>{captureFlash ? 'Saved' : 'Capture'}</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`Open gallery (${galleryCount})`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenGallery();
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-[#090B0E]/82 px-3 text-xs font-medium text-[#E8ECF2] transition-colors hover:border-white/35 whitespace-nowrap"
                >
                  <Images className="h-4 w-4 text-[#C6CDD8]" />
                  <span className="font-mono tabular-nums">{galleryCount}</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-expanded={showControls}
                  aria-controls="hud-controls-panel"
                  aria-label="Toggle keyboard controls"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShowControls((prev) => !prev);
                  }}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    showControls
                      ? 'border-[#E59A38] bg-[#191F28] text-[#F4F5F7]'
                      : 'border-white/15 bg-[#090B0E]/82 text-[#E8ECF2] hover:border-white/35'
                  }`}
                >
                  <Keyboard className="h-4 w-4 text-[#E59A38]" />
                  <span>Controls</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleGenerateGameFromView();
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E59A38]/55 bg-[#090B0E]/85 px-3.5 text-xs font-semibold text-[#F4F5F7] transition-colors hover:border-[#E59A38] hover:bg-[#191F28] whitespace-nowrap"
                >
                  <Gamepad2 className="h-4 w-4 text-[#E59A38]" />
                  <span>Generate 3D Game</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={isMuted ? 'Unmute world audio (M)' : 'Mute world audio (M)'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMute();
                  }}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/80 text-[#E8ECF2] transition-colors hover:border-white/35"
                >
                  {isMuted ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Stop world session (Escape)"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onStopWorld();
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 bg-[#090B0E]/80 px-3.5 text-xs font-semibold text-[#F4F5F7] transition-colors hover:border-red-400/50 hover:bg-red-950/70 whitespace-nowrap"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              </div>

              {showControls && (
                <section
                  id="hud-controls-panel"
                  aria-label="Keyboard Controls"
                  className="w-72 rounded-xl border border-white/15 bg-[#090B0E]/92 p-4 text-xs text-[#D5DCE6]"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="font-display text-xs font-semibold uppercase tracking-wider text-[#E59A38]">
                      Keyboard Controls
                    </span>
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Close controls overlay"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setShowControls(false);
                      }}
                      className="rounded p-0.5 text-[#8F98A6] hover:text-[#F4F5F7]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <dl className="mt-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-mono text-[11px] font-semibold text-[#F4F5F7]">
                        W A S D
                      </dt>
                      <dd className="text-[#A9B2BF]">Walk & strafe</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-mono text-[11px] font-semibold text-[#F4F5F7]">
                        Arrow Keys
                      </dt>
                      <dd className="text-[#A9B2BF]">Look around</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-mono text-[11px] font-semibold text-[#F4F5F7]">
                        E / Q / R / Space
                      </dt>
                      <dd className="text-[#A9B2BF]">Shift atmosphere</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-mono text-[11px] font-semibold text-[#F4F5F7]">
                        M
                      </dt>
                      <dd className="text-[#A9B2BF]">Mute / unmute audio</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-mono text-[11px] font-semibold text-[#F4F5F7]">
                        Esc
                      </dt>
                      <dd className="text-[#A9B2BF]">Stop world session</dd>
                    </div>
                  </dl>
                </section>
              )}
            </div>
          </div>

          {/* Bottom Perimeter Row */}
          <div className="flex flex-col items-stretch justify-between gap-4 lg:flex-row lg:items-end">
            {/* Bottom-left: Collision readout + Tactile WASD + Look Cluster + Live Shift Bar */}
            <div className="pointer-events-auto flex flex-col gap-2">
              {explorerCollision && (
                <div
                  role="status"
                  data-testid="explorer-collision-indicator"
                  className="self-start rounded-md border border-[#E59A38]/55 bg-[#090B0E]/88 px-3 py-1 font-mono text-[11px] font-medium text-[#E59A38]"
                >
                  Collided with {explorerCollision}
                </div>
              )}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex items-end gap-4 rounded-lg border border-white/15 bg-[#090B0E]/82 p-3">
                {/* Move WASD */}
                <div className="flex flex-col items-center gap-1">
                  <KeyCap
                    label="W"
                    ariaLabel="Move forward (W)"
                    active={activeKeys.has('key_w')}
                    onPressStart={() => onVirtualKeyDown('key_w')}
                    onPressEnd={() => onVirtualKeyUp('key_w')}
                  />
                  <div className="flex gap-1">
                    <KeyCap
                      label="A"
                      ariaLabel="Strafe left (A)"
                      active={activeKeys.has('key_a')}
                      onPressStart={() => onVirtualKeyDown('key_a')}
                      onPressEnd={() => onVirtualKeyUp('key_a')}
                    />
                    <KeyCap
                      label="S"
                      ariaLabel="Move backward (S)"
                      active={activeKeys.has('key_s')}
                      onPressStart={() => onVirtualKeyDown('key_s')}
                      onPressEnd={() => onVirtualKeyUp('key_s')}
                    />
                    <KeyCap
                      label="D"
                      ariaLabel="Strafe right (D)"
                      active={activeKeys.has('key_d')}
                      onPressStart={() => onVirtualKeyDown('key_d')}
                      onPressEnd={() => onVirtualKeyUp('key_d')}
                    />
                  </div>
                  <span className="mt-0.5 text-[11px] text-[#9BA3B0]">Move</span>
                </div>

                {/* Camera Arrows */}
                <div className="flex flex-col items-center gap-1">
                  <KeyCap
                    label="↑"
                    ariaLabel="Look up (Arrow Up)"
                    active={activeKeys.has('arrow_up')}
                    onPressStart={() => onVirtualKeyDown('arrow_up')}
                    onPressEnd={() => onVirtualKeyUp('arrow_up')}
                  />
                  <div className="flex gap-1">
                    <KeyCap
                      label="←"
                      ariaLabel="Turn left (Arrow Left)"
                      active={activeKeys.has('arrow_left')}
                      onPressStart={() => onVirtualKeyDown('arrow_left')}
                      onPressEnd={() => onVirtualKeyUp('arrow_left')}
                    />
                    <KeyCap
                      label="↓"
                      ariaLabel="Look down (Arrow Down)"
                      active={activeKeys.has('arrow_down')}
                      onPressStart={() => onVirtualKeyDown('arrow_down')}
                      onPressEnd={() => onVirtualKeyUp('arrow_down')}
                    />
                    <KeyCap
                      label="→"
                      ariaLabel="Turn right (Arrow Right)"
                      active={activeKeys.has('arrow_right')}
                      onPressStart={() => onVirtualKeyDown('arrow_right')}
                      onPressEnd={() => onVirtualKeyUp('arrow_right')}
                    />
                  </div>
                  <span className="mt-0.5 text-[11px] text-[#9BA3B0]">Look</span>
                </div>
              </div>

              {/* Live World Shift Bar */}
              <form
                onSubmit={handleSteerSubmit}
                className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#090B0E]/82 p-1.5"
              >
                <label htmlFor="live-steer-input" className="sr-only">
                  Shift the live world atmosphere or terrain
                </label>
                <input
                  id="live-steer-input"
                  type="text"
                  value={steerDraft}
                  onChange={(e) => setSteerDraft(e.target.value)}
                  onFocus={() => onSteeringInputFocusChange(true)}
                  onBlur={() => onSteeringInputFocusChange(false)}
                  placeholder="Shift weather, light, or path..."
                  className="w-52 bg-transparent px-2.5 py-1.5 text-xs text-[#F4F5F7] placeholder-[#7C8593] focus:outline-none sm:w-64"
                />
                <button
                  type="submit"
                  tabIndex={-1}
                  aria-label="Send world shift prompt"
                  className="flex h-8 items-center gap-1.5 rounded bg-[#E59A38] px-3 text-xs font-semibold text-[#090B0E] transition-colors hover:bg-[#F0A849] whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Shift</span>
                </button>
              </form>
              </div>
            </div>

            {/* Bottom-right: Quick Atmosphere Cues */}
            <div className="pointer-events-auto flex flex-wrap items-center gap-2">
              {quickSteers.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    void onSteerWorld(item.steeringText);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#090B0E]/82 px-3 py-2 text-xs font-medium text-[#E8ECF2] transition-colors hover:border-[#E59A38]/70 hover:text-white whitespace-nowrap"
                >
                  <span className="font-mono text-[11px] font-semibold text-[#E59A38]">
                    {item.keyLabel}
                  </span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Single Focused Modal Card: Error or Session Ended */}
      {(phase === 'error' || phase === 'ended') && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090B0E]/90 p-6">
          {previewBackdropUrl && (
            <img
              src={previewBackdropUrl}
              alt=""
              referrerPolicy="no-referrer"
              style={{ filter: moodPreset.cssFilter }}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
            />
          )}

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="session-modal-title"
            className="relative z-10 w-full max-w-lg rounded-xl border border-white/15 bg-[#11151B] p-6 sm:p-8"
          >
            {phase === 'error' ? (
              <>
                <div className="flex items-center gap-3 text-amber-400">
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                  <span className="text-sm font-semibold">
                    Unable to Open World
                  </span>
                </div>
                <h2
                  id="session-modal-title"
                  className="mt-3 font-display text-2xl font-bold text-[#F4F5F7]"
                >
                  Could not load {worldTitle}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#C4CCD7]">
                  {errorMessage ||
                    'Please check your scene description or reference image and try again.'}
                </p>
              </>
            ) : (
              <>
                <span className="font-mono text-xs text-[#E59A38]">
                  Exploration Complete
                </span>
                <h2
                  id="session-modal-title"
                  className="mt-2 font-display text-2xl font-bold text-[#F4F5F7]"
                >
                  {worldTitle}
                </h2>
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#B6BEC9]">
                  {promptUsed}
                </p>

                <div className="mt-5 grid grid-cols-2 gap-3 border-y border-white/10 py-4">
                  <div>
                    <div className="text-xs text-[#8F98A6]">Time Explored</div>
                    <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F4F5F7]">
                      {formatSessionTimer(elapsedSeconds)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#8F98A6]">Mode</div>
                    <div className="mt-1 font-mono text-xl font-semibold text-[#F4F5F7]">
                      Free 3D
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleGenerateGameFromView}
                className="inline-flex items-center gap-2 rounded-lg bg-[#E59A38] px-5 py-2.5 font-display text-sm font-bold text-[#090B0E] transition-colors hover:bg-[#F0A849] whitespace-nowrap"
              >
                <Gamepad2 className="h-4 w-4" />
                <span>Generate 3D Game</span>
              </button>
              <button
                type="button"
                data-start="true"
                onClick={onRetryWorld}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-[#F4F5F7] transition-colors hover:border-white/30 hover:bg-white/5 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{phase === 'error' ? 'Retry Launch' : 'Explore Again'}</span>
              </button>
              <button
                type="button"
                onClick={onReturnToStudio}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-[#E2E6EC] transition-colors hover:border-white/30 hover:bg-white/5 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Edit Scene</span>
              </button>
              <button
                type="button"
                onClick={onOpenGallery}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-[#E2E6EC] transition-colors hover:border-white/30 hover:bg-white/5 whitespace-nowrap"
              >
                <Images className="h-4 w-4 text-[#E59A38]" />
                <span>Gallery ({galleryCount})</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
