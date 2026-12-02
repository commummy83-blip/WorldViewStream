import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createParticles,
  getDefaultParticleCount,
  isValidParticleEffectId,
  PARTICLE_EFFECT_PRESETS,
  stepParticles,
} from './particleEffects';

test('PARTICLE_EFFECT_PRESETS exposes off, snow, rain, and embers', () => {
  const ids = PARTICLE_EFFECT_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, ['off', 'snow', 'rain', 'embers']);
  assert.equal(isValidParticleEffectId('snow'), true);
  assert.equal(isValidParticleEffectId('rain'), true);
  assert.equal(isValidParticleEffectId('embers'), true);
  assert.equal(isValidParticleEffectId('fog'), false);
});

test('createParticles and stepParticles advance snow downward and embers upward within bounds', () => {
  assert.equal(createParticles('off', 1280, 720).length, 0);

  const snow = createParticles('snow', 1280, 720, getDefaultParticleCount('snow'), () => 0.5);
  assert.equal(snow.length, getDefaultParticleCount('snow'));
  const startSnowY = snow[0].y;
  stepParticles(snow, 'snow', 1280, 720, 0.04, 1.0);
  assert.ok(snow[0].y > startSnowY);

  const embers = createParticles('embers', 1280, 720, 10, () => 0.5);
  const startEmberY = embers[0].y;
  stepParticles(embers, 'embers', 1280, 720, 0.04, 1.0);
  assert.ok(embers[0].y < startEmberY);

  // Edge wraparound test
  snow[0].y = 742;
  stepParticles([snow[0]], 'snow', 1280, 720, 0.04, 1.0);
  assert.ok(snow[0].y < 0);

  embers[0].y = -19;
  stepParticles([embers[0]], 'embers', 1280, 720, 0.04, 1.0);
  assert.ok(embers[0].y > 700);
});
