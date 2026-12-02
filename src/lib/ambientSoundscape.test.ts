import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveSoundscapeForPrompt,
  SOUNDSCAPE_PRESETS,
} from './ambientSoundscape';

test('SOUNDSCAPE_PRESETS exposes Off, Forest, Urban, and Deep Space themes', () => {
  const ids = SOUNDSCAPE_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, ['off', 'forest', 'urban', 'space']);
});

test('resolveSoundscapeForPrompt selects matching thematic soundscapes', () => {
  assert.equal(
    resolveSoundscapeForPrompt('Walking down a rainy neon urban street at midnight'),
    'urban',
  );
  assert.equal(
    resolveSoundscapeForPrompt('Floating past a luminous nebula in deep space orbit'),
    'space',
  );
  assert.equal(
    resolveSoundscapeForPrompt('Mossy pine forest ridge trail at sunrise'),
    'forest',
  );
});
