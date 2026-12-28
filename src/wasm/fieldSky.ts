// World-space sky. All ridges sample a unit circle to keep the backdrop
// continuous at the north crossing and stationary while the clouds drift.
export const FIELD_SKY = /* glsl */ `
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyBot;
uniform float uTime;
uniform float uIsOutdoor;
varying vec3 vDir;

float hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x),
    mix(hash2(i + vec2(0, 1)), hash2(i + 1.0), f.x), f.y);
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y * 1.45, 0.0, 1.0);
  vec3 col = h < 0.35 ? mix(uSkyBot, uSkyMid, h / 0.35)
    : mix(uSkyMid, uSkyTop, (h - 0.35) / 0.65);
  if (uIsOutdoor > 0.5) {
    float daylight = smoothstep(0.08, 0.42, uSkyMid.b - uSkyMid.r);
    if (d.y > 0.035) {
      vec2 uv = d.xz * 1.63 / (d.y + 0.31) + vec2(uTime * 0.011, uTime * 0.004);
      float puffs = noise2(uv) * 0.6 + noise2(uv * 2.45 + 3.7) * 0.29 + noise2(uv * 5.8) * 0.11;
      float cover = smoothstep(0.548, 0.571, puffs) * smoothstep(0.04, 0.17, d.y);
      float silver = smoothstep(0.0, 0.07, puffs - 0.55);
      float shadow = smoothstep(0.61, 0.69, noise2(uv + vec2(0.07, -0.12)));
      vec3 cloud = mix(vec3(0.98, 0.99, 1.0), vec3(0.73, 0.86, 0.97), silver * shadow);
      col = mix(col, cloud * mix(0.79, 1.0, daylight), cover * 0.93);
    }
    if (d.y < 0.29) {
      vec2 ring = d.xz / max(length(d.xz), 0.001);
      float farBand = noise2(ring * 4.8);
      float summit = 0.087 + 0.152 * farBand + 0.024 * noise2(ring * 19.0);
      float face = smoothstep(0.45, 0.56, noise2(ring * 12.0 + d.y * 4.0));
      vec3 peak = mix(vec3(0.39, 0.63, 0.79), vec3(0.54, 0.76, 0.84), face);
      float slope = 0.035 + 0.112 * noise2(ring * 7.9 + 4.0);
      float leaves = noise2(ring * 84.0) * 0.019;
      vec3 hill = mix(vec3(0.29, 0.58, 0.64), vec3(0.46, 0.76, 0.59),
        smoothstep(-0.08, 0.005, d.y - slope) * (0.58 + 13.0 * leaves));
      vec3 land = mix(peak, hill, smoothstep(-0.002, 0.002, slope + leaves - d.y));
      land = mix(uSkyBot, land, (0.40 + 0.60 * daylight) * smoothstep(-0.13, 0.065, d.y));
      col = mix(col, land, smoothstep(-0.002, 0.002, summit - d.y));
    }
  }
  gl_FragColor = vec4(col, 1.0);
}
`;
