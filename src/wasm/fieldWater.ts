// World-space stylized 3D JRPG water and waterfall shaders for ThreeHybridRenderer (GLSL ES 1.00).
// Falling sheets layer broad warped curtains, crisp tapered silky ribbons, sparse flow
// glints, and top-lit scalloped foam with zero tile seams and distance-aware softening.
// Horizontal ocean, river, and pond water preserves clear turquoise optics while waterfall
// lip and plunge aprons (vAo > 1.12) blend into animated scalloped foam.

export const FIELD_WATER_VS = /* glsl */ `
attribute float aAo;
attribute float aWaterTag;
varying float vWaterTag;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vAo;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vAo = aAo;
  vWaterTag = aWaterTag;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const FIELD_WATER_FS = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
uniform vec3 uFogColor;
uniform float uFogStart;
uniform float uFogEnd;
uniform float uTime;
varying float vWaterTag;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vAo;

float hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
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

// Rounded multi-lobe dome field for sculpted JRPG foam scallops.
float scallopField(vec2 p, float freqB, vec2 offsetB) {
  float a = vnoise(p);
  float b = vnoise(p * freqB + offsetB);
  return max(a, b * 0.92);
}

vec3 waterEnvTint(vec3 skyHorizon) {
  float horizLum = dot(skyHorizon, vec3(0.299, 0.587, 0.114));
  float envBright = mix(0.60, 1.04, smoothstep(0.16, 0.68, horizLum));
  vec3 skyMood = skyHorizon / max(horizLum, 0.08);
  return mix(vec3(1.0), clamp(skyMood, 0.80, 1.16), 0.20) * envBright;
}

void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 baseN = normalize(vNormal);
  vec3 col;
  float alpha = 0.88;
  float dist = length(vWorldPos - cameraPosition);

  if (vWaterTag < -0.5 || abs(baseN.y) < 0.76) {
    // World-space lateral coordinate stays seamless across vertical and horizontal tiles.
    float isSide = smoothstep(0.45, 0.85, abs(baseN.x));
    float s = abs(baseN.x) > 0.5 ? vWorldPos.z : vWorldPos.x;

    // Differential downward flow speeds (+uTime moves features toward -Y).
    float ySlow = vWorldPos.y + uTime * 1.16;
    float yMed = vWorldPos.y + uTime * 1.94;
    float yFast = vWorldPos.y + uTime * 2.78;
    float yFoam = vWorldPos.y + uTime * 2.26;

    // Distance-aware softening preserves crisp near silk while keeping far views painterly.
    float nearVis = 1.0 - smoothstep(4.5, 13.0, dist);
    float midVis = 1.0 - smoothstep(9.0, 24.0, dist);
    float softEdge = mix(0.055, 0.0, midVis);

    // Subtle zero-mean lateral sway so curtains breathe organically as they fall.
    float warpA = vnoise(vec2(s * 0.64 + 2.1, ySlow * 0.30)) - 0.5;
    float warpB = vnoise(vec2(s * 1.55 - 4.3, yMed * 0.48 + 1.7)) - 0.5;
    float sw = s + warpA * 0.26 + warpB * 0.09;

    // Layer 1: Broad asymmetric depth curtains separating cobalt troughs and cerulean sheets.
    float curA = vnoise(vec2(sw * 1.16 + 1.3, ySlow * 0.24));
    float curAShift = vnoise(vec2(sw * 1.16 + 1.48, ySlow * 0.24));
    float curB = vnoise(vec2(sw * 1.95 - 7.1, ySlow * 0.38 + 3.2));
    float curRaw = curA * 0.65 + curB * 0.35;
    float curtain = smoothstep(0.32 - softEdge, 0.54 + softEdge, curRaw);
    float curLit = clamp(0.50 + (curAShift - curA) * 2.6, 0.0, 1.0);

    // Layer 2: Varied cyan-aqua silky ribbons with crisp painted edges, breakup, and taper.
    float ribA = vnoise(vec2(sw * 2.85 + 9.4, yMed * 0.26));
    float ribB = vnoise(vec2(sw * 1.52 - 3.6, yMed * 0.46 + 11.7));
    float ribBreak = vnoise(vec2(sw * 1.85 + 4.8, yMed * 0.66 - 5.2));
    float lipSpread = smoothstep(1.04, 1.34, vAo) * 0.20;
    float ribField = ribA * 0.68 + ribB * 0.32 - (0.56 - ribBreak) * 0.56 + lipSpread;
    float ribbon = smoothstep(0.39 - softEdge, 0.51 + softEdge, ribField);
    float ribbonHi = smoothstep(0.51 - softEdge, 0.63 + softEdge, ribField);

    // Layer 3: Slim tapered aqua sheen streams and sparse clustered silk highlights.
    float swFine = sw + (vnoise(vec2(s * 2.9 + 5.2, yFast * 0.44)) - 0.5) * 0.07;
    float strA = vnoise(vec2(swFine * 4.35 - 4.7, yFast * 0.25));
    float strB = vnoise(vec2(swFine * 6.40 + 8.3, yFast * 0.38 + 2.9));
    float strEnv = smoothstep(0.28, 0.60, ribB * 0.52 + ribBreak * 0.48);
    float strField = strA * 0.72 + strB * 0.28 - (1.0 - strEnv) * 0.34;
    float streak = smoothstep(0.46 - softEdge, 0.57 + softEdge, strField) * (0.48 + 0.52 * midVis);
    float silkGlint = smoothstep(0.59, 0.68, strField) * strEnv * (0.30 + 0.70 * nearVis);

    // Harmonized cerulean-to-turquoise palette tinted gently by live sky/weather mood.
    vec3 envTint = waterEnvTint(uSkyHorizon);
    vec3 cDeep = vec3(0.045, 0.32, 0.70) * envTint;
    vec3 cBody = vec3(0.095, 0.54, 0.88) * envTint;
    vec3 cCyan = vec3(0.20, 0.78, 0.94) * envTint;
    vec3 cAqua = vec3(0.46, 0.89, 0.98) * envTint;
    vec3 cSheen = vec3(0.74, 0.955, 1.0) * envTint;
    vec3 cFoamShadow = vec3(0.46, 0.70, 0.92) * envTint;
    vec3 cFoamLit = vec3(0.95, 0.99, 1.0) * envTint;

    vec3 body = mix(cDeep, cBody, curtain * (0.80 + 0.20 * curLit));
    body = mix(body, cCyan, ribbon * (0.76 + 0.24 * curLit));
    body = mix(body, cAqua, ribbonHi * (0.68 + 0.32 * curLit));
    body = mix(body, cSheen, clamp(streak * 0.40 + silkGlint * 0.34, 0.0, 0.68));

    // Cooler, deeper shading on outer side cheeks for volumetric 3D cascade depth.
    vec3 sideTint = vec3(0.038, 0.26, 0.60) * envTint;
    col = mix(body, mix(sideTint, body, 0.62), isSide);

    // Restrained Fresnel sky sheen along glancing faces.
    float ndv = abs(dot(baseN, V));
    float rim = pow(max(1.0 - ndv, 0.0), 2.4);
    col = mix(col, mix(cAqua, uSkyHorizon, 0.35), rim * 0.14 * (1.0 - isSide * 0.45));

    // Layer 4: Crisp tapered, top-lit scalloped falling foam tongues riding ribbon surges.
    vec2 fUv = vec2(sw * 3.05 + 2.8, yFoam * 0.56);
    float fWarp = (vnoise(fUv * vec2(0.85, 1.1) + vec2(4.1, -3.2)) - 0.5) * 0.18;
    vec2 fBase = vec2(fUv.x + fWarp, fUv.y);
    float fA = vnoise(fBase);
    float fLobe = scallopField(fBase, 1.72, vec2(-6.3, 5.1));
    float fAbove = vnoise(fBase + vec2(0.0, 0.20));
    float carrier = ribbon * (0.58 + 0.42 * curtain);
    float wispRaw = fLobe - (1.0 - carrier) * 0.26;
    float wisp = smoothstep(0.57 - softEdge * 0.5, 0.66 + softEdge * 0.5, wispRaw)
      * (1.0 - isSide * 0.50) * (0.56 + 0.44 * midVis);
    float wispCore = smoothstep(0.65, 0.75, wispRaw);
    float wispLit = smoothstep(0.24, 0.78, 0.32 + (fA - fAbove) * 3.4 + wispCore * 0.28);
    col = mix(col, mix(cFoamShadow, cFoamLit, wispLit), wisp * 0.78);

    // Gentle aerated mist rising smoothly near pool level without tile seams.
    float poolMist = (1.0 - smoothstep(-0.09, 0.68, vWorldPos.y)) * (0.14 + 0.10 * fLobe);
    col = mix(col, mix(cCyan, cFoamShadow, 0.52), poolMist * (1.0 - isSide * 0.35));

    // Rounded scalloped shaded crest & plunge-base foam replacing flat white bars.
    float edgeAo = smoothstep(1.04, 1.35, vAo);
    float foamAlpha = wisp * 0.78;
    if (edgeAo > 0.001) {
      float bWarp = (vnoise(vec2(sw * 1.45 + 1.2, yFoam * 0.82)) - 0.5) * 0.22;
      vec2 bBase = vec2((sw + bWarp) * 2.35 + 5.7, yFoam * 1.18 - 1.3);
      float bA = vnoise(bBase);
      float bLobe = scallopField(bBase, 1.78, vec2(-2.1, 3.4));
      float bAbove = vnoise(bBase + vec2(0.0, 0.22));
      float bankRaw = edgeAo * 0.86 + (bLobe - 0.56) * 0.94;
      float bankMask = smoothstep(0.38, 0.53, bankRaw);
      float bankCore = smoothstep(0.56, 0.73, bankRaw);
      float bankLit = smoothstep(0.20, 0.74, 0.22 + 0.44 * bankCore + (bA - bAbove) * 3.6 + 0.14 * edgeAo);
      col = mix(col, mix(cFoamShadow, cFoamLit, bankLit), bankMask * 0.94);
      foamAlpha = max(foamAlpha, bankMask * 0.94);
    }

    alpha = mix(0.90, 0.98, clamp(foamAlpha, 0.0, 1.0));
  } else {
    vec4 tex = texture2D(uAtlas, vUv);
    float w1 = sin(vWorldPos.x * 3.8 + uTime * 1.9 + vWorldPos.z * 2.1);
    float w2 = cos(vWorldPos.z * 3.5 - uTime * 1.6 + vWorldPos.x * 1.4);
    float w3 = sin((vWorldPos.x - vWorldPos.z) * 6.8 + uTime * 2.6);
    vec3 N = normalize(vec3((w1 + w3 * 0.32) * 0.065, 1.0, (w2 - w3 * 0.24) * 0.065));
    vec3 L = normalize(vec3(0.45, 0.77, -0.45));
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 96.0) * 0.44;
    float fresnel = clamp(0.24 + pow(max(1.0 - clamp(dot(N, V), 0.0, 1.0), 0.0), 2.1) * 0.62, 0.24, 0.84);
    float depthTint = clamp(0.5 + 0.5 * sin(vWorldPos.x * 0.6 + vWorldPos.z * 0.5), 0.0, 1.0);
    vec3 turquoise = mix(vec3(0.025, 0.46, 0.79), vec3(0.06, 0.79, 0.85), depthTint);
    vec3 baseWater = mix(tex.rgb, turquoise, 0.9);
    vec3 refl = mix(uSkyHorizon, uSkyZenith, clamp(reflect(-V, N).y * 1.35, 0.0, 1.0));
    float ripple = sin(vWorldPos.z * 25.0 + 2.3 * w1 - 2.8 * uTime);
    float crest = smoothstep(0.90, 0.99, ripple) * smoothstep(0.3, 0.89, (w1 + w2) * 0.5)
      * (1.0 - smoothstep(4.0, 14.0, dist)) * 0.44;
    col = mix(baseWater, refl, fresnel * 0.46) + vec3(0.94, 0.99, 1.0) * (crest + spec);

    // Low bits encode the surface. The crest travels in the same world
    // direction as the current, including when seen from the opposite bank.
    float tag = floor(vWaterTag + 0.5);
    float kind = mod(tag, 8.0);
    float nearWave = 1.0 - smoothstep(4.0, 13.0, dist);
    if (kind >= 1.0 && kind <= 4.0) {
      vec2 dir = kind < 2.5 ? vec2(kind < 1.5 ? 1.0 : -1.0, 0.0)
                            : vec2(0.0, kind < 3.5 ? -1.0 : 1.0);
      vec2 path = vec2(dot(vWorldPos.xz, dir), dot(vWorldPos.xz, vec2(-dir.y, dir.x)));
      float crossWave = sin(path.y * 8.0 + 0.32 * w1);
      float along = path.x - uTime * 1.28;
      float sweep = cos((along + 0.112 * crossWave + 0.025 * w2) * 9.7);
      float streak = vnoise(vec2(along * 2.2, path.y * 16.0 + 0.48 * w1));
      float shoal = smoothstep(0.68, 0.98, sweep) * smoothstep(0.32, 0.73, streak);
      col = mix(col, vec3(0.055, 0.27, 0.60), 0.58);
      col += vec3(0.065, 0.115, 0.15) * (sweep * 0.5 + 0.5) * nearWave;
      col = mix(col, vec3(0.78, 0.96, 1.0), nearWave * (0.80 * shoal + 0.28 * smoothstep(0.72, 0.88, streak)));
    } else if (kind == 5.0) {
      // The calm dark patch is the visual cue for a diveable pool.
      col = mix(col, vec3(0.018, 0.115, 0.41), 0.73 - 0.15 * fresnel);
      col += vec3(0.25, 0.52, 0.62) * (crest + 0.035 * w2);
    } else if (kind == 7.0) {
      // Pale, wet tidal flats remain distinct from surfable water. A thin
      // sheet of reflected sky washes across the sand with each wave.
      float wet = smoothstep(-0.42, 0.73, w1 * 0.71 + w2 * 0.32);
      float grain = vnoise(vWorldPos.xz * 15.0);
      vec3 sand = vec3(0.89, 0.79, 0.55) * (0.91 + 0.12 * grain);
      vec3 wash = mix(sand, vec3(0.57, 0.78, 0.77), 0.35 + wet * 0.39);
      col = mix(wash, refl, fresnel * 0.26) + vec3(0.8, 0.93, 0.94) * (0.61 * crest + spec);
    }
    if ((tag >= 8.0 || kind == 6.0) && nearWave > 0.0) {
      vec2 tile = fract(vWorldPos.xz);
      vec4 dry = mod(floor(tag / vec4(8.0, 16.0, 32.0, 64.0)), 2.0);
      vec4 edges = mix(vec4(1.0), vec4(tile.y, 1.0 - tile.y, tile.x, 1.0 - tile.x), dry);
      float shore = min(min(edges.x, edges.y), min(edges.z, edges.w));
      if (kind == 6.0) {
        shore = length(tile - 0.5) - 0.31;
        col *= 0.68 + 0.32 * smoothstep(-0.07, 0.19, shore);
      }
      float sea = vnoise(vWorldPos.xz * 9.5 + vec2(0.44, -0.32) * uTime);
      float rim = abs(shore - 0.051 - 0.022 * w1 - 0.051 * (sea - 0.5));
      float foam = (1.0 - smoothstep(0.014, 0.05, rim)) * (0.35 + 0.59 * sea);
      col = mix(col, vec3(0.83, 0.98, 0.97), nearWave * foam);
    }

    // Waterfall lips, crest bevels, and bottom splash aprons use rounded scalloped shaded foam.
    if (vAo > 1.12) {
      float foamT = smoothstep(1.12, 1.32, vAo);
      vec2 fP = vec2(vWorldPos.x, vWorldPos.z - uTime * 1.55);
      float fWarp = (vnoise(fP * vec2(1.6, 2.4) + vec2(3.1, 7.4)) - 0.5) * 0.24;
      vec2 pBase = vec2((vWorldPos.x + fWarp) * 2.65, fP.y * 4.8);
      float pA = vnoise(pBase);
      float pLobe = scallopField(pBase, 1.76, vec2(5.2, -2.6));
      float pUp = vnoise(pBase + vec2(0.0, -0.22));
      float scallop = smoothstep(0.52, 0.65, pLobe - (1.0 - foamT) * 0.24);
      float crestLit = smoothstep(0.64, 0.80, pLobe);
      float litFoam = smoothstep(0.22, 0.76, 0.26 + (pA - pUp) * 3.4 + crestLit * 0.38);
      vec3 envTint = waterEnvTint(uSkyHorizon);
      vec3 fShadow = vec3(0.46, 0.70, 0.92) * envTint;
      vec3 fLight = vec3(0.95, 0.99, 1.0) * envTint;
      col = mix(col, mix(fShadow, fLight, litFoam), scallop * 0.90 * foamT);
      alpha = mix(alpha, 0.96, scallop * 0.68 * foamT);
    }
  }

  float fogT = clamp((dist - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
  gl_FragColor = vec4(mix(col, uFogColor, fogT * fogT), alpha);
}
`;
