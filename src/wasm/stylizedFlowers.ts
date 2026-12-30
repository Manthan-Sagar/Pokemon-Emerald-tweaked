import * as THREE from 'three';
import type { HybridPropRole } from './voxelSceneBuilder';

export type FlowerPropRole = 'flowerRed' | 'flowerYellow';

export const STYLIZED_FLOWER_ROLES: readonly FlowerPropRole[] = ['flowerRed', 'flowerYellow'];

const FLOWER_ROLE_SET = new Set<string>(STYLIZED_FLOWER_ROLES);

export function isStylizedFlowerRole(role: HybridPropRole): role is FlowerPropRole {
  return FLOWER_ROLE_SET.has(role);
}

export interface StylizedFlowerPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

type Vec3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

interface MeshAcc {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

interface Frame3 {
  origin: Vec3;
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
}

interface FlowerPalette {
  petalBase: Rgb;
  petalMid: Rgb;
  petalTip: Rgb;
  centerRim: Rgb;
  centerTop: Rgb;
}

const LEAF_BASE: Rgb = [0.09, 0.27, 0.11];
const LEAF_MID: Rgb = [0.16, 0.44, 0.16];
const LEAF_TIP: Rgb = [0.28, 0.58, 0.21];
const STEM_BASE: Rgb = [0.10, 0.29, 0.12];
const STEM_TOP: Rgb = [0.20, 0.48, 0.18];

const FLOWER_PALETTES: Readonly<Record<FlowerPropRole, FlowerPalette>> = {
  flowerRed: {
    petalBase: [0.60, 0.13, 0.15],
    petalMid: [0.87, 0.24, 0.24],
    petalTip: [0.97, 0.42, 0.36],
    centerRim: [0.76, 0.42, 0.07],
    centerTop: [0.98, 0.77, 0.20],
  },
  flowerYellow: {
    petalBase: [0.80, 0.48, 0.08],
    petalMid: [0.96, 0.74, 0.16],
    petalTip: [1.00, 0.89, 0.38],
    centerRim: [0.62, 0.29, 0.05],
    centerTop: [0.88, 0.50, 0.10],
  },
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function srgbToLinear(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(a: Rgb, b: Rgb, t: number, scale = 1): Rgb {
  return [
    clamp01(lerp(a[0], b[0], t) * scale),
    clamp01(lerp(a[1], b[1], t) * scale),
    clamp01(lerp(a[2], b[2], t) * scale),
  ];
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale3(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function makeBasis(upIn: Vec3, fwdHint: Vec3): { right: Vec3; up: Vec3; fwd: Vec3 } {
  const up = normalize3(upIn);
  const rawRight = cross3(up, fwdHint);
  const rLen = Math.hypot(rawRight[0], rawRight[1], rawRight[2]);
  const right = rLen > 1e-4 ? scale3(rawRight, 1 / rLen) : normalize3(cross3(up, [1, 0, 0]));
  const fwd = normalize3(cross3(right, up));
  return { right, up, fwd };
}

function framePoint(frame: Frame3, rx: number, ry: number, fz: number): Vec3 {
  return [
    frame.origin[0] + frame.right[0] * rx + frame.up[0] * ry + frame.fwd[0] * fz,
    frame.origin[1] + frame.right[1] * rx + frame.up[1] * ry + frame.fwd[1] * fz,
    frame.origin[2] + frame.right[2] * rx + frame.up[2] * ry + frame.fwd[2] * fz,
  ];
}

function pushTri(acc: MeshAcc, a: Vec3, b: Vec3, c: Vec3, ca: Rgb, cb: Rgb, cc: Rgb, refOut: Vec3): void {
  const e1 = sub3(b, a);
  const e2 = sub3(c, a);
  let n = cross3(e1, e2);
  const len = Math.hypot(n[0], n[1], n[2]);
  if (len <= 1e-7) return;
  let pb = b;
  let pc = c;
  let colB = cb;
  let colC = cc;
  if (dot3(n, refOut) < 0) {
    n = scale3(n, -1);
    pb = c;
    pc = b;
    colB = cc;
    colC = cb;
  }
  const nx = n[0] / len;
  const ny = n[1] / len;
  const nz = n[2] / len;
  const base = acc.pos.length / 3;
  const pts: Vec3[] = [a, pb, pc];
  const cols: Rgb[] = [ca, colB, colC];
  for (let i = 0; i < 3; i++) {
    acc.pos.push(pts[i][0], pts[i][1], pts[i][2]);
    acc.norm.push(nx, ny, nz);
    acc.uv.push(i === 1 ? 1 : 0, i === 2 ? 1 : 0);
    acc.col.push(
      srgbToLinear(cols[i][0]),
      srgbToLinear(cols[i][1]),
      srgbToLinear(cols[i][2]),
    );
  }
  acc.idx.push(base, base + 1, base + 2);
}

function pushQuad(
  acc: MeshAcc,
  a: Vec3, b: Vec3, c: Vec3, d: Vec3,
  ca: Rgb, cb: Rgb, cc: Rgb, cd: Rgb,
  refOut: Vec3,
): void {
  pushTri(acc, a, b, c, ca, cb, cc, refOut);
  pushTri(acc, a, c, d, ca, cc, cd, refOut);
}

// Closes a tube through a sequence of equal-length rings oriented along the spine.
function addClosedLoft(
  acc: MeshAcc,
  rings: readonly (readonly Vec3[])[],
  ringCenters: readonly Vec3[],
  ringColors: readonly Rgb[],
  capStart?: Rgb,
  capEnd?: Rgb,
): void {
  const n = rings[0].length;
  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    const cMid = scale3(add3(ringCenters[r], ringCenters[r + 1]), 0.5);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const fMid = scale3(add3(add3(r0[i], r0[j]), add3(r1[i], r1[j])), 0.25);
      pushQuad(acc, r0[i], r0[j], r1[j], r1[i], ringColors[r], ringColors[r], ringColors[r + 1], ringColors[r + 1], sub3(fMid, cMid));
    }
  }
  if (capStart) {
    const c0 = ringCenters[0];
    const dir = sub3(c0, ringCenters[1]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushTri(acc, c0, rings[0][j], rings[0][i], capStart, ringColors[0], ringColors[0], dir);
    }
  }
  if (capEnd) {
    const last = rings.length - 1;
    const cEnd = ringCenters[last];
    const dir = sub3(cEnd, ringCenters[last - 1]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushTri(acc, cEnd, rings[last][i], rings[last][j], capEnd, ringColors[last], ringColors[last], dir);
    }
  }
}

function addCurvedTube(
  acc: MeshAcc,
  pts: readonly Vec3[],
  radii: readonly number[],
  colors: readonly Rgb[],
  sides: number,
  initialFwd: Vec3,
): void {
  const rings: Vec3[][] = [];
  for (let s = 0; s < pts.length; s++) {
    const prev = pts[Math.max(0, s - 1)];
    const next = pts[Math.min(pts.length - 1, s + 1)];
    const { right, fwd } = makeBasis(sub3(next, prev), initialFwd);
    const ring: Vec3[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a) * radii[s];
      const sa = Math.sin(a) * radii[s];
      ring.push([
        pts[s][0] + right[0] * ca + fwd[0] * sa,
        pts[s][1] + right[1] * ca + fwd[1] * sa,
        pts[s][2] + right[2] * ca + fwd[2] * sa,
      ]);
    }
    rings.push(ring);
  }
  addClosedLoft(acc, rings, pts, colors, colors[0], colors[colors.length - 1]);
}

// Closed lenticular blade (4-vertex diamond ring tapered to base & tip points).
function addTaperedBlade(
  acc: MeshAcc,
  spine: readonly Vec3[],
  widths: readonly number[],
  thicks: readonly number[],
  cupAmounts: readonly number[],
  colors: readonly Rgb[],
  upHint: Vec3,
): void {
  const rings: Vec3[][] = [];
  const centers: Vec3[] = [];
  for (let s = 1; s < spine.length - 1; s++) {
    const tangent = normalize3(sub3(spine[s + 1], spine[s - 1]));
    const { right, fwd: localUp } = makeBasis(tangent, upHint);
    const p = spine[s];
    const hw = widths[s];
    const ht = thicks[s];
    const cup = cupAmounts[s];
    rings.push([
      add3(p, add3(scale3(right, -hw), scale3(localUp, cup))),
      add3(p, scale3(localUp, ht)),
      add3(p, add3(scale3(right, hw), scale3(localUp, cup))),
      add3(p, scale3(localUp, -ht * 0.85)),
    ]);
    centers.push(p);
  }
  const basePt = spine[0];
  const tipPt = spine[spine.length - 1];
  const baseCol = colors[0];
  const tipCol = colors[colors.length - 1];
  const ringCols = colors.slice(1, -1);

  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const fMid = scale3(add3(basePt, add3(rings[0][i], rings[0][j])), 1 / 3);
    pushTri(acc, basePt, rings[0][j], rings[0][i], baseCol, ringCols[0], ringCols[0], sub3(fMid, centers[0]));
  }
  addClosedLoft(acc, rings, centers, ringCols);
  const last = rings.length - 1;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const fMid = scale3(add3(tipPt, add3(rings[last][i], rings[last][j])), 1 / 3);
    pushTri(acc, tipPt, rings[last][i], rings[last][j], tipCol, ringCols[last], ringCols[last], sub3(fMid, centers[last]));
  }
}

function addBloomHead(acc: MeshAcc, frame: Frame3, radius: number, pal: FlowerPalette, petalCount: number, roll: number): void {
  // Small green calyx cradling the underside of the petal whorl.
  const calyxPts: Vec3[] = [
    framePoint(frame, 0, -radius * 0.34, 0),
    framePoint(frame, 0, -radius * 0.04, 0),
  ];
  addCurvedTube(
    acc,
    calyxPts,
    [radius * 0.14, radius * 0.30],
    [mixRgb(STEM_BASE, STEM_TOP, 0.5), STEM_TOP],
    5,
    frame.fwd,
  );

  // Five softly cupped, obovate petals radiating around the pollen center.
  for (let p = 0; p < petalCount; p++) {
    const a = roll + (p / petalCount) * Math.PI * 2;
    const dir: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const lift = 0.06 + (p % 2) * 0.025;
    const stations = [
      { f: 0.10, y: -0.02, w: 0.14, t: 0.045, c: 0.0 },
      { f: 0.42, y: 0.06 + lift, w: 0.36, t: 0.055, c: 0.055 },
      { f: 0.78, y: 0.09 + lift, w: 0.42, t: 0.045, c: 0.06 },
      { f: 1.00, y: 0.02 + lift * 0.5, w: 0.0, t: 0.0, c: 0.0 },
    ];
    const spine = stations.map((st) => framePoint(frame, dir[0] * radius * st.f, radius * st.y, dir[2] * radius * st.f));
    const widths = stations.map((st) => radius * st.w);
    const thicks = stations.map((st) => radius * st.t);
    const cups = stations.map((st) => radius * st.c);
    const shade = 0.94 + ((p * 3) % 5) * 0.03;
    const cols: Rgb[] = [
      mixRgb(pal.petalBase, pal.petalBase, 0, shade),
      mixRgb(pal.petalBase, pal.petalMid, 0.68, shade),
      mixRgb(pal.petalMid, pal.petalTip, 0.62, shade),
      mixRgb(pal.petalTip, pal.petalTip, 0, Math.min(1.06, shade + 0.03)),
    ];
    addTaperedBlade(acc, spine, widths, thicks, cups, cols, frame.up);
  }

  // Slightly domed warm pollen center rising softly above the petal claws.
  const centerPts: Vec3[] = [
    framePoint(frame, 0, -radius * 0.02, 0),
    framePoint(frame, 0, radius * 0.12, 0),
    framePoint(frame, 0, radius * 0.23, 0),
  ];
  addCurvedTube(
    acc,
    centerPts,
    [radius * 0.25, radius * 0.27, radius * 0.14],
    [pal.centerRim, mixRgb(pal.centerRim, pal.centerTop, 0.55), pal.centerTop],
    6,
    frame.fwd,
  );
}

function finalizeGeometry(acc: MeshAcc): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
  geo.setIndex(acc.idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createContactShadowPart(shadowTex: THREE.Texture): StylizedFlowerPart {
  const geo = new THREE.PlaneGeometry(0.56, 0.54);
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, 0.011, 0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x16281c,
    map: shadowTex,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  return { geometry: geo, material: mat };
}

/**
 * Builds an original small wildflower clump (arched basal leaves, slender curved
 * emerald stems, calyxes, and 4 tilted 5-petal blooms). When `shadowTex` is given,
 * appends a restrained contact-shadow quad that borrows (never disposes) `shadowTex`.
 */
export function createStylizedFlowerParts(
  role: FlowerPropRole,
  shadowTex?: THREE.Texture,
): StylizedFlowerPart[] {
  const acc: MeshAcc = { pos: [], norm: [], uv: [], col: [], idx: [] };
  const pal = FLOWER_PALETTES[role];
  const isYellow = role === 'flowerYellow';

  // Basal rosette of arching leaves radiating organically from the root crown.
  const leafSpecs: ReadonlyArray<{ angle: number; reach: number; rise: number; width: number; tint: number }> = [
    { angle: 0.20, reach: 0.20, rise: 0.088, width: 0.036, tint: 0.94 },
    { angle: 1.08, reach: 0.16, rise: 0.072, width: 0.032, tint: 1.04 },
    { angle: 1.98, reach: 0.21, rise: 0.095, width: 0.038, tint: 0.90 },
    { angle: 2.95, reach: 0.17, rise: 0.078, width: 0.034, tint: 1.02 },
    { angle: 3.92, reach: 0.22, rise: 0.086, width: 0.037, tint: 0.96 },
    { angle: 4.86, reach: 0.15, rise: 0.068, width: 0.031, tint: 1.06 },
    { angle: 5.65, reach: 0.18, rise: 0.082, width: 0.035, tint: 0.92 },
  ];
  const yawOffset = isYellow ? 0.55 : 0;
  for (const lf of leafSpecs) {
    const a = lf.angle + yawOffset;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const spine: Vec3[] = [
      [dx * 0.015, -0.012, dz * 0.015],
      [dx * lf.reach * 0.36, lf.rise * 0.85, dz * lf.reach * 0.36],
      [dx * lf.reach * 0.72, lf.rise * 1.00, dz * lf.reach * 0.72],
      [dx * lf.reach, lf.rise * 0.42, dz * lf.reach],
    ];
    addTaperedBlade(
      acc,
      spine,
      [0, lf.width * 0.82, lf.width, 0],
      [0, 0.008, 0.007, 0],
      [0, 0.007, 0.008, 0],
      [
        mixRgb(LEAF_BASE, LEAF_BASE, 0, lf.tint),
        mixRgb(LEAF_BASE, LEAF_MID, 0.72, lf.tint),
        mixRgb(LEAF_MID, LEAF_TIP, 0.65, lf.tint),
        mixRgb(LEAF_TIP, LEAF_TIP, 0, Math.min(1.06, lf.tint + 0.04)),
      ],
      [0, 1, 0],
    );
  }

  // Four varied curved stems topped with outward-tilted 5-petal blooms.
  const stems: ReadonlyArray<{
    bx: number; bz: number; tx: number; ty: number; tz: number;
    bend: number; rad: number; tilt: number; roll: number;
  }> = isYellow
    ? [
        { bx: -0.012, bz: -0.010, tx: -0.025, ty: 0.255, tz: -0.020, bend: 0.022, rad: 0.072, tilt: 0.22, roll: 0.3 },
        { bx: 0.020, bz: 0.012, tx: 0.115, ty: 0.215, tz: 0.055, bend: 0.026, rad: 0.066, tilt: 0.42, roll: 1.0 },
        { bx: -0.018, bz: 0.018, tx: -0.105, ty: 0.195, tz: 0.088, bend: 0.024, rad: 0.062, tilt: 0.46, roll: 0.6 },
        { bx: 0.012, bz: -0.020, tx: 0.055, ty: 0.155, tz: -0.112, bend: 0.020, rad: 0.054, tilt: 0.50, roll: 0.1 },
      ]
    : [
        { bx: 0.008, bz: -0.010, tx: 0.018, ty: 0.265, tz: -0.022, bend: 0.020, rad: 0.074, tilt: 0.24, roll: 0.2 },
        { bx: -0.020, bz: 0.014, tx: -0.118, ty: 0.220, tz: 0.052, bend: 0.025, rad: 0.066, tilt: 0.42, roll: 0.8 },
        { bx: 0.022, bz: 0.016, tx: 0.102, ty: 0.198, tz: 0.086, bend: 0.024, rad: 0.063, tilt: 0.45, roll: 0.4 },
        { bx: -0.012, bz: -0.022, tx: -0.048, ty: 0.158, tz: -0.110, bend: 0.019, rad: 0.054, tilt: 0.48, roll: 1.1 },
      ];

  for (const st of stems) {
    const outX = st.tx - st.bx;
    const outZ = st.tz - st.bz;
    const outLen = Math.hypot(outX, outZ) || 1;
    const ux = outX / outLen;
    const uz = outZ / outLen;
    const mid: Vec3 = [
      (st.bx + st.tx) * 0.5 + ux * st.bend,
      st.ty * 0.52,
      (st.bz + st.tz) * 0.5 + uz * st.bend,
    ];
    const top: Vec3 = [st.tx, st.ty, st.tz];
    addCurvedTube(
      acc,
      [[st.bx, -0.014, st.bz], mid, top],
      [0.012, 0.009, 0.0075],
      [STEM_BASE, mixRgb(STEM_BASE, STEM_TOP, 0.55), STEM_TOP],
      5,
      [ux, 0, uz],
    );

    const bloomUp = normalize3([ux * Math.sin(st.tilt), Math.cos(st.tilt), uz * Math.sin(st.tilt)]);
    const { right, up, fwd } = makeBasis(bloomUp, [uz, 0, -ux]);
    addBloomHead(acc, { origin: top, right, up, fwd }, st.rad, pal, 5, st.roll);
  }

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.76,
    metalness: 0.0,
    envMapIntensity: 0.22,
    side: THREE.FrontSide,
  });

  const parts: StylizedFlowerPart[] = [{ geometry: finalizeGeometry(acc), material: mat }];
  if (shadowTex) {
    parts.push(createContactShadowPart(shadowTex));
  }
  return parts;
}
