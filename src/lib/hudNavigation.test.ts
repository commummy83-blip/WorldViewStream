import test from 'node:test';
import assert from 'node:assert/strict';
import {
  composeVideoFilter,
  computeCompassOrientation,
  computeMotionBlurState,
} from './hudNavigation';
import type { GenieKeyInput } from './worldLogic';

test('computeMotionBlurState activates CSS motion blur for travel, look, and steer states', () => {
  const idle = computeMotionBlurState({
    isPlaying: true,
    activeKeys: new Set<GenieKeyInput>(),
    activeSteerLabel: null,
  });
  assert.equal(idle.isMoving, false);
  assert.equal(idle.mode, 'idle');
  assert.equal(idle.blurPx, 0);
  assert.equal(idle.scale, 1);

  const walking = computeMotionBlurState({
    isPlaying: true,
    activeKeys: new Set<GenieKeyInput>(['key_w']),
    activeSteerLabel: null,
  });
  assert.equal(walking.isMoving, true);
  assert.equal(walking.mode, 'travel');
  assert.ok(walking.blurPx >= 1.4);
  assert.ok(walking.scale > 1.02);
  assert.ok(walking.streakOpacity > 0.5);

  const turning = computeMotionBlurState({
    isPlaying: true,
    activeKeys: new Set<GenieKeyInput>(['arrow_right']),
    activeSteerLabel: null,
  });
  assert.equal(turning.isMoving, true);
  assert.equal(turning.mode, 'look');
  assert.ok(turning.blurPx > 0 && turning.blurPx < walking.blurPx);

  const paused = computeMotionBlurState({
    isPlaying: false,
    activeKeys: new Set<GenieKeyInput>(['key_w']),
    activeSteerLabel: 'Sunset',
  });
  assert.equal(paused.isMoving, false);
});

test('composeVideoFilter preserves mood grading while appending motion blur', () => {
  const walking = computeMotionBlurState({
    isPlaying: true,
    activeKeys: new Set<GenieKeyInput>(['key_w']),
    activeSteerLabel: null,
  });

  assert.equal(composeVideoFilter('none', walking), 'blur(1.55px)');
  assert.equal(
    composeVideoFilter('grayscale(100%) contrast(1.28)', walking),
    'grayscale(100%) contrast(1.28) blur(1.55px)',
  );

  const idle = computeMotionBlurState({
    isPlaying: true,
    activeKeys: new Set<GenieKeyInput>(),
    activeSteerLabel: null,
  });
  assert.equal(composeVideoFilter('none', idle), 'none');
  assert.equal(
    composeVideoFilter('grayscale(100%) contrast(1.28)', idle),
    'grayscale(100%) contrast(1.28)',
  );
});

test('computeCompassOrientation maps camera heading radians to cardinal sector and dial rotation', () => {
  const north = computeCompassOrientation(0);
  assert.equal(north.cardinal, 'N');
  assert.equal(north.bearingDeg, 0);
  assert.equal(north.dialRotationDeg, -0);

  const northEast = computeCompassOrientation(Math.PI / 4);
  assert.equal(northEast.cardinal, 'NE');
  assert.equal(northEast.bearingDeg, 45);
  assert.ok(Math.abs(northEast.dialRotationDeg - -45) < 0.01);

  const east = computeCompassOrientation(Math.PI / 2);
  assert.equal(east.cardinal, 'E');
  assert.equal(east.bearingDeg, 90);
  assert.ok(Math.abs(east.dialRotationDeg - -90) < 0.01);

  const south = computeCompassOrientation(Math.PI);
  assert.equal(south.cardinal, 'S');
  assert.equal(south.bearingDeg, 180);

  const west = computeCompassOrientation(-Math.PI / 2);
  assert.equal(west.cardinal, 'W');
  assert.equal(west.bearingDeg, 270);
  assert.ok(Math.abs(west.dialRotationDeg - 90) < 0.01);
});
