// World-space outdoor sky dome for ThreeHybridRenderer (GLSL ES 1.00).
// Every cloud cluster and ridge samples smooth unit-circle/tangent coordinates
// from normalize(vDir) with zero atan() wrap so turning stays seam-free and
// mountains remain stationary while multi-layer clouds drift calmly.
export const FIELD_SKY = /* glsl */ `
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyBot;
uniform float uTime;
uniform float uIsOutdoor;
varying vec3 vDir;

float hash1(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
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

// Smooth dome-shaped noise: rounded crowns with pinched creases.
float billow2(vec2 p) {
  float c = 2.0 * noise2(p) - 1.0;
  return 1.0 - c * c;
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(k, 0.0001);
  return min(a, b) - h * h * k * 0.25;
}

float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

vec2 rot2(vec2 v, float a) {
  float s = sin(a);
  float c = cos(a);
  return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
}

// Evaluates one sculpted puffy cumulus lobe inside a cluster's tangent frame.
void addPuff(
  vec2 p,
  vec2 center,
  float radius,
  float frontBias,
  inout float sd,
  inout vec3 accN,
  inout float accW
) {
  vec2 d = p - center;
  float circleSd = length(d) - radius;
  sd = smin(sd, circleSd, radius * 0.56);

  vec2 q = d / max(radius * 1.14, 0.001);
  float h = max(0.0, 1.0 - dot(q, q));
  float w = h * h * (0.60 + 0.40 * frontBias);
  accN += vec3(q.x, q.y, sqrt(h)) * w;
  accW += w;
}

// Shades a single multi-lobe cumulus formation in tangent space (u, v).
// Returns rgb cloud color and coverage alpha.
vec4 shadeCluster(
  vec2 p,
  float seed,
  float cloudTop,
  vec2 sunXZ,
  vec2 tang,
  vec2 clusterDir,
  float worldSunY,
  vec3 cHighlight,
  vec3 cWhite,
  vec3 cShadowMid,
  vec3 cShadowDeep,
  vec3 cRim,
  float clearBlue,
  float rimStrength,
  float isDistant
) {
  float h0 = hash1(seed + 1.37);
  float h1 = hash1(seed + 4.91);
  float h2 = hash1(seed + 8.53);
  float h3 = hash1(seed + 12.17);
  float h4 = hash1(seed + 16.43);
  float mirror = h1 > 0.5 ? 1.0 : -1.0;

  vec2 seedOff = vec2(seed * 7.31 + 2.1, seed * 4.87 + 5.7);
  float sd = 10.0;
  vec3 accN = vec3(0.0);
  float accW = 0.0;

  // Asymmetric stacked cauliflower lobes: main crown, turret, shoulders, flanks.
  addPuff(p, vec2(0.008 * mirror, 0.098 + 0.022 * h2), 0.068 + 0.011 * h3, 0.95, sd, accN, accW);
  addPuff(p, vec2(-0.064 * mirror, 0.074 + 0.018 * h3), 0.052 + 0.009 * h4, 0.72, sd, accN, accW);
  addPuff(p, vec2(0.078 * mirror, 0.058 + 0.016 * h4), 0.055 + 0.009 * h2, 0.80, sd, accN, accW);
  addPuff(p, vec2(-0.128 * mirror, 0.036 + 0.012 * h0), 0.044 + 0.008 * h1, 0.48, sd, accN, accW);
  addPuff(p, vec2(0.144 * mirror, 0.032 + 0.012 * h2), 0.040 + 0.008 * h3, 0.54, sd, accN, accW);
  if (isDistant < 0.5) {
    addPuff(p, vec2(0.036 * mirror, 0.130 + 0.016 * h1), 0.038 + 0.009 * h4, 1.0, sd, accN, accW);
  }

  // Softly billowing flat condensation base.
  float baseLow = noise2(vec2(p.x * 9.0 + seedOff.x, seedOff.y));
  float baseCut = -(p.y - (0.012 + 0.007 * (baseLow - 0.5)));
  sd = smax(sd, baseCut, 0.030);

  // Fine scalloped cauliflower ruffle along the outer silhouette.
  float b1 = billow2(p * 16.5 + seedOff);
  float b2 = isDistant < 0.5 ? billow2(p * 33.0 - seedOff * 0.65) : 0.5;
  float ruffle = (b1 * 0.0135 + b2 * 0.0055) - 0.010;
  sd -= ruffle;

  float edgeFeather = isDistant < 0.5 ? 0.0055 : 0.009;
  float alpha = smoothstep(edgeFeather, -edgeFeather, sd) * smoothstep(0.002, 0.018, p.y);
  if (alpha < 0.004) return vec4(0.0);

  // Combine per-puff 3D sphere normals with subtle micro-billow relief.
  vec3 N = accW > 0.0005 ? normalize(accN / accW + vec3(0.0, 0.08, 0.18)) : vec3(0.0, 0.35, 0.93);

  float localSunX = dot(sunXZ, tang);
  float localSunZ = mix(0.62, dot(sunXZ, -clusterDir), 0.22);
  vec3 localSun = normalize(vec3(localSunX, worldSunY * 0.92, localSunZ));

  if (isDistant < 0.5) {
    float bShift = billow2(p * 16.5 + seedOff + localSun.xy * 0.38);
    float microBump = (bShift - b1) * 1.15;
    N = normalize(N + vec3(localSun.x, localSun.y, 0.0) * microBump * 0.42);
  }

  float ndl = dot(N, localSun);
  float hNorm = clamp(p.y / max(cloudTop, 0.10), 0.0, 1.0);
  float belly = smoothstep(0.08, 0.54, hNorm);

  float lit = clamp(ndl * 0.54 + belly * 0.50 + 0.14, 0.0, 1.0);
  lit = mix(lit, smoothstep(0.18, 0.84, lit), 0.48);

  float highlight = smoothstep(0.70, 0.95, lit) * smoothstep(0.32, 0.72, hNorm);

  vec3 col = mix(cShadowMid, cWhite, smoothstep(0.28, 0.62, lit));
  col = mix(cShadowDeep, col, smoothstep(0.04, 0.36, lit));
  col = mix(col, cHighlight, highlight * (isDistant < 0.5 ? 0.88 : 0.55));

  // Restrained warm rim along sun-facing upper cloud edges.
  vec2 n2 = N.xy;
  float n2Len = length(n2);
  vec2 n2Dir = n2Len > 0.001 ? n2 / n2Len : vec2(0.0, 1.0);
  vec2 s2Dir = normalize(vec2(localSun.x, localSun.y + 0.25));
  float rimEdge = smoothstep(-0.024, -0.001, sd);
  float sunFace = smoothstep(-0.05, 0.68, dot(n2Dir, s2Dir));
  float warmRim = rimEdge * sunFace * smoothstep(0.24, 0.68, hNorm) * clearBlue * rimStrength;
  col = mix(col, cRim, warmRim * 0.26);

  return vec4(col, alpha);
}

// Far alpine mountain silhouette on the unit circle (broad sweeping ranges).
float farMountainH(vec2 r) {
  float warp = (noise2(r * 2.0 + vec2(3.7, 1.9)) - 0.5) * 0.42;
  vec2 rw = rot2(r, warp * 0.24);
  float n1 = noise2(rw * 2.7 + vec2(5.1, 2.3));
  float n2 = noise2(rw * 6.1 + vec2(11.7, 8.4));
  float n3 = noise2(rw * 13.4 + vec2(2.9, 17.2));
  float n4 = noise2(r * 27.0 + vec2(9.1, 4.6));
  float macro = 0.5 + 0.5 * (r.x * 0.48 - r.y * 0.24 + 0.42 * (r.x * r.x - r.y * r.y));
  float ridgePeak = 0.5 + 0.5 * sin(r.x * 4.6 + r.y * 1.2 + 0.85);
  float shape = pow(max(n1, 0.0001), 1.25) * 0.44 + n2 * 0.26 + n3 * 0.12 + n4 * 0.06 + ridgePeak * 0.12;
  return 0.106 + 0.094 * shape + 0.014 * macro;
}

// Mid-far misty forested ridge height on the unit circle.
float midRidgeH(vec2 r) {
  float n1 = noise2(r * 3.8 + vec2(14.2, 6.1));
  float n2 = noise2(r * 9.3 + vec2(4.7, 19.3));
  float conifers = billow2(r * 58.0 + vec2(1.4, 8.2)) * 0.0055
    + billow2(r * 108.0 + vec2(7.3, 2.9)) * 0.0028;
  return 0.076 + 0.056 * (n1 * 0.68 + n2 * 0.32) + conifers;
}

// Midground rolling forested foothill height with scalloped tree canopy crest.
float foothillH(vec2 r) {
  float n1 = noise2(r * 5.2 + vec2(9.4, 13.1));
  float n2 = noise2(r * 12.7 + vec2(1.8, 5.6));
  float crowns = billow2(r * 34.0 + vec2(4.5, 2.2)) * 0.0105
    + billow2(r * 70.0 + vec2(11.1, 6.8)) * 0.0052;
  return 0.048 + 0.044 * (n1 * 0.66 + n2 * 0.34) + crowns;
}

// Near-horizon forest treeline sitting directly behind ground-level trunks.
float nearForestH(vec2 r) {
  float n1 = noise2(r * 6.8 + vec2(2.3, 16.4));
  float crowns = billow2(r * 42.0 + vec2(3.1, 9.7)) * 0.0145
    + billow2(r * 86.0 + vec2(15.3, 1.8)) * 0.0062;
  return 0.028 + 0.024 * n1 + crowns;
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y * 1.45, 0.0, 1.0);
  vec3 baseSky = h < 0.35
    ? mix(uSkyBot, uSkyMid, h / 0.35)
    : mix(uSkyMid, uSkyTop, (h - 0.35) / 0.65);

  if (uIsOutdoor <= 0.5) {
    gl_FragColor = vec4(baseSky, 1.0);
    return;
  }

  // Classify weather directly from renderer-supplied sky palette.
  float skyLum = dot(uSkyMid, vec3(0.299, 0.587, 0.114));
  float blueSpread = uSkyMid.b - uSkyMid.r;
  float clearBlue = smoothstep(0.26, 0.46, blueSpread) * smoothstep(0.42, 0.54, skyLum);
  float nonClear = 1.0 - clearBlue;
  float warmDry = smoothstep(0.06, 0.24, uSkyBot.r - uSkyBot.b) * smoothstep(0.50, 0.68, skyLum);
  float overcast = nonClear * (1.0 - warmDry * 0.65);
  float thickHaze = smoothstep(0.18, 0.02, max(abs(blueSpread), abs(uSkyBot.r - uSkyBot.b)));
  float stormDark = nonClear * smoothstep(0.52, 0.28, skyLum);

  // Align sky lighting with ThreeHybridRenderer sunLight at (+9, +15, -9).
  vec3 worldSun = normalize(vec3(0.45, 0.77, -0.45));
  vec2 sunXZ = normalize(worldSun.xz);

  // Vivid summer blue-cyan gradient mapped across ground-level view (d.y 0..0.38)
  // while continuing cleanly toward zenith.
  vec3 summerBot = vec3(0.66, 0.89, 0.98);
  vec3 summerLowMid = vec3(0.39, 0.76, 0.97);
  vec3 summerUpper = vec3(0.22, 0.57, 0.93);
  vec3 summerZenith = vec3(0.10, 0.37, 0.83);
  float sy = clamp(d.y, 0.0, 1.0);
  vec3 summerSky = mix(summerBot, summerLowMid, smoothstep(0.0, 0.15, sy));
  summerSky = mix(summerSky, summerUpper, smoothstep(0.13, 0.31, sy));
  summerSky = mix(summerSky, summerZenith, smoothstep(0.28, 0.72, sy));

  // Subtle horizon glow and gentle warm solar scatter toward sun azimuth.
  float sunDot = max(dot(d, worldSun), 0.0);
  float s2 = sunDot * sunDot;
  float horizonGlow = exp(-max(d.y, 0.0) * 11.5);
  summerSky = mix(summerSky, vec3(0.76, 0.94, 1.0), horizonGlow * 0.34);
  summerSky += vec3(1.0, 0.95, 0.84) * (s2 * s2 * sunDot * 0.11);

  vec3 col = mix(baseSky, clamp(summerSky, 0.0, 1.0), clearBlue);

  // Soft overcast cloud deck tinting for rainy/stormy/snowy/foggy states.
  if (overcast > 0.02 && d.y > 0.02) {
    vec2 ovUv = d.xz * 1.45 / (d.y + 0.34) + vec2(uTime * 0.009, uTime * 0.003);
    float ovN = noise2(ovUv) * 0.58 + noise2(ovUv * 2.3 + vec2(4.1, 1.7)) * 0.28
      + noise2(ovUv * 5.2 + vec2(9.3, 3.8)) * 0.14;
    vec3 ovDark = mix(uSkyTop * 0.88, uSkyMid * 0.92, 0.45);
    vec3 ovLight = mix(uSkyMid, uSkyBot, 0.65);
    vec3 ovCol = mix(ovDark, ovLight, smoothstep(0.28, 0.76, ovN));
    float ovFade = smoothstep(0.02, 0.14, d.y);
    float ovAmt = overcast * ovFade * mix(0.32, 0.78, max(stormDark, thickHaze * 0.75));
    col = mix(col, ovCol, clamp(ovAmt, 0.0, 1.0));
  }

  // Shared weather-adaptive cloud palette (periwinkle shadows on clear days).
  vec3 cHighlight = mix(clamp(uSkyBot * 1.12, 0.0, 1.0), vec3(1.0, 0.995, 0.965), clearBlue);
  vec3 cWhite = mix(mix(uSkyMid, uSkyBot, 0.58), vec3(0.955, 0.98, 1.0), clearBlue);
  vec3 cShadowMid = mix(mix(uSkyTop, uSkyMid, 0.42), vec3(0.71, 0.76, 0.95), clearBlue);
  vec3 cShadowDeep = mix(uSkyTop * 0.90, vec3(0.58, 0.65, 0.89), clearBlue);
  vec3 cRim = mix(mix(uSkyBot, vec3(1.0, 0.92, 0.76), warmDry), vec3(1.0, 0.94, 0.80), clearBlue);
  float rimStrength = max(clearBlue, warmDry * 0.75);
  float cloudVis = mix(1.0, 0.42, thickHaze) * mix(1.0, 0.78, warmDry * nonClear);

  // Subtle high-altitude cirrus wisps for sky depth stratification.
  if (d.y > 0.14) {
    vec2 ciUv = d.xz * vec2(1.05, 0.62) / (d.y + 0.24) + vec2(uTime * 0.0022, -uTime * 0.0008);
    ciUv = rot2(ciUv, 0.28);
    float w1 = noise2(vec2(ciUv.x * 1.9, ciUv.y * 5.6) + vec2(2.4, 7.1));
    float w2 = noise2(vec2(ciUv.x * 4.2 + w1 * 0.8, ciUv.y * 10.5) + vec2(8.1, 3.2));
    float wisp = smoothstep(0.60, 0.84, w1 * 0.56 + w2 * 0.44)
      * smoothstep(0.14, 0.28, d.y) * (1.0 - smoothstep(0.62, 0.92, d.y));
    vec3 ciCol = mix(mix(uSkyMid, uSkyBot, 0.68), vec3(0.92, 0.975, 1.0), clearBlue);
    col = mix(col, ciCol, clamp(wisp * 0.24 * cloudVis * (1.0 - stormDark * 0.6), 0.0, 1.0));
  }

  float horizLen = length(d.xz);
  vec2 ring = horizLen > 0.0001 ? d.xz / horizLen : vec2(0.0, -1.0);

  // Overhead puffy cumulus layer (blends gently above ground-level view).
  if (d.y > 0.26) {
    vec2 ovhUv = d.xz * 1.55 / (d.y + 0.30) + vec2(uTime * 0.0046, uTime * 0.0018);
    float p1 = billow2(ovhUv * 1.4 + vec2(3.1, 5.2));
    float p2 = billow2(ovhUv * 3.1 + vec2(7.8, 1.9));
    float cover = smoothstep(0.56, 0.72, p1 * 0.66 + p2 * 0.34);
    float shad = billow2(ovhUv * 1.4 + vec2(3.1, 5.2) - sunXZ * 0.22);
    vec3 ovhCol = mix(cShadowMid, cWhite, smoothstep(0.32, 0.74, shad * 0.5 + p1 * 0.5));
    float topFade = smoothstep(0.26, 0.44, d.y);
    col = mix(col, ovhCol, clamp(cover * topFade * 0.72 * cloudVis, 0.0, 1.0));
  }

  // Distant softer cumulus bank (10 clusters, slower drift for parallax depth).
  if (d.y > 0.09 && d.y < 0.33) {
    vec2 distRing = rot2(ring, -uTime * 0.0019);
    vec3 distHaze = mix(uSkyBot, vec3(0.68, 0.88, 0.98), clearBlue);
    vec3 dHi = mix(distHaze, cHighlight, 0.76);
    vec3 dWh = mix(distHaze, cWhite, 0.74);
    vec3 dSm = mix(distHaze, cShadowMid, 0.68);
    vec3 dSd = mix(distHaze, cShadowDeep, 0.60);

    for (int i = 0; i < 10; i++) {
      float fi = float(i);
      float seed = fi * 4.31 + 21.7;
      float jitter = (hash1(seed + 2.9) - 0.5) * 0.14;
      float ang = -1.24 + fi * 0.6283185 + jitter;
      vec2 cDir = vec2(cos(ang), sin(ang));
      float fwd = dot(distRing, cDir);
      if (fwd > 0.88) {
        vec2 tDir = vec2(-cDir.y, cDir.x);
        float u = dot(distRing, tDir) / max(fwd, 0.25);
        float sc = 0.62 + 0.26 * hash1(seed + 6.1);
        float baseY = 0.128 + 0.026 * hash1(seed + 9.4);
        vec2 lp = vec2(u / (sc * 1.32), (d.y - baseY) / sc);
        if (lp.y > 0.0 && lp.y < 0.20 && abs(lp.x) < 0.24) {
          vec4 cc = shadeCluster(
            lp, seed, 0.17, sunXZ, tDir, cDir, worldSun.y,
            dHi, dWh, dSm, dSd, cRim, clearBlue, rimStrength * 0.55, 1.0
          );
          float safeFade = smoothstep(0.88, 0.92, fwd);
          col = mix(col, cc.rgb, clamp(cc.a * safeFade * 0.76 * cloudVis, 0.0, 1.0));
        }
      }
    }
  }

  // Hero sculpted cumulus bank (8 clusters framing the upper forward horizon).
  if (d.y > 0.11 && d.y < 0.42) {
    vec2 heroRing = rot2(ring, -uTime * 0.0042);
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float seed = fi * 5.73 + 3.1;
      float jitter = i == 0 ? 0.0 : (hash1(seed + 3.3) - 0.5) * 0.13;
      // Anchor cluster 0 slightly left of north (-Z) for balanced framing.
      float ang = -1.66 + fi * 0.7853982 + jitter;
      vec2 cDir = vec2(cos(ang), sin(ang));
      float fwd = dot(heroRing, cDir);
      if (fwd > 0.86) {
        vec2 tDir = vec2(-cDir.y, cDir.x);
        float u = dot(heroRing, tDir) / max(fwd, 0.25);
        float sc = i == 0 ? 1.02 : (0.84 + 0.28 * hash1(seed + 7.4));
        float baseY = i == 0 ? 0.148 : (0.140 + 0.028 * hash1(seed + 11.2));
        vec2 lp = vec2(u / (sc * 1.18), (d.y - baseY) / sc);
        if (lp.y > 0.0 && lp.y < 0.23 && abs(lp.x) < 0.26) {
          vec4 cc = shadeCluster(
            lp, seed, 0.19, sunXZ, tDir, cDir, worldSun.y,
            cHighlight, cWhite, cShadowMid, cShadowDeep, cRim,
            clearBlue, rimStrength, 0.0
          );
          float safeFade = smoothstep(0.86, 0.90, fwd);
          col = mix(col, cc.rgb, clamp(cc.a * safeFade * 0.95 * cloudVis, 0.0, 1.0));
        }
      }
    }
  }

  // Stationary multi-depth distant mountain ranges and forest silhouettes.
  if (d.y < 0.24) {
    vec2 tang = vec2(-ring.y, ring.x);
    float eps = 0.032;
    float sunRight = dot(sunXZ, tang);

    vec3 mistFar = mix(uSkyBot, vec3(0.61, 0.86, 0.95), clearBlue);
    vec3 mistMid = mix(uSkyBot, vec3(0.49, 0.78, 0.87), clearBlue);
    vec3 mistNear = mix(uSkyBot, vec3(0.32, 0.60, 0.63), clearBlue);
    float weatherHaze = max(thickHaze * 0.62, max(stormDark * 0.36, warmDry * nonClear * 0.42));
    vec3 tintBase = mix(uSkyMid, uSkyBot, 0.38);

    // Plane 1: Far alpine mountain range with slope-lit flanks and valley mist.
    float farH = farMountainH(ring);
    if (d.y < farH + 0.004) {
      float fL = farMountainH(normalize(ring - tang * eps));
      float fR = farMountainH(normalize(ring + tang * eps));
      float fSlope = clamp((fR - fL) / (2.0 * eps), -1.4, 1.4);
      float fLit = smoothstep(-0.38, 0.38, -fSlope * sunRight + 0.12);
      float fDepth = clamp((farH - d.y) / 0.11, 0.0, 1.0);
      // Radial scaling keeps flank rib frequency isotropic at every yaw angle.
      float fRib = noise2(ring * (15.0 + fDepth * 4.5));
      vec3 alpineShad = vec3(0.34, 0.56, 0.79);
      vec3 alpineLit = vec3(0.51, 0.77, 0.90);
      vec3 alpineCol = mix(alpineShad, alpineLit, clamp(fLit * 0.82 + fRib * 0.24 - 0.06, 0.0, 1.0));
      float crestRim = smoothstep(0.012, 0.0, farH - d.y) * fLit;
      alpineCol = mix(alpineCol, vec3(0.71, 0.89, 0.96), crestRim * 0.42);
      float aLum = dot(alpineCol, vec3(0.299, 0.587, 0.114));
      alpineCol = mix(tintBase * (0.64 + 0.52 * aLum), alpineCol, clearBlue);
      float aMist = clamp(smoothstep(0.08, 0.92, fDepth) * 0.58 + weatherHaze * 0.78, 0.0, 1.0);
      alpineCol = mix(alpineCol, mistFar, aMist);
      col = mix(col, alpineCol, smoothstep(0.0022, -0.0022, d.y - farH));
    }

    // Plane 2: Mid-far misty blue-teal conifer ridge.
    float midH = midRidgeH(ring);
    if (d.y < midH + 0.004) {
      float mL = midRidgeH(normalize(ring - tang * eps));
      float mR = midRidgeH(normalize(ring + tang * eps));
      float mSlope = clamp((mR - mL) / (2.0 * eps), -1.4, 1.4);
      float mLit = smoothstep(-0.36, 0.36, -mSlope * sunRight + 0.10);
      float mDepth = clamp((midH - d.y) / 0.09, 0.0, 1.0);
      float mTex = billow2(ring * (40.0 + mDepth * 14.0));
      vec3 ridgeShad = vec3(0.22, 0.49, 0.65);
      vec3 ridgeLit = vec3(0.38, 0.68, 0.73);
      vec3 ridgeCol = mix(ridgeShad, ridgeLit, clamp(mLit * 0.78 + mTex * 0.28 - 0.06, 0.0, 1.0));
      float rLum = dot(ridgeCol, vec3(0.299, 0.587, 0.114));
      ridgeCol = mix(tintBase * (0.58 + 0.48 * rLum), ridgeCol, clearBlue);
      float mMist = clamp(smoothstep(0.05, 0.85, mDepth) * 0.48 + weatherHaze * 0.72, 0.0, 1.0);
      ridgeCol = mix(ridgeCol, mistMid, mMist);
      col = mix(col, ridgeCol, smoothstep(0.0022, -0.0022, d.y - midH));
    }

    // Plane 3: Midground rolling forested foothills with layered canopy mounds.
    float hillH = foothillH(ring);
    if (d.y < hillH + 0.004) {
      float hL = foothillH(normalize(ring - tang * eps));
      float hR = foothillH(normalize(ring + tang * eps));
      float hSlope = clamp((hR - hL) / (2.0 * eps), -1.2, 1.2);
      float hSun = smoothstep(-0.42, 0.42, -hSlope * sunRight + 0.10);
      float hDepth = clamp((hillH - d.y) / 0.075, 0.0, 1.0);
      float canopyBand = billow2(ring * (29.0 + hDepth * 10.5));
      float canopyFine = billow2(ring * (62.0 + hDepth * 16.0));
      float crownMask = smoothstep(0.022, 0.0, hillH - d.y);
      float hLit = clamp(0.36 * canopyBand + 0.26 * canopyFine + 0.34 * crownMask + 0.22 * hSun - 0.14, 0.0, 1.0);
      vec3 hillShad = vec3(0.15, 0.43, 0.45);
      vec3 hillMid = vec3(0.24, 0.58, 0.48);
      vec3 hillLit = vec3(0.40, 0.72, 0.46);
      vec3 hillCol = mix(hillShad, hillMid, smoothstep(0.12, 0.62, hLit));
      hillCol = mix(hillCol, hillLit, smoothstep(0.58, 0.96, hLit));
      float hLum = dot(hillCol, vec3(0.299, 0.587, 0.114));
      hillCol = mix(tintBase * (0.50 + 0.46 * hLum), hillCol, clearBlue);
      float hMist = clamp(smoothstep(0.22, 1.0, hDepth) * 0.36 + weatherHaze * 0.62, 0.0, 1.0);
      hillCol = mix(hillCol, mistNear, hMist);
      col = mix(col, hillCol, smoothstep(0.0022, -0.0022, d.y - hillH));
    }

    // Plane 4: Near-horizon scalloped forest treeline behind ground-level trunks.
    float nearH = nearForestH(ring);
    if (d.y < nearH + 0.004) {
      float nDepth = clamp((nearH - d.y) / 0.06, 0.0, 1.0);
      float tuft = billow2(ring * (44.0 + nDepth * 12.0));
      float crest = smoothstep(0.018, 0.0, nearH - d.y);
      vec3 forestDeep = vec3(0.10, 0.33, 0.32);
      vec3 forestMid = vec3(0.18, 0.49, 0.37);
      vec3 forestTop = vec3(0.32, 0.65, 0.39);
      float fShade = clamp(tuft * 0.62 + crest * 0.44 - nDepth * 0.24, 0.0, 1.0);
      vec3 forestCol = mix(forestDeep, forestMid, smoothstep(0.15, 0.72, fShade));
      forestCol = mix(forestCol, forestTop, crest * (0.45 + 0.45 * tuft));
      float fLum = dot(forestCol, vec3(0.299, 0.587, 0.114));
      forestCol = mix(tintBase * (0.42 + 0.44 * fLum), forestCol, clearBlue);
      float nMist = clamp(smoothstep(-0.04, 0.012, -d.y) * 0.52 + weatherHaze * 0.52, 0.0, 1.0);
      forestCol = mix(forestCol, mistNear, nMist);
      float nearVis = clamp(
        smoothstep(-0.14, -0.005, d.y) * mix(mix(0.84, 0.34, weatherHaze), 1.0, clearBlue),
        0.0,
        1.0
      );
      forestCol = mix(uSkyBot, forestCol, nearVis);
      col = mix(col, forestCol, smoothstep(0.0020, -0.0020, d.y - nearH));
    }
  }

  gl_FragColor = vec4(col, 1.0);
}
`;
