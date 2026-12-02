export type GenieKeyInput =
  | 'key_w'
  | 'key_a'
  | 'key_s'
  | 'key_d'
  | 'arrow_up'
  | 'arrow_down'
  | 'arrow_left'
  | 'arrow_right';

export interface QuickSteerAction {
  code: 'KeyE' | 'KeyQ' | 'KeyR' | 'Space';
  keyLabel: string;
  label: string;
  steeringText: string;
}

export interface WorldPreset {
  id: string;
  title: string;
  terrain: string;
  imageUrl: string;
  prompt: string;
  quickSteers: QuickSteerAction[];
}

export interface WorldSetupPayload {
  event_type: 'world_setup';
  world_prompt: {
    text: string;
  };
  reference_image?: {
    mime_type: string;
    data: string;
  };
}

export interface BuildWorldSetupResult {
  ok: boolean;
  payload?: WorldSetupPayload;
  byteSize: number;
  error?: string;
}

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export const SESSION_MAX_SECONDS = 120;
export const MAX_WORLD_SETUP_BYTES = 65_536;
export const MAX_REFERENCE_IMAGE_BYTES = 45 * 1024;

export const DEFAULT_QUICK_STEERS: QuickSteerAction[] = [
  {
    code: 'KeyE',
    keyLabel: 'E',
    label: 'Golden Sun',
    steeringText: 'Warm low golden afternoon sunlight breaks across the horizon with crisp shadows.',
  },
  {
    code: 'KeyQ',
    keyLabel: 'Q',
    label: 'Rolling Mist',
    steeringText: 'Cool valley mist drifts slowly across the ground ahead with gentle breeze rustling.',
  },
  {
    code: 'KeyR',
    keyLabel: 'R',
    label: 'Brisk Pace',
    steeringText: 'Steady brisk walking stride forward with rhythmic crunching footsteps beneath.',
  },
  {
    code: 'Space',
    keyLabel: 'Space',
    label: 'Rain Shower',
    steeringText: 'Light rain begins falling with crisp droplets tapping on nearby leaves and stone.',
  },
];

export const CURATED_WORLDS: WorldPreset[] = [
  {
    id: 'alpine-ridge',
    title: 'Timberline Ridge',
    terrain: 'Highland Forest · Pine Trail',
    imageUrl: '/src/assets/images/world_alpine_ridge_1796215225711.jpg',
    prompt:
      'Continuous first-person walking POV moving forward along a mossy pine forest ridge trail toward distant jagged alpine peaks. Warm morning light filters through cedar needles while pine cones and dry twigs crunch underfoot in a light mountain breeze.',
    quickSteers: [
      {
        code: 'KeyE',
        keyLabel: 'E',
        label: 'Sunbreak',
        steeringText: 'Bright sunbeams pierce through the cedar canopy warming the mossy trail ahead.',
      },
      {
        code: 'KeyQ',
        keyLabel: 'Q',
        label: 'Alpine Fog',
        steeringText: 'Silvery mountain mist rolls between the pine trunks with crisp wind in the needles.',
      },
      {
        code: 'KeyR',
        keyLabel: 'R',
        label: 'Ridge Wind',
        steeringText: 'Gusting alpine breeze sways branches overhead as gravel crunches underfoot.',
      },
      {
        code: 'Space',
        keyLabel: 'Space',
        label: 'Dusk Glow',
        steeringText: 'Alpenglow turns the distant snowy peaks rose gold as shadows lengthen across the ridge.',
      },
    ],
  },
  {
    id: 'kyoto-courtyard',
    title: 'Moss Garden Walk',
    terrain: 'Cedar Courtyard · Stepping Stones',
    imageUrl: '/src/assets/images/world_kyoto_courtyard_1796215226254.jpg',
    prompt:
      'Continuous first-person walking POV stepping smoothly along damp granite stones inside a quiet wooden courtyard garden lined with vibrant green moss and maple trees. Soft rain taps on cedar eaves and gravel shifts subtly under each step.',
    quickSteers: [
      {
        code: 'KeyE',
        keyLabel: 'E',
        label: 'Clear Skies',
        steeringText: 'Clouds part overhead casting soft warm sunlight onto wet moss and cedar planks.',
      },
      {
        code: 'KeyQ',
        keyLabel: 'Q',
        label: 'Warm Lanterns',
        steeringText: 'Paper lanterns along the wooden veranda glow warmly in gathering twilight.',
      },
      {
        code: 'KeyR',
        keyLabel: 'R',
        label: 'Maple Breeze',
        steeringText: 'A gentle breeze shakes crimson maple leaves drifting onto the wet stepping stones.',
      },
      {
        code: 'Space',
        keyLabel: 'Space',
        label: 'Soft Rain',
        steeringText: 'Steady gentle rainfall patters cleanly onto tiled roofs, stone basins, and foliage.',
      },
    ],
  },
  {
    id: 'coastal-cliff',
    title: 'Headland Path',
    terrain: 'Limestone Cliff · Ocean Swells',
    imageUrl: '/src/assets/images/world_coastal_cliff_1796215224752.jpg',
    prompt:
      'Continuous first-person POV walking steadily along a dusty limestone cliffside path beside deep blue ocean swells and distant sea stacks. Coastal wind rustles wild cliffside grass while waves crash against the rocks below and pebbles crunch beneath shoes.',
    quickSteers: [
      {
        code: 'KeyE',
        keyLabel: 'E',
        label: 'Sunset Gold',
        steeringText: 'Warm sunset light illuminates the sea spray and limestone cliffs in rich amber.',
      },
      {
        code: 'KeyQ',
        keyLabel: 'Q',
        label: 'Rising Surf',
        steeringText: 'Larger Atlantic swells surge against the base of the sea stacks sending white spray upward.',
      },
      {
        code: 'KeyR',
        keyLabel: 'R',
        label: 'Sea Breeze',
        steeringText: 'Brisk salt wind sweeps across the coastal grasses as seabirds glide overhead.',
      },
      {
        code: 'Space',
        keyLabel: 'Space',
        label: 'Storm Front',
        steeringText: 'Dark dramatic sea clouds roll across the horizon over churning steel-blue swells.',
      },
    ],
  },
  {
    id: 'sea-cavern',
    title: 'Tidal Grotto',
    terrain: 'Limestone Cavern · Shallow Water',
    imageUrl: '/src/assets/images/world_sea_cavern_1796215224853.jpg',
    prompt:
      'Continuous first-person POV wading slowly forward along a shallow stone ledge inside a vast vaulted coastal limestone cavern toward a sunlit ocean arch. Aquamarine water ripples brightly onto wet rock walls with crisp splashes and resonant cave drips.',
    quickSteers: [
      {
        code: 'KeyE',
        keyLabel: 'E',
        label: 'Sun Arch',
        steeringText: 'Bright midday sunlight floods through the cavern mouth turning the water vivid turquoise.',
      },
      {
        code: 'KeyQ',
        keyLabel: 'Q',
        label: 'Tide Surge',
        steeringText: 'Gentle ocean swells wash higher over the stone ledge with crisp water splashes.',
      },
      {
        code: 'KeyR',
        keyLabel: 'R',
        label: 'Deep Echo',
        steeringText: 'Water drips briskly from high stalactites echoing across the damp limestone vault.',
      },
      {
        code: 'Space',
        keyLabel: 'Space',
        label: 'Twilight Blue',
        steeringText: 'Deep twilight blue settles over the sea entrance as water caustics shimmer on the ceiling.',
      },
    ],
  },
];

export function mapKeyToGenieInput(code: string): GenieKeyInput | null {
  switch (code) {
    case 'KeyW':
      return 'key_w';
    case 'KeyA':
      return 'key_a';
    case 'KeyS':
      return 'key_s';
    case 'KeyD':
      return 'key_d';
    case 'ArrowUp':
      return 'arrow_up';
    case 'ArrowDown':
      return 'arrow_down';
    case 'ArrowLeft':
      return 'arrow_left';
    case 'ArrowRight':
      return 'arrow_right';
    default:
      return null;
  }
}

export function mapKeyToQuickSteer(
  code: string,
  quickSteers: QuickSteerAction[],
): QuickSteerAction | null {
  return quickSteers.find((item) => item.code === code) ?? null;
}

export function formatSessionTimer(remainingSeconds: number): string {
  const clamped = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export type InGameTimeLabel = 'Morning' | 'Noon' | 'Evening' | 'Midnight';

export interface InGameClockState {
  phaseLabel: InGameTimeLabel;
  clockText: string;
}

export function formatInGameClock(elapsedSeconds: number): InGameClockState {
  const safe = Number.isFinite(elapsedSeconds) ? Math.max(0, Math.floor(elapsedSeconds)) : 0;
  const cycleSec = safe % SESSION_MAX_SECONDS;
  const phaseLabel: InGameTimeLabel =
    cycleSec < 30
      ? 'Morning'
      : cycleSec < 60
        ? 'Noon'
        : cycleSec < 90
          ? 'Evening'
          : 'Midnight';

  const totalMinutes =
    (6 * 60 + Math.floor((cycleSec / SESSION_MAX_SECONDS) * 24 * 60)) % 1440;
  const hour = Math.floor(totalMinutes / 60);
  const min = totalMinutes % 60;
  return {
    phaseLabel,
    clockText: `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
  };
}

export function computeCoverCropRect(
  srcWidth: number,
  srcHeight: number,
  targetAspect = 16 / 9,
): CoverCropRect {
  if (srcWidth <= 0 || srcHeight <= 0 || targetAspect <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(1, srcWidth), sh: Math.max(1, srcHeight) };
  }
  const srcAspect = srcWidth / srcHeight;
  if (Math.abs(srcAspect - targetAspect) < 0.001) {
    return { sx: 0, sy: 0, sw: srcWidth, sh: srcHeight };
  }
  if (srcAspect > targetAspect) {
    const sw = Math.round(srcHeight * targetAspect);
    const sx = Math.round((srcWidth - sw) / 2);
    return { sx, sy: 0, sw, sh: srcHeight };
  }
  const sh = Math.round(srcWidth / targetAspect);
  const sy = Math.round((srcHeight - sh) / 2);
  return { sx: 0, sy, sw: srcWidth, sh };
}

export function estimateBase64DecodedBytes(base64: string): number {
  const clean = base64.replace(/[\r\n=]/g, '');
  return Math.floor((clean.length * 3) / 4);
}

export function buildWorldSetupPayload(params: {
  prompt: string;
  referenceImageBase64?: string | null;
  referenceImageMimeType?: string | null;
}): BuildWorldSetupResult {
  const trimmedPrompt = params.prompt.trim();
  const hasImage = Boolean(params.referenceImageBase64 && params.referenceImageBase64.trim());

  if (!trimmedPrompt && !hasImage) {
    return {
      ok: false,
      byteSize: 0,
      error: 'Describe a scene or upload a reference photo before entering a world.',
    };
  }

  const effectivePrompt =
    trimmedPrompt ||
    'Continuous first-person POV stepping forward smoothly into this photographed environment with natural ambient acoustics and realistic physical footsteps.';

  const payload: WorldSetupPayload = {
    event_type: 'world_setup',
    world_prompt: {
      text: effectivePrompt,
    },
  };

  if (hasImage && params.referenceImageBase64) {
    const cleanBase64 = params.referenceImageBase64.trim();
    const rawBytes = estimateBase64DecodedBytes(cleanBase64);
    if (rawBytes > MAX_REFERENCE_IMAGE_BYTES) {
      return {
        ok: false,
        byteSize: rawBytes,
        error: `Reference image is ${(rawBytes / 1024).toFixed(1)} KB after encoding, exceeding the 45 KB WebRTC limit.`,
      };
    }

    payload.reference_image = {
      mime_type: params.referenceImageMimeType || 'image/jpeg',
      data: cleanBase64,
    };
  }

  const serialized = JSON.stringify(payload);
  const byteSize = new TextEncoder().encode(serialized).length;

  if (byteSize >= MAX_WORLD_SETUP_BYTES) {
    return {
      ok: false,
      byteSize,
      error: `World setup payload (${(byteSize / 1024).toFixed(1)} KB) exceeds the 64 KB WebRTC DataChannel limit.`,
    };
  }

  return {
    ok: true,
    payload,
    byteSize,
  };
}
