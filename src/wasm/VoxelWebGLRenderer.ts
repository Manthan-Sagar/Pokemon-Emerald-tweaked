import {
  ATLAS_SIZE,
  SPRITE_ATLAS_H,
  SPRITE_ATLAS_W,
  type SpriteAtlasEntry,
} from './voxelAtlas';
import {
  MAX_WEATHER_PARTICLES,
  WEATHER_FLOATS_PER_PARTICLE,
  computeLightningFlash,
  fillWeatherVertices,
  getWeatherProfile,
  type WeatherParticleKind,
} from './voxelWeather';
import { VERTEX_FLOATS, type BuiltVoxelScene } from './voxelSceneBuilder';
import { resolveSurfaceY } from './voxelProps';
import { GBA_HEIGHT, GBA_WIDTH } from './types';

export interface VoxelFrameParams {
  camX: number;
  camY: number;
  camZ: number;
  camYaw: number;
  lookPitch?: number;
  timeSec: number;
  weather: number;
  flashLevel?: number;
  isFlashCave?: boolean;
  fadeAmount: number; // 0..1
  fadeColor: [number, number, number];
  hasBg0: boolean;
  playerGridX: number;
  playerGridZ: number;
  facingDir: number; // 1=S,2=N,3=W,4=E
}

const MAX_FLASH_LEVEL = 8; // Emerald's scanline radius table covers levels 0 through 8.
const MAX_FLASH_DARKNESS = 0.92;

const WORLD_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aAo;
layout(location = 4) in float aWind;

uniform mat4 uViewProj;
uniform float uTime;
uniform float uBreeze;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out float vAo;

void main() {
  vec3 pos = aPos;
  if (aWind > 0.001 && uBreeze > 0.0) {
    float phase = pos.x * 1.45 + pos.z * 1.15;
    float gust = 0.72 + 0.28 * sin(uTime * 0.8 + phase * 0.25);
    pos.x += sin(uTime * 2.1 + phase) * 0.065 * aWind * gust * uBreeze;
    pos.z += cos(uTime * 1.6 + phase * 0.8) * 0.035 * aWind * gust * uBreeze;
  }
  vWorldPos = pos;
  vNormal = aNormal;
  vUv = aUv;
  vAo = aAo;
  gl_Position = uViewProj * vec4(pos, 1.0);
}
`;

const WORLD_FS = /* glsl */ `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in float vAo;

uniform sampler2D uTex;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform vec3 uFogColor;
uniform float uFogStart;
uniform float uFogEnd;
uniform vec3 uCamPos;
uniform float uIsCutout;
uniform float uIsSprite;
uniform float uIsOutdoor;
uniform float uIsCave;
uniform float uIsUnderwater;
uniform float uFlashDarkness;
uniform float uWallHeight;
uniform vec3 uCeilColor;
uniform float uTime;

out vec4 fragColor;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec4 texel = texture(uTex, vUv);
  if (uIsCutout > 0.5 && texel.a < 0.45) {
    discard;
  }

  vec3 N = normalize(vNormal);
  vec3 albedo = texel.rgb;
  float dist = length(vWorldPos - uCamPos);

  float ndl = max(dot(N, uSunDir), 0.0);
  float ndlWrap = clamp((dot(N, uSunDir) + 0.25) / 1.25, 0.0, 1.0);
  float hemi = N.y * 0.5 + 0.5;
  vec3 coolAmbient = uAmbientColor * vec3(0.84, 0.88, 0.95);
  vec3 warmAmbient = uAmbientColor * vec3(1.05, 1.04, 1.00);
  vec3 skyBounce = mix(coolAmbient, warmAmbient, hemi) * mix(1.0, 0.22, uFlashDarkness);
  vec3 keyLight = uSunColor * mix(ndl, ndlWrap, 0.35) * (uIsOutdoor > 0.5 ? 0.42 : 0.22);
  vec3 light = skyBounce + keyLight;

  // Cave lantern warmth near player camera
  if (uIsCave > 0.5 && uIsUnderwater < 0.5) {
    float lantern = exp(-dist * mix(0.20, 0.56, uFlashDarkness)) * 0.82;
    light += vec3(1.0, 0.84, 0.58) * lantern;
  } else if (uIsOutdoor < 0.5 && uIsUnderwater < 0.5) {
    float roomFill = exp(-dist * 0.28) * 0.08;
    light += vec3(1.0, 0.95, 0.86) * roomFill;
  }

  // Keep actor billboards crisp, grounded, and readable across outdoor and dim scenes
  if (uIsSprite > 0.5) {
    vec3 spriteLight = mix(vec3(0.96, 0.96, 0.95), light, 0.42);
    vec3 lit = albedo * spriteLight * vAo;
    float fogT = clamp((dist - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    fogT = fogT * fogT * 0.78;
    fragColor = vec4(mix(lit, uFogColor, fogT), 1.0);
    return;
  }

  // World-space architectural and surface variation keeps the pattern anchored to the scene.
  float micro = 1.0;
  float wallShade = 1.0;
  vec3 wallTint = vec3(1.0);
  if (uIsCutout < 0.5 && uIsOutdoor < 0.5 && N.y < -0.5) {
    float coarse = noise2(vWorldPos.xz * 1.1 + vec2(3.1, 7.4));
    float fine = noise2(vWorldPos.xz * 5.6 + vec2(11.3, 2.7));
    float grain = (coarse - 0.5) * 0.055 + (fine - 0.5) * 0.025;
    albedo = clamp(uCeilColor + vec3(grain), 0.0, 1.0);
  } else if (uIsCutout < 0.5 && N.y > 0.7 && uIsOutdoor > 0.5) {
    float g = noise2(vWorldPos.xz * 0.9) * 0.30 + noise2(vWorldPos.xz * 4.8) * 0.45 + noise2(vWorldPos.xz * 12.5) * 0.25;
    micro = 0.92 + g * 0.16;
  } else if (uIsCutout < 0.5 && abs(N.y) < 0.35) {
    vec2 wallCoord = vec2(vWorldPos.x * abs(N.z) + vWorldPos.z * abs(N.x), vWorldPos.y);
    float broad = noise2(wallCoord * vec2(1.35, 1.05) + vec2(4.2, 1.9));
    float fine = noise2(wallCoord * vec2(6.5, 4.8) + vec2(13.7, 5.1));
    float plaster = 0.96 + broad * 0.055 + fine * 0.025;

    float hNorm = clamp(vWorldPos.y / max(0.5, uWallHeight), 0.0, 1.0);
    float botContact = mix(0.79, 1.0, smoothstep(0.0, 0.42, vWorldPos.y));
    float topBand = smoothstep(uWallHeight - 0.38, uWallHeight, vWorldPos.y);
    float topOcc = mix(1.0, uIsOutdoor > 0.5 ? 0.84 : 0.82, topBand);
    float midArch = 0.96 + 0.06 * sin(hNorm * 3.14159);

    wallShade = plaster * botContact * topOcc * midArch;
    wallTint = mix(vec3(0.98, 0.99, 1.02), vec3(1.02, 1.00, 0.97), smoothstep(0.15, 0.85, 1.0 - hNorm));
  }

  // Underwater sunlit caustics + subtle cool headlamp fill on seafloor and walls
  if (uIsUnderwater > 0.5) {
    float c1 = sin(vWorldPos.x * 3.1 + uTime * 1.9 + vWorldPos.z * 2.1);
    float c2 = cos(vWorldPos.z * 3.7 - uTime * 1.5 + vWorldPos.x * 1.8);
    float caustic = pow(max(0.0, c1 * c2), 3.0) * 0.30;
    float headFill = exp(-dist * 0.14) * 0.24;
    light += vec3(0.28, 0.82, 0.95) * caustic + vec3(0.20, 0.52, 0.66) * headFill;
  }

  // Clear perpendicular plane separation so building and room corners read cleanly
  float sideContrast = 1.0;
  if (uIsCutout < 0.5) {
    if (abs(N.z) > 0.6) sideContrast = 0.96;
    else if (abs(N.x) > 0.6) sideContrast = uIsOutdoor > 0.5 ? 0.85 : 0.86;
    else if (N.y < -0.5) sideContrast = 0.94;
  }

  // Soften stepped per-tile AO on flat indoor ceilings so tile seams disappear
  float aoFactor = (uIsOutdoor < 0.5 && uIsCutout < 0.5 && N.y < -0.5)
    ? mix(1.0, vAo, 0.30)
    : mix(vAo * vAo, vAo, 0.62);

  vec3 lit = albedo * light * wallTint * aoFactor * micro * wallShade * sideContrast;

  float fogT = clamp((dist - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
  float litLuma = dot(lit, vec3(0.299, 0.587, 0.114));
  lit = mix(lit, mix(vec3(litLuma), uFogColor, 0.35), fogT * 0.18);
  fogT *= fogT;
  vec3 finalCol = mix(lit, uFogColor, fogT);

  fragColor = vec4(finalCol, 1.0);
}
`;

const WATER_FS = /* glsl */ `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in float vAo;

uniform sampler2D uTex;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform float uFogStart;
uniform float uFogEnd;
uniform vec3 uCamPos;
uniform float uTime;

out vec4 fragColor;

void main() {
  // Sample cleanly inside the metatile slot (avoiding neighbor atlas bleeding)
  vec4 tex = texture(uTex, vUv);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec2 p = vWorldPos.xz;

  float w1 = sin(p.x * 5.2 + uTime * 2.2 + p.y * 2.1);
  float w2 = cos(p.y * 4.4 - uTime * 1.7 + p.x * 1.6);
  float w3 = sin((p.x - p.y) * 8.5 + uTime * 3.1);
  vec3 N = normalize(vec3((w1 + w3 * 0.4) * 0.08, 1.0, (w2 - w3 * 0.3) * 0.08));

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);
  fresnel = clamp(0.28 + fresnel * 0.62, 0.25, 0.85);
  vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(reflect(-V, N).y * 1.4, 0.0, 1.0));

  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 48.0);
  // Crisp stepped pixel glint sparkle!
  float glint = smoothstep(0.55, 0.72, spec) * 0.85;

  vec3 base = mix(tex.rgb * vec3(0.88, 1.02, 1.12), skyRefl, fresnel * 0.52);
  base += vec3(1.0, 0.98, 0.88) * glint;

  // Subtle shoreline ripple highlight near integer grid edges
  float dist = length(vWorldPos - uCamPos);
  float fogT = clamp((dist - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
  fragColor = vec4(mix(base, uFogColor, fogT * fogT), 0.92);
}
`;

const SHADOW_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in float vAo;
out vec4 fragColor;
void main() {
  vec2 d = vUv * 2.0 - 1.0;
  float r = dot(d, d);
  if (r > 1.0) discard;
  float soft = 1.0 - smoothstep(0.10, 1.0, r);
  fragColor = vec4(0.05, 0.07, 0.10, soft * vAo);
}
`;

const WEATHER_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
in float vAo;
uniform vec4 uColor;
uniform float uShape; // 0=streak(rain), 1=disc(snow/ash/sand/dust/motes), 2=ring(bubbles)
out vec4 fragColor;
void main() {
  float mask = 1.0;
  if (uShape < 0.5) {
    float hx = abs(vUv.x - 0.5) * 2.0;
    float vy = abs(vUv.y - 0.5) * 2.0;
    mask = (1.0 - smoothstep(0.32, 1.0, hx)) * (1.0 - smoothstep(0.62, 1.0, vy));
  } else if (uShape < 1.5) {
    vec2 d = vUv * 2.0 - 1.0;
    float r = dot(d, d);
    if (r > 1.0) discard;
    mask = 1.0 - smoothstep(0.22, 1.0, r);
  } else {
    vec2 d = vUv * 2.0 - 1.0;
    float r = length(d);
    if (r > 1.0) discard;
    float ring = smoothstep(0.54, 0.78, r) * (1.0 - smoothstep(0.82, 1.0, r));
    float glint = 1.0 - smoothstep(0.18, 0.36, length(d - vec2(-0.28, 0.28)));
    mask = clamp(ring * 0.9 + glint * 0.85, 0.0, 1.0);
  }
  float alpha = uColor.a * vAo * mask;
  if (alpha < 0.02) discard;
  fragColor = vec4(uColor.rgb, alpha);
}
`;

function weatherShapeForKind(kind: WeatherParticleKind): number {
  if (kind === 'rain' || kind === 'heavyRain') return 0;
  if (kind === 'bubbles') return 2;
  return 1;
}

const SKY_VS = /* glsl */ `#version 300 es
precision highp float;
out vec2 vNdc;
void main() {
  vec2 pts[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  vNdc = pts[gl_VertexID];
  gl_Position = vec4(vNdc, 0.9999, 1.0);
}
`;

const SKY_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec2 uTanHalfFov;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyBot;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uIsOutdoor;
out vec4 fragColor;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  if (uIsOutdoor < 0.5) {
    fragColor = vec4(uSkyBot, 1.0);
    return;
  }
  vec3 dir = normalize(
    uForward +
    uRight * (vNdc.x * uTanHalfFov.x) +
    uUp * (vNdc.y * uTanHalfFov.y)
  );
  float h = clamp(dir.y, 0.0, 1.0);
  float gradT = pow(max(h, 1e-4), 0.68);
  vec3 col = gradT < 0.42
    ? mix(uSkyBot, uSkyMid, gradT / 0.42)
    : mix(uSkyMid, uSkyTop, (gradT - 0.42) / 0.58);

  // Subtle horizon atmospheric scatter haze
  float horizonBand = exp(-h * 5.2);
  col = mix(col, min(uSkyBot + vec3(0.05, 0.04, 0.02), vec3(0.82, 0.85, 0.88)), horizonBand * 0.24);

  // Rotation-invariant stepped sun disc with restrained atmospheric halo
  float sunAmt = max(dot(dir, uSunDir), 1e-4);
  vec3 sunRight = normalize(cross(vec3(0.0, 1.0, 0.0), uSunDir));
  vec3 sunUp = normalize(cross(uSunDir, sunRight));
  vec2 sunUv = vec2(dot(dir, sunRight), dot(dir, sunUp));
  vec2 sunCell = floor(sunUv * 28.0 + 0.5) / 28.0;
  float sunDiscDist = length(sunCell);
  float sunFront = step(0.8, dot(dir, uSunDir));
  float sunHalo = pow(sunAmt, 14.0) * 0.20 + pow(sunAmt, 5.0) * 0.07 * (1.0 - h * 0.5);
  float sunCore = step(sunDiscDist, 0.055) * sunFront;
  float sunRing = step(sunDiscDist, 0.095) * (1.0 - sunCore) * sunFront;
  col += vec3(1.0, 0.92, 0.72) * (sunHalo + sunRing * 0.18 + sunCore * 0.52);

  // Dual-layer crisp stepped clouds with sun-directed shading and soft horizon fade
  if (dir.y > 0.04) {
    vec2 cloudUv = dir.xz / (dir.y + 0.18);
    float drift1 = floor(uTime * 0.35) * 0.025;
    float drift2 = floor(uTime * 0.20) * 0.02;
    vec2 sunStep = normalize(uSunDir.xz + vec2(0.0001)) * 0.10;

    vec2 p1 = floor((cloudUv * 1.35 + vec2(drift1, 0.0)) * 22.0) / 22.0;
    float c1 = vnoise(p1) * 0.60 + vnoise(p1 * 2.1 + 3.7) * 0.40;
    float c1Lit = vnoise(p1 + sunStep) * 0.60 + vnoise(p1 * 2.1 + sunStep * 2.0 + 3.7) * 0.40;
    float c1Shad = vnoise(p1 - sunStep) * 0.60 + vnoise(p1 * 2.1 - sunStep * 2.0 + 3.7) * 0.40;

    float horizonFade = smoothstep(0.04, 0.22, dir.y) * (1.0 - smoothstep(0.76, 0.95, dir.y));
    float cloudBody1 = smoothstep(0.64, 0.69, c1) * horizonFade;
    float shadeBand = clamp((c1Lit - c1Shad) * 2.2 + 0.5, 0.0, 1.0);

    vec3 cloudLitCol = vec3(0.87, 0.90, 0.94);
    vec3 cloudMidCol = vec3(0.76, 0.82, 0.89);
    vec3 cloudShdCol = vec3(0.60, 0.69, 0.80);
    vec3 mainCloudCol = mix(cloudShdCol, mix(cloudMidCol, cloudLitCol, smoothstep(0.45, 0.92, shadeBand)), smoothstep(0.08, 0.62, shadeBand));
    mainCloudCol = mix(uSkyBot, mainCloudCol, smoothstep(0.04, 0.26, dir.y));

    vec2 p2 = floor((cloudUv * 0.85 + vec2(drift2, 2.3)) * 26.0) / 26.0;
    float c2 = vnoise(p2 + 11.4) * 0.66 + vnoise(p2 * 2.0 + 4.2) * 0.34;
    float cloudBody2 = smoothstep(0.68, 0.72, c2) * horizonFade * 0.72;
    vec3 distCloudCol = mix(uSkyMid, vec3(0.78, 0.84, 0.91), 0.72);

    col = mix(col, distCloudCol, cloudBody2 * 0.70);
    col = mix(col, mainCloudCol, cloudBody1 * 0.84);
  }

  fragColor = vec4(col, 1.0);
}
`;

const POST_VS = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pts[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  vec2 p = pts[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const BRIGHT_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
out vec4 fragColor;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  fragColor = vec4(c * smoothstep(0.86, 1.06, l), 1.0);
}
`;

const BLUR_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uStep;
out vec4 fragColor;
void main() {
  vec3 c = texture(uSrc, vUv).rgb * 0.227027;
  c += texture(uSrc, vUv + uStep * 1.384615).rgb * 0.316216;
  c += texture(uSrc, vUv - uStep * 1.384615).rgb * 0.316216;
  c += texture(uSrc, vUv + uStep * 3.230769).rgb * 0.070270;
  c += texture(uSrc, vUv - uStep * 3.230769).rgb * 0.070270;
  fragColor = vec4(c, 1.0);
}
`;

const COMPOSITE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uBg0;
uniform sampler2D uMinimap;
uniform float uHasBg0;
uniform float uShowMinimap;
uniform float uFlashDarkness;
uniform float uFadeAmount;
uniform vec3 uFadeColor;
uniform vec2 uResolution;
out vec4 fragColor;

void main() {
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 col = scene + bloom * 0.055;

  // Soft highlight shoulder rolloff prevents flat white sky/cloud clipping
  vec3 shoulder = col / (1.0 + max(vec3(0.0), col - vec3(0.78)) * 0.48);
  col = mix(col, shoulder, smoothstep(0.65, 1.05, max(col.r, max(col.g, col.b))));

  // Mild HD-2D warmth & crisp saturation
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 1.05);
  col = mix(col * vec3(0.97, 0.99, 1.03), col * vec3(1.03, 1.01, 0.96), smoothstep(0.35, 0.75, l));

  // Subtle corner vignette
  vec2 centered = vUv * 2.0 - 1.0;
  float vig = 1.0 - dot(centered * vec2(0.75, 0.85), centered * vec2(0.75, 0.85)) * 0.14;
  col *= clamp(vig, 0.78, 1.0);

  if (uFlashDarkness > 0.0) {
    // Measure the lantern radius in screen pixels for a circular falloff.
    float radius = length(centered * vec2(uResolution.x / uResolution.y, 1.0));
    col *= 1.0 - smoothstep(0.30, 1.30, radius) * uFlashDarkness * 0.42;
  }

  // Smooth GBA palette fade (black/white transitions during warps/battles)
  col = mix(col, uFadeColor, clamp(uFadeAmount, 0.0, 1.0));

  // Crisp compact top-right minimap when BG0 dialogue/menu is hidden
  if (uShowMinimap > 0.5) {
    vec2 px = vec2(vUv.x * uResolution.x, (1.0 - vUv.y) * uResolution.y);
    float mapDisplay = 112.0 * (uResolution.x / 960.0);
    float pad = 16.0 * (uResolution.x / 960.0);
    float x0 = uResolution.x - pad - mapDisplay;
    float y0 = pad;
    if (px.x >= x0 - 2.0 && px.x <= x0 + mapDisplay + 2.0 && px.y >= y0 - 2.0 && px.y <= y0 + mapDisplay + 2.0) {
      if (px.x < x0 || px.x > x0 + mapDisplay || px.y < y0 || px.y > y0 + mapDisplay) {
        col = mix(col, vec3(0.10, 0.14, 0.18), 0.82);
      } else {
        vec2 mUv = vec2((px.x - x0) / mapDisplay, (px.y - y0) / mapDisplay);
        vec4 mc = texture(uMinimap, mUv);
        col = mix(col, mc.rgb, mc.a * 0.88);
      }
    }
  }

  // Crisp nearest-neighbor GBA BG0 UI overlay (dialogue boxes, Start menu, choice windows)
  if (uHasBg0 > 0.5) {
    vec2 uiUv = vec2(vUv.x, 1.0 - vUv.y);
    vec4 ui = texture(uBg0, uiUv);
    col = mix(col, ui.rgb, ui.a);
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function requireResource<T>(resource: T | null, name: string): T {
  if (resource === null) throw new Error(`WebGL2 could not create ${name}`);
  return resource;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  src: string,
  shaders: WebGLShader[],
): WebGLShader {
  const s = requireResource(gl.createShader(type), 'shader');
  shaders.push(s);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s) ?? 'unknown shader error';
    throw new Error(`WebGL2 shader compile failed: ${info}`);
  }
  return s;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vsSrc: string,
  fsSrc: string,
  shaders: WebGLShader[],
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, shaders);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, shaders);
  const prog = requireResource(gl.createProgram(), 'program');
  try {
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog) ?? 'unknown link error';
      throw new Error(`WebGL2 program link failed: ${info}`);
    }
    return prog;
  } catch (error) {
    gl.deleteProgram(prog);
    throw error;
  }
}

function makeTexture(
  gl: WebGL2RenderingContext,
  w: number,
  h: number,
  filter: number,
): WebGLTexture {
  const tex = requireResource(gl.createTexture(), 'texture');
  try {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  } catch (error) {
    gl.deleteTexture(tex);
    throw error;
  }
}

function checkFramebuffer(gl: WebGL2RenderingContext, name: string): void {
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error(`WebGL2 ${name} framebuffer incomplete (0x${status.toString(16)})`);
  }
}

function buildPerspectiveViewProj(
  camX: number, camY: number, camZ: number,
  fx: number, fy: number, fz: number,
  rx: number, ry: number, rz: number,
  ux: number, uy: number, uz: number,
  tanHalfFovX: number, tanHalfFovY: number,
  near: number, far: number,
): Float32Array {
  const sx = 1 / tanHalfFovX;
  const sy = 1 / tanHalfFovY;
  const nf = 1 / (near - far);

  // Column-major view matrix mapping world -> camera (right=+X, up=+Y, forward=-Z)
  const v00 = rx, v10 = ux, v20 = -fx;
  const v01 = ry, v11 = uy, v21 = -fy;
  const v02 = rz, v12 = uz, v22 = -fz;
  const tx = -(rx * camX + ry * camY + rz * camZ);
  const ty = -(ux * camX + uy * camY + uz * camZ);
  const tz = fx * camX + fy * camY + fz * camZ;

  // Projection * View directly
  const p22 = (far + near) * nf;
  const p32 = 2 * far * near * nf;

  const out = new Float32Array(16);
  out[0] = sx * v00; out[1] = sy * v10; out[2] = p22 * v20; out[3] = -v20;
  out[4] = sx * v01; out[5] = sy * v11; out[6] = p22 * v21; out[7] = -v21;
  out[8] = sx * v02; out[9] = sy * v12; out[10] = p22 * v22; out[11] = -v22;
  out[12] = sx * tx; out[13] = sy * ty; out[14] = p22 * tz + p32; out[15] = -tz;
  return out;
}

const MINIMAP_SIZE = 19; // 19x19 tile window centered on player

export const SPRITE_PX_SCALE = 0.036;

export function computeBillboardScale(dist: number): number {
  const safeDist = Math.max(0, dist);
  if (safeDist >= 1.8) return 1.0;
  if (safeDist <= 0.55) return 0.66;
  const t = (safeDist - 0.55) / (1.8 - 0.55);
  const smooth = t * t * (3 - 2 * t);
  return 0.66 + (1.0 - 0.66) * smooth;
}

export class VoxelWebGLRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  private contextLost = false;
  private disposed = false;
  private contextNeedsRebuild = false;
  private readonly uniformCache = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };
  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    this.contextNeedsRebuild = true;
  };

  private shaders: WebGLShader[] = [];
  private worldProg: WebGLProgram | null = null;
  private waterProg: WebGLProgram | null = null;
  private shadowProg: WebGLProgram | null = null;
  private skyProg: WebGLProgram | null = null;
  private brightProg: WebGLProgram | null = null;
  private blurProg: WebGLProgram | null = null;
  private compositeProg: WebGLProgram | null = null;
  private weatherProg: WebGLProgram | null = null;

  private atlasTex: WebGLTexture | null = null;
  private cutoutTex: WebGLTexture | null = null;
  private spriteTex: WebGLTexture | null = null;
  private bg0Tex: WebGLTexture | null = null;
  private minimapTex: WebGLTexture | null = null;
  private readonly minimapBytes = new Uint8Array(MINIMAP_SIZE * MINIMAP_SIZE * 4);

  private sceneFbo: WebGLFramebuffer | null = null;
  private sceneColorTex: WebGLTexture | null = null;
  private depthRb: WebGLRenderbuffer | null = null;
  private bloomFboA: WebGLFramebuffer | null = null;
  private bloomTexA: WebGLTexture | null = null;
  private bloomFboB: WebGLFramebuffer | null = null;
  private bloomTexB: WebGLTexture | null = null;

  private emptyVao: WebGLVertexArrayObject | null = null;
  private solidVao: WebGLVertexArrayObject | null = null;
  private solidVbo: WebGLBuffer | null = null;
  private solidCount = 0;
  private cutoutVao: WebGLVertexArrayObject | null = null;
  private cutoutVbo: WebGLBuffer | null = null;
  private cutoutCount = 0;
  private waterVao: WebGLVertexArrayObject | null = null;
  private waterVbo: WebGLBuffer | null = null;
  private waterCount = 0;
  private shadowVao: WebGLVertexArrayObject | null = null;
  private shadowVbo: WebGLBuffer | null = null;
  private shadowCount = 0;
  private dynVao: WebGLVertexArrayObject | null = null;
  private dynVbo: WebGLBuffer | null = null;
  private readonly dynScratch = new Float32Array(256 * 6 * VERTEX_FLOATS);
  private readonly shadowDynScratch = new Float32Array(128 * 6 * VERTEX_FLOATS);
  private readonly weatherScratch = new Float32Array(MAX_WEATHER_PARTICLES * WEATHER_FLOATS_PER_PARTICLE);

  private readonly width: number;
  private readonly height: number;
  private readonly halfW: number;
  private readonly halfH: number;

  private sceneMeta: {
    width: number;
    height: number;
    minimap: Uint8Array;
    ceilColor: [number, number, number];
    isOutdoor: boolean;
    isCave: boolean;
    isUnderwater: boolean;
  } | null = null;

  constructor(canvas: HTMLCanvasElement, width = 960, height = 640) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;
    this.halfW = Math.max(1, width >> 1);
    this.halfH = Math.max(1, height >> 1);
    canvas.width = width;
    canvas.height = height;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 unavailable');
    }
    this.gl = gl;

    try {
      this.initializeResources();
      canvas.addEventListener('webglcontextlost', this.onContextLost);
      canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private initializeResources(): void {
    const { gl, width, height, halfW, halfH } = this;
    this.worldProg = linkProgram(gl, WORLD_VS, WORLD_FS, this.shaders);
    this.waterProg = linkProgram(gl, WORLD_VS, WATER_FS, this.shaders);
    this.shadowProg = linkProgram(gl, WORLD_VS, SHADOW_FS, this.shaders);
    this.skyProg = linkProgram(gl, SKY_VS, SKY_FS, this.shaders);
    this.brightProg = linkProgram(gl, POST_VS, BRIGHT_FS, this.shaders);
    this.blurProg = linkProgram(gl, POST_VS, BLUR_FS, this.shaders);
    this.compositeProg = linkProgram(gl, POST_VS, COMPOSITE_FS, this.shaders);
    this.weatherProg = linkProgram(gl, WORLD_VS, WEATHER_FS, this.shaders);

    this.atlasTex = makeTexture(gl, ATLAS_SIZE, ATLAS_SIZE, gl.NEAREST);
    this.cutoutTex = makeTexture(gl, ATLAS_SIZE, ATLAS_SIZE, gl.NEAREST);
    this.spriteTex = makeTexture(gl, SPRITE_ATLAS_W, SPRITE_ATLAS_H, gl.NEAREST);
    this.bg0Tex = makeTexture(gl, GBA_WIDTH, GBA_HEIGHT, gl.NEAREST);
    this.minimapTex = makeTexture(gl, MINIMAP_SIZE, MINIMAP_SIZE, gl.NEAREST);

    // Scene offscreen FBO + Depth24 renderbuffer
    this.sceneFbo = requireResource(gl.createFramebuffer(), 'scene framebuffer');
    this.sceneColorTex = makeTexture(gl, width, height, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneColorTex, 0);
    this.depthRb = requireResource(gl.createRenderbuffer(), 'scene depth renderbuffer');
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);
    checkFramebuffer(gl, 'scene');

    // Half-res ping-pong bloom FBOs
    this.bloomFboA = requireResource(gl.createFramebuffer(), 'bloom A framebuffer');
    this.bloomTexA = makeTexture(gl, halfW, halfH, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.bloomTexA, 0);
    checkFramebuffer(gl, 'bloom A');

    this.bloomFboB = requireResource(gl.createFramebuffer(), 'bloom B framebuffer');
    this.bloomTexB = makeTexture(gl, halfW, halfH, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.bloomTexB, 0);
    checkFramebuffer(gl, 'bloom B');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.emptyVao = requireResource(gl.createVertexArray(), 'fullscreen vertex array');

    const makeMesh = () => {
      const vao = requireResource(gl.createVertexArray(), 'mesh vertex array');
      let vbo: WebGLBuffer | null = null;
      try {
        vbo = requireResource(gl.createBuffer(), 'mesh vertex buffer');
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        const stride = VERTEX_FLOATS * 4;
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 32);
        gl.enableVertexAttribArray(4);
        gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 36);
        gl.bindVertexArray(null);
        return { vao, vbo };
      } catch (error) {
        gl.deleteVertexArray(vao);
        if (vbo) gl.deleteBuffer(vbo);
        throw error;
      }
    };

    ({ vao: this.solidVao, vbo: this.solidVbo } = makeMesh());
    ({ vao: this.cutoutVao, vbo: this.cutoutVbo } = makeMesh());
    ({ vao: this.waterVao, vbo: this.waterVbo } = makeMesh());
    ({ vao: this.shadowVao, vbo: this.shadowVbo } = makeMesh());
    ({ vao: this.dynVao, vbo: this.dynVbo } = makeMesh());

    const error = gl.getError();
    if (error !== gl.NO_ERROR || gl.isContextLost()) {
      throw new Error(`WebGL2 resource setup failed (0x${error.toString(16)})`);
    }
  }

  isContextLost(): boolean {
    return this.contextLost || this.gl.isContextLost();
  }

  needsRebuild(): boolean {
    return this.contextNeedsRebuild;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.uniformCache.clear();
    this.sceneMeta = null;

    const gl = this.gl;
    const lost =
      this.contextLost ||
      this.contextNeedsRebuild ||
      (typeof gl.isContextLost === 'function' && gl.isContextLost());
    if (!lost) {
      for (const tex of [
        this.atlasTex,
        this.cutoutTex,
        this.spriteTex,
        this.bg0Tex,
        this.minimapTex,
        this.sceneColorTex,
        this.bloomTexA,
        this.bloomTexB,
      ]) {
        if (tex) gl.deleteTexture(tex);
      }
      for (const buf of [this.solidVbo, this.cutoutVbo, this.waterVbo, this.shadowVbo, this.dynVbo]) {
        if (buf) gl.deleteBuffer(buf);
      }
      for (const vao of [
        this.emptyVao,
        this.solidVao,
        this.cutoutVao,
        this.waterVao,
        this.shadowVao,
        this.dynVao,
      ]) {
        if (vao) gl.deleteVertexArray(vao);
      }
      for (const fbo of [this.sceneFbo, this.bloomFboA, this.bloomFboB]) {
        if (fbo) gl.deleteFramebuffer(fbo);
      }
      if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);
      for (const prog of [
        this.worldProg,
        this.waterProg,
        this.shadowProg,
        this.skyProg,
        this.brightProg,
        this.blurProg,
        this.compositeProg,
        this.weatherProg,
      ]) {
        if (prog) gl.deleteProgram(prog);
      }
      for (const shader of this.shaders) {
        if (shader) gl.deleteShader(shader);
      }
    }

    this.atlasTex = null;
    this.cutoutTex = null;
    this.spriteTex = null;
    this.bg0Tex = null;
    this.minimapTex = null;
    this.sceneColorTex = null;
    this.bloomTexA = null;
    this.bloomTexB = null;
    this.solidVbo = null;
    this.cutoutVbo = null;
    this.waterVbo = null;
    this.shadowVbo = null;
    this.dynVbo = null;
    this.emptyVao = null;
    this.solidVao = null;
    this.cutoutVao = null;
    this.waterVao = null;
    this.shadowVao = null;
    this.dynVao = null;
    this.sceneFbo = null;
    this.bloomFboA = null;
    this.bloomFboB = null;
    this.depthRb = null;
    this.worldProg = null;
    this.waterProg = null;
    this.shadowProg = null;
    this.skyProg = null;
    this.brightProg = null;
    this.blurProg = null;
    this.compositeProg = null;
    this.weatherProg = null;
    this.shaders = [];
    this.solidCount = 0;
    this.cutoutCount = 0;
    this.waterCount = 0;
    this.shadowCount = 0;
  }

  private loc(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
    let map = this.uniformCache.get(prog);
    if (!map) {
      map = new Map<string, WebGLUniformLocation | null>();
      this.uniformCache.set(prog, map);
    }
    let l = map.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(prog, name);
      map.set(name, l);
    }
    return l;
  }

  uploadAtlas(composite: Uint32Array, cutout: Uint32Array): void {
    if (this.disposed || this.contextLost || !this.atlasTex || !this.cutoutTex) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D, 0, 0, 0, ATLAS_SIZE, ATLAS_SIZE, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array(composite.buffer, composite.byteOffset, composite.byteLength),
    );
    gl.bindTexture(gl.TEXTURE_2D, this.cutoutTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D, 0, 0, 0, ATLAS_SIZE, ATLAS_SIZE, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array(cutout.buffer, cutout.byteOffset, cutout.byteLength),
    );
  }

  uploadScene(scene: BuiltVoxelScene): void {
    if (this.disposed || this.contextLost || !this.solidVbo || !this.cutoutVbo || !this.waterVbo || !this.shadowVbo) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.solidVbo);
    gl.bufferData(gl.ARRAY_BUFFER, scene.solid, gl.STATIC_DRAW);
    this.solidCount = scene.solidCount;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.cutoutVbo);
    gl.bufferData(gl.ARRAY_BUFFER, scene.cutout, gl.STATIC_DRAW);
    this.cutoutCount = scene.cutoutCount;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.waterVbo);
    gl.bufferData(gl.ARRAY_BUFFER, scene.water, gl.STATIC_DRAW);
    this.waterCount = scene.waterCount;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowVbo);
    gl.bufferData(gl.ARRAY_BUFFER, scene.shadows, gl.STATIC_DRAW);
    this.shadowCount = scene.shadowsCount;

    this.sceneMeta = {
      width: scene.width,
      height: scene.height,
      minimap: scene.minimap,
      ceilColor: scene.ceilColor,
      isOutdoor: scene.isOutdoor,
      isCave: scene.isCave,
      isUnderwater: scene.isUnderwater,
    };
  }

  uploadSprites(pixels: Uint32Array): void {
    if (this.disposed || this.contextLost || !this.spriteTex) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.spriteTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D, 0, 0, 0, SPRITE_ATLAS_W, SPRITE_ATLAS_H, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    );
  }

  uploadBg0(pixels: Uint32Array): void {
    if (this.disposed || this.contextLost || !this.bg0Tex) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.bg0Tex);
    gl.texSubImage2D(
      gl.TEXTURE_2D, 0, 0, 0, GBA_WIDTH, GBA_HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    );
  }

  private updateMinimap(playerX: number, playerZ: number, facingDir: number): void {
    if (!this.sceneMeta) return;
    const { width, height, minimap } = this.sceneMeta;
    const half = MINIMAP_SIZE >> 1;
    const out = this.minimapBytes;

    for (let dy = -half; dy <= half; dy++) {
      for (let dx = -half; dx <= half; dx++) {
        const mx = playerX + dx;
        const mz = playerZ + dy;
        const idx = ((dy + half) * MINIMAP_SIZE + (dx + half)) * 4;
        if (mx < 0 || mz < 0 || mx >= width || mz >= height) {
          out[idx] = 18; out[idx + 1] = 28; out[idx + 2] = 34; out[idx + 3] = 175;
          continue;
        }
        const k = minimap[mz * width + mx];
        if (k === 2) { out[idx] = 48; out[idx + 1] = 148; out[idx + 2] = 228; out[idx + 3] = 225; }
        else if (k === 3) { out[idx] = 38; out[idx + 1] = 108; out[idx + 2] = 52; out[idx + 3] = 235; }
        else if (k === 4) { out[idx] = 196; out[idx + 1] = 88; out[idx + 2] = 74; out[idx + 3] = 240; }
        else if (k === 5) { out[idx] = 250; out[idx + 1] = 212; out[idx + 2] = 74; out[idx + 3] = 255; }
        else if (k === 6) { out[idx] = 68; out[idx + 1] = 158; out[idx + 2] = 72; out[idx + 3] = 225; }
        else if (k === 1) { out[idx] = 112; out[idx + 1] = 114; out[idx + 2] = 122; out[idx + 3] = 235; }
        else { out[idx] = 156; out[idx + 1] = 210; out[idx + 2] = 136; out[idx + 3] = 210; }
      }
    }

    // Center player chevron pixel + facing indicator dot
    const cx = half;
    const cy = half;
    const pIdx = (cy * MINIMAP_SIZE + cx) * 4;
    out[pIdx] = 255; out[pIdx + 1] = 255; out[pIdx + 2] = 255; out[pIdx + 3] = 255;
    const fx = facingDir === 4 ? 1 : facingDir === 3 ? -1 : 0;
    const fy = facingDir === 1 ? 1 : facingDir === 2 ? -1 : 0;
    const fIdx = ((cy + fy) * MINIMAP_SIZE + (cx + fx)) * 4;
    out[fIdx] = 255; out[fIdx + 1] = 86; out[fIdx + 2] = 64; out[fIdx + 3] = 255;

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.minimapTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MINIMAP_SIZE, MINIMAP_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, out);
  }

  render(params: VoxelFrameParams, sprites: readonly SpriteAtlasEntry[]): void {
    if (
      this.disposed ||
      this.contextLost ||
      !this.sceneMeta ||
      !this.skyProg ||
      !this.worldProg ||
      !this.waterProg ||
      !this.shadowProg ||
      !this.brightProg ||
      !this.blurProg ||
      !this.compositeProg ||
      !this.sceneFbo ||
      !this.bloomFboA ||
      !this.bloomFboB
    ) return;
    const gl = this.gl;
    const meta = this.sceneMeta;
    const flashDarkness = params.isFlashCave && meta.isCave && !meta.isOutdoor && !meta.isUnderwater
      ? (Math.max(0, Math.min(params.flashLevel ?? 0, MAX_FLASH_LEVEL)) / MAX_FLASH_LEVEL) * MAX_FLASH_DARKNESS
      : 0;
    const skyProg = this.skyProg;
    const worldProg = this.worldProg;
    const waterProg = this.waterProg;
    const shadowProg = this.shadowProg;
    const brightProg = this.brightProg;
    const blurProg = this.blurProg;
    const compositeProg = this.compositeProg;

    // Camera basis in XZ (yaw: 0=east/+X, PI/2=south/+Z, PI=west/-X, -PI/2=north/-Z)
    const fx = Math.cos(params.camYaw);
    const fy = params.lookPitch ? Math.tan(Math.atan(-0.07) + params.lookPitch) : -0.07;
    const fz = Math.sin(params.camYaw);
    const fLen = Math.hypot(fx, fy, fz);
    const fnx = fx / fLen, fny = fy / fLen, fnz = fz / fLen;

    // right = normalize(forward x up)
    const rLen = Math.hypot(-fnz, fnx) || 1;
    const rnx = -fnz / rLen, rny = 0, rnz = fnx / rLen;
    // up = right x forward
    const unx = rny * fnz - rnz * fny;
    const uny = rnz * fnx - rnx * fnz;
    const unz = rnx * fny - rny * fnx;

    const aspect = this.width / this.height; // 1.5 (3:2 GBA)
    const tanHalfFovX = 0.66; // ~67° horizontal FOV
    const tanHalfFovY = tanHalfFovX / aspect;
    const viewProj = buildPerspectiveViewProj(
      params.camX, params.camY, params.camZ,
      fnx, fny, fnz,
      rnx, rny, rnz,
      unx, uny, unz,
      tanHalfFovX, tanHalfFovY,
      0.12, 42.0,
    );

    // Sun, Atmosphere & 3D Weather profile (covers all Emerald WEATHER_* IDs + lightning pulse)
    const wp = getWeatherProfile(params.weather, meta.isOutdoor, meta.isCave, meta.isUnderwater);
    const lightning = computeLightningFlash(params.weather, params.timeSec);
    const flashBoost = (c: [number, number, number], k: number): [number, number, number] =>
      lightning > 0
        ? [
            Math.min(1, c[0] + (0.90 - c[0]) * lightning * k),
            Math.min(1, c[1] + (0.94 - c[1]) * lightning * k),
            Math.min(1, c[2] + (1.00 - c[2]) * lightning * k),
          ]
        : c;

    let skyTop: [number, number, number] = flashBoost(wp.skyTop, 0.72);
    let skyMid: [number, number, number] = flashBoost(wp.skyMid, 0.65);
    let skyBot: [number, number, number] = flashBoost(wp.skyBot, 0.58);
    let fogColor: [number, number, number] = flashBoost(wp.fogColor, 0.52);
    let sunColor: [number, number, number] = flashBoost(wp.sunColor, 0.85);
    let ambientColor: [number, number, number] = flashBoost(wp.ambientColor, 0.60);
    const fogStart = wp.fogStart;
    const fogEnd = wp.fogEnd;

    if (!meta.isOutdoor && !meta.isCave && !meta.isUnderwater) {
      skyTop = meta.ceilColor;
      skyMid = meta.ceilColor;
      skyBot = meta.ceilColor;
      fogColor = [meta.ceilColor[0] * 0.88, meta.ceilColor[1] * 0.85, meta.ceilColor[2] * 0.80];
    }
    const wallHeight = meta.isCave ? 1.95 : meta.isOutdoor ? 1.56 : 2.02;

    const sunLen = Math.hypot(0.45, 0.77, -0.45);
    const sdx = 0.45 / sunLen, sdy = 0.77 / sunLen, sdz = -0.45 / sunLen;

    // 1) Render 3D scene to offscreen sceneFbo
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky dome pass
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(skyProg);
    gl.uniform3f(this.loc(skyProg, 'uForward'), fnx, fny, fnz);
    gl.uniform3f(this.loc(skyProg, 'uRight'), rnx, rny, rnz);
    gl.uniform3f(this.loc(skyProg, 'uUp'), unx, uny, unz);
    gl.uniform2f(this.loc(skyProg, 'uTanHalfFov'), tanHalfFovX, tanHalfFovY);
    gl.uniform3fv(this.loc(skyProg, 'uSkyTop'), skyTop);
    gl.uniform3fv(this.loc(skyProg, 'uSkyMid'), skyMid);
    gl.uniform3fv(this.loc(skyProg, 'uSkyBot'), skyBot);
    gl.uniform3f(this.loc(skyProg, 'uSunDir'), sdx, sdy, sdz);
    gl.uniform1f(this.loc(skyProg, 'uTime'), params.timeSec);
    gl.uniform1f(this.loc(skyProg, 'uIsOutdoor'), meta.isOutdoor ? 1 : 0);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    const bindWorldUniforms = (prog: WebGLProgram, isCutout: number, isSprite = 0) => {
      gl.useProgram(prog);
      gl.uniformMatrix4fv(this.loc(prog, 'uViewProj'), false, viewProj);
      gl.uniform1f(this.loc(prog, 'uTime'), params.timeSec);
      gl.uniform1f(this.loc(prog, 'uBreeze'), wp.breeze);
      gl.uniform3f(this.loc(prog, 'uSunDir'), sdx, sdy, sdz);
      gl.uniform3fv(this.loc(prog, 'uFogColor'), fogColor);
      gl.uniform1f(this.loc(prog, 'uFogStart'), fogStart);
      gl.uniform1f(this.loc(prog, 'uFogEnd'), fogEnd);
      gl.uniform3f(this.loc(prog, 'uCamPos'), params.camX, params.camY, params.camZ);
      gl.uniform1i(this.loc(prog, 'uTex'), 0);
      if (prog === worldProg) {
        gl.uniform3fv(this.loc(prog, 'uSunColor'), sunColor);
        gl.uniform3fv(this.loc(prog, 'uAmbientColor'), ambientColor);
        gl.uniform1f(this.loc(prog, 'uIsCutout'), isCutout);
        gl.uniform1f(this.loc(prog, 'uIsSprite'), isSprite);
        gl.uniform1f(this.loc(prog, 'uIsOutdoor'), meta.isOutdoor ? 1 : 0);
        gl.uniform1f(this.loc(prog, 'uIsCave'), meta.isCave ? 1 : 0);
        gl.uniform1f(this.loc(prog, 'uIsUnderwater'), meta.isUnderwater ? 1 : 0);
        gl.uniform1f(this.loc(prog, 'uFlashDarkness'), flashDarkness);
        gl.uniform1f(this.loc(prog, 'uWallHeight'), wallHeight);
        gl.uniform3fv(this.loc(prog, 'uCeilColor'), meta.ceilColor);
      }
    };

    // Opaque solid world pass (early-Z, backface culled)
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    bindWorldUniforms(worldProg, 0, 0);
    if (this.solidCount > 0) {
      gl.bindVertexArray(this.solidVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.solidCount);
    }

    // Cutout grass, flowers, fences (double-sided, alpha discard)
    gl.disable(gl.CULL_FACE);
    gl.bindTexture(gl.TEXTURE_2D, this.cutoutTex);
    gl.uniform1f(this.loc(worldProg, 'uIsCutout'), 1);
    gl.uniform1f(this.loc(worldProg, 'uIsSprite'), 0);
    if (this.cutoutCount > 0) {
      gl.bindVertexArray(this.cutoutVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.cutoutCount);
    }

    // Animated water pass
    if (this.waterCount > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      bindWorldUniforms(waterProg, 0);
      gl.uniform3fv(this.loc(waterProg, 'uSkyZenith'), skyTop);
      gl.uniform3fv(this.loc(waterProg, 'uSkyHorizon'), skyBot);
      gl.bindVertexArray(this.waterVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.waterCount);
      gl.disable(gl.BLEND);
    }

    // Soft contact shadows (static + dynamic NPC ovals)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(shadowProg);
    gl.uniformMatrix4fv(this.loc(shadowProg, 'uViewProj'), false, viewProj);
    gl.uniform1f(this.loc(shadowProg, 'uTime'), params.timeSec);
    gl.uniform1f(this.loc(shadowProg, 'uBreeze'), 0);
    if (this.shadowCount > 0) {
      gl.bindVertexArray(this.shadowVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.shadowCount);
    }
    let shIdx = 0;
    for (const sp of sprites) {
      if (!sp.hasShadow) continue;
      if (shIdx + 6 * VERTEX_FLOATS > this.shadowDynScratch.length) break;
      const spY = resolveSurfaceY(sp.elevation, false, meta.isOutdoor, meta.isCave);
      const spDist = Math.hypot(sp.wx - params.camX, sp.wz - params.camZ);
      const spScale = computeBillboardScale(spDist);
      const rx = 0.24 * (sp.width / 16) * spScale;
      const rz = rx * 0.85;
      const cx = sp.wx, cz = sp.wz;
      const d = this.shadowDynScratch;
      const push = (x: number, z: number, u: number, v: number) => {
        d[shIdx++] = x; d[shIdx++] = spY + 0.016; d[shIdx++] = z;
        d[shIdx++] = 0; d[shIdx++] = 1; d[shIdx++] = 0;
        d[shIdx++] = u; d[shIdx++] = v; d[shIdx++] = 0.36; d[shIdx++] = 0;
      };
      push(cx - rx, cz + rz, 0, 1); push(cx + rx, cz + rz, 1, 1); push(cx + rx, cz - rz, 1, 0);
      push(cx - rx, cz + rz, 0, 1); push(cx + rx, cz - rz, 1, 0); push(cx - rx, cz - rz, 0, 0);
    }
    if (shIdx > 0) {
      gl.bindVertexArray(this.dynVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.shadowDynScratch.subarray(0, shIdx), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, shIdx / VERTEX_FLOATS);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // Upright Y-axis cylindrical actor billboards (1:1 square pixel aspect + close-range comfort scale)
    if (sprites.length > 0) {
      let idx = 0;
      const d = this.dynScratch;
      const pxScale = SPRITE_PX_SCALE;
      for (const sp of sprites) {
        if (idx + 6 * VERTEX_FLOATS > d.length) break;
        const spY = resolveSurfaceY(sp.elevation, false, meta.isOutdoor, meta.isCave);
        const spDist = Math.hypot(sp.wx - params.camX, sp.wz - params.camZ);
        const spScale = computeBillboardScale(spDist);
        const halfW = sp.width * pxScale * 0.5 * spScale;
        const hWorld = sp.height * pxScale * spScale;
        const lx = sp.wx - rnx * halfW;
        const lz = sp.wz - rnz * halfW;
        const rxp = sp.wx + rnx * halfW;
        const rzp = sp.wz + rnz * halfW;
        const push = (x: number, y: number, z: number, u: number, v: number, ao: number) => {
          d[idx++] = x; d[idx++] = y; d[idx++] = z;
          d[idx++] = -fnx; d[idx++] = 0.2; d[idx++] = -fnz;
          d[idx++] = u; d[idx++] = v; d[idx++] = ao; d[idx++] = 0;
        };
        push(lx, spY, lz, sp.u0, sp.v1, 0.90);
        push(rxp, spY, rzp, sp.u1, sp.v1, 0.90);
        push(rxp, spY + hWorld, rzp, sp.u1, sp.v0, 1.0);
        push(lx, spY, lz, sp.u0, sp.v1, 0.90);
        push(rxp, spY + hWorld, rzp, sp.u1, sp.v0, 1.0);
        push(lx, spY + hWorld, lz, sp.u0, sp.v0, 1.0);
      }
      if (idx > 0) {
        gl.bindTexture(gl.TEXTURE_2D, this.spriteTex);
        bindWorldUniforms(worldProg, 1, 1);
        gl.uniform1f(this.loc(worldProg, 'uBreeze'), 0);
        gl.bindVertexArray(this.dynVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVbo);
        gl.bufferData(gl.ARRAY_BUFFER, d.subarray(0, idx), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, idx / VERTEX_FLOATS);
      }
    }

    // Camera-wrapped 3D weather particles (rain, storm, sandstorm, ash, snow, bubbles, cave dust, sun motes)
    if (this.weatherProg && wp.particleKind !== 'none' && wp.particleCount > 0) {
      const weatherVerts = fillWeatherVertices(
        this.weatherScratch,
        wp.particleKind,
        params.camX,
        params.camY,
        params.camZ,
        rnx,
        rnz,
        params.timeSec,
        wp.particleCount,
      );
      if (weatherVerts > 0) {
        const wProg = this.weatherProg;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.useProgram(wProg);
        gl.uniformMatrix4fv(this.loc(wProg, 'uViewProj'), false, viewProj);
        gl.uniform1f(this.loc(wProg, 'uTime'), params.timeSec);
        gl.uniform1f(this.loc(wProg, 'uBreeze'), 0);
        gl.uniform4fv(this.loc(wProg, 'uColor'), wp.particleColor);
        gl.uniform1f(this.loc(wProg, 'uShape'), weatherShapeForKind(wp.particleKind));
        gl.bindVertexArray(this.dynVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVbo);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          this.weatherScratch.subarray(0, weatherVerts * VERTEX_FLOATS),
          gl.DYNAMIC_DRAW,
        );
        gl.drawArrays(gl.TRIANGLES, 0, weatherVerts);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    }

    // 2) Half-res Bloom bright-pass -> H blur -> V blur
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.emptyVao);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
    gl.viewport(0, 0, this.halfW, this.halfH);
    gl.useProgram(brightProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
    gl.uniform1i(this.loc(brightProg, 'uScene'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB);
    gl.useProgram(blurProg);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
    gl.uniform1i(this.loc(blurProg, 'uSrc'), 0);
    gl.uniform2f(this.loc(blurProg, 'uStep'), 1.6 / this.halfW, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTexB);
    gl.uniform2f(this.loc(blurProg, 'uStep'), 0, 1.6 / this.halfH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3) Final composite pass (bloom + grade + vignette + GBA fade + minimap + crisp BG0 UI)
    const showMinimap = !params.hasBg0;
    if (showMinimap) {
      this.updateMinimap(params.playerGridX, params.playerGridZ, params.facingDir);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(compositeProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
    gl.uniform1i(this.loc(compositeProg, 'uScene'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
    gl.uniform1i(this.loc(compositeProg, 'uBloom'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.bg0Tex);
    gl.uniform1i(this.loc(compositeProg, 'uBg0'), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.minimapTex);
    gl.uniform1i(this.loc(compositeProg, 'uMinimap'), 3);

    gl.uniform1f(this.loc(compositeProg, 'uHasBg0'), params.hasBg0 ? 1 : 0);
    gl.uniform1f(this.loc(compositeProg, 'uShowMinimap'), showMinimap ? 1 : 0);
    gl.uniform1f(this.loc(compositeProg, 'uFlashDarkness'), flashDarkness);
    gl.uniform1f(this.loc(compositeProg, 'uFadeAmount'), params.fadeAmount);
    gl.uniform3fv(this.loc(compositeProg, 'uFadeColor'), params.fadeColor);
    gl.uniform2f(this.loc(compositeProg, 'uResolution'), this.width, this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
