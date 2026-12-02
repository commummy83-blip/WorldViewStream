import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GALLERY_STORAGE_KEY,
  loadGalleryScreenshots,
  MAX_GALLERY_ITEMS,
  pushGalleryScreenshot,
  removeGalleryScreenshot,
  saveGalleryScreenshots,
  type GalleryScreenshot,
} from './screenshotGallery';
import type { StorageLike } from './recentWorlds';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

test('pushGalleryScreenshot caps saved frames at MAX_GALLERY_ITEMS and validates data URLs', () => {
  let list: GalleryScreenshot[] = [];
  list = pushGalleryScreenshot(list, {
    title: 'Invalid',
    prompt: 'test',
    biome: 'alpine',
    dataUrl: 'http://not-data-url',
  });
  assert.equal(list.length, 0);

  for (let i = 1; i <= 10; i++) {
    list = pushGalleryScreenshot(list, {
      title: `Shot ${i}`,
      prompt: `Prompt ${i}`,
      biome: 'coastal',
      dataUrl: `data:image/jpeg;base64,frame${i}`,
      capturedAt: i * 1000,
    });
  }
  assert.equal(list.length, MAX_GALLERY_ITEMS);
  assert.equal(list[0].title, 'Shot 10');
  assert.equal(list[MAX_GALLERY_ITEMS - 1].title, 'Shot 3');
});

test('gallery save, load, and remove work cleanly with storage', () => {
  const storage = createMemoryStorage();
  const list = pushGalleryScreenshot([], {
    id: 'g1',
    title: 'Headland Path',
    prompt: 'Cliffside ocean path',
    biome: 'coastal',
    dataUrl: 'data:image/jpeg;base64,abc123',
    capturedAt: 5000,
  });
  saveGalleryScreenshots(list, storage);
  const loaded = loadGalleryScreenshots(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].biome, 'coastal');

  assert.equal(removeGalleryScreenshot(loaded, 'g1').length, 0);

  storage.setItem(GALLERY_STORAGE_KEY, 'corrupt-json');
  assert.deepEqual(loadGalleryScreenshots(storage), []);
});
