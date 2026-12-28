import { VERTEX_FLOATS } from './voxelSceneBuilder';

// Pokémon Emerald weather IDs (pokeemerald/include/constants/weather.h)
export const WEATHER_NONE = 0;
export const WEATHER_SUNNY_CLOUDS = 1;
export const WEATHER_SUNNY = 2;
export const WEATHER_RAIN = 3;
export const WEATHER_SNOW = 4;
export const WEATHER_RAIN_THUNDERSTORM = 5;
export const WEATHER_FOG_HORIZONTAL = 6;
export const WEATHER_VOLCANIC_ASH = 7;
export const WEATHER_SANDSTORM = 8;
export const WEATHER_FOG_DIAGONAL = 9;
export const WEATHER_UNDERWATER = 10;
export const WEATHER_SHADE = 11;
export const WEATHER_DROUGHT = 12;
export const WEATHER_DOWNPOUR = 13;
export const WEATHER_UNDERWATER_BUBBLES = 14;
export const WEATHER_ABNORMAL = 15;
export const WEATHER_ROUTE119_CYCLE = 20;
export const WEATHER_ROUTE123_CYCLE = 21;

export type WeatherParticleKind =
  | 'none'
  | 'rain'
  | 'heavyRain'
  | 'sandstorm'
  | 'ash'
  | 'snow'
  | 'bubbles'
  | 'dust'
  | 'sunMotes';

export interface WeatherProfile {
  skyTop: [number, number, number];
  skyMid: [number, number, number];
  skyBot: [number, number, number];
  fogColor: [number, number, number];
  sunColor: [number, number, number];
  ambientColor: [number, number, number];
  fogStart: number;
  fogEnd: number;
  breeze: number;
  particleKind: WeatherParticleKind;
  particleColor: [number, number, number, number];
  particleCount: number;
  hasLightning: boolean;
}

export const WEATHER_VERTS_PER_PARTICLE = 6;
export const WEATHER_FLOATS_PER_PARTICLE = WEATHER_VERTS_PER_PARTICLE * VERTEX_FLOATS;
export const MAX_WEATHER_PARTICLES = 240;

const TWO_PI = Math.PI * 2;

// Pre-allocated static weather profiles so getWeatherProfile is zero-GC.
const PROFILE_CLEAR_OUTDOOR: WeatherProfile = {
  skyTop: [0.16, 0.42, 0.78],
  skyMid: [0.32, 0.60, 0.86],
  skyBot: [0.58, 0.75, 0.86],
  fogColor: [0.58, 0.75, 0.86],
  sunColor: [1.0, 0.94, 0.80],
  ambientColor: [0.73, 0.74, 0.71],
  fogStart: 16.0,
  fogEnd: 40.0,
  breeze: 1.0,
  particleKind: 'none',
  particleColor: [1.0, 1.0, 1.0, 0.0],
  particleCount: 0,
  hasLightning: false,
};

const PROFILE_SUNNY_CLOUDS: WeatherProfile = {
  skyTop: [0.18, 0.45, 0.80],
  skyMid: [0.36, 0.64, 0.88],
  skyBot: [0.62, 0.78, 0.89],
  fogColor: [0.62, 0.78, 0.89],
  sunColor: [1.0, 0.95, 0.82],
  ambientColor: [0.75, 0.76, 0.73],
  fogStart: 16.0,
  fogEnd: 40.0,
  breeze: 1.05,
  particleKind: 'sunMotes',
  particleColor: [1.0, 0.97, 0.82, 0.30],
  particleCount: 32,
  hasLightning: false,
};

const PROFILE_SUNNY: WeatherProfile = {
  skyTop: [0.16, 0.42, 0.78],
  skyMid: [0.32, 0.60, 0.86],
  skyBot: [0.58, 0.75, 0.86],
  fogColor: [0.58, 0.75, 0.86],
  sunColor: [1.0, 0.96, 0.84],
  ambientColor: [0.76, 0.76, 0.72],
  fogStart: 17.0,
  fogEnd: 42.0,
  breeze: 0.9,
  particleKind: 'sunMotes',
  particleColor: [1.0, 0.96, 0.76, 0.36],
  particleCount: 42,
  hasLightning: false,
};

const PROFILE_DROUGHT: WeatherProfile = {
  skyTop: [0.24, 0.46, 0.78],
  skyMid: [0.56, 0.68, 0.78],
  skyBot: [0.84, 0.78, 0.64],
  fogColor: [0.82, 0.75, 0.60],
  sunColor: [1.0, 0.88, 0.64],
  ambientColor: [0.84, 0.78, 0.66],
  fogStart: 14.0,
  fogEnd: 36.0,
  breeze: 0.65,
  particleKind: 'sunMotes',
  particleColor: [1.0, 0.86, 0.52, 0.44],
  particleCount: 56,
  hasLightning: false,
};

const PROFILE_RAIN: WeatherProfile = {
  skyTop: [0.20, 0.30, 0.44],
  skyMid: [0.34, 0.44, 0.58],
  skyBot: [0.50, 0.60, 0.69],
  fogColor: [0.47, 0.57, 0.66],
  sunColor: [0.70, 0.76, 0.84],
  ambientColor: [0.60, 0.66, 0.74],
  fogStart: 7.0,
  fogEnd: 20.0,
  breeze: 1.35,
  particleKind: 'rain',
  particleColor: [0.76, 0.88, 1.0, 0.62],
  particleCount: 140,
  hasLightning: false,
};

const PROFILE_THUNDERSTORM: WeatherProfile = {
  skyTop: [0.11, 0.16, 0.26],
  skyMid: [0.22, 0.29, 0.40],
  skyBot: [0.36, 0.44, 0.54],
  fogColor: [0.34, 0.42, 0.52],
  sunColor: [0.54, 0.62, 0.74],
  ambientColor: [0.48, 0.54, 0.64],
  fogStart: 5.5,
  fogEnd: 17.5,
  breeze: 1.85,
  particleKind: 'heavyRain',
  particleColor: [0.74, 0.86, 1.0, 0.72],
  particleCount: 210,
  hasLightning: true,
};

const PROFILE_DOWNPOUR: WeatherProfile = {
  skyTop: [0.15, 0.23, 0.36],
  skyMid: [0.27, 0.36, 0.49],
  skyBot: [0.42, 0.52, 0.62],
  fogColor: [0.40, 0.50, 0.60],
  sunColor: [0.60, 0.68, 0.78],
  ambientColor: [0.54, 0.60, 0.70],
  fogStart: 5.5,
  fogEnd: 17.0,
  breeze: 1.75,
  particleKind: 'heavyRain',
  particleColor: [0.78, 0.90, 1.0, 0.74],
  particleCount: 220,
  hasLightning: false,
};

const PROFILE_SNOW: WeatherProfile = {
  skyTop: [0.48, 0.58, 0.72],
  skyMid: [0.66, 0.74, 0.84],
  skyBot: [0.80, 0.86, 0.92],
  fogColor: [0.78, 0.84, 0.90],
  sunColor: [0.88, 0.92, 0.98],
  ambientColor: [0.76, 0.80, 0.86],
  fogStart: 7.0,
  fogEnd: 22.0,
  breeze: 0.75,
  particleKind: 'snow',
  particleColor: [0.96, 0.98, 1.0, 0.85],
  particleCount: 160,
  hasLightning: false,
};

const PROFILE_FOG_HORIZONTAL: WeatherProfile = {
  skyTop: [0.50, 0.60, 0.67],
  skyMid: [0.63, 0.71, 0.75],
  skyBot: [0.73, 0.79, 0.82],
  fogColor: [0.70, 0.76, 0.79],
  sunColor: [0.78, 0.82, 0.84],
  ambientColor: [0.68, 0.72, 0.75],
  fogStart: 4.0,
  fogEnd: 14.0,
  breeze: 0.35,
  particleKind: 'dust',
  particleColor: [0.86, 0.90, 0.94, 0.26],
  particleCount: 52,
  hasLightning: false,
};

const PROFILE_FOG_DIAGONAL: WeatherProfile = {
  skyTop: [0.48, 0.58, 0.66],
  skyMid: [0.61, 0.69, 0.74],
  skyBot: [0.72, 0.78, 0.81],
  fogColor: [0.69, 0.75, 0.78],
  sunColor: [0.76, 0.80, 0.83],
  ambientColor: [0.66, 0.70, 0.74],
  fogStart: 3.5,
  fogEnd: 13.0,
  breeze: 0.45,
  particleKind: 'dust',
  particleColor: [0.85, 0.89, 0.93, 0.28],
  particleCount: 60,
  hasLightning: false,
};

const PROFILE_VOLCANIC_ASH: WeatherProfile = {
  skyTop: [0.34, 0.33, 0.35],
  skyMid: [0.48, 0.46, 0.47],
  skyBot: [0.60, 0.57, 0.56],
  fogColor: [0.56, 0.53, 0.52],
  sunColor: [0.85, 0.74, 0.64],
  ambientColor: [0.64, 0.61, 0.60],
  fogStart: 5.5,
  fogEnd: 17.5,
  breeze: 0.85,
  particleKind: 'ash',
  particleColor: [0.88, 0.86, 0.84, 0.72],
  particleCount: 150,
  hasLightning: false,
};

const PROFILE_SANDSTORM: WeatherProfile = {
  skyTop: [0.56, 0.44, 0.26],
  skyMid: [0.70, 0.58, 0.36],
  skyBot: [0.80, 0.69, 0.48],
  fogColor: [0.76, 0.65, 0.44],
  sunColor: [0.94, 0.80, 0.56],
  ambientColor: [0.74, 0.66, 0.54],
  fogStart: 4.5,
  fogEnd: 16.0,
  breeze: 2.0,
  particleKind: 'sandstorm',
  particleColor: [0.86, 0.72, 0.48, 0.68],
  particleCount: 190,
  hasLightning: false,
};

const PROFILE_SHADE: WeatherProfile = {
  // Emerald's live BG palette already dims tiles under WEATHER_SHADE; keep lighting bright so woods stay readable.
  skyTop: [0.24, 0.44, 0.40],
  skyMid: [0.36, 0.56, 0.48],
  skyBot: [0.50, 0.64, 0.56],
  fogColor: [0.46, 0.58, 0.50],
  sunColor: [0.96, 1.0, 0.88],
  ambientColor: [0.94, 0.98, 0.92],
  fogStart: 12.0,
  fogEnd: 30.0,
  breeze: 0.75,
  particleKind: 'none',
  particleColor: [0.88, 0.96, 0.78, 0.0],
  particleCount: 0,
  hasLightning: false,
};

const PROFILE_ABNORMAL: WeatherProfile = {
  skyTop: [0.16, 0.18, 0.30],
  skyMid: [0.30, 0.32, 0.44],
  skyBot: [0.48, 0.46, 0.54],
  fogColor: [0.44, 0.44, 0.52],
  sunColor: [0.84, 0.72, 0.66],
  ambientColor: [0.56, 0.54, 0.62],
  fogStart: 6.0,
  fogEnd: 19.0,
  breeze: 1.9,
  particleKind: 'heavyRain',
  particleColor: [0.76, 0.84, 0.98, 0.68],
  particleCount: 180,
  hasLightning: false,
};

const PROFILE_UNDERWATER: WeatherProfile = {
  skyTop: [0.05, 0.22, 0.36],
  skyMid: [0.09, 0.36, 0.50],
  skyBot: [0.16, 0.50, 0.62],
  fogColor: [0.09, 0.36, 0.50],
  sunColor: [0.40, 0.85, 0.95],
  ambientColor: [0.58, 0.76, 0.84],
  fogStart: 4.0,
  fogEnd: 14.5,
  breeze: 0.45,
  particleKind: 'bubbles',
  particleColor: [0.78, 0.94, 1.0, 0.55],
  particleCount: 64,
  hasLightning: false,
};

const PROFILE_UNDERWATER_BUBBLES: WeatherProfile = {
  skyTop: [0.05, 0.22, 0.36],
  skyMid: [0.09, 0.36, 0.50],
  skyBot: [0.16, 0.50, 0.62],
  fogColor: [0.09, 0.36, 0.50],
  sunColor: [0.40, 0.85, 0.95],
  ambientColor: [0.58, 0.76, 0.84],
  fogStart: 4.0,
  fogEnd: 14.5,
  breeze: 0.5,
  particleKind: 'bubbles',
  particleColor: [0.80, 0.95, 1.0, 0.62],
  particleCount: 96,
  hasLightning: false,
};

const PROFILE_CAVE: WeatherProfile = {
  skyTop: [0.12, 0.10, 0.10],
  skyMid: [0.15, 0.13, 0.12],
  skyBot: [0.18, 0.15, 0.13],
  fogColor: [0.16, 0.13, 0.12],
  sunColor: [0.55, 0.50, 0.44],
  ambientColor: [0.58, 0.54, 0.50],
  fogStart: 4.5,
  fogEnd: 18.0,
  breeze: 0.0,
  particleKind: 'dust',
  particleColor: [0.82, 0.76, 0.68, 0.28],
  particleCount: 44,
  hasLightning: false,
};

const PROFILE_INTERIOR: WeatherProfile = {
  skyTop: [0.24, 0.22, 0.20],
  skyMid: [0.26, 0.24, 0.22],
  skyBot: [0.28, 0.26, 0.24],
  fogColor: [0.25, 0.22, 0.19],
  sunColor: [1.0, 0.95, 0.86],
  ambientColor: [0.76, 0.74, 0.70],
  fogStart: 8.0,
  fogEnd: 24.0,
  breeze: 0.0,
  particleKind: 'none',
  particleColor: [1.0, 1.0, 1.0, 0.0],
  particleCount: 0,
  hasLightning: false,
};

/**
 * Resolve sky, fog, lighting, breeze, and particle atmosphere for a Pokémon Emerald
 * WEATHER_* constant and map environment flags.
 */
export function getWeatherProfile(
  weather: number,
  isOutdoor: boolean,
  isCave: boolean,
  isUnderwater: boolean,
): WeatherProfile {
  if (isUnderwater || weather === WEATHER_UNDERWATER || weather === WEATHER_UNDERWATER_BUBBLES) {
    return weather === WEATHER_UNDERWATER_BUBBLES
      ? PROFILE_UNDERWATER_BUBBLES
      : PROFILE_UNDERWATER;
  }

  if (isCave) {
    return PROFILE_CAVE;
  }

  if (!isOutdoor) {
    return PROFILE_INTERIOR;
  }

  switch (weather) {
    case WEATHER_SUNNY_CLOUDS:
    case WEATHER_ROUTE123_CYCLE:
      return PROFILE_SUNNY_CLOUDS;
    case WEATHER_SUNNY:
      return PROFILE_SUNNY;
    case WEATHER_DROUGHT:
      return PROFILE_DROUGHT;
    case WEATHER_RAIN:
    case WEATHER_ROUTE119_CYCLE:
      return PROFILE_RAIN;
    case WEATHER_SNOW:
      return PROFILE_SNOW;
    case WEATHER_RAIN_THUNDERSTORM:
      return PROFILE_THUNDERSTORM;
    case WEATHER_DOWNPOUR:
      return PROFILE_DOWNPOUR;
    case WEATHER_FOG_HORIZONTAL:
      return PROFILE_FOG_HORIZONTAL;
    case WEATHER_FOG_DIAGONAL:
      return PROFILE_FOG_DIAGONAL;
    case WEATHER_VOLCANIC_ASH:
      return PROFILE_VOLCANIC_ASH;
    case WEATHER_SANDSTORM:
      return PROFILE_SANDSTORM;
    case WEATHER_SHADE:
      return PROFILE_SHADE;
    case WEATHER_ABNORMAL:
      return PROFILE_ABNORMAL;
    case WEATHER_NONE:
    default:
      return PROFILE_CLEAR_OUTDOOR;
  }
}

function hash01(index: number, salt: number): number {
  let x = (index + 1) ^ Math.imul(salt + 1, 0x9e3779b9);
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function pulseEnvelope(dt: number, rise: number, decay: number): number {
  if (dt < 0 || dt > rise + decay * 4) return 0;
  if (dt < rise) return dt / rise;
  return Math.exp(-(dt - rise) / decay);
}

/**
 * Compute a deterministic [0, 1] double-flash lightning pulse for thunderstorm weather.
 * Returns 0 for all non-thunderstorm weather IDs or non-finite timestamps.
 */
export function computeLightningFlash(weather: number, timeSec: number): number {
  if (weather !== WEATHER_RAIN_THUNDERSTORM || !Number.isFinite(timeSec)) {
    return 0;
  }
  const period = 6.0;
  const cycle = Math.floor(timeSec / period);
  const localT = timeSec - cycle * period;
  const offset = 0.65 + 1.45 * hash01(cycle | 0, 17);

  const primary = pulseEnvelope(localT - offset, 0.035, 0.085);
  const secondary = 0.72 * pulseEnvelope(localT - (offset + 0.19), 0.025, 0.11);
  return clamp01(primary > secondary ? primary : secondary);
}

function wrapCoord(raw: number, center: number, span: number): number {
  const half = span * 0.5;
  const minBound = center - half;
  const rel = raw - minBound;
  const wrapped = rel - Math.floor(rel / span) * span;
  return minBound + wrapped;
}

/**
 * Populate interleaved 3D billboard/streak particle quads into `out` around the camera.
 * Uses VERTEX_FLOATS (10) per vertex: [x, y, z, nx, ny, nz, u, v, ao, wind].
 * Zero heap allocations per call. Returns the exact number of vertices written.
 */
export function fillWeatherVertices(
  out: Float32Array,
  kind: WeatherParticleKind,
  camX: number,
  camY: number,
  camZ: number,
  rightX: number,
  rightZ: number,
  timeSec: number,
  count: number,
): number {
  if (
    kind === 'none' ||
    !Number.isFinite(count) ||
    count <= 0 ||
    !Number.isFinite(camX) ||
    !Number.isFinite(camY) ||
    !Number.isFinite(camZ) ||
    !Number.isFinite(timeSec)
  ) {
    return 0;
  }

  const maxParticles = Math.floor(out.length / WEATHER_FLOATS_PER_PARTICLE);
  const requested = Math.floor(count);
  const capped = requested < MAX_WEATHER_PARTICLES ? requested : MAX_WEATHER_PARTICLES;
  const actualCount = capped < maxParticles ? capped : maxParticles;
  if (actualCount <= 0) return 0;

  let rx = Number.isFinite(rightX) ? rightX : 1;
  let rz = Number.isFinite(rightZ) ? rightZ : 0;
  const rLen = Math.hypot(rx, rz);
  if (rLen < 1e-6) {
    rx = 1;
    rz = 0;
  } else {
    rx /= rLen;
    rz /= rLen;
  }
  // Billboard normal pointing toward the camera in XZ
  const nx = -rz;
  const ny = 0;
  const nz = rx;

  // Volume and particle behavior parameters selected without allocating
  let spanXZ = 16.0;
  let spanY = 10.0;
  let yOffset = 1.2;

  switch (kind) {
    case 'rain':
      spanXZ = 16.0; spanY = 10.0; yOffset = 1.5;
      break;
    case 'heavyRain':
      spanXZ = 16.0; spanY = 10.0; yOffset = 1.5;
      break;
    case 'sandstorm':
      spanXZ = 15.0; spanY = 7.0; yOffset = 0.5;
      break;
    case 'ash':
      spanXZ = 16.0; spanY = 9.0; yOffset = 1.2;
      break;
    case 'snow':
      spanXZ = 16.0; spanY = 9.0; yOffset = 1.2;
      break;
    case 'bubbles':
      spanXZ = 14.0; spanY = 8.0; yOffset = 0.5;
      break;
    case 'dust':
      spanXZ = 14.0; spanY = 7.0; yOffset = 0.6;
      break;
    case 'sunMotes':
      spanXZ = 15.0; spanY = 8.0; yOffset = 1.0;
      break;
  }

  const halfXZ = spanXZ * 0.5;
  const halfY = spanY * 0.5;
  const centerY = camY + yOffset;

  let writeIdx = 0;

  for (let i = 0; i < actualCount; i++) {
    const h0 = hash01(i, 1);
    const h1 = hash01(i, 2);
    const h2 = hash01(i, 3);
    const h3 = hash01(i, 4);
    const h4 = hash01(i, 5);

    let velX = 0;
    let velY = 0;
    let velZ = 0;
    let swayX = 0;
    let swayY = 0;
    let swayZ = 0;
    let halfW = 0.05;
    let halfH = 0.05;
    let tiltX = 0;
    let tiltZ = 0;
    let baseAlpha = 0.7;

    if (kind === 'rain') {
      velX = 1.6 + 0.5 * h4;
      velY = -11.5 - 3.5 * h3;
      velZ = 0.6;
      halfW = 0.018;
      halfH = 0.22 + 0.08 * h3;
      tiltX = -velX * 0.025;
      tiltZ = -velZ * 0.025;
      baseAlpha = 0.55 + 0.35 * h4;
    } else if (kind === 'heavyRain') {
      velX = 3.2 + 0.8 * h4;
      velY = -15.0 - 4.5 * h3;
      velZ = 1.1;
      halfW = 0.024;
      halfH = 0.30 + 0.10 * h3;
      tiltX = -velX * 0.025;
      tiltZ = -velZ * 0.025;
      baseAlpha = 0.65 + 0.35 * h4;
    } else if (kind === 'sandstorm') {
      velX = 9.5 + 3.5 * h3;
      velY = -0.8 - 0.6 * h3;
      velZ = 3.2 + 1.4 * h4;
      swayY = Math.sin(timeSec * (2.5 + h3 * 2.0) + h4 * TWO_PI) * 0.45;
      halfW = 0.08 + 0.05 * h3;
      halfH = 0.032 + 0.018 * h4;
      tiltX = -velX * 0.018;
      tiltZ = -velZ * 0.018;
      baseAlpha = 0.48 + 0.40 * h4;
    } else if (kind === 'ash') {
      velX = 0.55 + 0.35 * h4;
      velY = -1.35 - 0.65 * h3;
      velZ = 0.25;
      swayX = Math.sin(timeSec * (1.4 + h3) + h4 * TWO_PI) * 0.45;
      swayZ = Math.cos(timeSec * (1.1 + h4) + h3 * TWO_PI) * 0.45;
      halfW = 0.055 + 0.03 * h3;
      halfH = 0.045 + 0.025 * h4;
      baseAlpha = 0.55 + 0.35 * h4;
    } else if (kind === 'snow') {
      velX = 0.40 + 0.30 * h4;
      velY = -1.60 - 0.70 * h3;
      velZ = 0.20;
      swayX = Math.sin(timeSec * (1.8 + h3 * 1.2) + h4 * TWO_PI) * 0.55;
      swayZ = Math.cos(timeSec * (1.5 + h4 * 1.1) + h3 * TWO_PI) * 0.55;
      halfW = 0.05 + 0.03 * h3;
      halfH = halfW;
      baseAlpha = 0.65 + 0.35 * h4;
    } else if (kind === 'bubbles') {
      velX = 0.08;
      velY = 1.30 + 0.90 * h3;
      velZ = 0.06;
      swayX = Math.sin(timeSec * (2.2 + h3 * 1.5) + h4 * TWO_PI) * 0.28;
      swayZ = Math.cos(timeSec * (2.0 + h4 * 1.5) + h3 * TWO_PI) * 0.28;
      halfW = 0.045 + 0.04 * h3;
      halfH = halfW;
      baseAlpha = 0.45 + 0.45 * h4;
    } else if (kind === 'dust') {
      velX = 0.18 * (h4 - 0.5);
      velY = 0.12 - 0.24 * h3;
      velZ = 0.18 * (h3 - 0.5);
      swayX = Math.sin(timeSec * (0.9 + h3 * 0.7) + h4 * TWO_PI) * 0.35;
      swayZ = Math.cos(timeSec * (0.8 + h4 * 0.7) + h3 * TWO_PI) * 0.35;
      swayY = Math.sin(timeSec * (0.7 + h3 * 0.5) + h3 * TWO_PI) * 0.20;
      halfW = 0.04 + 0.03 * h3;
      halfH = halfW;
      baseAlpha = 0.35 + 0.40 * h4;
    } else if (kind === 'sunMotes') {
      velX = 0.35 + 0.20 * h4;
      velY = 0.18 - 0.28 * h3;
      velZ = 0.12;
      swayX = Math.sin(timeSec * (1.1 + h3 * 0.8) + h4 * TWO_PI) * 0.40;
      swayZ = Math.cos(timeSec * (0.95 + h4 * 0.8) + h3 * TWO_PI) * 0.40;
      swayY = Math.sin(timeSec * (0.85 + h3 * 0.6) + h4 * TWO_PI) * 0.22;
      halfW = 0.045 + 0.03 * h3;
      halfH = halfW;
      baseAlpha = 0.40 + 0.45 * h4;
    }

    const px = wrapCoord(h0 * spanXZ + velX * timeSec + swayX, camX, spanXZ);
    const py = wrapCoord(h1 * spanY + velY * timeSec + swayY, centerY, spanY);
    const pz = wrapCoord(h2 * spanXZ + velZ * timeSec + swayZ, camZ, spanXZ);

    // Smoothly fade near wrapping boundaries and very close to the camera lens
    const dx = px - camX;
    const dy = py - centerY;
    const dz = pz - camZ;
    const normX = Math.abs(dx) / halfXZ;
    const normZ = Math.abs(dz) / halfXZ;
    const normY = Math.abs(dy) / halfY;
    const maxXZ = normX > normZ ? normX : normZ;
    const edgeFade = clamp01((1.0 - maxXZ) * 4.0) * clamp01((1.0 - normY) * 3.5);
    const distSq = dx * dx + (py - camY) * (py - camY) + dz * dz;
    const nearFade = clamp01((distSq - 0.09) / 0.36);
    const alpha = clamp01(baseAlpha * edgeFade * nearFade);

    const wRx = halfW * rx;
    const wRz = halfW * rz;
    const hTx = 0.5 * tiltX;
    const hTz = 0.5 * tiltZ;

    // Quad corners (BL, BR, TR, TL)
    const blX = px - wRx - hTx;
    const blY = py - halfH;
    const blZ = pz - wRz - hTz;

    const brX = px + wRx - hTx;
    const brY = py - halfH;
    const brZ = pz + wRz - hTz;

    const trX = px + wRx + hTx;
    const trY = py + halfH;
    const trZ = pz + wRz + hTz;

    const tlX = px - wRx + hTx;
    const tlY = py + halfH;
    const tlZ = pz - wRz + hTz;

    // Triangle 1: BL -> BR -> TR
    out[writeIdx++] = blX; out[writeIdx++] = blY; out[writeIdx++] = blZ;
    out[writeIdx++] = nx;  out[writeIdx++] = ny;  out[writeIdx++] = nz;
    out[writeIdx++] = 0.0; out[writeIdx++] = 0.0; out[writeIdx++] = alpha; out[writeIdx++] = 0.0;

    out[writeIdx++] = brX; out[writeIdx++] = brY; out[writeIdx++] = brZ;
    out[writeIdx++] = nx;  out[writeIdx++] = ny;  out[writeIdx++] = nz;
    out[writeIdx++] = 1.0; out[writeIdx++] = 0.0; out[writeIdx++] = alpha; out[writeIdx++] = 0.0;

    out[writeIdx++] = trX; out[writeIdx++] = trY; out[writeIdx++] = trZ;
    out[writeIdx++] = nx;  out[writeIdx++] = ny;  out[writeIdx++] = nz;
    out[writeIdx++] = 1.0; out[writeIdx++] = 1.0; out[writeIdx++] = alpha; out[writeIdx++] = 0.0;

    // Triangle 2: BL -> TR -> TL
    out[writeIdx++] = blX; out[writeIdx++] = blY; out[writeIdx++] = blZ;
    out[writeIdx++] = nx;  out[writeIdx++] = ny;  out[writeIdx++] = nz;
    out[writeIdx++] = 0.0; out[writeIdx++] = 0.0; out[writeIdx++] = alpha; out[writeIdx++] = 0.0;

    out[writeIdx++] = trX; out[writeIdx++] = trY; out[writeIdx++] = trZ;
    out[writeIdx++] = nx;  out[writeIdx++] = ny;  out[writeIdx++] = nz;
    out[writeIdx++] = 1.0; out[writeIdx++] = 1.0; out[writeIdx++] = alpha; out[writeIdx++] = 0.0;

    out[writeIdx++] = tlX; out[writeIdx++] = tlY; out[writeIdx++] = tlZ;
    out[writeIdx++] = nx;  out[writeIdx++] = ny;  out[writeIdx++] = nz;
    out[writeIdx++] = 0.0; out[writeIdx++] = 1.0; out[writeIdx++] = alpha; out[writeIdx++] = 0.0;
  }

  return actualCount * WEATHER_VERTS_PER_PARTICLE;
}
