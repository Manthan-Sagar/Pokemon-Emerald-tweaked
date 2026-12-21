import { describe, expect, it } from 'vitest';
import { VERTEX_FLOATS } from './voxelSceneBuilder';
import {
  MAX_WEATHER_PARTICLES,
  WEATHER_ABNORMAL,
  WEATHER_DOWNPOUR,
  WEATHER_DROUGHT,
  WEATHER_FLOATS_PER_PARTICLE,
  WEATHER_FOG_DIAGONAL,
  WEATHER_FOG_HORIZONTAL,
  WEATHER_NONE,
  WEATHER_RAIN,
  WEATHER_RAIN_THUNDERSTORM,
  WEATHER_ROUTE119_CYCLE,
  WEATHER_ROUTE123_CYCLE,
  WEATHER_SANDSTORM,
  WEATHER_SHADE,
  WEATHER_SNOW,
  WEATHER_SUNNY,
  WEATHER_SUNNY_CLOUDS,
  WEATHER_UNDERWATER,
  WEATHER_UNDERWATER_BUBBLES,
  WEATHER_VERTS_PER_PARTICLE,
  WEATHER_VOLCANIC_ASH,
  computeLightningFlash,
  fillWeatherVertices,
  getWeatherProfile,
  type WeatherParticleKind,
  type WeatherProfile,
} from './voxelWeather';

function expectValidProfile(profile: WeatherProfile): void {
  const vec3s = [
    profile.skyTop,
    profile.skyMid,
    profile.skyBot,
    profile.fogColor,
    profile.sunColor,
    profile.ambientColor,
  ];
  for (const v of vec3s) {
    expect(v).toHaveLength(3);
    for (const c of v) {
      expect(Number.isFinite(c)).toBe(true);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
  }
  expect(profile.particleColor).toHaveLength(4);
  for (const c of profile.particleColor) {
    expect(Number.isFinite(c)).toBe(true);
    expect(c).toBeGreaterThanOrEqual(0);
    expect(c).toBeLessThanOrEqual(1);
  }
  expect(Number.isFinite(profile.fogStart)).toBe(true);
  expect(Number.isFinite(profile.fogEnd)).toBe(true);
  expect(profile.fogStart).toBeGreaterThan(0);
  expect(profile.fogEnd).toBeGreaterThan(profile.fogStart);
  expect(Number.isFinite(profile.breeze)).toBe(true);
  expect(profile.breeze).toBeGreaterThanOrEqual(0);
  expect(profile.particleCount).toBeGreaterThanOrEqual(0);
  expect(profile.particleCount).toBeLessThanOrEqual(MAX_WEATHER_PARTICLES);
  expect(typeof profile.hasLightning).toBe('boolean');
}

describe('getWeatherProfile', () => {
  it('preserves vibrant clear outdoor, underwater, cave, and interior palettes', () => {
    const clear = getWeatherProfile(WEATHER_NONE, true, false, false);
    expectValidProfile(clear);
    expect(clear.skyTop).toEqual([0.16, 0.42, 0.78]);
    expect(clear.skyMid).toEqual([0.32, 0.60, 0.86]);
    expect(clear.skyBot).toEqual([0.58, 0.75, 0.86]);
    expect(clear.fogStart).toBe(16.0);
    expect(clear.fogEnd).toBe(40.0);
    expect(clear.particleKind).toBe('none');
    expect(clear.particleCount).toBe(0);
    expect(clear.hasLightning).toBe(false);

    const underwater = getWeatherProfile(WEATHER_NONE, true, false, true);
    expectValidProfile(underwater);
    expect(underwater.skyTop).toEqual([0.05, 0.22, 0.36]);
    expect(underwater.fogColor).toEqual([0.09, 0.36, 0.50]);
    expect(underwater.fogStart).toBe(4.0);
    expect(underwater.fogEnd).toBe(14.5);
    expect(underwater.particleKind).toBe('bubbles');
    expect(underwater.particleCount).toBeGreaterThan(0);

    const cave = getWeatherProfile(WEATHER_NONE, false, true, false);
    expectValidProfile(cave);
    expect(cave.skyTop).toEqual([0.12, 0.10, 0.10]);
    expect(cave.fogColor).toEqual([0.16, 0.13, 0.12]);
    expect(cave.fogStart).toBe(4.5);
    expect(cave.fogEnd).toBe(18.0);
    expect(cave.particleKind).toBe('dust');
    expect(cave.breeze).toBe(0);

    const interior = getWeatherProfile(WEATHER_RAIN, false, false, false);
    expectValidProfile(interior);
    expect(interior.ambientColor).toEqual([0.76, 0.74, 0.70]);
    expect(interior.sunColor).toEqual([1.0, 0.95, 0.86]);
    expect(interior.fogStart).toBe(8.0);
    expect(interior.fogEnd).toBe(24.0);
    expect(interior.particleKind).toBe('none');
    expect(interior.particleCount).toBe(0);
    expect(interior.hasLightning).toBe(false);
  });

  it('covers every Emerald WEATHER_* category with distinct atmosphere & particle budgets', () => {
    const cases: Array<{
      name: string;
      weather: number;
      outdoor: boolean;
      cave: boolean;
      underwater: boolean;
      kind: WeatherParticleKind;
      lightning: boolean;
    }> = [
      { name: 'clear', weather: WEATHER_NONE, outdoor: true, cave: false, underwater: false, kind: 'none', lightning: false },
      { name: 'sunnyClouds', weather: WEATHER_SUNNY_CLOUDS, outdoor: true, cave: false, underwater: false, kind: 'sunMotes', lightning: false },
      { name: 'sunny', weather: WEATHER_SUNNY, outdoor: true, cave: false, underwater: false, kind: 'sunMotes', lightning: false },
      { name: 'drought', weather: WEATHER_DROUGHT, outdoor: true, cave: false, underwater: false, kind: 'sunMotes', lightning: false },
      { name: 'rain', weather: WEATHER_RAIN, outdoor: true, cave: false, underwater: false, kind: 'rain', lightning: false },
      { name: 'snow', weather: WEATHER_SNOW, outdoor: true, cave: false, underwater: false, kind: 'snow', lightning: false },
      { name: 'thunderstorm', weather: WEATHER_RAIN_THUNDERSTORM, outdoor: true, cave: false, underwater: false, kind: 'heavyRain', lightning: true },
      { name: 'downpour', weather: WEATHER_DOWNPOUR, outdoor: true, cave: false, underwater: false, kind: 'heavyRain', lightning: false },
      { name: 'fogHorizontal', weather: WEATHER_FOG_HORIZONTAL, outdoor: true, cave: false, underwater: false, kind: 'dust', lightning: false },
      { name: 'fogDiagonal', weather: WEATHER_FOG_DIAGONAL, outdoor: true, cave: false, underwater: false, kind: 'dust', lightning: false },
      { name: 'volcanicAsh', weather: WEATHER_VOLCANIC_ASH, outdoor: true, cave: false, underwater: false, kind: 'ash', lightning: false },
      { name: 'sandstorm', weather: WEATHER_SANDSTORM, outdoor: true, cave: false, underwater: false, kind: 'sandstorm', lightning: false },
      { name: 'shade', weather: WEATHER_SHADE, outdoor: true, cave: false, underwater: false, kind: 'none', lightning: false },
      { name: 'underwater', weather: WEATHER_UNDERWATER, outdoor: true, cave: false, underwater: false, kind: 'bubbles', lightning: false },
      { name: 'underwaterBubbles', weather: WEATHER_UNDERWATER_BUBBLES, outdoor: true, cave: false, underwater: true, kind: 'bubbles', lightning: false },
      { name: 'abnormal', weather: WEATHER_ABNORMAL, outdoor: true, cave: false, underwater: false, kind: 'heavyRain', lightning: false },
      { name: 'route119', weather: WEATHER_ROUTE119_CYCLE, outdoor: true, cave: false, underwater: false, kind: 'rain', lightning: false },
      { name: 'route123', weather: WEATHER_ROUTE123_CYCLE, outdoor: true, cave: false, underwater: false, kind: 'sunMotes', lightning: false },
    ];

    for (const c of cases) {
      const p = getWeatherProfile(c.weather, c.outdoor, c.cave, c.underwater);
      expectValidProfile(p);
      expect(p.particleKind, c.name).toBe(c.kind);
      expect(p.hasLightning, c.name).toBe(c.lightning);
      if (c.kind === 'none') {
        expect(p.particleCount, c.name).toBe(0);
      } else {
        expect(p.particleCount, c.name).toBeGreaterThan(0);
      }
    }

    // Fog variants have dense near fog compared to clear outdoor
    const clear = getWeatherProfile(WEATHER_NONE, true, false, false);
    const fogH = getWeatherProfile(WEATHER_FOG_HORIZONTAL, true, false, false);
    const fogD = getWeatherProfile(WEATHER_FOG_DIAGONAL, true, false, false);
    expect(fogH.fogEnd).toBeLessThan(clear.fogStart);
    expect(fogD.fogEnd).toBeLessThan(clear.fogStart);
  });
});

describe('computeLightningFlash', () => {
  it('returns 0 for all non-thunderstorm weather and non-finite times', () => {
    const nonStorm = [
      WEATHER_NONE,
      WEATHER_SUNNY_CLOUDS,
      WEATHER_SUNNY,
      WEATHER_RAIN,
      WEATHER_SNOW,
      WEATHER_FOG_HORIZONTAL,
      WEATHER_VOLCANIC_ASH,
      WEATHER_SANDSTORM,
      WEATHER_FOG_DIAGONAL,
      WEATHER_UNDERWATER,
      WEATHER_SHADE,
      WEATHER_DROUGHT,
      WEATHER_DOWNPOUR,
      WEATHER_UNDERWATER_BUBBLES,
      WEATHER_ABNORMAL,
    ];
    for (const w of nonStorm) {
      for (let t = 0; t <= 12; t += 0.15) {
        expect(computeLightningFlash(w, t)).toBe(0);
      }
    }
    expect(computeLightningFlash(WEATHER_RAIN_THUNDERSTORM, Number.NaN)).toBe(0);
    expect(computeLightningFlash(WEATHER_RAIN_THUNDERSTORM, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('produces bounded [0, 1] brief double-flash pulses on thunderstorm weather', () => {
    let maxFlash = 0;
    let zeroSamples = 0;
    const samples: number[] = [];

    for (let i = 0; i <= 600; i++) {
      const t = i * 0.02; // 0..12s
      const v = computeLightningFlash(WEATHER_RAIN_THUNDERSTORM, t);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      if (v > maxFlash) maxFlash = v;
      if (v === 0) zeroSamples++;
      samples.push(v);
    }

    // Should hit strong flash peaks and spend most of the cycle dark (brief pulse)
    expect(maxFlash).toBeGreaterThan(0.75);
    expect(zeroSamples).toBeGreaterThan(400);

    // Verify double-flash shape in first 6s cycle (at least two local maxima separated by a dip)
    let localPeaks = 0;
    for (let i = 1; i < 300; i++) {
      if (samples[i] > 0.25 && samples[i] >= samples[i - 1] && samples[i] > samples[i + 1]) {
        localPeaks++;
      }
    }
    expect(localPeaks).toBeGreaterThanOrEqual(2);
  });
});

describe('fillWeatherVertices', () => {
  const activeKinds: WeatherParticleKind[] = [
    'rain',
    'heavyRain',
    'sandstorm',
    'ash',
    'snow',
    'bubbles',
    'dust',
    'sunMotes',
  ];

  it('writes exact vertex counts, finite camera-bounded quads, valid UVs, normals, and alphas', () => {
    const camX = 128.5;
    const camY = 3.2;
    const camZ = -42.75;
    const count = 80;
    const expectedVerts = count * WEATHER_VERTS_PER_PARTICLE;
    const buf = new Float32Array(expectedVerts * VERTEX_FLOATS);

    for (const kind of activeKinds) {
      buf.fill(Number.NaN);
      const written = fillWeatherVertices(buf, kind, camX, camY, camZ, 0.6, 0.8, 12.345, count);
      expect(written, kind).toBe(expectedVerts);

      let nonZeroAlphas = 0;
      let nonFinite = 0;
      let maxDx = 0;
      let maxDy = 0;
      let maxDz = 0;
      let maxNormErr = 0;
      let uvValid = true;
      let aoValid = true;
      let maxWind = 0;
      for (let v = 0; v < written; v++) {
        const base = v * VERTEX_FLOATS;
        const x = buf[base + 0];
        const y = buf[base + 1];
        const z = buf[base + 2];
        const nx = buf[base + 3];
        const ny = buf[base + 4];
        const nz = buf[base + 5];
        const u = buf[base + 6];
        const vCoord = buf[base + 7];
        const ao = buf[base + 8];
        const wind = buf[base + 9];

        for (let k = 0; k < VERTEX_FLOATS; k++) {
          if (!Number.isFinite(buf[base + k])) nonFinite++;
        }

        const dx = Math.abs(x - camX);
        const dy = Math.abs(y - camY);
        const dz = Math.abs(z - camZ);
        if (dx > maxDx) maxDx = dx;
        if (dy > maxDy) maxDy = dy;
        if (dz > maxDz) maxDz = dz;

        const normErr = Math.abs(Math.hypot(nx, ny, nz) - 1);
        if (normErr > maxNormErr) maxNormErr = normErr;

        if (u < 0 || u > 1 || vCoord < 0 || vCoord > 1) uvValid = false;
        if (ao < 0 || ao > 1) aoValid = false;
        if (ao > 0.05) nonZeroAlphas++;
        if (Math.abs(wind) > maxWind) maxWind = Math.abs(wind);
      }

      expect(nonFinite, `${kind} nonFinite`).toBe(0);
      expect(maxDx, `${kind} x`).toBeLessThan(12);
      expect(maxDy, `${kind} y`).toBeLessThan(10);
      expect(maxDz, `${kind} z`).toBeLessThan(12);
      expect(maxNormErr, `${kind} normal`).toBeLessThan(1e-4);
      expect(uvValid, `${kind} uv`).toBe(true);
      expect(aoValid, `${kind} ao`).toBe(true);
      expect(maxWind, `${kind} wind`).toBe(0);
      expect(nonZeroAlphas).toBeGreaterThan(written * 0.4);
    }
  });

  it('is strictly deterministic for identical arguments', () => {
    const a = new Float32Array(120 * WEATHER_FLOATS_PER_PARTICLE);
    const b = new Float32Array(120 * WEATHER_FLOATS_PER_PARTICLE);

    const va = fillWeatherVertices(a, 'snow', -15.2, 2.0, 44.1, 0.707, -0.707, 99.5, 120);
    const vb = fillWeatherVertices(b, 'snow', -15.2, 2.0, 44.1, 0.707, -0.707, 99.5, 120);

    expect(va).toBe(120 * 6);
    expect(vb).toBe(va);
    expect(a).toEqual(b);
  });

  it('never mutates beyond buffer capacity or requested count', () => {
    const sentinel = -999.25;
    const requested = 10;
    const extraFloats = 37;
    const exactBuf = new Float32Array(requested * WEATHER_FLOATS_PER_PARTICLE + extraFloats);
    exactBuf.fill(sentinel);

    const written = fillWeatherVertices(exactBuf, 'rain', 0, 1, 0, 1, 0, 1.0, requested);
    expect(written).toBe(requested * 6);

    const usedEnd = requested * WEATHER_FLOATS_PER_PARTICLE;
    for (let i = usedEnd; i < exactBuf.length; i++) {
      expect(exactBuf[i]).toBe(sentinel);
    }

    // Undersized buffer with partial trailing space (< 1 particle)
    const smallCapParticles = 3;
    const smallBuf = new Float32Array(smallCapParticles * WEATHER_FLOATS_PER_PARTICLE + 29);
    smallBuf.fill(sentinel);

    const clampedVerts = fillWeatherVertices(smallBuf, 'heavyRain', 5, 2, 5, 0, 1, 4.2, 25);
    expect(clampedVerts).toBe(smallCapParticles * 6);
    const smallUsedEnd = smallCapParticles * WEATHER_FLOATS_PER_PARTICLE;
    for (let i = smallUsedEnd; i < smallBuf.length; i++) {
      expect(smallBuf[i]).toBe(sentinel);
    }
  });

  it('handles none, zero/negative count, zero right vector, and non-finite inputs safely', () => {
    const sentinel = 42.5;
    const buf = new Float32Array(120).fill(sentinel);

    expect(fillWeatherVertices(buf, 'none', 0, 0, 0, 1, 0, 1, 10)).toBe(0);
    expect(fillWeatherVertices(buf, 'rain', 0, 0, 0, 1, 0, 1, 0)).toBe(0);
    expect(fillWeatherVertices(buf, 'rain', 0, 0, 0, 1, 0, 1, -5)).toBe(0);
    expect(fillWeatherVertices(buf, 'rain', Number.NaN, 0, 0, 1, 0, 1, 2)).toBe(0);
    expect(fillWeatherVertices(buf, 'rain', 0, 0, 0, 1, 0, Number.POSITIVE_INFINITY, 2)).toBe(0);
    for (let i = 0; i < buf.length; i++) {
      expect(buf[i]).toBe(sentinel);
    }

    // Zero right vector falls back cleanly without NaNs
    const written = fillWeatherVertices(buf, 'bubbles', 10, 2, -10, 0, 0, 3.0, 2);
    expect(written).toBe(12);
    for (let i = 0; i < written * VERTEX_FLOATS; i++) {
      expect(Number.isFinite(buf[i])).toBe(true);
    }
  });

  it('caps particle count at MAX_WEATHER_PARTICLES (240)', () => {
    const buf = new Float32Array(300 * WEATHER_FLOATS_PER_PARTICLE);
    const written = fillWeatherVertices(buf, 'heavyRain', 0, 0, 0, 1, 0, 2.0, 300);
    expect(written).toBe(MAX_WEATHER_PARTICLES * 6);
  });
});
