import { useCallback, useEffect, useRef, useState } from 'react';
import { ScreenshotGalleryModal } from './components/ScreenshotGalleryModal';
import { WorldGameShell } from './components/WorldGameShell';
import { WorldStudio } from './components/WorldStudio';
import {
  WorldViewportHud,
  type ExplorerPhase,
} from './components/WorldViewportHud';
import {
  buildBlueprintFromInputs,
  inferBiomeFromPrompt,
  sampleImagePaletteFromUrl,
  type WorldGameBlueprint,
} from './game/worldPalette';
import { sampleSceneRegionsFromUrl } from './game/sceneEntities';
import type { ExplorerTelemetrySnapshot } from './game/WorldExplorerEngine';
import {
  prepareReferenceImageFromFile,
  prepareReferenceImageFromUrl,
  type PreparedReferenceImage,
} from './lib/imagePrep';
import {
  loadRecentWorlds,
  pushRecentWorld,
  removeRecentWorld,
  saveRecentWorlds,
  type RecentWorldEntry,
} from './lib/recentWorlds';
import {
  loadGalleryScreenshots,
  pushGalleryScreenshot,
  removeGalleryScreenshot,
  saveGalleryScreenshots,
  type GalleryScreenshot,
} from './lib/screenshotGallery';
import {
  buildWorldSetupPayload,
  CURATED_WORLDS,
  DEFAULT_QUICK_STEERS,
  mapKeyToGenieInput,
  mapKeyToQuickSteer,
  SESSION_MAX_SECONDS,
  type GenieKeyInput,
  type WorldPreset,
} from './lib/worldLogic';
import {
  loadWorldMood,
  saveWorldMood,
  type WorldMoodId,
} from './lib/worldMood';
import {
  applySteerCommandToMinimap,
  createInitialSteerMinimapState,
  stepMinimapMovement,
  syncMinimapFromExplorer,
  type SteerMinimapState,
} from './lib/steerMinimap';

export default function App() {
  const [selectedPreset, setSelectedPreset] = useState<WorldPreset>(CURATED_WORLDS[0]);
  const [prompt, setPrompt] = useState<string>(CURATED_WORLDS[0].prompt);
  const [worldMood, setWorldMood] = useState<WorldMoodId>(() => loadWorldMood());
  const [recentWorlds, setRecentWorlds] = useState<RecentWorldEntry[]>(() => loadRecentWorlds());
  const [gallery, setGallery] = useState<GalleryScreenshot[]>(() => loadGalleryScreenshots());
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [referenceImage, setReferenceImage] = useState<PreparedReferenceImage | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [isBuildingGame, setIsBuildingGame] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [phase, setPhase] = useState<ExplorerPhase>('title');
  const [explorerBlueprint, setExplorerBlueprint] = useState<WorldGameBlueprint | null>(null);
  const [activeBlueprint, setActiveBlueprint] = useState<WorldGameBlueprint | null>(null);
  const [autostartGameMode, setAutostartGameMode] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(SESSION_MAX_SECONDS);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [activeKeys, setActiveKeys] = useState<Set<GenieKeyInput>>(() => new Set());
  const [activeSteerLabel, setActiveSteerLabel] = useState<string | null>(null);
  const [lastSteerCommand, setLastSteerCommand] = useState<{ seq: number; text: string } | null>(
    null,
  );
  const [minimapState, setMinimapState] = useState<SteerMinimapState>(() =>
    createInitialSteerMinimapState(),
  );

  const heldKeysRef = useRef<Set<GenieKeyInput>>(new Set());
  const isTypingSteerRef = useRef(false);
  const launchSequenceRef = useRef(0);
  const steerSequenceRef = useRef(0);
  const phaseRef = useRef<ExplorerPhase>(phase);
  phaseRef.current = phase;

  // Sync body dataset state when in explorer view (game shell syncs its own states)
  useEffect(() => {
    if (!activeBlueprint) {
      document.body.dataset.state = phase;
    }
  }, [phase, activeBlueprint]);

  const releaseAllKeys = useCallback(() => {
    if (heldKeysRef.current.size === 0) return;
    heldKeysRef.current.clear();
    setActiveKeys(new Set());
  }, []);

  const stopActiveSession = useCallback(
    async (nextPhase: ExplorerPhase) => {
      launchSequenceRef.current += 1;
      releaseAllKeys();
      setPhase(nextPhase);
    },
    [releaseAllKeys],
  );

  // Elapsed exploration clock (cycles In-Game Time smoothly without artificial session cutoff)
  useEffect(() => {
    if (phase !== 'playing' || activeBlueprint) return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      setRemainingSeconds((prev) => (prev > 1 ? prev - 1 : SESSION_MAX_SECONDS));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase, activeBlueprint]);

  const handleExplorerTelemetry = useCallback((snapshot: ExplorerTelemetrySnapshot) => {
    setMinimapState((prev) => syncMinimapFromExplorer(prev, snapshot));
  }, []);

  const handleSteerWorld = useCallback(async (text: string, label?: string) => {
    const trimmed = text.trim();
    if (!trimmed) return false;
    steerSequenceRef.current += 1;
    setLastSteerCommand({ seq: steerSequenceRef.current, text: trimmed });
    setMinimapState((prev) => applySteerCommandToMinimap(prev, trimmed, label));
    setActiveSteerLabel(label || trimmed);
    window.setTimeout(() => {
      setActiveSteerLabel((current) => (current === (label || trimmed) ? null : current));
    }, 2200);
    return true;
  }, []);

  const worldTitle = referenceImage && prompt === ''
    ? 'Uploaded Photo World'
    : selectedPreset.prompt === prompt
      ? selectedPreset.title
      : 'Custom Scene';

  const previewBackdropUrl = referenceImage?.previewUrl || selectedPreset.imageUrl;

  const recordRecentWorld = useCallback(
    (entry: {
      title: string;
      prompt: string;
      presetId?: string;
      backdropUrl?: string;
      kind?: 'explorer' | 'game';
    }) => {
      setRecentWorlds((prev) => {
        const next = pushRecentWorld(prev, entry);
        saveRecentWorlds(next);
        return next;
      });
    },
    [],
  );

  const handleSaveScreenshot = useCallback(
    (shot: Omit<GalleryScreenshot, 'id' | 'capturedAt'>) => {
      setGallery((prev) => {
        const next = pushGalleryScreenshot(prev, shot);
        saveGalleryScreenshots(next);
        return next;
      });
    },
    [],
  );

  const handleRemoveScreenshot = useCallback((id: string) => {
    setGallery((prev) => {
      const next = removeGalleryScreenshot(prev, id);
      saveGalleryScreenshots(next);
      return next;
    });
  }, []);

  const handleClearGallery = useCallback(() => {
    setGallery([]);
    saveGalleryScreenshots([]);
  }, []);

  const handleGenerate3DGame = useCallback(
    async (autostart = false, recordHistory = true, capturedViewUrl?: string | null) => {
      setIsBuildingGame(true);
      try {
        const sourceImageUrl = capturedViewUrl || previewBackdropUrl;

        if (phaseRef.current === 'playing') {
          await stopActiveSession('ended');
        }

        if (recordHistory) {
          recordRecentWorld({
            title: worldTitle,
            prompt,
            presetId: selectedPreset.id,
            backdropUrl: sourceImageUrl,
            kind: 'game',
          });
        }

        const biome = inferBiomeFromPrompt(prompt, selectedPreset.id);
        const [sampledPalette, imageRegions] = await Promise.all([
          sampleImagePaletteFromUrl(sourceImageUrl, biome),
          sampleSceneRegionsFromUrl(sourceImageUrl),
        ]);
        const blueprint = buildBlueprintFromInputs({
          prompt,
          imageUrl: sourceImageUrl,
          presetId: selectedPreset.id,
          worldTitle,
          sampledPalette,
          imageRegions,
        });

        setAutostartGameMode(autostart);
        setActiveBlueprint(blueprint);
      } finally {
        setIsBuildingGame(false);
      }
    },
    [
      previewBackdropUrl,
      prompt,
      recordRecentWorld,
      selectedPreset.id,
      stopActiveSession,
      worldTitle,
    ],
  );

  const launchWorld = useCallback(async () => {
    const setupResult = buildWorldSetupPayload({
      prompt,
      referenceImageBase64: referenceImage?.base64 ?? null,
      referenceImageMimeType: referenceImage?.mimeType ?? null,
    });

    if (!setupResult.ok || !setupResult.payload) {
      setValidationError(setupResult.error ?? 'Invalid world configuration.');
      return;
    }

    recordRecentWorld({
      title: worldTitle,
      prompt: setupResult.payload.world_prompt.text,
      presetId: selectedPreset.id,
      backdropUrl: previewBackdropUrl,
      kind: 'explorer',
    });

    setValidationError(null);
    setErrorMessage(null);
    setRemainingSeconds(SESSION_MAX_SECONDS);
    setElapsedSeconds(0);
    setLastSteerCommand(null);
    setMinimapState(createInitialSteerMinimapState());
    setPhase('connecting');

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const seq = ++launchSequenceRef.current;

    try {
      const effectivePrompt = setupResult.payload.world_prompt.text;
      const biome = inferBiomeFromPrompt(effectivePrompt, selectedPreset.id);
      const [sampledPalette, imageRegions] = await Promise.all([
        sampleImagePaletteFromUrl(previewBackdropUrl, biome),
        sampleSceneRegionsFromUrl(previewBackdropUrl),
      ]);
      if (seq !== launchSequenceRef.current) return;

      const blueprint = buildBlueprintFromInputs({
        prompt: effectivePrompt,
        imageUrl: previewBackdropUrl,
        presetId: selectedPreset.id,
        worldTitle,
        sampledPalette,
        imageRegions,
      });

      setExplorerBlueprint(blueprint);
      setPhase('playing');
    } catch (err) {
      if (seq !== launchSequenceRef.current) return;
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setPhase('error');
    }
  }, [
    previewBackdropUrl,
    prompt,
    recordRecentWorld,
    referenceImage,
    selectedPreset.id,
    worldTitle,
  ]);

  // Support ?autostart=1 and ?mode=game for direct verification
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isGameMode = params.get('mode') === 'game';
    const isAuto = params.get('autostart') === '1';
    if (isGameMode) {
      void handleGenerate3DGame(isAuto, false);
    } else if (isAuto) {
      void launchWorld();
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Global keyboard bindings during Genie playing state + blur cleanup
  useEffect(() => {
    if (activeBlueprint) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current === 'title') {
        if (
          (e.key === 'Enter' || e.key === ' ') &&
          !(e.target instanceof HTMLTextAreaElement) &&
          !(e.target instanceof HTMLInputElement) &&
          !(e.target instanceof HTMLButtonElement)
        ) {
          e.preventDefault();
          void launchWorld();
        }
        return;
      }

      if (phaseRef.current !== 'playing') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        void stopActiveSession('ended');
        return;
      }

      if (isTypingSteerRef.current) return;

      if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault();
        setIsMuted((prev) => !prev);
        return;
      }

      const genieInput = mapKeyToGenieInput(e.code);
      if (genieInput) {
        e.preventDefault();
        if (e.repeat || heldKeysRef.current.has(genieInput)) return;
        heldKeysRef.current.add(genieInput);
        const snapshotKeys = new Set(heldKeysRef.current);
        setActiveKeys(snapshotKeys);
        setMinimapState((prev) => stepMinimapMovement(prev, snapshotKeys, 0.03));
        return;
      }

      if (!e.repeat) {
        const quickSteer = mapKeyToQuickSteer(
          e.code,
          selectedPreset.quickSteers ?? DEFAULT_QUICK_STEERS,
        );
        if (quickSteer) {
          e.preventDefault();
          void handleSteerWorld(quickSteer.steeringText, quickSteer.label);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const genieInput = mapKeyToGenieInput(e.code);
      if (!genieInput) return;
      if (!heldKeysRef.current.has(genieInput)) return;
      heldKeysRef.current.delete(genieInput);
      setActiveKeys(new Set(heldKeysRef.current));
    };

    const handleVisibility = () => {
      if (document.hidden) {
        releaseAllKeys();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releaseAllKeys);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releaseAllKeys);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    activeBlueprint,
    handleSteerWorld,
    launchWorld,
    releaseAllKeys,
    selectedPreset.quickSteers,
    stopActiveSession,
  ]);

  const handleSelectPreset = (preset: WorldPreset) => {
    setSelectedPreset(preset);
    setPrompt(preset.prompt);
    setValidationError(null);
  };

  const handleWorldMoodChange = (mood: WorldMoodId) => {
    setWorldMood(mood);
    saveWorldMood(mood);
  };

  const handleSelectRecentWorld = (entry: RecentWorldEntry) => {
    if (entry.presetId) {
      const matched = CURATED_WORLDS.find((w) => w.id === entry.presetId);
      if (matched) setSelectedPreset(matched);
    }
    setPrompt(entry.prompt);
    setValidationError(null);
  };

  const handleRemoveRecentWorld = (id: string) => {
    setRecentWorlds((prev) => {
      const next = removeRecentWorld(prev, id);
      saveRecentWorlds(next);
      return next;
    });
  };

  const handleClearRecentWorlds = () => {
    setRecentWorlds([]);
    saveRecentWorlds([]);
  };

  const handleUploadFile = async (file: File) => {
    setIsPreparingImage(true);
    setValidationError(null);
    try {
      const prepared = await prepareReferenceImageFromFile(file);
      setReferenceImage(prepared);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleSeedFromPresetPhoto = async (preset: WorldPreset) => {
    setIsPreparingImage(true);
    setValidationError(null);
    try {
      const prepared = await prepareReferenceImageFromUrl(
        preset.imageUrl,
        `${preset.id}.jpg`,
      );
      setReferenceImage(prepared);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleVirtualKeyDown = (input: GenieKeyInput) => {
    if (heldKeysRef.current.has(input)) return;
    heldKeysRef.current.add(input);
    const snapshotKeys = new Set(heldKeysRef.current);
    setActiveKeys(snapshotKeys);
    setMinimapState((prev) => stepMinimapMovement(prev, snapshotKeys, 0.03));
  };

  const handleVirtualKeyUp = (input: GenieKeyInput) => {
    if (!heldKeysRef.current.has(input)) return;
    heldKeysRef.current.delete(input);
    setActiveKeys(new Set(heldKeysRef.current));
  };

  const galleryModal = isGalleryOpen ? (
    <ScreenshotGalleryModal
      screenshots={gallery}
      onClose={() => setIsGalleryOpen(false)}
      onRemoveScreenshot={handleRemoveScreenshot}
      onClearAll={handleClearGallery}
    />
  ) : null;

  if (activeBlueprint) {
    return (
      <>
        <WorldGameShell
          blueprint={activeBlueprint}
          worldMood={worldMood}
          autostartGame={autostartGameMode}
          galleryCount={gallery.length}
          onSaveScreenshot={handleSaveScreenshot}
          onOpenGallery={() => setIsGalleryOpen(true)}
          onExitToExplorer={() => {
            setActiveBlueprint(null);
            setAutostartGameMode(false);
            setPhase('title');
          }}
        />
        {galleryModal}
      </>
    );
  }

  if (phase === 'title') {
    return (
      <>
        <WorldStudio
          prompt={prompt}
          onPromptChange={(val) => {
            setPrompt(val);
            if (validationError) setValidationError(null);
          }}
          selectedPreset={selectedPreset}
          onSelectPreset={handleSelectPreset}
          worldMood={worldMood}
          onWorldMoodChange={handleWorldMoodChange}
          recentWorlds={recentWorlds}
          onSelectRecentWorld={handleSelectRecentWorld}
          onRemoveRecentWorld={handleRemoveRecentWorld}
          onClearRecentWorlds={handleClearRecentWorlds}
          galleryCount={gallery.length}
          onOpenGallery={() => setIsGalleryOpen(true)}
          referenceImage={referenceImage}
          onUploadFile={handleUploadFile}
          onSeedFromPresetPhoto={handleSeedFromPresetPhoto}
          onClearReferenceImage={() => setReferenceImage(null)}
          onEnterWorld={() => void launchWorld()}
          onGenerate3DGame={() => void handleGenerate3DGame(false, true)}
          validationError={validationError}
          isPreparingImage={isPreparingImage}
          isBuildingGame={isBuildingGame}
        />
        {galleryModal}
      </>
    );
  }

  return (
    <>
      <WorldViewportHud
        phase={phase}
        explorerBlueprint={explorerBlueprint}
        onExplorerTelemetry={handleExplorerTelemetry}
        lastSteerCommand={lastSteerCommand}
        worldTitle={worldTitle}
        promptUsed={prompt}
        previewBackdropUrl={previewBackdropUrl}
        worldMood={worldMood}
        minimapState={minimapState}
        remainingSeconds={remainingSeconds}
        elapsedSeconds={elapsedSeconds}
        activeKeys={activeKeys}
        quickSteers={selectedPreset.quickSteers ?? DEFAULT_QUICK_STEERS}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted((prev) => !prev)}
        onStopWorld={() => void stopActiveSession('ended')}
        onCancelConnecting={() => void stopActiveSession('title')}
        onRetryWorld={() => void launchWorld()}
        onReturnToStudio={() => void stopActiveSession('title')}
        onGenerate3DGame={(capturedViewUrl) =>
          void handleGenerate3DGame(false, true, capturedViewUrl)
        }
        onVirtualKeyDown={handleVirtualKeyDown}
        onVirtualKeyUp={handleVirtualKeyUp}
        onSteerWorld={(text) => handleSteerWorld(text)}
        onSteeringInputFocusChange={(focused) => {
          isTypingSteerRef.current = focused;
        }}
        activeSteerLabel={activeSteerLabel}
        errorMessage={errorMessage}
        galleryCount={gallery.length}
        onSaveScreenshot={handleSaveScreenshot}
        onOpenGallery={() => setIsGalleryOpen(true)}
      />
      {galleryModal}
    </>
  );
}
