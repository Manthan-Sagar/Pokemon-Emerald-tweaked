import * as THREE from 'three';
import type { HybridPropRole } from './voxelSceneBuilder';

export type RoadsidePropRole = 'sign' | 'fence';

export const STYLIZED_ROADSIDE_ROLES: readonly RoadsidePropRole[] = ['sign', 'fence'];

const ROADSIDE_ROLE_SET = new Set<string>(STYLIZED_ROADSIDE_ROLES);

export function isStylizedRoadsideRole(role: HybridPropRole): role is RoadsidePropRole {
  return ROADSIDE_ROLE_SET.has(role);
}

export interface StylizedRoadsidePart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

type Vec3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

interface MeshAccumulator {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

function createAccumulator(): MeshAccumulator {
  return { pos: [], norm: [], uv: [], col: [], idx: [] };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function srgbToLinear(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function finalizeGeometry(acc: MeshAccumulator): THREE.BufferGeometry {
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

function computeCentroid(faces: readonly (readonly Vec3[])[]): Vec3 {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let count = 0;
  for (const ring of faces) {
    for (const p of ring) {
      sx += p[0];
      sy += p[1];
      sz += p[2];
      count++;
    }
  }
  return count > 0 ? [sx / count, sy / count, sz / count] : [0, 0, 0];
}

function pushFace(
  acc: MeshAccumulator,
  pts: readonly Vec3[],
  centroid: Vec3,
  srgb: Rgb,
  aoPerVert?: readonly number[],
): void {
  if (pts.length < 3) return;
  const p0 = pts[0];
  const p1 = pts[1];
  const p2 = pts[2];
  const ax = p1[0] - p0[0];
  const ay = p1[1] - p0[1];
  const az = p1[2] - p0[2];
  const bx = p2[0] - p0[0];
  const by = p2[1] - p0[1];
  const bz = p2[2] - p0[2];
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-7) return;

  let fx = 0;
  let fy = 0;
  let fz = 0;
  for (const p of pts) {
    fx += p[0];
    fy += p[1];
    fz += p[2];
  }
  fx /= pts.length;
  fy /= pts.length;
  fz /= pts.length;

  const outwardDot =
    nx * (fx - centroid[0]) + ny * (fy - centroid[1]) + nz * (fz - centroid[2]);
  const flip = outwardDot < 0;
  const orderedPts = flip ? [...pts].reverse() : pts;
  const orderedAo = flip && aoPerVert ? [...aoPerVert].reverse() : aoPerVert;
  if (flip) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  nx /= len;
  ny /= len;
  nz /= len;

  const base = acc.pos.length / 3;
  for (let i = 0; i < orderedPts.length; i++) {
    const p = orderedPts[i];
    const ao = orderedAo ? orderedAo[i] : 1;
    acc.pos.push(p[0], p[1], p[2]);
    acc.norm.push(nx, ny, nz);
    acc.uv.push(i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0);
    acc.col.push(
      srgbToLinear(srgb[0] * ao),
      srgbToLinear(srgb[1] * ao),
      srgbToLinear(srgb[2] * ao),
    );
  }
  for (let i = 1; i < orderedPts.length - 1; i++) {
    acc.idx.push(base, base + i, base + i + 1);
  }
}

interface ConvexFaceSpec {
  pts: readonly Vec3[];
  color: Rgb;
  ao?: readonly number[];
}

function addConvexSolid(acc: MeshAccumulator, faces: readonly ConvexFaceSpec[]): void {
  const centroid = computeCentroid(faces.map((f) => f.pts));
  for (const f of faces) {
    pushFace(acc, f.pts, centroid, f.color, f.ao);
  }
}

interface BoxColors {
  front?: Rgb;
  back?: Rgb;
  side?: Rgb;
  top?: Rgb;
  bottom?: Rgb;
  all: Rgb;
  aoBot?: number;
  aoTop?: number;
}

function addBox(
  acc: MeshAccumulator,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  c: BoxColors,
): void {
  const ab = c.aoBot ?? 1;
  const at = c.aoTop ?? 1;
  const front = c.front ?? c.all;
  const back = c.back ?? front;
  const side = c.side ?? c.all;
  const top = c.top ?? c.all;
  const bot = c.bottom ?? c.all;

  addConvexSolid(acc, [
    {
      pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
      color: front,
      ao: [ab, ab, at, at],
    },
    {
      pts: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
      color: back,
      ao: [ab * 0.96, ab * 0.96, at * 0.96, at * 0.96],
    },
    {
      pts: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
      color: side,
      ao: [ab * 0.95, ab * 0.95, at * 0.95, at * 0.95],
    },
    {
      pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
      color: side,
      ao: [ab * 0.95, ab * 0.95, at * 0.95, at * 0.95],
    },
    {
      pts: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
      color: top,
      ao: [at, at, at, at],
    },
    {
      pts: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      color: bot,
      ao: [ab * 0.86, ab * 0.86, ab * 0.86, ab * 0.86],
    },
  ]);
}

function makeChamferedRectRing(
  cx: number,
  cz: number,
  y: number,
  hx: number,
  hz: number,
  chamfer: number,
): Vec3[] {
  const ch = Math.min(chamfer, hx * 0.45, hz * 0.45);
  return [
    [cx - hx + ch, y, cz + hz],
    [cx + hx - ch, y, cz + hz],
    [cx + hx, y, cz + hz - ch],
    [cx + hx, y, cz - hz + ch],
    [cx + hx - ch, y, cz - hz],
    [cx - hx + ch, y, cz - hz],
    [cx - hx, y, cz - hz + ch],
    [cx - hx, y, cz + hz - ch],
  ];
}

function addChamferedFrustumY(
  acc: MeshAccumulator,
  cx: number,
  cz: number,
  y0: number,
  y1: number,
  hx0: number,
  hz0: number,
  ch0: number,
  hx1: number,
  hz1: number,
  ch1: number,
  sideCol: Rgb,
  bevelCol: Rgb,
  topCol: Rgb,
  botCol: Rgb,
  aoBot = 1,
  aoTop = 1,
): void {
  const bot = makeChamferedRectRing(cx, cz, y0, hx0, hz0, ch0);
  const top = makeChamferedRectRing(cx, cz, y1, hx1, hz1, ch1);
  const faces: ConvexFaceSpec[] = [];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    const isBevel = (i & 1) === 1;
    faces.push({
      pts: [bot[i], bot[j], top[j], top[i]],
      color: isBevel ? bevelCol : sideCol,
      ao: [aoBot, aoBot, aoTop, aoTop],
    });
  }
  const topCenter: Vec3 = [cx, y1, cz];
  const botCenter: Vec3 = [cx, y0, cz];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    faces.push({
      pts: [topCenter, top[i], top[j]],
      color: topCol,
      ao: [aoTop, aoTop, aoTop],
    });
    faces.push({
      pts: [botCenter, bot[j], bot[i]],
      color: botCol,
      ao: [aoBot * 0.85, aoBot * 0.85, aoBot * 0.85],
    });
  }
  addConvexSolid(acc, faces);
}

function addChamferedPrismY(
  acc: MeshAccumulator,
  cx: number,
  cz: number,
  y0: number,
  y1: number,
  hx: number,
  hz: number,
  chamfer: number,
  sideCol: Rgb,
  bevelCol: Rgb,
  topCol: Rgb,
  botCol: Rgb,
  aoBot = 1,
  aoTop = 1,
): void {
  addChamferedFrustumY(
    acc, cx, cz, y0, y1,
    hx, hz, chamfer,
    hx, hz, chamfer,
    sideCol, bevelCol, topCol, botCol,
    aoBot, aoTop,
  );
}

function addExtrudedPolyZ(
  acc: MeshAccumulator,
  ptsXY: readonly (readonly [number, number])[],
  z0: number,
  z1: number,
  faceCol: Rgb,
  edgeCol: Rgb,
  ao = 1,
): void {
  if (ptsXY.length < 3) return;
  const front: Vec3[] = ptsXY.map(([x, y]) => [x, y, z1]);
  const back: Vec3[] = ptsXY.map(([x, y]) => [x, y, z0]);
  const faces: ConvexFaceSpec[] = [
    { pts: front, color: faceCol, ao: front.map(() => ao) },
    { pts: [...back].reverse(), color: faceCol, ao: back.map(() => ao * 0.94) },
  ];
  for (let i = 0; i < ptsXY.length; i++) {
    const j = (i + 1) % ptsXY.length;
    faces.push({
      pts: [back[i], back[j], front[j], front[i]],
      color: edgeCol,
      ao: [ao * 0.9, ao * 0.9, ao, ao],
    });
  }
  addConvexSolid(acc, faces);
}

function addBrassStudZ(
  acc: MeshAccumulator,
  cx: number,
  cy: number,
  zBase: number,
  dir: 1 | -1,
  halfSize: number,
  plateDepth: number,
  capDepth: number,
  brightCol: Rgb,
  shadeCol: Rgb,
): void {
  const z0 = zBase;
  const z1 = zBase + dir * plateDepth;
  const z2 = z1 + dir * capDepth;
  const outer = halfSize;
  const inner = halfSize * 0.56;

  // Base flange collar
  addBox(
    acc,
    cx - outer, cy - outer, Math.min(z0, z1),
    cx + outer, cy + outer, Math.max(z0, z1),
    { all: shadeCol, top: brightCol, bottom: shadeCol },
  );

  // Raised chamfered rivet dome
  const b0: Vec3 = [cx - outer * 0.84, cy - outer * 0.84, z1];
  const b1: Vec3 = [cx + outer * 0.84, cy - outer * 0.84, z1];
  const b2: Vec3 = [cx + outer * 0.84, cy + outer * 0.84, z1];
  const b3: Vec3 = [cx - outer * 0.84, cy + outer * 0.84, z1];
  const t0: Vec3 = [cx - inner, cy - inner, z2];
  const t1: Vec3 = [cx + inner, cy - inner, z2];
  const t2: Vec3 = [cx + inner, cy + inner, z2];
  const t3: Vec3 = [cx - inner, cy + inner, z2];
  addConvexSolid(acc, [
    { pts: [t0, t1, t2, t3], color: brightCol },
    { pts: [b3, b2, b1, b0], color: shadeCol },
    { pts: [b0, b1, t1, t0], color: shadeCol },
    { pts: [b1, b2, t2, t1], color: brightCol },
    { pts: [b2, b3, t3, t2], color: brightCol },
    { pts: [b3, b0, t0, t3], color: shadeCol },
  ]);
}

function addCrownedRailX(
  acc: MeshAccumulator,
  x0: number,
  x1: number,
  cy: number,
  cz: number,
  hy: number,
  hz: number,
  bevelY: number,
  bevelZ: number,
  crownY: number,
  faceCol: Rgb,
  lightEdgeCol: Rgb,
  underCol: Rgb,
  endCol: Rgb,
): void {
  // Convex 10-point cross-section prevents flat coplanar top/bottom faces at EW/NS junctions.
  const profile: readonly (readonly [number, number, Rgb])[] = [
    [cy - hy - crownY * 0.65, cz, underCol],
    [cy - hy, cz + hz - bevelZ, underCol],
    [cy - hy + bevelY, cz + hz, faceCol],
    [cy + hy - bevelY, cz + hz, lightEdgeCol],
    [cy + hy, cz + hz - bevelZ, lightEdgeCol],
    [cy + hy + crownY, cz, lightEdgeCol],
    [cy + hy, cz - hz + bevelZ, lightEdgeCol],
    [cy + hy - bevelY, cz - hz, faceCol],
    [cy - hy + bevelY, cz - hz, underCol],
    [cy - hy, cz - hz + bevelZ, underCol],
  ];

  const leftRing: Vec3[] = profile.map(([y, z]) => [x0, y, z]);
  const rightRing: Vec3[] = profile.map(([y, z]) => [x1, y, z]);
  const faces: ConvexFaceSpec[] = [];
  const n = profile.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const isTopFacet = i >= 3 && i <= 6;
    const isBotFacet = i === 0 || i === 1 || i === 8 || i === 9;
    const ao0 = isTopFacet ? 1.02 : isBotFacet ? 0.84 : 0.96;
    const ao1 = isTopFacet ? 1.02 : isBotFacet ? 0.84 : 0.98;
    faces.push({
      pts: [leftRing[i], rightRing[i], rightRing[j], leftRing[j]],
      color: profile[i][2],
      ao: [ao0, ao0, ao1, ao1],
    });
  }
  const leftCenter: Vec3 = [x0, cy, cz];
  const rightCenter: Vec3 = [x1, cy, cz];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push({ pts: [leftCenter, leftRing[j], leftRing[i]], color: endCol });
    faces.push({ pts: [rightCenter, rightRing[i], rightRing[j]], color: endCol });
  }
  addConvexSolid(acc, faces);
}

// Shared warm handheld-JRPG palette (all values in sRGB, converted to linear on write).
const PAL = {
  seamDark: [0.18, 0.10, 0.06] as Rgb,
  walnutDark: [0.28, 0.16, 0.10] as Rgb,
  footingDark: [0.25, 0.18, 0.14] as Rgb,
  footingMid: [0.36, 0.25, 0.18] as Rgb,
  ironStrap: [0.22, 0.18, 0.16] as Rgb,
  cedarRich: [0.58, 0.33, 0.16] as Rgb,
  cedarFence: [0.64, 0.37, 0.17] as Rgb,
  cedarWarm: [0.74, 0.46, 0.22] as Rgb,
  honeyBevel: [0.92, 0.70, 0.38] as Rgb,
  honeyCrest: [0.95, 0.76, 0.45] as Rgb,
  roofTerracotta: [0.70, 0.29, 0.15] as Rgb,
  roofLip: [0.89, 0.51, 0.24] as Rgb,
  roofUnder: [0.30, 0.14, 0.08] as Rgb,
  brassBright: [0.94, 0.74, 0.29] as Rgb,
  brassShade: [0.60, 0.41, 0.13] as Rgb,
  // Framed landscape illustration palette (no text, no arrows).
  parchment: [0.95, 0.89, 0.74] as Rgb,
  inkStroke: [0.15, 0.10, 0.08] as Rgb,
  skyTop: [0.33, 0.65, 0.89] as Rgb,
  skyMid: [0.56, 0.81, 0.92] as Rgb,
  skyHorizon: [0.96, 0.84, 0.57] as Rgb,
  sunDisc: [1.0, 0.95, 0.68] as Rgb,
  cloudCream: [0.97, 0.94, 0.86] as Rgb,
  mtnFar: [0.33, 0.44, 0.58] as Rgb,
  mtnFarLit: [0.49, 0.60, 0.72] as Rgb,
  ridgeTeal: [0.24, 0.50, 0.43] as Rgb,
  hillMid: [0.48, 0.72, 0.27] as Rgb,
  hillFore: [0.28, 0.56, 0.23] as Rgb,
  trailOchre: [0.88, 0.70, 0.41] as Rgb,
};

function appendSignLandscapePanel(acc: MeshAccumulator, side: 1 | -1): void {
  const halfW = 0.285;
  const yBot = 0.48;
  const yTop = 0.805;
  const mapX = (u: number) => side * u * halfW;
  const mapY = (v: number) => yBot + v * (yTop - yBot);

  const layerBox = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    d0: number,
    d1: number,
    color: Rgb,
  ) => {
    const xa = mapX(u0);
    const xb = mapX(u1);
    addBox(
      acc,
      Math.min(xa, xb), mapY(v0), Math.min(side * d0, side * d1),
      Math.max(xa, xb), mapY(v1), Math.max(side * d0, side * d1),
      { all: color },
    );
  };

  const layerPoly = (
    ptsUV: readonly (readonly [number, number])[],
    d0: number,
    d1: number,
    color: Rgb,
    edgeColor = color,
  ) => {
    const xy = ptsUV.map(([u, v]): [number, number] => [mapX(u), mapY(v)]);
    addExtrudedPolyZ(acc, xy, Math.min(side * d0, side * d1), Math.max(side * d0, side * d1), color, edgeColor);
  };

  const strokeBar = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    halfThick: number,
    d0: number,
    d1: number,
  ) => {
    const x0 = mapX(u0);
    const y0 = mapY(v0);
    const x1 = mapX(u1);
    const y1 = mapY(v1);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * halfThick;
    const ny = (dx / len) * halfThick;
    addExtrudedPolyZ(
      acc,
      [
        [x0 - nx, y0 - ny],
        [x1 - nx, y1 - ny],
        [x1 + nx, y1 + ny],
        [x0 + nx, y0 + ny],
      ],
      Math.min(side * d0, side * d1),
      Math.max(side * d0, side * d1),
      PAL.inkStroke,
      PAL.inkStroke,
    );
  };

  // Warm parchment mat border filling the recessed frame opening.
  addBox(
    acc,
    -0.305, 0.46, Math.min(side * 0.044, side * 0.050),
    0.305, 0.825, Math.max(side * 0.044, side * 0.050),
    { all: PAL.parchment },
  );

  // Dark ink inner frame outline around the illustration (raised above layers for crisp edges).
  layerBox(-1.02, 0.96, 1.02, 1.02, 0.049, 0.063, PAL.inkStroke);
  layerBox(-1.02, -0.02, 1.02, 0.04, 0.049, 0.063, PAL.inkStroke);
  layerBox(-1.02, 0.04, -0.96, 0.96, 0.049, 0.063, PAL.inkStroke);
  layerBox(0.96, 0.04, 1.02, 0.96, 0.049, 0.063, PAL.inkStroke);

  // Layered sky backdrop.
  layerBox(-0.96, 0.62, 0.96, 0.96, 0.048, 0.051, PAL.skyTop);
  layerBox(-0.96, 0.44, 0.96, 0.63, 0.048, 0.0515, PAL.skyMid);
  layerBox(-0.96, 0.25, 0.96, 0.45, 0.048, 0.052, PAL.skyHorizon);

  // Sun disc (friendly 8-sided dot) + two calm clouds.
  const sunPts: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    sunPts.push([0.52 + Math.cos(a) * 0.14, 0.76 + Math.sin(a) * 0.13]);
  }
  layerPoly(sunPts, 0.050, 0.0532, PAL.sunDisc);
  layerBox(-0.74, 0.76, -0.26, 0.85, 0.050, 0.0532, PAL.cloudCream);
  layerBox(-0.62, 0.83, -0.34, 0.90, 0.050, 0.0536, PAL.cloudCream);

  // Distant twin mountain peaks with a sunlit east shoulder.
  layerPoly([[-0.96, 0.26], [0.22, 0.26], [-0.36, 0.73]], 0.050, 0.0544, PAL.mtnFar);
  layerPoly([[-0.36, 0.73], [-0.04, 0.46], [-0.14, 0.26]], 0.051, 0.0549, PAL.mtnFarLit);
  layerPoly([[-0.18, 0.26], [0.96, 0.26], [0.36, 0.61]], 0.051, 0.0554, PAL.mtnFarLit);

  // Rolling sage-teal midground ridge (split into strictly convex quads).
  layerPoly([[-0.96, 0.18], [-0.08, 0.18], [-0.08, 0.34], [-0.96, 0.42]], 0.052, 0.0564, PAL.ridgeTeal);
  layerPoly([[-0.08, 0.18], [0.46, 0.18], [0.46, 0.46], [-0.08, 0.34]], 0.052, 0.0564, PAL.ridgeTeal);
  layerPoly([[0.46, 0.18], [0.96, 0.18], [0.96, 0.41], [0.46, 0.46]], 0.052, 0.0564, PAL.ridgeTeal);

  // Sunlit spring-meadow slope (strictly convex quads).
  layerPoly([[-0.96, 0.04], [-0.34, 0.04], [-0.34, 0.24], [-0.96, 0.29]], 0.053, 0.0574, PAL.hillMid);
  layerPoly([[-0.34, 0.04], [0.34, 0.04], [0.34, 0.33], [-0.34, 0.24]], 0.053, 0.0574, PAL.hillMid);
  layerPoly([[0.34, 0.04], [0.96, 0.04], [0.96, 0.28], [0.34, 0.33]], 0.053, 0.0574, PAL.hillMid);

  // Rich emerald foreground band (strictly convex quads) + winding scenic trail (not an arrow).
  layerPoly([[-0.96, 0.04], [-0.46, 0.04], [-0.46, 0.14], [-0.96, 0.18]], 0.054, 0.0588, PAL.hillFore);
  layerPoly([[-0.46, 0.04], [0.22, 0.04], [0.22, 0.20], [-0.46, 0.14]], 0.054, 0.0588, PAL.hillFore);
  layerPoly([[0.22, 0.04], [0.96, 0.04], [0.96, 0.17], [0.22, 0.20]], 0.054, 0.0588, PAL.hillFore);
  layerPoly([[-0.24, 0.04], [0.06, 0.04], [0.14, 0.16], [-0.04, 0.16]], 0.055, 0.0602, PAL.trailOchre);
  layerPoly([[-0.04, 0.16], [0.14, 0.16], [-0.03, 0.27], [-0.14, 0.25]], 0.055, 0.0602, PAL.trailOchre);

  // Crisp dark woodcut ink strokes tracing peak ridge, hill lip, and tiny hillside tufts.
  strokeBar(-0.62, 0.52, -0.36, 0.73, 0.0055, 0.055, 0.0618);
  strokeBar(-0.36, 0.73, -0.16, 0.56, 0.005, 0.055, 0.0618);
  strokeBar(-0.92, 0.28, -0.26, 0.24, 0.005, 0.056, 0.0622);
  strokeBar(0.26, 0.20, 0.92, 0.17, 0.005, 0.056, 0.0622);
  // Two small dark stylized landscape brush/conifer tufts flanking the hill crest.
  layerPoly([[-0.74, 0.26], [-0.62, 0.26], [-0.68, 0.43]], 0.056, 0.0624, PAL.inkStroke);
  layerPoly([[0.58, 0.21], [0.69, 0.21], [0.635, 0.35]], 0.056, 0.0624, PAL.inkStroke);
}

function createSignParts(): StylizedRoadsidePart[] {
  const wood = createAccumulator();
  const brass = createAccumulator();

  // Grounded stone-timber footing collar (slightly below y=0 so slopes never expose a gap).
  addChamferedPrismY(wood, 0, 0, -0.02, 0.06, 0.115, 0.105, 0.024, PAL.footingMid, PAL.footingDark, PAL.cedarWarm, PAL.seamDark, 0.78, 0.96);
  addChamferedFrustumY(wood, 0, 0, 0.06, 0.088, 0.105, 0.095, 0.020, 0.080, 0.075, 0.016, PAL.walnutDark, PAL.cedarRich, PAL.honeyBevel, PAL.seamDark, 0.86, 0.98);
  addChamferedPrismY(wood, 0, 0, 0.088, 0.102, 0.062, 0.060, 0.012, PAL.seamDark, PAL.seamDark, PAL.seamDark, PAL.seamDark);

  // Stout chamfered timber post with crisp bevel highlights and center dark seam strip.
  addChamferedPrismY(wood, 0, 0, 0.102, 0.42, 0.066, 0.064, 0.014, PAL.cedarRich, PAL.honeyBevel, PAL.walnutDark, PAL.seamDark, 0.82, 0.96);
  for (const side of [-1, 1] as const) {
    addBox(
      wood,
      -0.006, 0.118, Math.min(side * 0.063, side * 0.067),
      0.006, 0.315, Math.max(side * 0.063, side * 0.067),
      { all: PAL.seamDark },
    );
  }

  // Dark mounting collar strap + twin brass rivets below the notice board.
  addChamferedPrismY(wood, 0, 0, 0.322, 0.358, 0.076, 0.074, 0.012, PAL.ironStrap, PAL.walnutDark, PAL.honeyBevel, PAL.seamDark);
  for (const side of [-1, 1] as const) {
    for (const sx of [-0.032, 0.032]) {
      addBrassStudZ(brass, sx, 0.34, side * 0.074, side, 0.011, 0.004, 0.006, PAL.brassBright, PAL.brassShade);
    }
  }

  // Diagonal side knee braces supporting the wide notice board.
  for (const dir of [-1, 1] as const) {
    addExtrudedPolyZ(
      wood,
      [
        [dir * 0.056, 0.275],
        [dir * 0.056, 0.34],
        [dir * 0.215, 0.415],
        [dir * 0.27, 0.415],
      ],
      -0.034,
      0.034,
      PAL.cedarWarm,
      PAL.seamDark,
    );
  }

  // Solid signboard backing core with dark seam edge bands.
  addBox(wood, -0.36, 0.40, -0.048, 0.36, 0.885, 0.048, {
    all: PAL.walnutDark,
    side: PAL.cedarRich,
    top: PAL.walnutDark,
    bottom: PAL.seamDark,
    aoBot: 0.86,
    aoTop: 1.0,
  });
  for (const sideX of [-1, 1] as const) {
    for (const sy of [0.52, 0.64, 0.76]) {
      addBox(
        wood,
        Math.min(sideX * 0.359, sideX * 0.365), sy - 0.006, -0.042,
        Math.max(sideX * 0.359, sideX * 0.365), sy + 0.006, 0.042,
        { all: PAL.seamDark },
      );
    }
  }

  // Double-sided raised beveled molding frame, illustrated panel, and brass corner studs.
  for (const side of [-1, 1] as const) {
    const zIn = side * 0.044;
    const zOut = side * 0.070;
    const zMin = Math.min(zIn, zOut);
    const zMax = Math.max(zIn, zOut);

    // Outer frame rails and stiles.
    addBox(wood, -0.374, 0.40, zMin, 0.374, 0.46, zMax, {
      all: PAL.cedarRich, top: PAL.honeyBevel, bottom: PAL.seamDark, side: PAL.cedarWarm,
    });
    addBox(wood, -0.374, 0.825, zMin, 0.374, 0.885, zMax, {
      all: PAL.cedarRich, top: PAL.honeyCrest, bottom: PAL.seamDark, side: PAL.cedarWarm,
    });
    addBox(wood, -0.374, 0.462, zMin, -0.305, 0.823, zMax, {
      all: PAL.cedarRich, side: PAL.honeyBevel,
    });
    addBox(wood, 0.305, 0.462, zMin, 0.374, 0.823, zMax, {
      all: PAL.cedarRich, side: PAL.honeyBevel,
    });

    // Subtle proud honey highlight bevel strips framing top and bottom molding rails.
    const bz0 = Math.min(side * 0.068, side * 0.073);
    const bz1 = Math.max(side * 0.068, side * 0.073);
    addBox(wood, -0.358, 0.866, bz0, 0.358, 0.88, bz1, { all: PAL.honeyBevel });
    addBox(wood, -0.358, 0.446, bz0, 0.358, 0.459, bz1, { all: PAL.honeyBevel });

    appendSignLandscapePanel(wood, side);

    // Brass corner L-plates + raised domed brass corner studs at all 4 board corners.
    const pz0 = Math.min(side * 0.068, side * 0.076);
    const pz1 = Math.max(side * 0.068, side * 0.076);
    for (const cx of [-1, 1] as const) {
      for (const cy of [-1, 1] as const) {
        const bx = cx < 0 ? -0.376 : 0.306;
        const by = cy < 0 ? 0.398 : 0.864;
        addBox(brass, bx, by, pz0, bx + 0.07, by + 0.022, pz1, {
          all: PAL.brassShade, front: PAL.brassBright, back: PAL.brassBright, top: PAL.brassBright,
        });
        const vx = cx < 0 ? -0.376 : 0.354;
        const vy = cy < 0 ? 0.421 : 0.816;
        addBox(brass, vx, vy, pz0, vx + 0.022, vy + 0.047, pz1, {
          all: PAL.brassShade, front: PAL.brassBright, back: PAL.brassBright, side: PAL.brassBright,
        });
        addBrassStudZ(
          brass,
          cx * 0.34,
          cy < 0 ? 0.43 : 0.855,
          side * 0.070,
          side,
          0.020,
          0.006,
          0.010,
          PAL.brassBright,
          PAL.brassShade,
        );
      }
    }
  }

  // Overhanging pitched terracotta-cedar gable cap shedding rain over the notice board.
  const xEave = 0.425;
  const zEave = 0.128;
  const yEaveBot = 0.860;
  const yEaveTop = 0.892;
  const yPeakBot = 0.946;
  const yPeakTop = 0.980;
  for (const side of [-1, 1] as const) {
    const p0: Vec3 = [-xEave, yEaveBot, side * zEave];
    const p1: Vec3 = [xEave, yEaveBot, side * zEave];
    const p2: Vec3 = [xEave, yEaveTop, side * zEave];
    const p3: Vec3 = [-xEave, yEaveTop, side * zEave];
    const q0: Vec3 = [-xEave, yPeakBot, 0];
    const q1: Vec3 = [xEave, yPeakBot, 0];
    const q2: Vec3 = [xEave, yPeakTop, 0];
    const q3: Vec3 = [-xEave, yPeakTop, 0];
    addConvexSolid(wood, [
      { pts: [p3, p2, q2, q3], color: PAL.roofTerracotta, ao: [0.94, 0.94, 1.04, 1.04] },
      { pts: [p0, p1, q1, q0], color: PAL.roofUnder },
      { pts: [p0, p1, p2, p3], color: PAL.roofLip },
      { pts: [q3, q2, q1, q0], color: PAL.roofUnder },
      { pts: [p0, p3, q3, q0], color: PAL.seamDark },
      { pts: [p1, q1, q2, p2], color: PAL.seamDark },
    ]);
    // Bright amber fascia drip edge along each eave.
    addBox(
      wood,
      -xEave - 0.005, yEaveBot - 0.006, Math.min(side * (zEave - 0.012), side * (zEave + 0.005)),
      xEave + 0.005, yEaveBot + 0.016, Math.max(side * (zEave - 0.012), side * (zEave + 0.005)),
      { all: PAL.roofLip, bottom: PAL.seamDark },
    );
  }
  // Capped gable end-fill triangles so zero gap shows under the roof peak.
  for (const dir of [-1, 1] as const) {
    addBox(
      wood,
      Math.min(dir * 0.36, dir * 0.382), 0.878, -0.078,
      Math.max(dir * 0.36, dir * 0.382), 0.916, 0.078,
      { all: PAL.walnutDark },
    );
  }
  // Top ridge beam capping the roof peak cleanly.
  addBox(wood, -0.438, 0.952, -0.032, 0.438, 0.992, 0.032, {
    all: PAL.roofTerracotta,
    top: PAL.honeyBevel,
    side: PAL.seamDark,
    bottom: PAL.roofUnder,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.03,
    envMapIntensity: 0.26,
    side: THREE.FrontSide,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.65,
    envMapIntensity: 0.55,
    side: THREE.FrontSide,
  });
  return [
    { geometry: finalizeGeometry(wood), material: woodMat },
    { geometry: finalizeGeometry(brass), material: brassMat },
  ];
}

function createFenceParts(): StylizedRoadsidePart[] {
  const wood = createAccumulator();
  const brass = createAccumulator();

  // Twin stout chamfered end posts staying strictly inside [-0.50, +0.50] along X.
  const postXs = [-0.432, 0.432] as const;
  for (const px of postXs) {
    // Dark grounded plinth collar.
    addChamferedPrismY(wood, px, 0, -0.02, 0.072, 0.068, 0.068, 0.015, PAL.footingDark, PAL.seamDark, PAL.cedarWarm, PAL.seamDark, 0.78, 0.92);
    // Dark recessed base collar groove.
    addChamferedPrismY(wood, px, 0, 0.072, 0.090, 0.052, 0.052, 0.010, PAL.seamDark, PAL.seamDark, PAL.seamDark, PAL.seamDark);
    // Chamfered timber shaft with bright honey corner bevel highlights.
    addChamferedPrismY(wood, px, 0, 0.090, 0.676, 0.058, 0.058, 0.014, PAL.cedarFence, PAL.honeyBevel, PAL.walnutDark, PAL.seamDark, 0.84, 1.0);
    // Vertical dark timber grain seam accent on front and back post faces.
    for (const side of [-1, 1] as const) {
      addBox(
        wood,
        px - 0.005, 0.115, Math.min(side * 0.057, side * 0.061),
        px + 0.005, 0.652, Math.max(side * 0.057, side * 0.061),
        { all: PAL.seamDark },
      );
    }
    // Dark neck recess right underneath the cap skirt.
    addChamferedPrismY(wood, px, 0, 0.676, 0.695, 0.050, 0.050, 0.010, PAL.seamDark, PAL.seamDark, PAL.seamDark, PAL.seamDark);
    // Overhanging cap eaves lip + pyramidal sunlit timber cap.
    addChamferedPrismY(wood, px, 0, 0.695, 0.726, 0.068, 0.068, 0.015, PAL.cedarWarm, PAL.honeyBevel, PAL.honeyCrest, PAL.seamDark);
    addChamferedFrustumY(wood, px, 0, 0.726, 0.798, 0.068, 0.068, 0.015, 0.026, 0.026, 0.006, PAL.cedarWarm, PAL.honeyBevel, PAL.honeyCrest, PAL.seamDark, 0.96, 1.04);

    // Subtle brass hardware bolts on both sides at rail elevations.
    for (const side of [-1, 1] as const) {
      addBrassStudZ(brass, px, 0.295, side * 0.058, side, 0.012, 0.004, 0.006, PAL.brassBright, PAL.brassShade);
      addBrassStudZ(brass, px, 0.545, side * 0.058, side, 0.012, 0.004, 0.006, PAL.brassBright, PAL.brassShade);
    }
  }

  // Two continuous crowned chamfered horizontal rails spanning the full tile width.
  const railSpecs = [
    { cy: 0.295, hy: 0.066, bevelY: 0.018 },
    { cy: 0.545, hy: 0.072, bevelY: 0.020 },
  ] as const;
  for (const r of railSpecs) {
    addCrownedRailX(
      wood,
      -0.498, 0.498,
      r.cy, 0,
      r.hy, 0.036,
      r.bevelY, 0.014,
      0.008,
      PAL.cedarFence,
      PAL.honeyBevel,
      PAL.seamDark,
      PAL.walnutDark,
    );

    // Dark recessed plank grain seam running between the two posts on both faces.
    for (const side of [-1, 1] as const) {
      addBox(
        wood,
        -0.376, r.cy - 0.012, Math.min(side * 0.035, side * 0.039),
        0.376, r.cy + 0.002, Math.max(side * 0.035, side * 0.039),
        { all: PAL.seamDark },
      );
    }

    // Dark mortise joinery collars hugging each rail where it meets the end posts.
    for (const colX0 of [-0.376, 0.354] as const) {
      addBox(
        wood,
        colX0, r.cy - r.hy - 0.006, -0.041,
        colX0 + 0.022, r.cy + r.hy + 0.006, 0.041,
        { all: PAL.seamDark, top: PAL.walnutDark },
      );
    }
  }

  // Central cross-cleat with asymmetric footprint (avoids coplanar side faces at EW+NS junctions).
  addChamferedPrismY(wood, 0, 0, 0.172, 0.196, 0.042, 0.052, 0.010, PAL.seamDark, PAL.seamDark, PAL.seamDark, PAL.seamDark);
  addChamferedPrismY(wood, 0, 0, 0.196, 0.658, 0.038, 0.048, 0.010, PAL.cedarRich, PAL.honeyBevel, PAL.honeyCrest, PAL.seamDark, 0.88, 1.0);
  // Peaked cap avoids flat top coplanar overlap when EW and NS fences share one tile.
  addChamferedFrustumY(wood, 0, 0, 0.658, 0.696, 0.044, 0.054, 0.011, 0.012, 0.016, 0.004, PAL.cedarWarm, PAL.honeyBevel, PAL.honeyCrest, PAL.seamDark);
  for (const side of [-1, 1] as const) {
    addBrassStudZ(brass, 0, 0.295, side * 0.048, side, 0.011, 0.004, 0.006, PAL.brassBright, PAL.brassShade);
    addBrassStudZ(brass, 0, 0.545, side * 0.048, side, 0.011, 0.004, 0.006, PAL.brassBright, PAL.brassShade);
  }

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.03,
    envMapIntensity: 0.24,
    side: THREE.FrontSide,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.38,
    metalness: 0.58,
    envMapIntensity: 0.50,
    side: THREE.FrontSide,
  });
  return [
    { geometry: finalizeGeometry(wood), material: woodMat },
    { geometry: finalizeGeometry(brass), material: brassMat },
  ];
}

/**
 * Builds original procedural multi-material templates for roadside signs and fences.
 * Each call allocates its own geometry and material instances so renderer disposal stays 1:1.
 */
export function createStylizedRoadsideParts(role: RoadsidePropRole): StylizedRoadsidePart[] {
  return role === 'sign' ? createSignParts() : createFenceParts();
}
