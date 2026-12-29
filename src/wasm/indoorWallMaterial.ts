import * as THREE from 'three';
import { ATLAS_SIZE } from './voxelAtlas';
import { VERTEX_FLOATS } from './voxelSceneBuilder';

export const DEFAULT_INDOOR_WALL_HEIGHT = 2.02;
export const DEFAULT_SIDING_MIN_Y = 0.15;
export const DEFAULT_SIDING_MAX_Y = 1.88;

const PLANE_EPS = 1e-3;
const UV_SINGLE_EPS = 1e-6;
const FULL_MT_UV_SPAN = (16 - 0.08) / ATLAS_SIZE;
const FULL_MT_UV_TOL = 5e-4;
const MINIMAP_DOOR_OR_WARP = 5;

export interface IndoorSolidPartitionMeta {
  width: number;
  height: number;
  minimap: Uint8Array;
  isOutdoor: boolean;
  isCave: boolean;
  isUnderwater: boolean;
}

export interface IndoorSolidPartition {
  solid: Float32Array;
  solidCount: number;
  sidingWalls: Float32Array;
  sidingCount: number;
  atlasWalls: Float32Array;
  atlasCount: number;
  wallHeight: number;
  sidingMinY: number;
  sidingMaxY: number;
}

export interface IndoorWallMaterialSet {
  sidingMat: THREE.MeshStandardMaterial;
  atlasWallMat: THREE.MeshStandardMaterial;
  setWallBounds(wallHeight: number, sidingMinY: number, sidingMaxY: number): void;
  dispose(): void;
}

const EMPTY_FLOATS = new Float32Array(0);

function classifyVerticalUnitQuad(
  data: Float32Array,
  startVert: number,
  meta: IndoorSolidPartitionMeta,
): 'solid' | 'siding' | 'atlas' {
  const o0 = startVert * VERTEX_FLOATS;
  const nx = data[o0 + 3];
  const ny = data[o0 + 4];
  const nz = data[o0 + 5];

  if (Math.abs(ny) > PLANE_EPS) return 'solid';
  const axisIsX = Math.abs(Math.abs(nx) - 1) <= PLANE_EPS && Math.abs(nz) <= PLANE_EPS;
  const axisIsZ = Math.abs(Math.abs(nz) - 1) <= PLANE_EPS && Math.abs(nx) <= PLANE_EPS;
  if (!axisIsX && !axisIsZ) return 'solid';

  const nSign = axisIsX ? (nx >= 0 ? 1 : -1) : (nz >= 0 ? 1 : -1);
  const plane0 = axisIsX ? data[o0] : data[o0 + 2];
  if (Math.abs(plane0 - Math.round(plane0)) > PLANE_EPS) return 'solid';

  let tMin = Infinity;
  let tMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  let aoMin = Infinity;
  let aoMax = -Infinity;

  for (let k = 0; k < 6; k++) {
    const o = (startVert + k) * VERTEX_FLOATS;
    const knx = data[o + 3];
    const kny = data[o + 4];
    const knz = data[o + 5];
    if (
      Math.abs(knx - nx) > PLANE_EPS ||
      Math.abs(kny - ny) > PLANE_EPS ||
      Math.abs(knz - nz) > PLANE_EPS
    ) {
      return 'solid';
    }
    const kp = axisIsX ? data[o] : data[o + 2];
    if (Math.abs(kp - plane0) > PLANE_EPS) return 'solid';

    const kt = axisIsX ? data[o + 2] : data[o];
    const ky = data[o + 1];
    const ku = data[o + 6];
    const kv = data[o + 7];
    const kao = data[o + 8];
    if (kt < tMin) tMin = kt;
    if (kt > tMax) tMax = kt;
    if (ky < yMin) yMin = ky;
    if (ky > yMax) yMax = ky;
    if (ku < uMin) uMin = ku;
    if (ku > uMax) uMax = ku;
    if (kv < vMin) vMin = kv;
    if (kv > vMax) vMax = kv;
    if (kao < aoMin) aoMin = kao;
    if (kao > aoMax) aoMax = kao;
  }

  const height = yMax - yMin;
  if (height < 0.9 || yMin < -PLANE_EPS || yMax > 2.4) return 'solid';
  if (Math.abs(tMax - tMin - 1) > PLANE_EPS || Math.abs(tMin - Math.round(tMin)) > PLANE_EPS) {
    return 'solid';
  }

  // Verify the two triangles hit all 4 rectangle corners and cover the full quad area.
  let cornerMask = 0;
  for (let k = 0; k < 6; k++) {
    const o = (startVert + k) * VERTEX_FLOATS;
    const kt = axisIsX ? data[o + 2] : data[o];
    const ky = data[o + 1];
    const atMinT = Math.abs(kt - tMin) <= PLANE_EPS;
    const atMaxT = Math.abs(kt - tMax) <= PLANE_EPS;
    const atMinY = Math.abs(ky - yMin) <= PLANE_EPS;
    const atMaxY = Math.abs(ky - yMax) <= PLANE_EPS;
    if ((!atMinT && !atMaxT) || (!atMinY && !atMaxY)) return 'solid';
    if (atMinT && atMinY) cornerMask |= 1;
    else if (atMaxT && atMinY) cornerMask |= 2;
    else if (atMaxT && atMaxY) cornerMask |= 4;
    else if (atMinT && atMaxY) cornerMask |= 8;
  }
  if (cornerMask !== 15) return 'solid';

  const triArea = (base: number): number => {
    const a = base * VERTEX_FLOATS;
    const b = (base + 1) * VERTEX_FLOATS;
    const c = (base + 2) * VERTEX_FLOATS;
    const t0 = axisIsX ? data[a + 2] : data[a];
    const y0 = data[a + 1];
    const t1 = axisIsX ? data[b + 2] : data[b];
    const y1 = data[b + 1];
    const t2 = axisIsX ? data[c + 2] : data[c];
    const y2 = data[c + 1];
    return Math.abs((t1 - t0) * (y2 - y0) - (y1 - y0) * (t2 - t0)) * 0.5;
  };
  if (Math.abs(triArea(startVert) + triArea(startVert + 3) - height) > 1e-2) return 'solid';

  // Never reclassify a face owned by a door/warp cell on the minimap.
  const midT = (tMin + tMax) * 0.5;
  const cellX = axisIsX ? Math.floor(plane0 - nSign * 0.5) : Math.floor(midT);
  const cellZ = axisIsX ? Math.floor(midT) : Math.floor(plane0 - nSign * 0.5);
  if (
    cellX >= 0 &&
    cellZ >= 0 &&
    cellX < meta.width &&
    cellZ < meta.height &&
    meta.minimap[cellZ * meta.width + cellX] === MINIMAP_DOOR_OR_WARP
  ) {
    return 'solid';
  }

  const uSpan = uMax - uMin;
  const vSpan = vMax - vMin;

  // Tier 1: addSidingWall flat single-texel main wall panel (y = 0.15..wallH-0.14).
  if (
    uSpan < UV_SINGLE_EPS &&
    vSpan < UV_SINGLE_EPS &&
    yMin >= 0.12 &&
    yMin <= 0.18 &&
    height >= 1.2 &&
    aoMin >= 0.75 &&
    aoMax <= 1.05
  ) {
    return 'siding';
  }

  // Tier 2: full-metatile indoorWall quad (full height or stacked half-height).
  const isFullTileUv =
    Math.abs(uSpan - FULL_MT_UV_SPAN) <= FULL_MT_UV_TOL &&
    Math.abs(vSpan - FULL_MT_UV_SPAN) <= FULL_MT_UV_TOL;
  if (isFullTileUv && aoMin >= 0.78 && aoMax <= 1.02) {
    const isFullHeight = yMin <= 0.02 && yMax >= 1.8;
    const isLowerHalf = yMin <= 0.02 && yMax >= 0.9 && yMax <= 1.25;
    const isUpperHalf = yMin >= 0.9 && yMin <= 1.25 && yMax >= 1.8;
    if (isFullHeight || isLowerHalf || isUpperHalf) {
      return 'atlas';
    }
  }

  return 'solid';
}

function copyTriangle(
  src: Float32Array,
  srcVert: number,
  dst: Float32Array,
  dstVert: number,
  vertCount = 3,
): void {
  const srcOffset = srcVert * VERTEX_FLOATS;
  const dstOffset = dstVert * VERTEX_FLOATS;
  dst.set(src.subarray(srcOffset, srcOffset + vertCount * VERTEX_FLOATS), dstOffset);
}

/**
 * Splits verified indoor wall quads out of `scene.solid` without touching doors,
 * exit apertures, trim strips, ladders, props, floors, ceilings, or outdoor geometry.
 */
export function partitionIndoorSolidGeometry(
  interleaved: Float32Array,
  vertCount: number,
  meta: IndoorSolidPartitionMeta,
): IndoorSolidPartition {
  if (meta.isOutdoor || meta.isCave || meta.isUnderwater || vertCount < 6) {
    return {
      solid: interleaved,
      solidCount: vertCount,
      sidingWalls: EMPTY_FLOATS,
      sidingCount: 0,
      atlasWalls: EMPTY_FLOATS,
      atlasCount: 0,
      wallHeight: DEFAULT_INDOOR_WALL_HEIGHT,
      sidingMinY: DEFAULT_SIDING_MIN_Y,
      sidingMaxY: DEFAULT_SIDING_MAX_Y,
    };
  }

  let solidOut: Float32Array | null = null;
  let sidingOut: Float32Array | null = null;
  let atlasOut: Float32Array | null = null;
  let solidCount = 0;
  let sidingCount = 0;
  let atlasCount = 0;

  let maxAtlasY = 0;
  let minSidingY = Infinity;
  let maxSidingY = -Infinity;

  let v = 0;
  while (v < vertCount) {
    if (v + 6 <= vertCount) {
      const kind = classifyVerticalUnitQuad(interleaved, v, meta);
      if (kind !== 'solid') {
        if (solidOut === null || sidingOut === null || atlasOut === null) {
          solidOut = new Float32Array(vertCount * VERTEX_FLOATS);
          sidingOut = new Float32Array(vertCount * VERTEX_FLOATS);
          atlasOut = new Float32Array(vertCount * VERTEX_FLOATS);
          if (v > 0) {
            copyTriangle(interleaved, 0, solidOut, 0, v);
            solidCount = v;
          }
        }
        if (kind === 'siding') {
          copyTriangle(interleaved, v, sidingOut, sidingCount, 6);
          sidingCount += 6;
          for (let k = 0; k < 6; k++) {
            const ky = interleaved[(v + k) * VERTEX_FLOATS + 1];
            if (ky < minSidingY) minSidingY = ky;
            if (ky > maxSidingY) maxSidingY = ky;
          }
        } else {
          copyTriangle(interleaved, v, atlasOut, atlasCount, 6);
          atlasCount += 6;
          for (let k = 0; k < 6; k++) {
            const ky = interleaved[(v + k) * VERTEX_FLOATS + 1];
            if (ky > maxAtlasY) maxAtlasY = ky;
          }
        }
        v += 6;
        continue;
      }
    }

    const step = Math.min(3, vertCount - v);
    if (solidOut !== null) {
      copyTriangle(interleaved, v, solidOut, solidCount, step);
    }
    solidCount += step;
    v += step;
  }

  if (solidOut === null || sidingOut === null || atlasOut === null) {
    return {
      solid: interleaved,
      solidCount: vertCount,
      sidingWalls: EMPTY_FLOATS,
      sidingCount: 0,
      atlasWalls: EMPTY_FLOATS,
      atlasCount: 0,
      wallHeight: DEFAULT_INDOOR_WALL_HEIGHT,
      sidingMinY: DEFAULT_SIDING_MIN_Y,
      sidingMaxY: DEFAULT_SIDING_MAX_Y,
    };
  }

  const sidingMinY = Number.isFinite(minSidingY) ? minSidingY : DEFAULT_SIDING_MIN_Y;
  const sidingMaxY = Number.isFinite(maxSidingY) ? maxSidingY : DEFAULT_SIDING_MAX_Y;
  const wallHeight =
    maxAtlasY >= 1.6
      ? maxAtlasY
      : Number.isFinite(maxSidingY)
        ? maxSidingY + 0.14
        : DEFAULT_INDOOR_WALL_HEIGHT;

  return {
    solid: solidOut.subarray(0, solidCount * VERTEX_FLOATS),
    solidCount,
    sidingWalls: sidingOut.subarray(0, sidingCount * VERTEX_FLOATS),
    sidingCount,
    atlasWalls: atlasOut.subarray(0, atlasCount * VERTEX_FLOATS),
    atlasCount,
    wallHeight,
    sidingMinY,
    sidingMaxY,
  };
}

const INDOOR_WALL_VS_COMMON = /* glsl */ `
varying vec3 vIndoorWorldPos;
varying vec3 vIndoorWorldNormal;
`;

const INDOOR_WALL_VS_WORLDPOS = /* glsl */ `
#include <worldpos_vertex>
vec4 iwWorldPos = modelMatrix * vec4( transformed, 1.0 );
vIndoorWorldPos = iwWorldPos.xyz;
vIndoorWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
`;

const INDOOR_SIDING_FS_COMMON = /* glsl */ `
uniform float uSidingMinY;
uniform float uSidingMaxY;
varying vec3 vIndoorWorldPos;
varying vec3 vIndoorWorldNormal;

float iwHash2( vec2 p ) {
  vec3 q = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}

float iwValueNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = iwHash2( i );
  float b = iwHash2( i + vec2( 1.0, 0.0 ) );
  float c = iwHash2( i + vec2( 0.0, 1.0 ) );
  float d = iwHash2( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}

float iwPlasterTooth( float s, float y ) {
  float broad = iwValueNoise( vec2( s * 2.6, y * 2.2 ) );
  float med = iwValueNoise( vec2( s * 9.5 + 13.7, y * 8.8 - 5.3 ) );
  float fine = iwValueNoise( vec2( s * 26.0 - 4.1, y * 24.0 + 11.2 ) );
  return broad * 0.48 + med * 0.32 + fine * 0.20;
}

// Signed architectural profile height for wainscoting, beveled panel recess, chair rail, and seams.
float iwPanelHeight( float s, float y, float yMin, float yMax ) {
  float hSpan = max( 0.5, yMax - yMin );
  float dadoY = yMin + hSpan * 0.31;
  float railH = 0.044;
  float bayU = fract( s );
  float bayEdge = min( bayU, 1.0 - bayU );

  float prof = 0.0;

  // Faint vertical bay seam aligned to integer tile boundaries.
  float baySeam = 1.0 - smoothstep( 0.002, 0.014, bayEdge );
  prof -= baySeam * 0.004;

  // Recessed lower wainscot panel frame inside each 1m bay.
  float pTop = dadoY - 0.068;
  float pBot = yMin + 0.068;
  float dEdgeS = min( bayU - 0.11, 0.89 - bayU );
  float dEdgeY = min( y - pBot, pTop - y );
  float dIn = min( dEdgeS, dEdgeY );
  if ( y < dadoY ) {
    float recess = smoothstep( -0.010, 0.018, dIn );
    float bevelRim = smoothstep( -0.018, 0.0, dIn ) * ( 1.0 - smoothstep( 0.0, 0.014, dIn ) );
    prof += bevelRim * 0.004 - recess * 0.012;
  }

  // Painted chair rail molding between wainscot and upper plaster.
  float railCenter = dadoY + railH * 0.5;
  float railDist = abs( y - railCenter );
  float railProfile = 1.0 - smoothstep( railH * 0.30, railH * 0.56, railDist );
  prof += railProfile * 0.020;

  // Subtle upper frieze reveal tucked beneath crown molding.
  float friezeDist = abs( y - ( yMax - 0.105 ) );
  float friezeGroove = 1.0 - smoothstep( 0.003, 0.015, friezeDist );
  prof -= friezeGroove * 0.005;

  return prof;
}
`;

const INDOOR_SIDING_FS_COLOR = /* glsl */ `
#include <color_fragment>
{
  vec3 iwN = normalize( vIndoorWorldNormal );
  float iwS = abs( iwN.x ) > 0.5 ? vIndoorWorldPos.z : vIndoorWorldPos.x;
  float iwY = vIndoorWorldPos.y;
  float iwH = max( 0.5, uSidingMaxY - uSidingMinY );
  float iwDadoY = uSidingMinY + iwH * 0.31;
  float iwRailTop = iwDadoY + 0.044;
  float iwBayU = fract( iwS );
  float iwBayEdge = min( iwBayU, 1.0 - iwBayU );
  float iwDist = length( vViewPosition );
  float iwNear = 1.0 - smoothstep( 3.5, 11.0, iwDist );

  float iwTooth = iwPlasterTooth( iwS, iwY );
  float iwPlasterMod = 1.0 + ( iwTooth - 0.5 ) * mix( 0.028, 0.072, iwNear );

  // Subtle vertical wash from grounded lower plaster toward softly lit upper wall.
  float iwVertT = clamp( ( iwY - uSidingMinY ) / iwH, 0.0, 1.0 );
  float iwWash = mix( 0.96, 1.04, smoothstep( 0.25, 0.92, iwVertT ) );

  vec3 iwTint = vec3( iwPlasterMod * iwWash );

  // Lower wainscoting tone shift with crisp recessed rectangular frame shading.
  if ( iwY < iwDadoY ) {
    float pBot = uSidingMinY + 0.068;
    float pTop = iwDadoY - 0.068;
    float dIn = min( min( iwBayU - 0.11, 0.89 - iwBayU ), min( iwY - pBot, pTop - iwY ) );
    float recess = smoothstep( -0.008, 0.016, dIn );
    float frameShadow = ( 1.0 - smoothstep( -0.006, 0.024, dIn ) ) * smoothstep( -0.018, 0.002, dIn );
    // Slight warm-neutral deepening below the rail keeps doors and floor crisp.
    iwTint *= vec3( 0.86, 0.85, 0.82 );
    iwTint *= mix( 1.0, 0.93, recess );
    iwTint *= mix( 1.0, 0.88, frameShadow );
    // Soft underside shadow directly below the chair rail.
    float railUnder = 1.0 - smoothstep( 0.0, 0.036, iwDadoY - iwY );
    iwTint *= mix( 1.0, 0.78, railUnder );
  }

  // Painted chair rail molding band with crisp top highlight.
  float railMask = smoothstep( iwDadoY - 0.006, iwDadoY + 0.004, iwY )
    * ( 1.0 - smoothstep( iwRailTop - 0.006, iwRailTop + 0.004, iwY ) );
  float railTopHi = ( 1.0 - smoothstep( 0.0, 0.014, abs( iwY - ( iwRailTop - 0.008 ) ) ) ) * railMask;
  iwTint = mix( iwTint, iwTint * vec3( 1.06, 1.05, 1.02 ) + vec3( 0.018 ) * railTopHi, railMask );

  // Subtle vertical bay joints and upper frieze reveal line.
  float baySeam = 1.0 - smoothstep( 0.002, 0.013, iwBayEdge );
  float friezeGroove = 1.0 - smoothstep( 0.003, 0.014, abs( iwY - ( uSidingMaxY - 0.105 ) ) );
  iwTint *= mix( 1.0, 0.91, baySeam * ( iwY >= iwRailTop ? 0.65 : 0.95 ) );
  iwTint *= mix( 1.0, 0.90, friezeGroove );

  // Grounded baseboard and crown contact AO gradients.
  float baseAo = mix( 0.68, 1.0, smoothstep( 0.0, 0.11, iwY - uSidingMinY ) );
  float crownAo = mix( 0.74, 1.0, smoothstep( 0.0, 0.14, uSidingMaxY - iwY ) );
  iwTint *= baseAo * crownAo;

  diffuseColor.rgb *= iwTint;
}
`;

const INDOOR_SIDING_FS_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  vec3 iwN = normalize( vIndoorWorldNormal );
  vec3 iwWorldT = abs( iwN.x ) > 0.5 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
  float iwS = abs( iwN.x ) > 0.5 ? vIndoorWorldPos.z : vIndoorWorldPos.x;
  float iwY = vIndoorWorldPos.y;
  float iwDist = length( vViewPosition );
  float iwNear = 1.0 - smoothstep( 4.0, 12.0, iwDist );
  float iwEps = 0.006;

  float iwHc = iwPanelHeight( iwS, iwY, uSidingMinY, uSidingMaxY );
  float iwHs = iwPanelHeight( iwS + iwEps, iwY, uSidingMinY, uSidingMaxY );
  float iwHy = iwPanelHeight( iwS, iwY + iwEps, uSidingMinY, uSidingMaxY );

  float iwTc = iwPlasterTooth( iwS, iwY );
  float iwTs = iwPlasterTooth( iwS + iwEps, iwY );
  float iwTy = iwPlasterTooth( iwS, iwY + iwEps );

  float dHds = ( ( iwHs - iwHc ) * 1.15 + ( iwTs - iwTc ) * 0.0045 * iwNear ) / iwEps;
  float dHdy = ( ( iwHy - iwHc ) * 1.15 + ( iwTy - iwTc ) * 0.0045 * iwNear ) / iwEps;

  vec3 iwPerturbWorld = normalize( iwN - iwWorldT * dHds * 0.25 - vec3( 0.0, 1.0, 0.0 ) * dHdy * 0.25 );
  normal = normalize( mat3( viewMatrix ) * iwPerturbWorld );
}
`;

const INDOOR_SIDING_FS_ROUGHNESS = /* glsl */ `
#include <roughnessmap_fragment>
{
  vec3 iwRN = normalize( vIndoorWorldNormal );
  float iwRS = abs( iwRN.x ) > 0.5 ? vIndoorWorldPos.z : vIndoorWorldPos.x;
  float iwRY = vIndoorWorldPos.y;
  float iwRH = max( 0.5, uSidingMaxY - uSidingMinY );
  float iwRDadoY = uSidingMinY + iwRH * 0.31;
  float iwRRailTop = iwRDadoY + 0.044;
  float iwRTooth = iwPlasterTooth( iwRS, iwRY );
  float iwRRail = smoothstep( iwRDadoY - 0.006, iwRDadoY + 0.004, iwRY )
    * ( 1.0 - smoothstep( iwRRailTop - 0.006, iwRRailTop + 0.004, iwRY ) );
  float iwRBase = iwRY < iwRDadoY ? 0.74 : 0.89;
  roughnessFactor = mix( iwRBase + ( iwRTooth - 0.5 ) * 0.08, 0.60, iwRRail );
  roughnessFactor = clamp( roughnessFactor, 0.52, 0.96 );
}
`;

const INDOOR_ATLAS_FS_COMMON = /* glsl */ `
uniform float uWallHeight;
varying vec3 vIndoorWorldPos;
varying vec3 vIndoorWorldNormal;

float iwAtlasHash2( vec2 p ) {
  vec3 q = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}

float iwAtlasNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( iwAtlasHash2( i ), iwAtlasHash2( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( iwAtlasHash2( i + vec2( 0.0, 1.0 ) ), iwAtlasHash2( i + vec2( 1.0, 1.0 ) ), f.x ),
    f.y
  );
}

float iwAtlasPlasterTooth( float s, float y ) {
  float broad = iwAtlasNoise( vec2( s * 3.2, y * 2.8 ) );
  float med = iwAtlasNoise( vec2( s * 11.0 + 7.3, y * 10.5 - 4.1 ) );
  float fine = iwAtlasNoise( vec2( s * 28.0 - 5.9, y * 26.0 + 9.4 ) );
  return broad * 0.44 + med * 0.34 + fine * 0.22;
}

vec3 iwAtlasTap( sampler2D tex, vec2 px, vec2 tileMinPx, vec2 tileMaxPx ) {
  vec2 clamped = clamp( px, tileMinPx, tileMaxPx );
  return texture2D( tex, ( clamped + 0.5 ) * ( 1.0 / 512.0 ) ).rgb;
}

// Interpolate on the texel-center grid. Shared edges use identical samples
// on both sides, even where three different colors meet at a corner.
vec4 iwAtlasSampleClean( sampler2D tex, vec2 uv, vec3 worldN, float nearFactor, out vec3 bevelSlope ) {
  bevelSlope = vec3( 0.0 );
  // Keep the transition about two screen pixels wide even at arm's length.
  vec2 edgeWidth = clamp( fwidth( uv * 512.0 ) * 1.25, vec2( 0.035 ), vec2( 0.45 ) );
  vec4 raw = texture2D( tex, uv );
  if ( nearFactor <= 0.001 ) {
    return raw;
  }

  vec2 texCoord = uv * 512.0;
  vec2 tileMinPx = floor( texCoord * ( 1.0 / 16.0 ) ) * 16.0;
  vec2 tileMaxPx = tileMinPx + vec2( 15.0 );
  vec2 p = texCoord - 0.5;
  vec2 c = floor( p );
  vec2 t = fract( p );
  vec3 tl = iwAtlasTap( tex, c, tileMinPx, tileMaxPx );
  vec3 tr = iwAtlasTap( tex, c + vec2( 1.0, 0.0 ), tileMinPx, tileMaxPx );
  vec3 bl = iwAtlasTap( tex, c + vec2( 0.0, 1.0 ), tileMinPx, tileMaxPx );
  vec3 br = iwAtlasTap( tex, c + vec2( 1.0 ), tileMinPx, tileMaxPx );
  vec2 w = smoothstep( vec2( 0.5 ) - edgeWidth, vec2( 0.5 ) + edgeWidth, t );
  vec3 top = mix( tl, tr, w.x );
  vec3 bottom = mix( bl, br, w.x );
  vec3 clean = mix( top, bottom, w.y );

  // Fade the relief to zero at texel centers, where the sampling window changes.
  vec3 luma = vec3( 0.299, 0.587, 0.114 );
  vec2 gradient = vec2( dot( mix( tr - tl, br - bl, w.y ), luma ), dot( bottom - top, luma ) );
  gradient *= 4.0 * w * ( 1.0 - w );
  vec3 worldT = abs( worldN.x ) > 0.5 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
  bevelSlope = ( -worldT * gradient.x + vec3( 0.0, gradient.y, 0.0 ) ) * 0.22 * nearFactor;
  return vec4( mix( raw.rgb, clean, nearFactor ), raw.a );
}
`;

const INDOOR_ATLAS_FS_MAP = /* glsl */ `
vec3 iwBevelSlope = vec3( 0.0 );
#ifdef USE_MAP
  vec3 iwMapWorldN = normalize( vIndoorWorldNormal );
  float iwMapNear = 1.0 - smoothstep( 4.5, 11.0, length( vViewPosition ) );
  vec4 sampledDiffuseColor = iwAtlasSampleClean( map, vMapUv, iwMapWorldN, iwMapNear, iwBevelSlope );
  #ifdef DECODE_VIDEO_TEXTURE
    sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
  #endif
  diffuseColor *= sampledDiffuseColor;
#endif
`;

const INDOOR_ATLAS_FS_COLOR = /* glsl */ `
#include <color_fragment>
{
  vec3 iwN = normalize( vIndoorWorldNormal );
  float iwS = abs( iwN.x ) > 0.5 ? vIndoorWorldPos.z : vIndoorWorldPos.x;
  float iwY = vIndoorWorldPos.y;
  float iwNear = 1.0 - smoothstep( 3.5, 10.5, length( vViewPosition ) );

  // Isotropic world-space matte plaster/stone micro-grain breaks up flat magnified texel fills.
  float iwTooth = iwAtlasPlasterTooth( iwS, iwY );
  float iwGrainMod = 1.0 + ( iwTooth - 0.5 ) * mix( 0.025, 0.080, iwNear );

  // Subtle plinth reveal lip right at floor contact without hiding base arch/wall colors.
  float iwPlinth = 1.0 - smoothstep( 0.048, 0.072, iwY );
  float iwPlinthLip = ( 1.0 - smoothstep( 0.0, 0.014, abs( iwY - 0.074 ) ) ) * iwNear;
  float iwPlinthShade = mix( 1.0, 0.78, iwPlinth ) + iwPlinthLip * 0.035;

  // Grounded floor-wall and ceiling-wall contact ambient occlusion.
  float iwFloorAo = mix( 0.68, 1.0, smoothstep( 0.0, 0.30, iwY ) );
  float iwCeilAo = mix( 0.78, 1.0, smoothstep( 0.0, 0.22, uWallHeight - iwY ) );
  diffuseColor.rgb *= iwGrainMod * iwPlinthShade * iwFloorAo * iwCeilAo;
}
`;

const INDOOR_ATLAS_FS_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  vec3 iwN = normalize( vIndoorWorldNormal );
  vec3 iwWorldT = abs( iwN.x ) > 0.5 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
  float iwS = abs( iwN.x ) > 0.5 ? vIndoorWorldPos.z : vIndoorWorldPos.x;
  float iwY = vIndoorWorldPos.y;
  float iwNear = 1.0 - smoothstep( 3.5, 9.5, length( vViewPosition ) );
  float iwEps = 0.008;

  float iwTc = iwAtlasPlasterTooth( iwS, iwY );
  float iwTs = iwAtlasPlasterTooth( iwS + iwEps, iwY );
  float iwTy = iwAtlasPlasterTooth( iwS, iwY + iwEps );
  vec3 iwGrainSlope = ( -iwWorldT * ( iwTs - iwTc ) - vec3( 0.0, 1.0, 0.0 ) * ( iwTy - iwTc ) )
    * ( 0.0018 / iwEps ) * iwNear;

  // Plinth upper bevel lip catches subtle upward bounce right above the floor reveal.
  float iwPlinthBev = ( 1.0 - smoothstep( 0.0, 0.016, abs( iwY - 0.072 ) ) ) * 0.14 * iwNear;
  vec3 iwPerturbWorld = normalize( iwN + iwBevelSlope + iwGrainSlope + vec3( 0.0, 1.0, 0.0 ) * iwPlinthBev );
  normal = normalize( mat3( viewMatrix ) * iwPerturbWorld );
}
`;

const INDOOR_ATLAS_FS_ROUGHNESS = /* glsl */ `
#include <roughnessmap_fragment>
{
  vec3 iwAN = normalize( vIndoorWorldNormal );
  float iwAS = abs( iwAN.x ) > 0.5 ? vIndoorWorldPos.z : vIndoorWorldPos.x;
  float iwAGrain = iwAtlasPlasterTooth( iwAS, vIndoorWorldPos.y );
  float iwALum = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
  float iwBandRough = mix( 0.78, 0.92, smoothstep( 0.04, 0.35, iwALum ) );
  roughnessFactor = clamp( iwBandRough + ( iwAGrain - 0.5 ) * 0.09, 0.72, 0.97 );
}
`;

function injectVertexWorldPos(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${INDOOR_WALL_VS_COMMON}`)
    .replace('#include <worldpos_vertex>', INDOOR_WALL_VS_WORLDPOS);
}

export function createIndoorWallMaterials(atlasTex: THREE.Texture): IndoorWallMaterialSet {
  const sharedUniforms = {
    uWallHeight: { value: DEFAULT_INDOOR_WALL_HEIGHT },
    uSidingMinY: { value: DEFAULT_SIDING_MIN_Y },
    uSidingMaxY: { value: DEFAULT_SIDING_MAX_Y },
  };

  const sidingMat = new THREE.MeshStandardMaterial({
    map: atlasTex,
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  sidingMat.customProgramCacheKey = () => 'indoor-siding-wall-v1';
  sidingMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSidingMinY = sharedUniforms.uSidingMinY;
    shader.uniforms.uSidingMaxY = sharedUniforms.uSidingMaxY;
    injectVertexWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${INDOOR_SIDING_FS_COMMON}`)
      .replace('#include <color_fragment>', INDOOR_SIDING_FS_COLOR)
      .replace('#include <normal_fragment_maps>', INDOOR_SIDING_FS_NORMAL)
      .replace('#include <roughnessmap_fragment>', INDOOR_SIDING_FS_ROUGHNESS);
  };

  const atlasWallMat = new THREE.MeshStandardMaterial({
    map: atlasTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  atlasWallMat.customProgramCacheKey = () => 'indoor-atlas-wall-v2';
  atlasWallMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWallHeight = sharedUniforms.uWallHeight;
    injectVertexWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${INDOOR_ATLAS_FS_COMMON}`)
      .replace('#include <map_fragment>', INDOOR_ATLAS_FS_MAP)
      .replace('#include <color_fragment>', INDOOR_ATLAS_FS_COLOR)
      .replace('#include <normal_fragment_maps>', INDOOR_ATLAS_FS_NORMAL)
      .replace('#include <roughnessmap_fragment>', INDOOR_ATLAS_FS_ROUGHNESS);
  };

  return {
    sidingMat,
    atlasWallMat,
    setWallBounds(wallHeight: number, sidingMinY: number, sidingMaxY: number): void {
      sharedUniforms.uWallHeight.value = wallHeight;
      sharedUniforms.uSidingMinY.value = sidingMinY;
      sharedUniforms.uSidingMaxY.value = sidingMaxY;
    },
    dispose(): void {
      sidingMat.dispose();
      atlasWallMat.dispose();
    },
  };
}
