import type { GenieKeyInput } from './worldLogic';

export type HudMotionMode = 'idle' | 'travel' | 'look' | 'steer';

export interface MotionBlurState {
  isMoving: boolean;
  mode: HudMotionMode;
  intensity: number;
  blurPx: number;
  scale: number;
  streakOpacity: number;
}

export type CardinalDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface CompassOrientation {
  headingDeg: number;
  bearingDeg: number;
  cardinal: CardinalDirection;
  dialRotationDeg: number;
}

const CARDINAL_SECTORS: readonly CardinalDirection[] = [
  'N',
  'NE',
  'E',
  'SE',
  'S',
  'SW',
  'W',
  'NW',
];

const TRANSLATION_KEYS: readonly GenieKeyInput[] = ['key_w', 'key_a', 'key_s', 'key_d'];
const LOOK_KEYS: readonly GenieKeyInput[] = [
  'arrow_up',
  'arrow_down',
  'arrow_left',
  'arrow_right',
];

export function computeMotionBlurState(params: {
  isPlaying: boolean;
  activeKeys: ReadonlySet<GenieKeyInput>;
  activeSteerLabel: string | null;
}): MotionBlurState {
  if (!params.isPlaying) {
    return {
      isMoving: false,
      mode: 'idle',
      intensity: 0,
      blurPx: 0,
      scale: 1,
      streakOpacity: 0,
    };
  }

  let translationCount = 0;
  for (const key of TRANSLATION_KEYS) {
    if (params.activeKeys.has(key)) translationCount += 1;
  }

  let lookCount = 0;
  for (const key of LOOK_KEYS) {
    if (params.activeKeys.has(key)) lookCount += 1;
  }

  const hasSteer = Boolean(params.activeSteerLabel && params.activeSteerLabel.trim().length > 0);
  const hasForward = params.activeKeys.has('key_w');

  if (translationCount > 0) {
    const combinedBoost = lookCount > 0 || hasSteer || translationCount > 1;
    const blurPx = combinedBoost ? 1.85 : hasForward ? 1.55 : 1.3;
    const scale = hasForward ? 1.036 : 1.024;
    const intensity = combinedBoost ? 1 : 0.85;
    return {
      isMoving: true,
      mode: 'travel',
      intensity,
      blurPx,
      scale,
      streakOpacity: combinedBoost ? 0.78 : 0.64,
    };
  }

  if (lookCount > 0) {
    return {
      isMoving: true,
      mode: 'look',
      intensity: 0.45,
      blurPx: 0.75,
      scale: 1.014,
      streakOpacity: 0.34,
    };
  }

  if (hasSteer) {
    return {
      isMoving: true,
      mode: 'steer',
      intensity: 0.5,
      blurPx: 0.85,
      scale: 1.018,
      streakOpacity: 0.42,
    };
  }

  return {
    isMoving: false,
    mode: 'idle',
    intensity: 0,
    blurPx: 0,
    scale: 1,
    streakOpacity: 0,
  };
}

export function composeVideoFilter(
  baseMoodFilter: string,
  motion: MotionBlurState,
): string {
  const cleanMood = baseMoodFilter.trim();
  const hasMood = cleanMood.length > 0 && cleanMood !== 'none';

  if (!motion.isMoving || motion.blurPx <= 0) {
    return hasMood ? cleanMood : 'none';
  }

  const blurClause = `blur(${motion.blurPx.toFixed(2)}px)`;
  return hasMood ? `${cleanMood} ${blurClause}` : blurClause;
}

export function computeCompassOrientation(headingRad: number): CompassOrientation {
  const safeRad = Number.isFinite(headingRad) ? headingRad : 0;
  const headingDeg = (safeRad * 180) / Math.PI;
  const normalized = ((headingDeg % 360) + 360) % 360;
  const bearingDeg = Math.round(normalized) % 360;
  const sectorIndex = Math.floor(((normalized + 22.5) % 360) / 45);
  const cardinal = CARDINAL_SECTORS[sectorIndex] ?? 'N';

  return {
    headingDeg,
    bearingDeg,
    cardinal,
    dialRotationDeg: -headingDeg,
  };
}
