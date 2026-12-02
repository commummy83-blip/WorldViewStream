import {
  extractSceneEntitiesFromPrompt,
  type ImageRegionSample,
  type SceneEntitySpec,
} from './sceneEntities';

export type BiomeId = 'alpine' | 'courtyard' | 'coastal' | 'cavern';

export interface SampledPalette {
  skyTop: string;
  skyHorizon: string;
  groundPrimary: string;
  groundSecondary: string;
  accent: string;
  waterColor: string;
  fogColor: string;
}

export interface WorldGameBlueprint {
  title: string;
  biome: BiomeId;
  sourcePrompt: string;
  sourceImageUrl: string;
  palette: SampledPalette;
  objectiveLabel: string;
  relicTitle: string;
  sentinelTitle: string;
  totalRelics: number;
  hasWater: boolean;
  sceneEntities: SceneEntitySpec[];
}

export interface ObstacleCircle {
  x: number;
  z: number;
  radius: number;
}

export interface RelicState {
  id: number;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export type SentinelArchetype = 'chaser' | 'orbiter' | 'turret';

export interface SentinelSpec {
  id: number;
  archetype: SentinelArchetype;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  radius: number;
}

export const WORLD_PLAY_RADIUS = 56;
export const SANCTUARY_POS = { x: 0, z: -26 };
export const PLAYER_SPAWN = { x: 0, z: 14, yaw: 0 };

const DEFAULT_PALETTES: Record<BiomeId, SampledPalette> = {
  alpine: {
    skyTop: '#2a4a6b',
    skyHorizon: '#9db8c9',
    groundPrimary: '#364d33',
    groundSecondary: '#5b4b38',
    accent: '#e59a38',
    waterColor: '#2d6878',
    fogColor: '#8aa4b5',
  },
  courtyard: {
    skyTop: '#566473',
    skyHorizon: '#b9c2c9',
    groundPrimary: '#3c5a37',
    groundSecondary: '#665d52',
    accent: '#d96b38',
    waterColor: '#3f5f63',
    fogColor: '#a7b1b8',
  },
  coastal: {
    skyTop: '#245885',
    skyHorizon: '#e5b887',
    groundPrimary: '#7d735b',
    groundSecondary: '#4d663c',
    accent: '#f2a74b',
    waterColor: '#195c7a',
    fogColor: '#cbb49c',
  },
  cavern: {
    skyTop: '#13242b',
    skyHorizon: '#2b5863',
    groundPrimary: '#384145',
    groundSecondary: '#243033',
    accent: '#3fd6c7',
    waterColor: '#1d7e85',
    fogColor: '#244852',
  },
};

export function inferBiomeFromPrompt(prompt: string, presetId?: string): BiomeId {
  const lower = `${presetId ?? ''} ${prompt}`.toLowerCase();
  if (/\b(cavern|cave|grotto|underground|stalactite|sea-cavern)\b|bioluminesc/.test(lower)) {
    return 'cavern';
  }
  if (/\b(courtyard|kyoto|garden|temple|lantern|maple|shrine|veranda|moss-courtyard)\b/.test(lower)) {
    return 'courtyard';
  }
  if (/\b(coast|coastal|cliff|ocean|sea|beach|headland|surf|bay|island|coastal-cliff)\b/.test(lower)) {
    return 'coastal';
  }
  if (/\b(alpine|pine|forest|ridge|mountain|timberline|peak|peaks|snow|alpine-ridge)\b/.test(lower)) {
    return 'alpine';
  }
  if (/\bmoss\b/.test(lower)) {
    return 'courtyard';
  }
  return 'alpine';
}

export function groundHeightAt(x: number, z: number, biome: BiomeId): number {
  const distFromCenter = Math.hypot(x, z);
  const spawnClear = Math.min(1, Math.max(0, (Math.hypot(x, z - PLAYER_SPAWN.z) - 6) / 10));
  const sanctuaryClear = Math.min(
    1,
    Math.max(0, (Math.hypot(x - SANCTUARY_POS.x, z - SANCTUARY_POS.z) - 8) / 10),
  );
  const pathMask = spawnClear * sanctuaryClear;

  // Keep central North-South avenue gently sloped for clean navigation
  const corridorFactor = Math.min(1, Math.max(0.15, Math.abs(x) / 14));

  let ridge = 0;
  if (biome === 'alpine') {
    ridge =
      (Math.sin(x * 0.09) * Math.cos(z * 0.08) * 1.8 +
        Math.sin((x + z) * 0.05) * 1.1) *
      corridorFactor;
  } else if (biome === 'coastal') {
    ridge =
      (Math.sin(x * 0.07 + 0.5) * 1.4 + Math.cos(z * 0.09) * 0.9) *
      corridorFactor;
  } else if (biome === 'cavern') {
    ridge =
      (Math.sin(x * 0.12) * Math.sin(z * 0.12) * 0.75 + Math.cos(x * 0.06) * 0.5) *
      corridorFactor;
  } else {
    // Courtyard is mostly terraced/flat
    ridge = Math.sin(x * 0.08) * Math.cos(z * 0.08) * 0.25 * corridorFactor;
  }

  // Natural perimeter rise beyond play radius
  const rim =
    distFromCenter > WORLD_PLAY_RADIUS - 4
      ? Math.pow((distFromCenter - (WORLD_PLAY_RADIUS - 4)) * 0.22, 1.6)
      : 0;

  return ridge * pathMask + rim;
}

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0.016;
  return Math.min(rawDt, 0.05);
}

export function resolveCircleCollisions(
  pos: { x: number; z: number },
  playerRadius: number,
  obstacles: ObstacleCircle[],
  maxRadius = WORLD_PLAY_RADIUS - 2,
): { x: number; z: number } {
  let nx = pos.x;
  let nz = pos.z;

  for (const obs of obstacles) {
    const dx = nx - obs.x;
    const dz = nz - obs.z;
    const minDist = playerRadius + obs.radius;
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
    }
  }

  // Keep player inside outer natural boundary
  const radial = Math.hypot(nx, nz);
  if (radial > maxRadius) {
    const scale = maxRadius / radial;
    nx *= scale;
    nz *= scale;
  }

  return { x: nx, z: nz };
}

export function createWorldRelics(biome: BiomeId): RelicState[] {
  const coords: Array<[number, number]> = [
    [-14, 4],
    [15, 2],
    [-18, -14],
    [17, -16],
    [0, -9],
  ];
  return coords.map(([x, z], idx) => ({
    id: idx + 1,
    x,
    y: groundHeightAt(x, z, biome) + 1.25,
    z,
    collected: false,
  }));
}

export function createWorldSentinels(biome: BiomeId): SentinelSpec[] {
  const specs: Array<{ archetype: SentinelArchetype; x: number; z: number; hp: number }> = [
    { archetype: 'chaser', x: -12, z: -4, hp: 2 },
    { archetype: 'orbiter', x: 13, z: -6, hp: 3 },
    { archetype: 'turret', x: 0, z: -18, hp: 3 },
    { archetype: 'chaser', x: 16, z: -20, hp: 2 },
    { archetype: 'orbiter', x: -16, z: -22, hp: 3 },
  ];
  return specs.map((item, idx) => ({
    id: idx + 1,
    archetype: item.archetype,
    x: item.x,
    z: item.z,
    hp: item.hp,
    maxHp: item.hp,
    radius: item.archetype === 'turret' ? 1.15 : 0.85,
  }));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function blendHex(hexA: string, hexB: string, t: number): string {
  const parse = (hex: string) => {
    const clean = hex.replace('#', '');
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  return rgbToHex(
    r1 + (r2 - r1) * t,
    g1 + (g2 - g1) * t,
    b1 + (b2 - b1) * t,
  );
}

export function buildBlueprintFromInputs(params: {
  prompt: string;
  imageUrl: string;
  presetId?: string;
  worldTitle?: string;
  sampledPalette?: Partial<SampledPalette>;
  imageRegions?: ImageRegionSample[];
}): WorldGameBlueprint {
  const biome = inferBiomeFromPrompt(params.prompt, params.presetId);
  const basePalette = DEFAULT_PALETTES[biome];
  const palette: SampledPalette = {
    skyTop: params.sampledPalette?.skyTop ?? basePalette.skyTop,
    skyHorizon: params.sampledPalette?.skyHorizon ?? basePalette.skyHorizon,
    groundPrimary: params.sampledPalette?.groundPrimary ?? basePalette.groundPrimary,
    groundSecondary: params.sampledPalette?.groundSecondary ?? basePalette.groundSecondary,
    accent: params.sampledPalette?.accent ?? basePalette.accent,
    waterColor: params.sampledPalette?.waterColor ?? basePalette.waterColor,
    fogColor: params.sampledPalette?.fogColor ?? basePalette.fogColor,
  };

  const labels: Record<
    BiomeId,
    { relicTitle: string; sentinelTitle: string; objectiveLabel: string; hasWater: boolean }
  > = {
    alpine: {
      relicTitle: 'Amber Waystones',
      sentinelTitle: 'Timber Sentinels',
      objectiveLabel: 'Recover 5 Amber Waystones and awaken the Ridge Sanctuary',
      hasWater: false,
    },
    courtyard: {
      relicTitle: 'Lantern Seals',
      sentinelTitle: 'Stone Wardens',
      objectiveLabel: 'Gather 5 Lantern Seals and unlock the Courtyard Gate',
      hasWater: true,
    },
    coastal: {
      relicTitle: 'Tide Beacons',
      sentinelTitle: 'Gale Constructs',
      objectiveLabel: 'Collect 5 Tide Beacons and ignite the Cliffside Lighthouse',
      hasWater: true,
    },
    cavern: {
      relicTitle: 'Luminous Cores',
      sentinelTitle: 'Grotto Watchers',
      objectiveLabel: 'Claim 5 Luminous Cores and open the Tidal Arch',
      hasWater: true,
    },
  };

  const meta = labels[biome];
  const sceneEntities = extractSceneEntitiesFromPrompt(
    params.prompt,
    biome,
    palette.accent,
    params.imageRegions ?? [],
  );

  return {
    title: params.worldTitle?.trim() || 'Generated World',
    biome,
    sourcePrompt: params.prompt.trim(),
    sourceImageUrl: params.imageUrl,
    palette,
    objectiveLabel: meta.objectiveLabel,
    relicTitle: meta.relicTitle,
    sentinelTitle: meta.sentinelTitle,
    totalRelics: 5,
    hasWater: meta.hasWater,
    sceneEntities,
  };
}

export async function sampleImagePaletteFromUrl(
  imageUrl: string,
  biome: BiomeId,
): Promise<SampledPalette> {
  const base = DEFAULT_PALETTES[biome];
  if (typeof document === 'undefined' || !imageUrl) {
    return base;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load error'));
      el.src = imageUrl;
    });

    const w = 32;
    const h = 18;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return base;

    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    const avgBand = (yStart: number, yEnd: number) => {
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let y = yStart; y < yEnd; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count += 1;
        }
      }
      return count > 0 ? rgbToHex(r / count, g / count, b / count) : base.skyTop;
    };

    const skySample = avgBand(0, 5);
    const horizonSample = avgBand(5, 10);
    const groundSample = avgBand(11, h);

    // Find brightest saturated pixel for accent
    let bestSat = -1;
    let accentHex = base.accent;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max > 40 ? (max - min) / max : 0;
      const lum = (r + g + b) / 3;
      if (lum > 70 && lum < 235 && sat > bestSat) {
        bestSat = sat;
        accentHex = rgbToHex(r, g, b);
      }
    }

    const skyTop = blendHex(base.skyTop, skySample, 0.55);
    const skyHorizon = blendHex(base.skyHorizon, horizonSample, 0.6);
    const groundPrimary = blendHex(base.groundPrimary, groundSample, 0.55);
    const groundSecondary = blendHex(groundPrimary, base.groundSecondary, 0.45);
    const fogColor = blendHex(skyHorizon, base.fogColor, 0.35);

    return {
      skyTop,
      skyHorizon,
      groundPrimary,
      groundSecondary,
      accent: bestSat > 0.25 ? blendHex(accentHex, base.accent, 0.35) : base.accent,
      waterColor: base.waterColor,
      fogColor,
    };
  } catch {
    return base;
  }
}
