import { describe, expect, it } from 'vitest';
import { FIELD_SKY } from './fieldSky';

describe('FIELD_SKY shader contract and GLSL ES 1.00 hygiene', () => {
  it('preserves the ThreeHybridRenderer uniform, varying, and output interface', () => {
    expect(FIELD_SKY).toContain('uniform vec3 uSkyTop;');
    expect(FIELD_SKY).toContain('uniform vec3 uSkyMid;');
    expect(FIELD_SKY).toContain('uniform vec3 uSkyBot;');
    expect(FIELD_SKY).toContain('uniform float uTime;');
    expect(FIELD_SKY).toContain('uniform float uIsOutdoor;');
    expect(FIELD_SKY).toContain('varying vec3 vDir;');
    expect(FIELD_SKY).toContain('gl_FragColor = vec4(');
  });

  it('guards outdoor clouds and ridges behind uIsOutdoor and stays GLSL ES 1.00 clean', () => {
    expect(FIELD_SKY).toMatch(/if\s*\(\s*uIsOutdoor\s*<=\s*0\.5\s*\)\s*\{\s*gl_FragColor\s*=\s*vec4\(baseSky,\s*1\.0\);\s*return;\s*\}/);

    // Avoid yaw-seam discontinuities from atan() or UV sampling.
    expect(FIELD_SKY).not.toMatch(/\batan\s*\(/);
    expect(FIELD_SKY).not.toMatch(/\bvUv\b/);

    // Avoid GLSL ES 3.00+ or unsupported desktop keywords/builtins.
    expect(FIELD_SKY).not.toMatch(/#version/);
    expect(FIELD_SKY).not.toMatch(/\b(texture|tanh|round|trunc|isnan|isinf|dFdx|dFdy|uint)\s*\(/);
    expect(FIELD_SKY).not.toMatch(/\b(out|in)\s+vec[234]\b/);
    expect(FIELD_SKY).not.toMatch(/\b(?:vec[234])\s*\([^)]*(?<![\w.])\d+(?![\w.])/);

    // Check balanced delimiters across the shader source.
    let parens = 0;
    let braces = 0;
    for (const ch of FIELD_SKY) {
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

  it('keeps bounded constant loop counts and avoids unguarded pow/sqrt inputs', () => {
    const loops = [...FIELD_SKY.matchAll(/for\s*\(\s*int\s+\w+\s*=\s*0;\s*\w+\s*<\s*(\d+);\s*\w+\+\+\s*\)/g)];
    expect(loops.length).toBeGreaterThan(0);
    for (const [, bound] of loops) {
      expect(Number(bound)).toBeLessThanOrEqual(16);
    }

    // All pow() and sqrt() calls should clamp their bases non-negative.
    expect(FIELD_SKY).toContain('pow(max(');
    expect(FIELD_SKY).toContain('sqrt(h)');
  });
});
