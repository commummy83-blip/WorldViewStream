import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAtmosphereSteerText,
  createDefaultAtmosphereTargets,
} from './explorerAtmosphere';

test('applyAtmosphereSteerText updates fog, lighting, and pace based on steer cues', () => {
  const base = createDefaultAtmosphereTargets();

  const mist = applyAtmosphereSteerText(base, 'Rolling alpine fog across the valley');
  assert.ok(mist.fogDensity > base.fogDensity);
  assert.ok(mist.sunIntensity < base.sunIntensity);

  const golden = applyAtmosphereSteerText(mist, 'Golden sun breaks through the trees');
  assert.ok(golden.sunIntensity > mist.sunIntensity);
  assert.ok(golden.fogDensity < mist.fogDensity);
  assert.equal(golden.sunColorHex, 0xffcb80);

  const brisk = applyAtmosphereSteerText(golden, 'Brisk walking pace along the ridge');
  assert.ok(brisk.paceMultiplier > 1.2);

  const twilight = applyAtmosphereSteerText(brisk, 'Lantern glow in deep twilight');
  assert.ok(twilight.sunIntensity < 1.0);
  assert.equal(twilight.fogTintHex, 0x1c2540);
});
