// Horizon fog veil compositing for ThreeHybridRenderer's outdoor sky dome (GLSL ES 1.00).
// Matches the scene's sRGB fog target smoothly across the horizon so distant fogged
// geometry never pops against darker sky hills or leaves a hard cutoff in thick fog.

export interface SkyHorizonFogParams {
  /** Unit-sphere d.y below which the sky matches uFogColor completely. */
  fullHeight: number;
  /** Unit-sphere d.y where the horizon fog veil finishes fading to zero. */
  fadeHeight: number;
  /** Peak blend weight toward uFogColor [0..1]. */
  strength: number;
}

const CLEAR_FOG_END = 38;
const DENSE_FOG_END = 14;
const CLEAR_FULL_HEIGHT = 0.024;
const DENSE_FULL_HEIGHT = 0.048;
const CLEAR_FADE_HEIGHT = 0.098;
const DENSE_FADE_HEIGHT = 0.26;

const OUTDOOR_OUTPUT_MARKER = 'gl_FragColor = vec4(col, 1.0);';
const UNIFORM_INSERT_MARKER = 'varying vec3 vDir;';

/**
 * Derive outdoor horizon veil bounds purely from fogEnd so dense fog/storm weather
 * lifts its mist bank while clear daylight preserves distant hills and clouds.
 */
export function computeSkyHorizonFog(fogEnd: number): SkyHorizonFogParams {
  const safeEnd = Number.isFinite(fogEnd) ? fogEnd : CLEAR_FOG_END;
  const rawDensity = (CLEAR_FOG_END - safeEnd) / (CLEAR_FOG_END - DENSE_FOG_END);
  const density = Math.max(0, Math.min(1, rawDensity));
  return {
    fullHeight: CLEAR_FULL_HEIGHT + (DENSE_FULL_HEIGHT - CLEAR_FULL_HEIGHT) * density,
    fadeHeight: CLEAR_FADE_HEIGHT + (DENSE_FADE_HEIGHT - CLEAR_FADE_HEIGHT) * density,
    strength: 1,
  };
}

/**
 * Wrap the base sky fragment shader with an outdoor-only horizon veil matching uFogColor.
 * Leaves the uIsOutdoor <= 0.5 early return untouched for indoor, cave, and underwater scenes.
 */
export function composeHybridSkyShader(baseFragmentShader: string): string {
  if (
    !baseFragmentShader.includes(UNIFORM_INSERT_MARKER) ||
    !baseFragmentShader.includes(OUTDOOR_OUTPUT_MARKER)
  ) {
    throw new Error('Base sky shader is missing expected hybrid fog composition markers.');
  }

  const extraUniforms = [
    UNIFORM_INSERT_MARKER,
    'uniform vec3 uFogColor;',
    'uniform float uFogVeilFull;',
    'uniform float uFogVeilFade;',
    'uniform float uFogVeilStrength;',
  ].join('\n');

  const veiledOutput = [
    'float veilTop = max(uFogVeilFade, uFogVeilFull + 0.001);',
    '  float horizonVeil = (1.0 - smoothstep(uFogVeilFull, veilTop, max(d.y, 0.0))) * clamp(uFogVeilStrength, 0.0, 1.0);',
    '  col = mix(col, uFogColor, horizonVeil);',
    `  ${OUTDOOR_OUTPUT_MARKER}`,
  ].join('\n');

  return baseFragmentShader
    .replace(UNIFORM_INSERT_MARKER, extraUniforms)
    .replace(OUTDOOR_OUTPUT_MARKER, veiledOutput);
}
