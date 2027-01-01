import { describe, expect, it } from 'vitest';
import { FIELD_WATER_FS, FIELD_WATER_VS } from './fieldWater';
import rendererSrc from './ThreeHybridRenderer.ts?raw';

function expectBalancedDelimiters(source: string): void {
  let parens = 0;
  let braces = 0;
  for (const ch of source) {
    if (ch === '(') parens++;
    else if (ch === ')') parens--;
    else if (ch === '{') braces++;
    else if (ch === '}') braces--;
    // Stop on the first unmatched closer. Building two assertion objects
    // for every source character dominated the time of this shader test.
    if (parens < 0 || braces < 0) throw new Error('Unmatched closing ' + ch);
  }
  expect(parens).toBe(0);
  expect(braces).toBe(0);
}

describe('FIELD_WATER shaders contract and GLSL ES 1.00 hygiene', () => {
  it('preserves the ThreeHybridRenderer uniform, attribute, varying, and output interface', () => {
    expect(FIELD_WATER_VS).toContain('attribute float aAo;');
    expect(FIELD_WATER_VS).toContain('varying vec3 vWorldPos;');
    expect(FIELD_WATER_VS).toContain('varying vec3 vNormal;');
    expect(FIELD_WATER_VS).toContain('varying vec2 vUv;');
    expect(FIELD_WATER_VS).toContain('varying float vAo;');

    expect(FIELD_WATER_FS).toContain('uniform sampler2D uAtlas;');
    expect(FIELD_WATER_FS).toContain('uniform vec3 uSkyHorizon;');
    expect(FIELD_WATER_FS).toContain('uniform vec3 uSkyZenith;');
    expect(FIELD_WATER_FS).toContain('uniform vec3 uFogColor;');
    expect(FIELD_WATER_FS).toContain('uniform float uFogStart;');
    expect(FIELD_WATER_FS).toContain('uniform float uFogEnd;');
    expect(FIELD_WATER_FS).toContain('uniform float uTime;');
    expect(FIELD_WATER_FS).toContain('gl_FragColor = vec4(');

    expect(rendererSrc).toContain("import { FIELD_WATER_FS, FIELD_WATER_VS } from './fieldWater';");
    expect(rendererSrc).toContain('vertexShader: FIELD_WATER_VS,');
    expect(rendererSrc).toContain('fragmentShader: FIELD_WATER_FS,');
  });

  it('stays GLSL ES 1.00 clean with balanced delimiters, zero loops, and guarded pow() bases', () => {
    for (const src of [FIELD_WATER_VS, FIELD_WATER_FS]) {
      expect(src).not.toMatch(/#version/);
      expect(src).not.toMatch(/\b(texture|tanh|round|trunc|isnan|isinf|dFdx|dFdy|uint)\s*\(/);
      expect(src).not.toMatch(/\b(out|in)\s+vec[234]\b/);
      expect(src).not.toMatch(/\b(?:vec[234])\s*\([^)]*(?<![\w.])\d+(?![\w.])/);
      expect(src).not.toMatch(/\b(for|while)\s*\(/);
      expect(src).not.toMatch(/\batan\s*\(/);
      expectBalancedDelimiters(src);
    }

    const powCalls = [...FIELD_WATER_FS.matchAll(/\bpow\s*\(([^,]+),/g)];
    expect(powCalls.length).toBe(3);
    for (const [, base] of powCalls) {
      expect(base.trim()).toMatch(/^max\(/);
    }
  });

  it('uses seamless world-space downward waterfall flow without periodic barcode stripes', () => {
    const marker = 'if (vWaterTag < -0.5 || abs(baseN.y) < 0.76) {';
    const elseMarker = '} else {';
    const start = FIELD_WATER_FS.indexOf(marker);
    const end = FIELD_WATER_FS.indexOf(elseMarker, start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);

    const fallBranch = FIELD_WATER_FS.slice(start, end);
    expect(fallBranch).toContain('vWorldPos.x');
    expect(fallBranch).toContain('vWorldPos.z');
    expect(fallBranch).not.toContain('vUv');
    expect(fallBranch).not.toContain('uAtlas');
    expect(fallBranch).not.toMatch(/s\s*\*\s*26\.0/);
    expect(fallBranch).not.toMatch(/\bsin\s*\(\s*stripe\s*\)/);

    // Distinct differential downward speeds (+uTime moves patterns toward -Y).
    const speeds = [...fallBranch.matchAll(/vWorldPos\.y\s*\+\s*uTime\s*\*\s*([\d.]+)/g)].map((m) =>
      Number(m[1]),
    );
    expect(speeds.length).toBeGreaterThanOrEqual(3);
    expect(new Set(speeds).size).toBe(speeds.length);
    for (const speed of speeds) {
      expect(speed).toBeGreaterThan(0);
    }

    // Distance softening and scalloped foam bank remain present.
    expect(fallBranch).toContain('midVis');
    expect(fallBranch).toContain('nearVis');
    expect(fallBranch).toContain('scallopField(');
    expect(fallBranch).toContain('cFoamShadow');
    expect(fallBranch).toContain('cFoamLit');
    expect(fallBranch).toContain('edgeAo');
  });

  it('preserves ocean and river optics while replacing flat horizontal foam bars with scalloped foam', () => {
    const elseStart = FIELD_WATER_FS.indexOf('} else {');
    const fogStart = FIELD_WATER_FS.indexOf('float fogT = clamp(');
    expect(elseStart).toBeGreaterThan(0);
    expect(fogStart).toBeGreaterThan(elseStart);

    const flatBranch = FIELD_WATER_FS.slice(elseStart, fogStart);
    expect(flatBranch).toContain('texture2D(uAtlas, vUv)');
    expect(flatBranch).toContain('vec3 turquoise = mix(vec3(0.025, 0.46, 0.79), vec3(0.06, 0.79, 0.85), depthTint);');
    expect(flatBranch).toContain('vec3 baseWater = mix(tex.rgb, turquoise, 0.9);');
    expect(flatBranch).toContain('fresnel * 0.46');
    expect(flatBranch).toContain('float ripple = sin(vWorldPos.z * 25.0 + 2.3 * w1 - 2.8 * uTime);');
    expect(flatBranch).toContain('if (vAo > 1.12)');
    expect(flatBranch).toContain('scallopField(');
    expect(flatBranch).not.toContain('col = mix(col, vec3(0.96, 0.99, 1.0), 0.62);');
    expect(FIELD_WATER_FS).toContain('float alpha = 0.88;');
  });
});
