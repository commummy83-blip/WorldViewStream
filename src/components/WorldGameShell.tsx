import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Pause, Play, RotateCcw, ArrowLeft, Camera, Images, Check } from 'lucide-react';
import {
  WorldGameEngine,
  type GameHudSnapshot,
  type GameShellState,
} from '../game/WorldGameEngine';
import { SANCTUARY_POS, type WorldGameBlueprint } from '../game/worldPalette';
import type { GalleryScreenshot } from '../lib/screenshotGallery';
import { getWorldMoodPreset, type WorldMoodId } from '../lib/worldMood';

interface WorldGameShellProps {
  blueprint: WorldGameBlueprint;
  worldMood?: WorldMoodId;
  autostartGame?: boolean;
  galleryCount: number;
  onSaveScreenshot: (shot: Omit<GalleryScreenshot, 'id' | 'capturedAt'>) => void;
  onOpenGallery: () => void;
  onExitToExplorer: () => void;
}

const INITIAL_HUD: GameHudSnapshot = {
  shellState: 'game-title',
  hp: 100,
  maxHp: 100,
  stamina: 100,
  score: 0,
  relicsCollected: 0,
  totalRelics: 5,
  sentinelsDefeated: 0,
  totalSentinels: 5,
  portalReady: false,
  elapsedSeconds: 0,
  pulseCooldownRatio: 0,
  playerX: 0,
  playerZ: 14,
  playerYaw: 0,
  blips: [{ x: SANCTUARY_POS.x, z: SANCTUARY_POS.z, kind: 'sanctuary' }],
  hitMarkerActive: false,
  damageFlashActive: false,
  collidedWith: null,
  victory: false,
};

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function RelicIcon({ accent }: { accent: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2L19 9L12 22L5 9L12 2Z"
        stroke="#090B0E"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M12 2L19 9L12 22L5 9L12 2Z"
        fill={accent}
        stroke="#F4F5F7"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M5 9H19" stroke="#F4F5F7" strokeOpacity="0.65" strokeWidth="1" />
    </svg>
  );
}

function VitalitySocket({ state, accent }: { state: 'full' | 'half' | 'empty'; accent: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <polygon
        points="12,3 20,8 17,19 7,19 4,8"
        fill={state === 'empty' ? 'rgba(9,11,14,0.75)' : state === 'half' ? 'rgba(229,154,56,0.45)' : accent}
        stroke={state === 'empty' ? 'rgba(255,255,255,0.28)' : '#F4F5F7'}
        strokeWidth="1.6"
      />
      {state === 'half' && (
        <path d="M12 4L16 12L10 18" stroke="#090B0E" strokeWidth="2" />
      )}
    </svg>
  );
}

function CompassMinimap({ hud, accent }: { hud: GameHudSnapshot; accent: string }) {
  const size = 104;
  const center = size / 2;
  const range = 48;
  const sinY = Math.sin(hud.playerYaw);
  const cosY = Math.cos(hud.playerYaw);

  const projectBlip = (wx: number, wz: number) => {
    const dx = wx - hud.playerX;
    const dz = wz - hud.playerZ;
    // Rotate relative to player facing (-Z forward)
    const relX = dx * cosY - dz * sinY;
    const relY = dx * sinY + dz * cosY;
    const maxR = center - 10;
    const scaledX = (relX / range) * maxR;
    const scaledY = (relY / range) * maxR;
    const mag = Math.hypot(scaledX, scaledY);
    const clampScale = mag > maxR ? maxR / mag : 1;
    return {
      cx: center + scaledX * clampScale,
      cy: center + scaledY * clampScale,
    };
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-label="World Compass Minimap"
      className="rounded-full border border-white/20 bg-[#090B0E]/82"
    >
      <circle cx={center} cy={center} r={center - 14} stroke="rgba(255,255,255,0.08)" fill="none" />
      <line x1={center} y1={8} x2={center} y2={size - 8} stroke="rgba(255,255,255,0.06)" />
      <line x1={8} y1={center} x2={size - 8} y2={center} stroke="rgba(255,255,255,0.06)" />

      {hud.blips.map((b, idx) => {
        const pt = projectBlip(b.x, b.z);
        if (b.kind === 'sanctuary') {
          return (
            <rect
              key={`s-${idx}`}
              x={pt.cx - 4}
              y={pt.cy - 4}
              width="8"
              height="8"
              rx="1.5"
              fill={hud.portalReady ? '#34d399' : '#F4F5F7'}
              stroke="#090B0E"
              strokeWidth="1.2"
            />
          );
        }
        if (b.kind === 'relic') {
          return (
            <circle
              key={`r-${idx}`}
              cx={pt.cx}
              cy={pt.cy}
              r="3.5"
              fill={accent}
              stroke="#090B0E"
              strokeWidth="1"
            />
          );
        }
        return (
          <circle
            key={`e-${idx}`}
            cx={pt.cx}
            cy={pt.cy}
            r="2.8"
            fill="#ef4444"
            stroke="#090B0E"
            strokeWidth="0.9"
          />
        );
      })}

      {/* Player arrow at center */}
      <polygon
        points={`${center},${center - 6} ${center + 4.5},${center + 5} ${center},${center + 2.5} ${center - 4.5},${center + 5}`}
        fill="#F4F5F7"
      />
    </svg>
  );
}

export function WorldGameShell({
  blueprint,
  worldMood = 'natural',
  autostartGame = false,
  galleryCount,
  onSaveScreenshot,
  onOpenGallery,
  onExitToExplorer,
}: WorldGameShellProps) {
  const moodPreset = getWorldMoodPreset(worldMood);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WorldGameEngine | null>(null);
  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [ghostHp, setGhostHp] = useState(100);
  const [isMuted, setIsMuted] = useState(false);
  const [captureFlash, setCaptureFlash] = useState(false);

  // Delayed trailing drain bar for damage feedback
  useEffect(() => {
    if (ghostHp <= hud.hp) {
      setGhostHp(hud.hp);
      return;
    }
    const timer = window.setTimeout(() => {
      setGhostHp(hud.hp);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [hud.hp, ghostHp]);

  // Sync body state attribute
  useEffect(() => {
    document.body.dataset.state = hud.shellState;
  }, [hud.shellState]);

  // Mount Three.js engine once per blueprint into isolated ref container
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new WorldGameEngine(container, blueprint, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    if (autostartGame) {
      engine.startGame();
    }

    return () => {
      engineRef.current = null;
      engine.dispose();
    };
  }, [blueprint, autostartGame]);

  // Mute shortcut & Title Enter/Space Start Handshake
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyM' && !e.repeat) {
        setIsMuted((prev) => {
          const next = !prev;
          engineRef.current?.setMuted(next);
          return next;
        });
      }
      if (hud.shellState === 'game-title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        engineRef.current?.startGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.shellState]);

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  };

  const handleStart = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.startGame();
  };

  const handleCaptureGameFrame = () => {
    const dataUrl = engineRef.current?.captureScreenshotDataUrl();
    if (!dataUrl) return;
    onSaveScreenshot({
      title: blueprint.title,
      prompt: blueprint.sourcePrompt,
      biome: blueprint.biome,
      dataUrl,
    });
    setCaptureFlash(true);
    window.setTimeout(() => setCaptureFlash(false), 1200);
  };

  const accent = blueprint.palette.accent;
  const shellState: GameShellState = hud.shellState;

  return (
    <div
      data-world-mood={moodPreset.id}
      className="relative h-screen w-screen overflow-hidden bg-[#090B0E] text-[#F4F5F7]"
    >
      {/* Isolated WebGL mount container with World Mood color grading */}
      <div
        ref={mountRef}
        data-testid="game-canvas-mount"
        style={{ filter: moodPreset.cssFilter }}
        className="h-full w-full transition-[filter] duration-300"
      />

      {moodPreset.overlayGradient && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[5]"
          style={{ background: moodPreset.overlayGradient }}
        />
      )}

      {/* Low HP / Damage Peripheral Vignette */}
      {shellState === 'game-playing' && (hud.damageFlashActive || hud.hp <= 25) && (
        <div
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-150"
          style={{
            boxShadow: hud.damageFlashActive
              ? 'inset 0 0 110px rgba(239,68,68,0.65)'
              : 'inset 0 0 90px rgba(239,68,68,0.35)',
          }}
        />
      )}

      {/* TITLE SCREEN OVERLAY */}
      {shellState === 'game-title' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(95deg, rgba(9,11,14,0.8) 0%, rgba(9,11,14,0.34) 44%, rgba(9,11,14,0.04) 78%)',
            }}
          />

          <div className="relative z-10 flex items-center justify-between">
            <button
              type="button"
              onClick={onExitToExplorer}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-white/20 bg-[#090B0E]/82 px-3.5 py-2 text-xs font-medium text-[#E2E6EC] transition-colors hover:border-white/40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Explorer</span>
            </button>
          </div>

          <div className="relative z-10 max-w-xl">
            {/* Bespoke inline SVG Title Lockup */}
            <svg
              width="340"
              height="74"
              viewBox="0 0 340 74"
              fill="none"
              aria-label={blueprint.title}
              className="max-w-full"
            >
              <polygon
                points="28,8 50,21 44,53 12,53 6,21"
                fill="rgba(9,11,14,0.85)"
                stroke={accent}
                strokeWidth="2.2"
              />
              <path
                d="M17 41L28 19L39 41H17Z"
                stroke="#F4F5F7"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle cx="28" cy="33" r="3.5" fill={accent} />
              <text
                x="66"
                y="34"
                fill="#F4F5F7"
                fontFamily="Chakra Petch, sans-serif"
                fontWeight="700"
                fontSize="28"
                letterSpacing="0.03em"
              >
                {blueprint.title.slice(0, 18)}
              </text>
              <text
                x="67"
                y="55"
                fill={accent}
                fontFamily="JetBrains Mono, monospace"
                fontWeight="500"
                fontSize="12"
                letterSpacing="0.08em"
              >
                FIRST-PERSON 3D EXPEDITION
              </text>
            </svg>

            <p className="mt-4 max-w-md text-sm leading-relaxed text-[#D0D7E2]">
              {blueprint.objectiveLabel}. Avoid or banish {blueprint.sentinelTitle} with your Resonance Pulse.
            </p>

            <div className="pointer-events-auto mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={handleStart}
                className="inline-flex min-h-[46px] items-center gap-2.5 rounded-lg px-6 py-3 font-display text-sm font-bold text-[#090B0E] transition-opacity hover:opacity-95 whitespace-nowrap"
                style={{ backgroundColor: accent }}
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play 3D World</span>
              </button>
            </div>
          </div>

          <div className="relative z-10 text-xs text-[#C2C9D4]">
            WASD Move · Mouse / Arrows Look · Space Jump · Click / F Pulse · Esc Pause
          </div>
        </div>
      )}

      {/* PLAYING PERIMETER HUD (zero backdrop-blur, >=85% unobstructed) */}
      {shellState === 'game-playing' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
          {/* Top Perimeter Clusters */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-left: Vitality + Relics + Score */}
            <div className="rounded-lg border border-white/15 bg-[#090B0E]/80 px-4 py-3">
              <div className="flex items-center gap-2">
                {[0, 1, 2, 3, 4].map((idx) => {
                  const segMin = idx * 20;
                  const state =
                    hud.hp >= segMin + 20 ? 'full' : hud.hp > segMin ? 'half' : 'empty';
                  return <VitalitySocket key={idx} state={state} accent={accent} />;
                })}
                <span className="ml-2 font-mono text-sm font-semibold tabular-nums text-[#F4F5F7]">
                  {hud.hp}
                </span>
              </div>

              {/* Continuous health bar with delayed drain ghost */}
              <div className="relative mt-2 h-1.5 w-44 overflow-hidden rounded-full bg-white/15">
                <div
                  className="absolute inset-y-0 left-0 bg-white/45 transition-all duration-300"
                  style={{ width: `${(ghostHp / hud.maxHp) * 100}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 transition-all duration-100"
                  style={{
                    width: `${(hud.hp / hud.maxHp) * 100}%`,
                    backgroundColor: hud.hp <= 25 ? '#ef4444' : accent,
                  }}
                />
              </div>

              <div className="mt-3 flex items-center gap-5">
                <div className="flex items-center gap-2">
                  <RelicIcon accent={accent} />
                  <div>
                    <div className="text-[10px] tracking-wider text-[#9BA3B0]">RELICS</div>
                    <div className="font-display text-lg font-bold leading-none tabular-nums text-[#F4F5F7]">
                      {hud.relicsCollected}/{hud.totalRelics}
                    </div>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] tracking-wider text-[#9BA3B0]">SCORE</div>
                  <div className="font-display text-lg font-bold leading-none tabular-nums text-[#F4F5F7]">
                    {hud.score}
                  </div>
                </div>
              </div>
            </div>

            {/* Top-right: Utility Icons + Camera + Gallery + Minimap */}
            <div className="flex flex-col items-end gap-2.5">
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Capture screenshot"
                  title="Capture screenshot to gallery"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleCaptureGameFrame();
                  }}
                  className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                    captureFlash
                      ? 'border-emerald-400/60 bg-emerald-950/75 text-emerald-200'
                      : 'border-white/15 bg-[#090B0E]/80 text-[#F4F5F7] hover:border-[#E59A38]/70'
                  }`}
                >
                  {captureFlash ? (
                    <Check className="h-4 w-4 text-emerald-300" />
                  ) : (
                    <Camera className="h-4 w-4 text-[#E59A38]" />
                  )}
                  <span className="hidden sm:inline">{captureFlash ? 'Saved' : 'Capture'}</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`Open gallery (${galleryCount})`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.pauseGame();
                    onOpenGallery();
                  }}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#090B0E]/80 px-2.5 text-xs font-medium text-[#F4F5F7] hover:border-white/35"
                >
                  <Images className="h-4 w-4 text-[#C6CDD8]" />
                  <span className="font-mono tabular-nums">{galleryCount}</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={isMuted ? 'Unmute audio (M)' : 'Mute audio (M)'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleToggleMute();
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/80 text-[#F4F5F7] hover:border-white/35"
                >
                  {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Pause game (P)"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.pauseGame();
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/80 text-[#F4F5F7] hover:border-white/35"
                >
                  <Pause className="h-4 w-4" />
                </button>
              </div>
              <CompassMinimap hud={hud} accent={accent} />
            </div>
          </div>

          {/* Exact (0,0) Center Crosshair */}
          <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
              <circle
                cx="17"
                cy="17"
                r="11"
                stroke={hud.pulseCooldownRatio > 0 ? accent : 'rgba(244,245,247,0.55)'}
                strokeWidth="1.4"
                strokeDasharray="69"
                strokeDashoffset={69 * hud.pulseCooldownRatio}
              />
              <circle cx="17" cy="17" r="2" fill={hud.hitMarkerActive ? accent : '#F4F5F7'} />
              {hud.hitMarkerActive && (
                <>
                  <line x1="7" y1="7" x2="12" y2="12" stroke={accent} strokeWidth="2" />
                  <line x1="27" y1="7" x2="22" y2="12" stroke={accent} strokeWidth="2" />
                  <line x1="7" y1="27" x2="12" y2="22" stroke={accent} strokeWidth="2" />
                  <line x1="27" y1="27" x2="22" y2="22" stroke={accent} strokeWidth="2" />
                </>
              )}
            </svg>
          </div>

          {/* Bottom Perimeter Clusters */}
          <div className="flex items-end justify-between gap-4">
            <div className="flex flex-col items-start gap-1.5">
              {hud.collidedWith && (
                <div
                  role="status"
                  data-testid="collision-indicator"
                  className="rounded-md border border-[#E59A38]/55 bg-[#090B0E]/88 px-3 py-1 font-mono text-[11px] font-medium text-[#E59A38]"
                >
                  Collided with {hud.collidedWith}
                </div>
              )}
              <div className="rounded-lg border border-white/15 bg-[#090B0E]/80 px-3.5 py-2 text-xs text-[#D5DCE6]">
                {hud.portalReady
                  ? 'Sanctuary Awakened — Step onto the northern dais to clear the world'
                  : `${blueprint.objectiveLabel} · Click canvas to lock mouse look`}
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.triggerPulse();
                }}
                className="rounded-lg border border-white/20 bg-[#090B0E]/82 px-3 py-2 text-xs font-medium text-[#F4F5F7] hover:border-white/40 whitespace-nowrap"
              >
                <span className="font-mono text-[#E59A38]">F</span> Pulse
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.triggerJump();
                }}
                className="rounded-lg border border-white/20 bg-[#090B0E]/82 px-3 py-2 text-xs font-medium text-[#F4F5F7] hover:border-white/40 whitespace-nowrap"
              >
                <span className="font-mono text-[#E59A38]">Space</span> Jump
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSED / VICTORY / GAME OVER MODAL */}
      {(shellState === 'game-paused' || shellState === 'game-gameover') && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090B0E]/82 p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="game-modal-title"
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#11151B] p-6 sm:p-8"
          >
            <span className="font-mono text-xs" style={{ color: accent }}>
              {shellState === 'game-paused'
                ? 'Game Paused'
                : hud.victory
                  ? 'Sanctuary Cleared'
                  : 'Expedition Ended'}
            </span>
            <h2
              id="game-modal-title"
              className="mt-2 font-display text-2xl font-bold text-[#F4F5F7]"
            >
              {shellState === 'game-paused'
                ? blueprint.title
                : hud.victory
                  ? 'World Conquered'
                  : 'Overwhelmed by Sentinels'}
            </h2>

            <div className="mt-5 grid grid-cols-3 gap-3 border-y border-white/10 py-4">
              <div>
                <div className="text-xs text-[#8F98A6]">Time</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F4F5F7]">
                  {formatClock(hud.elapsedSeconds)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#8F98A6]">Relics</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F4F5F7]">
                  {hud.relicsCollected}/{hud.totalRelics}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#8F98A6]">Score</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F4F5F7]">
                  {hud.score}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {shellState === 'game-paused' ? (
                <button
                  type="button"
                  onClick={() => engineRef.current?.resumeGame()}
                  className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 font-display text-sm font-bold text-[#090B0E] whitespace-nowrap"
                  style={{ backgroundColor: accent }}
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Resume</span>
                </button>
              ) : null}

              <button
                type="button"
                data-start="true"
                onClick={handleStart}
                className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 font-display text-sm font-bold whitespace-nowrap ${
                  shellState === 'game-paused'
                    ? 'border border-white/15 text-[#F4F5F7] hover:bg-white/5'
                    : 'text-[#090B0E]'
                }`}
                style={shellState === 'game-paused' ? undefined : { backgroundColor: accent }}
              >
                <RotateCcw className="h-4 w-4" />
                <span>{shellState === 'game-paused' ? 'Restart' : 'Play Again'}</span>
              </button>

              <button
                type="button"
                onClick={onExitToExplorer}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-[#E2E6EC] hover:border-white/30 hover:bg-white/5 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Explorer</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
