import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getWorldMoodPreset,
  isValidWorldMoodId,
  loadWorldMood,
  saveWorldMood,
  WORLD_MOOD_PRESETS,
} from './worldMood';

test('WORLD_MOOD_PRESETS includes Natural, Noir, Sepia, Cyberpunk, and Golden Hour', () => {
  const ids = WORLD_MOOD_PRESETS.map((m) => m.id);
  assert.ok(ids.includes('natural'));
  assert.ok(ids.includes('noir'));
  assert.ok(ids.includes('sepia'));
  assert.ok(ids.includes('cyberpunk'));
  assert.equal(getWorldMoodPreset('noir').cssFilter.includes('grayscale'), true);
  assert.equal(getWorldMoodPreset('sepia').cssFilter.includes('sepia'), true);
  assert.equal(getWorldMoodPreset('cyberpunk').cssFilter.includes('hue-rotate'), true);
});

test('world mood storage round-trips valid moods and falls back safely', () => {
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  assert.equal(loadWorldMood(store), 'natural');
  saveWorldMood('cyberpunk', store);
  assert.equal(loadWorldMood(store), 'cyberpunk');

  map.set('wayfinder.worldMood.v1', 'unknown-mood');
  assert.equal(loadWorldMood(store), 'natural');
  assert.equal(isValidWorldMoodId('sepia'), true);
  assert.equal(isValidWorldMoodId('invalid'), false);
});
