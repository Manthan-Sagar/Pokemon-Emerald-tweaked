import { describe, expect, it } from 'vitest';
import { FIELD_SKY } from './fieldSky';
import { composeHybridSkyShader, computeSkyHorizonFog } from './hybridSkyFog';

describe('hybridSkyFog', () => {
  it('lifts the horizon veil as visibility shrinks while keeping clear daylight ridges open', () => {
    const clear = computeSkyHorizonFog(40);
    const rain = computeSkyHorizonFog(20);
    const thickFog = computeSkyHorizonFog(14);
    const diagFog = computeSkyHorizonFog(13);

    expect(clear.fullHeight).toBeCloseTo(0.024, 4);
    expect(clear.fadeHeight).toBeCloseTo(0.098, 4);
    expect(clear.strength).toBe(1);

    expect(rain.fullHeight).toBeGreaterThan(clear.fullHeight);
    expect(rain.fadeHeight).toBeGreaterThan(clear.fadeHeight);

    expect(thickFog.fullHeight).toBeGreaterThan(rain.fullHeight);
    expect(thickFog.fadeHeight).toBeGreaterThan(rain.fadeHeight);
    expect(thickFog.fullHeight).toBeCloseTo(0.048, 4);
    expect(thickFog.fadeHeight).toBeCloseTo(0.26, 4);

    // Clamps dense fog and non-finite inputs cleanly.
    expect(diagFog).toEqual(thickFog);
    expect(computeSkyHorizonFog(Number.NaN)).toEqual(clear);
  });

  it('wraps FIELD_SKY with an outdoor-only GLSL ES 1.00 horizon veil matching uFogColor', () => {
    const shader = composeHybridSkyShader(FIELD_SKY);

    expect(shader).toContain('uniform vec3 uFogColor;');
    expect(shader).toContain('uniform float uFogVeilFull;');
    expect(shader).toContain('uniform float uFogVeilFade;');
    expect(shader).toContain('uniform float uFogVeilStrength;');
    expect(shader).toContain('col = mix(col, uFogColor, horizonVeil);');

    // Preserves the indoor/cave/underwater early return before the outdoor veil.
    const earlyReturnIdx = shader.indexOf('if (uIsOutdoor <= 0.5)');
    const veilIdx = shader.indexOf('horizonVeil');
    expect(earlyReturnIdx).toBeGreaterThan(0);
    expect(veilIdx).toBeGreaterThan(earlyReturnIdx);

    // Stays GLSL ES 1.00 clean with balanced delimiters.
    expect(shader).not.toMatch(/#version/);
    expect(shader).not.toMatch(/\batan\s*\(/);
    expect(shader).not.toMatch(/\b(texture|tanh|round|trunc|isnan|isinf|dFdx|dFdy|uint)\s*\(/);
    let parens = 0;
    let braces = 0;
    for (const ch of shader) {
      if (ch === '(') parens++;
      else if (ch === ')') parens--;
      else if (ch === '{') braces++;
      else if (ch === '}') braces--;
      expect(parens).toBeGreaterThanOrEqual(0);
      expect(braces).toBeGreaterThanOrEqual(0);
    }
    expect(parens).toBe(0);
    expect(braces).toBe(0);
  });

  it('applies horizon fog even if shader indentation changes', () => {
    const shader = composeHybridSkyShader(FIELD_SKY.replace(/^\s+gl_FragColor/gm, 'gl_FragColor'));
    expect(shader).toContain('col = mix(col, uFogColor, horizonVeil);');
  });

  it('throws if the base sky shader lacks composition markers', () => {
    expect(() => composeHybridSkyShader('void main() { gl_FragColor = vec4(1.0); }')).toThrow();
  });
});
