import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBlueprintFromInputs,
  clampDt,
  createWorldRelics,
  createWorldSentinels,
  groundHeightAt,
  inferBiomeFromPrompt,
  PLAYER_SPAWN,
  resolveCircleCollisions,
  SANCTUARY_POS,
  WORLD_PLAY_RADIUS,
} from './worldPalette';

test('inferBiomeFromPrompt classifies all four biomes accurately', () => {
  assert.equal(inferBiomeFromPrompt('Wading through a luminous limestone sea cavern'), 'cavern');
  assert.equal(inferBiomeFromPrompt('Stepping stones inside a quiet Kyoto moss garden'), 'courtyard');
  assert.equal(inferBiomeFromPrompt('Narrow cliffside trail above azure ocean surf'), 'coastal');
  assert.equal(inferBiomeFromPrompt('Sunlit pine forest ridge toward snowy peaks'), 'alpine');
  assert.equal(
    inferBiomeFromPrompt(
      'Continuous first-person walking POV moving forward along a mossy pine forest ridge trail toward distant jagged alpine peaks.',
    ),
    'alpine',
  );
});

test('clampDt bounds huge frame spikes to <= 0.05s and handles invalid numbers', () => {
  assert.equal(clampDt(0.25), 0.05);
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(-1), 0.016);
  assert.equal(clampDt(Number.NaN), 0.016);
});

test('resolveCircleCollisions pushes player smoothly out of obstacles and stays in world bounds', () => {
  const pushed = resolveCircleCollisions(
    { x: 0.2, z: 0 },
    0.6,
    [{ x: 0, z: 0, radius: 1.0 }],
  );
  const dist = Math.hypot(pushed.x, pushed.z);
  assert.ok(dist >= 1.59, `Expected distance >= 1.6, got ${dist}`);

  const bounded = resolveCircleCollisions({ x: 90, z: 0 }, 0.6, []);
  assert.ok(Math.hypot(bounded.x, bounded.z) <= WORLD_PLAY_RADIUS);
});

test('spawn and sanctuary zones remain flat/gentle and unobstructed', () => {
  const spawnY = groundHeightAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 'alpine');
  const sanctuaryY = groundHeightAt(SANCTUARY_POS.x, SANCTUARY_POS.z, 'alpine');
  assert.ok(Math.abs(spawnY) < 0.5);
  assert.ok(Math.abs(sanctuaryY) < 0.5);

  const relics = createWorldRelics('coastal');
  assert.equal(relics.length, 5);
  const sentinels = createWorldSentinels('cavern');
  assert.equal(sentinels.length, 5);
  const archetypes = new Set(sentinels.map((s) => s.archetype));
  assert.equal(archetypes.size, 3);
});

test('buildBlueprintFromInputs constructs coherent blueprint from prompt and image', () => {
  const bp = buildBlueprintFromInputs({
    prompt: 'Rain-kissed moss courtyard with maple leaves',
    imageUrl: '/src/assets/images/world_kyoto_courtyard_1796215226254.jpg',
    worldTitle: 'Moss Garden Walk',
  });
  assert.equal(bp.biome, 'courtyard');
  assert.equal(bp.totalRelics, 5);
  assert.equal(bp.hasWater, true);
  assert.ok(bp.objectiveLabel.includes('5'));
});
