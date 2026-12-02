import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSceneEntitiesFromPrompt,
  resolveTaggedCircleCollisions,
} from './sceneEntities';
import { PLAYER_SPAWN, SANCTUARY_POS } from './worldPalette';

test('extractSceneEntitiesFromPrompt extracts scene characters and objects without blocking spawn or sanctuary', () => {
  const entities = extractSceneEntitiesFromPrompt(
    'A lone traveler walking past an ancient stone archway, glowing lantern, and mossy boulder toward a pine forest.',
    'alpine',
    '#e59a38',
    [
      { slotIndex: 0, xNorm: 0.2, colorHex: '#4a6b52', contrast: 65, tallSilhouette: true },
      { slotIndex: 1, xNorm: 0.5, colorHex: '#8d7b68', contrast: 45, tallSilhouette: false },
    ],
  );

  assert.ok(entities.length >= 4);
  assert.ok(entities.some((e) => e.kind === 'character'));
  assert.ok(entities.some((e) => e.kind === 'object'));

  for (const entity of entities) {
    assert.ok(Math.hypot(entity.x - PLAYER_SPAWN.x, entity.z - PLAYER_SPAWN.z) >= 4.5);
    assert.ok(Math.hypot(entity.x - SANCTUARY_POS.x, entity.z - SANCTUARY_POS.z) >= 6.5);
  }
});

test('resolveTaggedCircleCollisions pushes player out of scene characters/objects and reports collided label', () => {
  const result = resolveTaggedCircleCollisions(
    { x: -5.0, z: 6.2 },
    0.65,
    [
      {
        x: -5.2,
        z: 6.2,
        radius: 0.85,
        label: 'Scene Traveler',
        kind: 'character',
      },
      {
        x: 5.4,
        z: 3.8,
        radius: 1.5,
        label: 'Stone Archway',
        kind: 'object',
      },
    ],
  );

  assert.equal(result.collidedLabel, 'Scene Traveler');
  assert.equal(result.collidedKind, 'character');
  assert.ok(Math.hypot(result.x - -5.2, result.z - 6.2) >= 1.49);

  const objectHit = resolveTaggedCircleCollisions(
    { x: 5.0, z: 3.8 },
    0.65,
    [
      {
        x: 5.4,
        z: 3.8,
        radius: 1.5,
        label: 'Stone Archway',
        kind: 'object',
      },
    ],
  );
  assert.equal(objectHit.collidedLabel, 'Stone Archway');
  assert.equal(objectHit.collidedKind, 'object');
});
