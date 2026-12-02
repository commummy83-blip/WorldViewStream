import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorldViewportHud } from './WorldViewportHud';
import { DEFAULT_QUICK_STEERS, type GenieKeyInput } from '../lib/worldLogic';
import type { WorldMoodId } from '../lib/worldMood';
import {
  applySteerCommandToMinimap,
  createInitialSteerMinimapState,
  type SteerMinimapState,
} from '../lib/steerMinimap';

function renderPlayingHud(
  elapsedSeconds: number,
  galleryCount = 2,
  worldMood: WorldMoodId = 'natural',
  minimapState?: SteerMinimapState,
  activeKeys: Set<GenieKeyInput> = new Set<GenieKeyInput>(),
): string {
  return renderToStaticMarkup(
    React.createElement(WorldViewportHud, {
      phase: 'playing',
      videoRef: { current: null },
      worldTitle: 'Timberline Ridge',
      promptUsed: 'Pine forest trail leading toward distant alpine peaks.',
      previewBackdropUrl: '/src/assets/images/world_alpine_ridge_1796215225711.jpg',
      worldMood,
      minimapState,
      remainingSeconds: Math.max(0, 120 - elapsedSeconds),
      elapsedSeconds,
      activeKeys,
      quickSteers: DEFAULT_QUICK_STEERS,
      isMuted: false,
      onToggleMute: () => {},
      onStopWorld: () => {},
      onCancelConnecting: () => {},
      onRetryWorld: () => {},
      onReturnToStudio: () => {},
      onGenerate3DGame: () => {},
      onVirtualKeyDown: () => {},
      onVirtualKeyUp: () => {},
      onSteerWorld: async () => true,
      onSteeringInputFocusChange: () => {},
      activeSteerLabel: null,
      errorMessage: null,
      galleryCount,
      onSaveScreenshot: () => {},
      onOpenGallery: () => {},
    }),
  );
}

test('WorldViewportHud renders dynamic In-Game Time labels across session elapsed time', () => {
  const morningHtml = renderPlayingHud(5);
  assert.match(morningHtml, /In-Game Time/);
  assert.match(morningHtml, /Morning/);

  const noonHtml = renderPlayingHud(35);
  assert.match(noonHtml, /Noon/);

  const eveningHtml = renderPlayingHud(65);
  assert.match(eveningHtml, /Evening/);

  const midnightHtml = renderPlayingHud(95);
  assert.match(midnightHtml, /Midnight/);
});

test('WorldViewportHud renders Controls toggle, Capture, Particles, Mood filter, Steer Mini-Map, and Cardinal Compass', () => {
  let minimap = createInitialSteerMinimapState();
  minimap = applySteerCommandToMinimap(minimap, 'Turn right toward the lighthouse', 'Lighthouse Turn');

  const html = renderPlayingHud(12, 3, 'cyberpunk', minimap);
  assert.match(html, /aria-label="Toggle keyboard controls"/);
  assert.match(html, /aria-controls="hud-controls-panel"/);
  assert.match(html, /aria-label="Capture screenshot"/);
  assert.match(html, /aria-label="Open gallery \(3\)"/);
  assert.match(html, /aria-label="Ambient Soundscape"/);
  assert.match(html, /aria-label="Particle Effects"/);
  assert.match(html, /aria-label="Falling Snow"/);
  assert.match(html, /aria-label="Rainfall"/);
  assert.match(html, /aria-label="Floating Embers"/);
  assert.match(html, /data-world-mood="cyberpunk"/);
  assert.match(html, /hue-rotate\(-18deg\)/);
  assert.match(html, /aria-label="Relative Position Mini-Map"/);
  assert.match(html, /1 steer/);
  assert.match(html, /Lighthouse Turn/);
  assert.match(html, /data-testid="cardinal-compass"/);
  assert.match(html, /data-cardinal="NE"/);
  assert.match(html, /data-heading-deg="36"/);
  assert.match(html, /036°/);
  assert.match(html, /rotate\(-36\.00deg\)/);
  assert.match(html, /data-motion-blur="idle"/);
});

test('WorldViewportHud activates CSS motion blur and travel streaks when moving with WASD', () => {
  const movingHtml = renderPlayingHud(
    18,
    2,
    'cyberpunk',
    createInitialSteerMinimapState(),
    new Set<GenieKeyInput>(['key_w']),
  );
  assert.match(movingHtml, /data-motion-blur="active"/);
  assert.match(movingHtml, /data-motion-mode="travel"/);
  assert.match(movingHtml, /blur\(1\.55px\)/);
  assert.match(movingHtml, /scale\(1\.036\)/);
  assert.match(movingHtml, /wayfinder-motion-streaks/);
  assert.match(movingHtml, /data-motion-active="true"/);
});
