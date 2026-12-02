import type { GenieKeyInput } from './worldLogic';

export interface SteerWaypoint {
  x: number;
  z: number;
  kind: 'origin' | 'steer' | 'move';
  label?: string;
}

export interface SteerMinimapState {
  x: number;
  z: number;
  headingRad: number; // 0 = facing North (-Z), +PI/2 = East (+X), -PI/2 = West (-X)
  trail: SteerWaypoint[];
  steerCount: number;
  lastSteerSummary: string | null;
}

export interface ParsedSteerDelta {
  deltaHeadingRad: number;
  forwardDist: number;
  strafeDist: number;
  summary: string;
}

const MAX_TRAIL_POINTS = 64;
const MINIMAP_WORLD_RADIUS = 50;

export function createInitialSteerMinimapState(): SteerMinimapState {
  return {
    x: 0,
    z: 0,
    headingRad: 0,
    trail: [{ x: 0, z: 0, kind: 'origin', label: 'Start' }],
    steerCount: 0,
    lastSteerSummary: null,
  };
}

export function parseSteerCommand(text: string): ParsedSteerDelta {
  const lower = text.trim().toLowerCase();
  let deltaHeadingRad = 0;
  let forwardDist = 4.2;
  let strafeDist = 0;

  // Directional turns
  if (/\b(left|west|port)\b/.test(lower)) {
    deltaHeadingRad -= Math.PI / 5; // -36 deg
    strafeDist -= 2.2;
  }
  if (/\b(right|east|starboard)\b/.test(lower)) {
    deltaHeadingRad += Math.PI / 5; // +36 deg
    strafeDist += 2.2;
  }
  if (/\b(turn around|u-turn|reverse|behind)\b/.test(lower)) {
    deltaHeadingRad += Math.PI;
    forwardDist = 3.0;
  } else if (/\b(back|backward|retreat|south)\b/.test(lower)) {
    forwardDist = -3.8;
  }

  // Pace & distance modifiers
  if (/\b(brisk|fast|sprint|run|surge|dash|climb|ridge|rush)\b/.test(lower)) {
    forwardDist = forwardDist >= 0 ? 7.2 : -6.0;
  } else if (/\b(slow|linger|pause|rest|calm|mist|fog|rain|sun|dusk|glow|lantern)\b/.test(lower)) {
    forwardDist = Math.sign(forwardDist) * 2.0;
  }

  const trimmed = text.trim();
  const summary = trimmed.length > 26 ? `${trimmed.slice(0, 25)}…` : trimmed;
  return {
    deltaHeadingRad,
    forwardDist,
    strafeDist,
    summary,
  };
}

function clampToWorld(x: number, z: number): { x: number; z: number } {
  const mag = Math.hypot(x, z);
  if (mag <= MINIMAP_WORLD_RADIUS) return { x, z };
  const scale = MINIMAP_WORLD_RADIUS / mag;
  return { x: x * scale, z: z * scale };
}

export function applySteerCommandToMinimap(
  state: SteerMinimapState,
  text: string,
  label?: string,
): SteerMinimapState {
  const trimmed = text.trim();
  if (!trimmed) return state;

  const parsed = parseSteerCommand(trimmed);
  const nextHeading = state.headingRad + parsed.deltaHeadingRad;
  // Heading 0 points North (-Z on screen up); +heading rotates clockwise toward East (+X)
  const sinH = Math.sin(nextHeading);
  const cosH = Math.cos(nextHeading);

  const dx = sinH * parsed.forwardDist + cosH * parsed.strafeDist;
  const dz = -cosH * parsed.forwardDist + sinH * parsed.strafeDist;
  const clamped = clampToWorld(state.x + dx, state.z + dz);

  const nextTrail = [
    ...state.trail,
    {
      x: Number(clamped.x.toFixed(2)),
      z: Number(clamped.z.toFixed(2)),
      kind: 'steer' as const,
      label: label?.trim() || parsed.summary,
    },
  ].slice(-MAX_TRAIL_POINTS);

  return {
    x: clamped.x,
    z: clamped.z,
    headingRad: nextHeading,
    trail: nextTrail,
    steerCount: state.steerCount + 1,
    lastSteerSummary: label?.trim() || parsed.summary,
  };
}

export function stepMinimapMovement(
  state: SteerMinimapState,
  activeKeys: Set<GenieKeyInput>,
  dtSeconds: number,
): SteerMinimapState {
  if (activeKeys.size === 0 || !Number.isFinite(dtSeconds) || dtSeconds <= 0) {
    return state;
  }
  const dt = Math.min(0.1, dtSeconds);
  let nextHeading = state.headingRad;
  if (activeKeys.has('arrow_left')) nextHeading -= 1.55 * dt;
  if (activeKeys.has('arrow_right')) nextHeading += 1.55 * dt;

  const forward = (activeKeys.has('key_w') ? 1 : 0) - (activeKeys.has('key_s') ? 1 : 0);
  const strafe = (activeKeys.has('key_d') ? 1 : 0) - (activeKeys.has('key_a') ? 1 : 0);

  if (forward === 0 && strafe === 0 && nextHeading === state.headingRad) {
    return state;
  }

  const speed = 5.4;
  const sinH = Math.sin(nextHeading);
  const cosH = Math.cos(nextHeading);
  const mag = Math.hypot(forward, strafe);
  let nx = state.x;
  let nz = state.z;

  if (mag > 0) {
    const nf = forward / mag;
    const ns = strafe / mag;
    nx += (sinH * nf + cosH * ns) * speed * dt;
    nz += (-cosH * nf + sinH * ns) * speed * dt;
  }

  const clamped = clampToWorld(nx, nz);
  const last = state.trail[state.trail.length - 1];
  const distFromLast = last ? Math.hypot(clamped.x - last.x, clamped.z - last.z) : 999;

  const nextTrail =
    distFromLast >= 1.6
      ? [
          ...state.trail,
          {
            x: Number(clamped.x.toFixed(2)),
            z: Number(clamped.z.toFixed(2)),
            kind: 'move' as const,
          },
        ].slice(-MAX_TRAIL_POINTS)
      : state.trail;

  return {
    ...state,
    x: clamped.x,
    z: clamped.z,
    headingRad: nextHeading,
    trail: nextTrail,
  };
}

export function syncMinimapFromExplorer(
  state: SteerMinimapState,
  telemetry: { relX: number; relZ: number; headingRad: number },
): SteerMinimapState {
  const clamped = clampToWorld(telemetry.relX, telemetry.relZ);
  const last = state.trail[state.trail.length - 1];
  const distFromLast = last ? Math.hypot(clamped.x - last.x, clamped.z - last.z) : 999;

  const nextTrail =
    distFromLast >= 1.6
      ? [
          ...state.trail,
          {
            x: Number(clamped.x.toFixed(2)),
            z: Number(clamped.z.toFixed(2)),
            kind: 'move' as const,
          },
        ].slice(-MAX_TRAIL_POINTS)
      : state.trail;

  return {
    ...state,
    x: clamped.x,
    z: clamped.z,
    headingRad: telemetry.headingRad,
    trail: nextTrail,
  };
}
