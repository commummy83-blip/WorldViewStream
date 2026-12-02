import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySteerCommandToMinimap,
  createInitialSteerMinimapState,
  parseSteerCommand,
  stepMinimapMovement,
} from './steerMinimap';
import type { GenieKeyInput } from './worldLogic';

test('parseSteerCommand interprets directional, pace, and atmospheric cues', () => {
  const left = parseSteerCommand('walk left toward the waterfall');
  assert.ok(left.deltaHeadingRad < 0);
  assert.ok(left.strafeDist < 0);

  const rightFast = parseSteerCommand('brisk climb right up the ridge');
  assert.ok(rightFast.deltaHeadingRad > 0);
  assert.ok(rightFast.forwardDist > 5);

  const back = parseSteerCommand('step back down the stone path');
  assert.ok(back.forwardDist < 0);
});

test('applySteerCommandToMinimap advances relative position, heading, and steer waypoints', () => {
  let state = createInitialSteerMinimapState();
  assert.equal(state.x, 0);
  assert.equal(state.z, 0);
  assert.equal(state.steerCount, 0);

  state = applySteerCommandToMinimap(state, 'Walk forward along the pine ridge');
  assert.equal(state.steerCount, 1);
  assert.ok(state.z < 0, 'Moving north should decrease Z');
  assert.equal(state.trail.length, 2);

  state = applySteerCommandToMinimap(state, 'Turn right toward the sea cliffs', 'Sea Cliffs');
  assert.equal(state.steerCount, 2);
  assert.ok(state.headingRad > 0);
  assert.ok(state.x > 0, 'Turning right/east should increase X');
  assert.equal(state.lastSteerSummary, 'Sea Cliffs');
  assert.equal(state.trail.length, 3);
});

test('stepMinimapMovement integrates held WASD and arrow keys', () => {
  let state = createInitialSteerMinimapState();
  const keys = new Set<GenieKeyInput>(['key_w', 'arrow_right']);
  state = stepMinimapMovement(state, keys, 0.1);
  assert.ok(state.headingRad > 0);
  assert.ok(state.z < 0);
});
