export interface AtmosphereTargets {
  fogDensity: number;
  sunIntensity: number;
  exposure: number;
  sunColorHex: number;
  fogTintHex: number | null;
  paceMultiplier: number;
}

export function createDefaultAtmosphereTargets(): AtmosphereTargets {
  return {
    fogDensity: 0.011,
    sunIntensity: 1.55,
    exposure: 1.1,
    sunColorHex: 0xfff1d6,
    fogTintHex: null,
    paceMultiplier: 1.0,
  };
}

export function applyAtmosphereSteerText(
  current: AtmosphereTargets,
  text: string,
): AtmosphereTargets {
  const lower = text.trim().toLowerCase();
  if (!lower) return current;

  const next: AtmosphereTargets = { ...current };

  if (/\b(sun|golden|warm|alpenglow|sunset|amber|sunbreak|clear)\b/.test(lower)) {
    next.sunColorHex = 0xffcb80;
    next.sunIntensity = 1.85;
    next.exposure = 1.18;
    next.fogDensity = 0.0085;
    next.fogTintHex = 0xd9a773;
  }

  if (/\b(mist|fog|cloud|haze|overcast)\b/.test(lower)) {
    next.fogDensity = 0.025;
    next.sunIntensity = 1.15;
    next.exposure = 1.02;
    next.fogTintHex = 0x9fb2c7;
  }

  if (/\b(rain|storm|surf|squall|shower)\b/.test(lower)) {
    next.fogDensity = 0.022;
    next.sunColorHex = 0x9cc0e6;
    next.sunIntensity = 1.05;
    next.exposure = 0.96;
    next.fogTintHex = 0x556c86;
  }

  if (/\b(dusk|twilight|night|midnight|lantern|glow|dark|moon)\b/.test(lower)) {
    next.fogDensity = 0.016;
    next.sunColorHex = 0x8ea8ff;
    next.sunIntensity = 0.72;
    next.exposure = 0.92;
    next.fogTintHex = 0x1c2540;
  }

  if (/\b(brisk|fast|sprint|run|wind|gust|dash)\b/.test(lower)) {
    next.paceMultiplier = 1.45;
  } else if (/\b(slow|linger|calm|pause|quiet|gentle)\b/.test(lower)) {
    next.paceMultiplier = 0.78;
  }

  return next;
}
