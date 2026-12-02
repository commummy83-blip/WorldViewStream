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
import {
  requestGenieEphemeralSession,
  startGenieWorld,
  type GenieWorldSessionHandle,
} from './lib/genieClient';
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
  type SteerMinimapState,
} from './lib/steerMinimap';

function captureLiveVideoFrame(video: HTMLVideoElement | null): string | null {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
}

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
  const [activeBlueprint, setActiveBlueprint] = useState<WorldGameBlueprint | null>(null);
  const [autostartGameMode, setAutostartGameMode] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(SESSION_MAX_SECONDS);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [activeKeys, setActiveKeys] = useState<Set<GenieKeyInput>>(() => new Set());
  const [activeSteerLabel, setActiveSteerLabel] = useState<string | null>(null);
  const [minimapState, setMinimapState] = useState<SteerMinimapState>(() =>
    createInitialSteerMinimapState(),
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sessionRef = useRef<GenieWorldSessionHandle | null>(null);
  const heldKeysRef = useRef<Set<GenieKeyInput>>(new Set());
  const isTypingSteerRef = useRef(false);
  const launchSequenceRef = useRef(0);
  const phaseRef = useRef<ExplorerPhase>(phase);
  phaseRef.current = phase;

  // Sync body dataset state when in explorer view (game shell syncs its own states)
  useEffect(() => {
    if (!activeBlueprint) {
      document.body.dataset.state = phase;
    }
  }, [phase, activeBlueprint]);

  const releaseAllKeys = useCallback(() => {
    const currentlyHeld = Array.from(heldKeysRef.current);
    if (currentlyHeld.length === 0) return;
    heldKeysRef.current.clear();
    setActiveKeys(new Set());
    for (const input of currentlyHeld) {
      void sessionRef.current?.sendKey('key_up', input);
    }
  }, []);

  const stopActiveSession = useCallback(
    async (nextPhase: ExplorerPhase) => {
      launchSequenceRef.current += 1;
      releaseAllKeys();
      const handle = sessionRef.current;
      sessionRef.current = null;
      if (handle) {
        await handle.stop();
      }
      setPhase(nextPhase);
    },
    [releaseAllKeys],
  );

  // Guarantee session.complete() on unmount
  useEffect(() => {
    return () => {
      launchSequenceRef.current += 1;
      const handle = sessionRef.current;
      sessionRef.current = null;
      if (handle) {
        void handle.stop();
      }
    };
  }, []);

  // Countdown timer while playing (120s cap)
  useEffect(() => {
    if (phase !== 'playing' || activeBlueprint) return;
    const interval = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          void stopActiveSession('ended');
          return 0;
        }
        return prev - 1;
      });
      setElapsedSeconds((prev) => Math.min(SESSION_MAX_SECONDS, prev + 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase, activeBlueprint, stopActiveSession]);

  // Update mini-map & compass dead-reckoning while movement or camera-turn keys are held
  useEffect(() => {
    if (phase !== 'playing' || activeBlueprint) return;
    const interval = window.setInterval(() => {
      if (heldKeysRef.current.size === 0) return;
      setMinimapState((prev) => stepMinimapMovement(prev, heldKeysRef.current, 0.05));
    }, 50);
    return () => window.clearInterval(interval);
  }, [phase, activeBlueprint]);

  const handleSteerWorld = useCallback(async (text: string, label?: string) => {
    const handle = sessionRef.current;
    if (!handle) return false;
    const sent = await handle.steerWorld(text);
    if (sent) {
      setMinimapState((prev) => applySteerCommandToMinimap(prev, text, label));
      setActiveSteerLabel(label || text);
      window.setTimeout(() => {
        setActiveSteerLabel((current) => (current === (label || text) ? null : current));
      }, 2200);
    }
    return sent;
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
    async (autostart = false, recordHistory = true) => {
      setIsBuildingGame(true);
      try {
        const capturedFrame = captureLiveVideoFrame(videoRef.current);
        const sourceImageUrl = capturedFrame || previewBackdropUrl;

        if (sessionRef.current) {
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
    setMinimapState(createInitialSteerMinimapState());
    setPhase('connecting');

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const seq = ++launchSequenceRef.current;

    try {
      const { interactionId, authToken } = await requestGenieEphemeralSession();
      if (seq !== launchSequenceRef.current) return;

      const videoEl = videoRef.current;
      if (!videoEl) {
        throw new Error('Video display surface did not mount in time.');
      }

      const handle = await startGenieWorld({
        videoEl,
        interactionId,
        authToken,
        worldSetup: setupResult.payload,
        onError: (msg) => {
          if (seq !== launchSequenceRef.current) return;
          releaseAllKeys();
          sessionRef.current = null;
          setErrorMessage(msg);
          setPhase('error');
        },
        onEnded: () => {
          if (seq !== launchSequenceRef.current) return;
          releaseAllKeys();
          sessionRef.current = null;
          setPhase((prev) => (prev === 'error' ? 'error' : 'ended'));
        },
      });

      if (seq !== launchSequenceRef.current) {
        await handle.stop();
        return;
      }

      sessionRef.current = handle;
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
    releaseAllKeys,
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
        void sessionRef.current?.sendKey('key_down', genieInput);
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
      void sessionRef.current?.sendKey('key_up', genieInput);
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
    void sessionRef.current?.sendKey('key_down', input);
  };

  const handleVirtualKeyUp = (input: GenieKeyInput) => {
    if (!heldKeysRef.current.has(input)) return;
    heldKeysRef.current.delete(input);
    setActiveKeys(new Set(heldKeysRef.current));
    void sessionRef.current?.sendKey('key_up', input);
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
        videoRef={videoRef}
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
        onGenerate3DGame={() => void handleGenerate3DGame(false, true)}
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
