import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorldSetupPayload,
  computeCoverCropRect,
  CURATED_WORLDS,
  DEFAULT_QUICK_STEERS,
  estimateBase64DecodedBytes,
  formatInGameClock,
  formatSessionTimer,
  mapKeyToGenieInput,
  mapKeyToQuickSteer,
  MAX_REFERENCE_IMAGE_BYTES,
  MAX_WORLD_SETUP_BYTES,
} from './worldLogic';

test('mapKeyToGenieInput maps WASD and Arrow keys only', () => {
  assert.equal(mapKeyToGenieInput('KeyW'), 'key_w');
  assert.equal(mapKeyToGenieInput('KeyA'), 'key_a');
  assert.equal(mapKeyToGenieInput('KeyS'), 'key_s');
  assert.equal(mapKeyToGenieInput('KeyD'), 'key_d');
  assert.equal(mapKeyToGenieInput('ArrowUp'), 'arrow_up');
  assert.equal(mapKeyToGenieInput('ArrowDown'), 'arrow_down');
  assert.equal(mapKeyToGenieInput('ArrowLeft'), 'arrow_left');
  assert.equal(mapKeyToGenieInput('ArrowRight'), 'arrow_right');

  // E and Space must NOT map to user_action movement keys
  assert.equal(mapKeyToGenieInput('KeyE'), null);
  assert.equal(mapKeyToGenieInput('Space'), null);
  assert.equal(mapKeyToGenieInput('Escape'), null);
});

test('mapKeyToQuickSteer binds E/Q/R/Space to steering presets', () => {
  const steerE = mapKeyToQuickSteer('KeyE', DEFAULT_QUICK_STEERS);
  assert.ok(steerE);
  assert.equal(steerE.keyLabel, 'E');

  const steerSpace = mapKeyToQuickSteer('Space', DEFAULT_QUICK_STEERS);
  assert.ok(steerSpace);
  assert.equal(steerSpace.keyLabel, 'Space');

  assert.equal(mapKeyToQuickSteer('KeyW', DEFAULT_QUICK_STEERS), null);
});

test('formatSessionTimer renders MM:SS countdown cleanly', () => {
  assert.equal(formatSessionTimer(120), '02:00');
  assert.equal(formatSessionTimer(65), '01:05');
  assert.equal(formatSessionTimer(9), '00:09');
  assert.equal(formatSessionTimer(-5), '00:00');
});

test('computeCoverCropRect center-crops wide and tall images to 16:9', () => {
  const wide = computeCoverCropRect(2560, 1080);
  assert.equal(wide.sh, 1080);
  assert.equal(wide.sw, 1920);
  assert.equal(wide.sx, 320);
  assert.equal(wide.sy, 0);

  const tall = computeCoverCropRect(1080, 1920);
  assert.equal(tall.sw, 1080);
  assert.equal(tall.sh, 608);
  assert.equal(tall.sx, 0);
  assert.equal(tall.sy, 656);

  const exact = computeCoverCropRect(1280, 720);
  assert.deepEqual(exact, { sx: 0, sy: 0, sw: 1280, sh: 720 });
});

test('buildWorldSetupPayload rejects empty prompt + empty image and omits "type" keys', () => {
  const empty = buildWorldSetupPayload({ prompt: '   ' });
  assert.equal(empty.ok, false);

  const textOnly = buildWorldSetupPayload({ prompt: 'Walking down a snowy mountain pass' });
  assert.equal(textOnly.ok, true);
  assert.ok(textOnly.payload);
  assert.equal(textOnly.payload.event_type, 'world_setup');
  assert.equal('type' in textOnly.payload.world_prompt, false);
  assert.ok(textOnly.byteSize < MAX_WORLD_SETUP_BYTES);

  const imageOnly = buildWorldSetupPayload({
    prompt: '',
    referenceImageBase64: Buffer.from('hello world').toString('base64'),
    referenceImageMimeType: 'image/jpeg',
  });
  assert.equal(imageOnly.ok, true);
  assert.ok(imageOnly.payload?.reference_image);
  assert.equal('type' in imageOnly.payload.reference_image, false);
});

test('buildWorldSetupPayload rejects oversized reference images over 45 KB', () => {
  const bigBytes = Buffer.alloc(MAX_REFERENCE_IMAGE_BYTES + 1024, 65);
  const bigBase64 = bigBytes.toString('base64');
  assert.ok(estimateBase64DecodedBytes(bigBase64) > MAX_REFERENCE_IMAGE_BYTES);

  const res = buildWorldSetupPayload({
    prompt: 'Test scene',
    referenceImageBase64: bigBase64,
    referenceImageMimeType: 'image/jpeg',
  });
  assert.equal(res.ok, false);
  assert.match(res.error ?? '', /45 KB/);
});

test('curated worlds have unique ids, valid imagery paths, and 4 quick steers', () => {
  const ids = new Set(CURATED_WORLDS.map((w) => w.id));
  assert.equal(ids.size, CURATED_WORLDS.length);
  for (const world of CURATED_WORLDS) {
    assert.ok(world.prompt.length > 40);
    assert.ok(world.imageUrl.startsWith('/src/assets/images/'));
    assert.equal(world.quickSteers.length, 4);
  }
});

test('formatInGameClock cycles cleanly across Morning, Noon, Evening, and Midnight', () => {
  assert.deepEqual(formatInGameClock(0), { phaseLabel: 'Morning', clockText: '06:00' });
  assert.deepEqual(formatInGameClock(15), { phaseLabel: 'Morning', clockText: '09:00' });
  assert.deepEqual(formatInGameClock(30), { phaseLabel: 'Noon', clockText: '12:00' });
  assert.deepEqual(formatInGameClock(60), { phaseLabel: 'Evening', clockText: '18:00' });
  assert.deepEqual(formatInGameClock(90), { phaseLabel: 'Midnight', clockText: '00:00' });
  assert.deepEqual(formatInGameClock(120), { phaseLabel: 'Morning', clockText: '06:00' });
  assert.deepEqual(formatInGameClock(-10), { phaseLabel: 'Morning', clockText: '06:00' });
  assert.deepEqual(formatInGameClock(Number.NaN), { phaseLabel: 'Morning', clockText: '06:00' });
});

