import {
  blendHex,
  PLAYER_SPAWN,
  rgbToHex,
  SANCTUARY_POS,
  WORLD_PLAY_RADIUS,
  type BiomeId,
  type ObstacleCircle,
} from './worldPalette';

export type SceneEntityKind = 'character' | 'object';

export type SceneCharacterArchetype = 'traveler' | 'guardian' | 'automaton';
export type SceneObjectArchetype =
  | 'boulder'
  | 'pillar'
  | 'lantern'
  | 'arch'
  | 'crate'
  | 'tree'
  | 'vessel';

export interface SceneEntitySpec {
  id: string;
  label: string;
  kind: SceneEntityKind;
  archetype: SceneCharacterArchetype | SceneObjectArchetype;
  x: number;
  z: number;
  radius: number;
  colorHex: string;
  accentHex: string;
  yaw: number;
}

export interface ImageRegionSample {
  slotIndex: number;
  xNorm: number;
  colorHex: string;
  contrast: number;
  tallSilhouette: boolean;
}

export interface CollisionTarget extends ObstacleCircle {
  label: string;
  kind: SceneEntityKind | 'sentinel' | 'obstacle';
}

export interface ResolvedCollisionResult {
  x: number;
  z: number;
  collidedLabel: string | null;
  collidedKind: CollisionTarget['kind'] | null;
}

const CHARACTER_KEYWORDS: Array<{
  pattern: RegExp;
  label: string;
  archetype: SceneCharacterArchetype;
  radius: number;
}> = [
  {
    pattern: /\b(robot|android|drone|mech|automaton|cyborg|droid)\b/i,
    label: 'Scene Automaton',
    archetype: 'automaton',
    radius: 0.9,
  },
  {
    pattern: /\b(guard|guardian|knight|warden|samurai|monk|sentinel|warrior|statue)\b/i,
    label: 'Scene Guardian',
    archetype: 'guardian',
    radius: 0.9,
  },
  {
    pattern: /\b(person|people|traveler|wanderer|hiker|explorer|figure|walker|man|woman|villager|npc|stranger|silhouette)\b/i,
    label: 'Scene Traveler',
    archetype: 'traveler',
    radius: 0.85,
  },
];

const OBJECT_KEYWORDS: Array<{
  pattern: RegExp;
  label: string;
  archetype: SceneObjectArchetype;
  radius: number;
}> = [
  {
    pattern: /\b(arch|archway|torii|gate|doorway|portal|bridge|veranda|eaves)\b/i,
    label: 'Stone Archway',
    archetype: 'arch',
    radius: 1.5,
  },
  {
    pattern: /\b(lantern|lamp|torch|beacon|light|streetlight)\b/i,
    label: 'Scene Lantern',
    archetype: 'lantern',
    radius: 0.85,
  },
  {
    pattern: /\b(crate|box|barrel|bench|cart|car|vehicle|table|chair)\b/i,
    label: 'Weathered Crate',
    archetype: 'crate',
    radius: 1.05,
  },
  {
    pattern: /\b(boat|vessel|ship|kayak|skiff|canoe|raft)\b/i,
    label: 'Beached Vessel',
    archetype: 'vessel',
    radius: 1.35,
  },
  {
    pattern: /\b(pillar|column|ruin|obelisk|monument|tower|building|house|wall|stalactite)\b/i,
    label: 'Scene Monolith',
    archetype: 'pillar',
    radius: 1.05,
  },
  {
    pattern: /\b(pine|cedar|maple|tree|trees|palm|forest|woods|trunk)\b/i,
    label: 'Ancient Tree',
    archetype: 'tree',
    radius: 0.95,
  },
  {
    pattern: /\b(rock|boulder|cliff|stone|ledge|granite|pebble|limestone|cavern)\b/i,
    label: 'Mossy Boulder',
    archetype: 'boulder',
    radius: 1.25,
  },
];

const BIOME_FALLBACK_SLOTS: Record<
  BiomeId,
  Array<{ label: string; kind: SceneEntityKind; archetype: SceneCharacterArchetype | SceneObjectArchetype; radius: number }>
> = {
  alpine: [
    { label: 'Trail Traveler', kind: 'character', archetype: 'traveler', radius: 0.85 },
    { label: 'Timberline Pine', kind: 'object', archetype: 'tree', radius: 0.95 },
    { label: 'Granite Boulder', kind: 'object', archetype: 'boulder', radius: 1.25 },
    { label: 'Ridge Cairn', kind: 'object', archetype: 'pillar', radius: 1.0 },
  ],
  courtyard: [
    { label: 'Garden Keeper', kind: 'character', archetype: 'guardian', radius: 0.9 },
    { label: 'Cedar Lantern', kind: 'object', archetype: 'lantern', radius: 0.85 },
    { label: 'Courtyard Arch', kind: 'object', archetype: 'arch', radius: 1.5 },
    { label: 'Maple Tree', kind: 'object', archetype: 'tree', radius: 0.95 },
  ],
  coastal: [
    { label: 'Coastline Watcher', kind: 'character', archetype: 'traveler', radius: 0.85 },
    { label: 'Driftwood Skiff', kind: 'object', archetype: 'vessel', radius: 1.35 },
    { label: 'Limestone Stack', kind: 'object', archetype: 'pillar', radius: 1.05 },
    { label: 'Headland Boulder', kind: 'object', archetype: 'boulder', radius: 1.25 },
  ],
  cavern: [
    { label: 'Grotto Explorer', kind: 'character', archetype: 'automaton', radius: 0.9 },
    { label: 'Crystal Monolith', kind: 'object', archetype: 'pillar', radius: 1.05 },
    { label: 'Cavern Arch', kind: 'object', archetype: 'arch', radius: 1.5 },
    { label: 'Wet Limestone', kind: 'object', archetype: 'boulder', radius: 1.25 },
  ],
};

// Curated anchor coordinates along the player's visible path & midground
// carefully spaced away from PLAYER_SPAWN (0,14) and SANCTUARY_POS (0,-26)
const SCENE_ANCHOR_COORDS: Array<[number, number, number]> = [
  [-3.2, 8.8, 0.35],
  [4.8, 6.4, -0.45],
  [-6.8, -5.2, 0.35],
  [6.6, -7.8, -0.4],
  [-4.6, -15.5, 0.25],
  [4.8, -16.8, -0.25],
];

function isSafeEntityAnchor(x: number, z: number, existing: SceneEntitySpec[]): boolean {
  if (Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z) < 4.5) return false;
  if (Math.hypot(x - SANCTUARY_POS.x, z - SANCTUARY_POS.z) < 6.5) return false;
  if (Math.hypot(x, z) > WORLD_PLAY_RADIUS - 6) return false;
  for (const e of existing) {
    if (Math.hypot(x - e.x, z - e.z) < 3.6) return false;
  }
  return true;
}

export function extractSceneEntitiesFromPrompt(
  prompt: string,
  biome: BiomeId,
  accentHex: string,
  imageRegions: ImageRegionSample[] = [],
): SceneEntitySpec[] {
  const entities: SceneEntitySpec[] = [];
  const usedLabels = new Set<string>();

  const pushEntity = (item: {
    label: string;
    kind: SceneEntityKind;
    archetype: SceneCharacterArchetype | SceneObjectArchetype;
    radius: number;
  }) => {
    if (entities.length >= SCENE_ANCHOR_COORDS.length) return;
    if (usedLabels.has(item.label)) return;

    const anchor = SCENE_ANCHOR_COORDS[entities.length];
    if (!isSafeEntityAnchor(anchor[0], anchor[1], entities)) return;

    const region = imageRegions[entities.length];
    const baseColor =
      region?.colorHex ??
      (biome === 'courtyard'
        ? '#8c5b43'
        : biome === 'coastal'
          ? '#7f878f'
          : biome === 'cavern'
            ? '#466c73'
            : '#5c6958');

    usedLabels.add(item.label);
    entities.push({
      id: `scene-entity-${entities.length + 1}`,
      label: item.label,
      kind: item.kind,
      archetype: item.archetype,
      x: anchor[0],
      z: anchor[1],
      radius: item.radius,
      colorHex: baseColor,
      accentHex: region ? blendHex(accentHex, region.colorHex, 0.35) : accentHex,
      yaw: anchor[2],
    });
  };

  for (const ch of CHARACTER_KEYWORDS) {
    if (ch.pattern.test(prompt)) {
      pushEntity({
        label: ch.label,
        kind: 'character',
        archetype: ch.archetype,
        radius: ch.radius,
      });
    }
  }

  for (const obj of OBJECT_KEYWORDS) {
    if (obj.pattern.test(prompt)) {
      pushEntity({
        label: obj.label,
        kind: 'object',
        archetype: obj.archetype,
        radius: obj.radius,
      });
    }
  }

  // Promote prominent detected image silhouettes into characters/objects if prompt omitted them
  for (const region of imageRegions) {
    if (entities.length >= 5) break;
    if (region.contrast > 28) {
      pushEntity(
        region.tallSilhouette
          ? {
              label: 'Photo Figure',
              kind: 'character',
              archetype: 'traveler',
              radius: 0.85,
            }
          : {
              label: 'Photo Landmark',
              kind: 'object',
              archetype: 'boulder',
              radius: 1.2,
            },
      );
    }
  }

  // Ensure every generated 3D world has at least 4 scene characters + objects to collide with
  const fallbacks = BIOME_FALLBACK_SLOTS[biome];
  for (const fb of fallbacks) {
    if (entities.length >= 4) break;
    pushEntity(fb);
  }

  return entities;
}

export function resolveTaggedCircleCollisions(
  pos: { x: number; z: number },
  playerRadius: number,
  targets: CollisionTarget[],
  maxRadius = WORLD_PLAY_RADIUS - 2,
): ResolvedCollisionResult {
  let nx = pos.x;
  let nz = pos.z;
  let collidedLabel: string | null = null;
  let collidedKind: CollisionTarget['kind'] | null = null;

  for (const target of targets) {
    const dx = nx - target.x;
    const dz = nz - target.z;
    const minDist = playerRadius + target.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      if (dist < 0.0001) {
        nx += minDist;
      } else {
        const push = (minDist - dist) / dist;
        nx += dx * push;
        nz += dz * push;
      }
      if (!collidedLabel || target.kind === 'character' || target.kind === 'object') {
        collidedLabel = target.label;
        collidedKind = target.kind;
      }
    }
  }

  const radial = Math.hypot(nx, nz);
  if (radial > maxRadius) {
    const scale = maxRadius / radial;
    nx *= scale;
    nz *= scale;
  }

  return { x: nx, z: nz, collidedLabel, collidedKind };
}

export async function sampleSceneRegionsFromUrl(
  imageUrl: string,
): Promise<ImageRegionSample[]> {
  if (typeof document === 'undefined' || !imageUrl) {
    return [];
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image region sample failed'));
      el.src = imageUrl;
    });

    const w = 24;
    const h = 14;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];

    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    // Sample 6 vertical bands in the middle/lower foreground (y: 4..12)
    const sliceWidth = Math.floor(w / 6);
    const regions: ImageRegionSample[] = [];
    for (let slot = 0; slot < 6; slot++) {
      const xStart = slot * sliceWidth;
      const xEnd = Math.min(w, xStart + sliceWidth);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let lumMin = 255;
      let lumMax = 0;
      let verticalVariance = 0;
      let horizontalVariance = 0;
      let count = 0;

      for (let y = 4; y < 12; y++) {
        for (let x = xStart; x < xEnd; x++) {
          const i = (y * w + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = (r + g + b) / 3;
          rSum += r;
          gSum += g;
          bSum += b;
          if (lum < lumMin) lumMin = lum;
          if (lum > lumMax) lumMax = lum;
          if (y > 4) {
            const up = ((y - 1) * w + x) * 4;
            verticalVariance += Math.abs(lum - (data[up] + data[up + 1] + data[up + 2]) / 3);
          }
          if (x > xStart) {
            const left = (y * w + (x - 1)) * 4;
            horizontalVariance += Math.abs(
              lum - (data[left] + data[left + 1] + data[left + 2]) / 3,
            );
          }
          count += 1;
        }
      }

      if (count > 0) {
        regions.push({
          slotIndex: slot,
          xNorm: (slot + 0.5) / 6,
          colorHex: rgbToHex(rSum / count, gSum / count, bSum / count),
          contrast: lumMax - lumMin,
          tallSilhouette: horizontalVariance > verticalVariance * 1.05,
        });
      }
    }
    return regions;
  } catch {
    return [];
  }
}
