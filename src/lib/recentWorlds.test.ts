import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveRecentTitle,
  inferRecentWorldBiome,
  loadRecentWorlds,
  MAX_RECENT_WORLDS,
  pushRecentWorld,
  RECENT_WORLDS_STORAGE_KEY,
  removeRecentWorld,
  saveRecentWorlds,
  type RecentWorldEntry,
  type StorageLike,
} from './recentWorlds';

test('inferRecentWorldBiome infers biome badge metadata from prompt tags', () => {
  assert.equal(inferRecentWorldBiome('Sunlit coastal cliff over crashing ocean surf').label, 'Coastal');
  assert.equal(inferRecentWorldBiome('Kyoto cedar courtyard with paper lanterns').label, 'Courtyard');
  assert.equal(inferRecentWorldBiome('Wading inside a glowing limestone sea cavern').label, 'Cavern');
  assert.equal(inferRecentWorldBiome('Mossy pine forest trail toward alpine peaks').label, 'Alpine');
});

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('pushRecentWorld caps history at 5 items and deduplicates normalized prompts', () => {
  let list: RecentWorldEntry[] = [];
  for (let i = 1; i <= 7; i++) {
    list = pushRecentWorld(list, {
      title: `World ${i}`,
      prompt: `Explore misty valley ${i}`,
      exploredAt: i * 1000,
    });
  }
  assert.equal(list.length, MAX_RECENT_WORLDS);
  assert.equal(list[0].title, 'World 7');
  assert.equal(list[4].title, 'World 3');

  // Re-adding an older prompt with extra whitespace moves it to front without growing count
  list = pushRecentWorld(list, {
    title: 'World 4',
    prompt: '  Explore   misty valley 4  ',
    exploredAt: 9000,
  });
  assert.equal(list.length, MAX_RECENT_WORLDS);
  assert.equal(list[0].title, 'World 4');
  assert.equal(list[0].prompt, 'Explore   misty valley 4');
});

test('pushRecentWorld ignores empty prompts and removeRecentWorld deletes by id', () => {
  const afterEmpty = pushRecentWorld([], { title: 'Blank', prompt: '   ' });
  assert.equal(afterEmpty.length, 0);

  const populated = pushRecentWorld([], {
    id: 'w1',
    title: 'Alpine Trail',
    prompt: 'Walking along a snowy alpine ridge',
  });
  assert.equal(removeRecentWorld(populated, 'w1').length, 0);
});

test('saveRecentWorlds and loadRecentWorlds round-trip safely through storage', () => {
  const storage = createMemoryStorage();
  const entries = pushRecentWorld([], {
    id: 'rw-1',
    title: 'Headland Path',
    prompt: 'Walking along limestone ocean cliffs',
    presetId: 'coastal-cliff',
    exploredAt: 12345,
  });
  saveRecentWorlds(entries, storage);
  const loaded = loadRecentWorlds(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].title, 'Headland Path');
  assert.equal(loaded[0].presetId, 'coastal-cliff');

  // Corrupted JSON falls back cleanly to empty array
  storage.setItem(RECENT_WORLDS_STORAGE_KEY, '{broken-json');
  assert.deepEqual(loadRecentWorlds(storage), []);
});

test('deriveRecentTitle summarizes custom scene prompts cleanly', () => {
  assert.equal(deriveRecentTitle('Walking across glowing basalt cliffs', 'Custom Scene'), 'Walking across glowing basalt cliffs');
  assert.equal(
    deriveRecentTitle('Lantern lit stone alley in quiet rainy evening fog', 'Custom Scene'),
    'Lantern lit stone alley in…',
  );
  assert.equal(deriveRecentTitle('Any prompt', 'Timberline Ridge'), 'Timberline Ridge');
});
