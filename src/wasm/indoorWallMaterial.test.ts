import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ATLAS_SIZE } from './voxelAtlas';
import { VERTEX_FLOATS } from './voxelSceneBuilder';
import {
  DEFAULT_INDOOR_WALL_HEIGHT,
  DEFAULT_SIDING_MAX_Y,
  DEFAULT_SIDING_MIN_Y,
  createIndoorWallMaterials,
  partitionIndoorSolidGeometry,
  type IndoorSolidPartitionMeta,
} from './indoorWallMaterial';

function pushVert(
  out: number[],
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
  ao: number,
): void {
  out.push(x, y, z, nx, ny, nz, u, v, ao, 0);
}

function pushQuad(
  out: number[],
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  x3: number,
  y3: number,
  z3: number,
  nx: number,
  ny: number,
  nz: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  aoBot: number,
  aoTop: number,
): void {
  pushVert(out, x0, y0, z0, nx, ny, nz, u0, v1, aoBot);
  pushVert(out, x1, y1, z1, nx, ny, nz, u1, v1, aoBot);
  pushVert(out, x2, y2, z2, nx, ny, nz, u1, v0, aoTop);
  pushVert(out, x0, y0, z0, nx, ny, nz, u0, v1, aoBot);
  pushVert(out, x2, y2, z2, nx, ny, nz, u1, v0, aoTop);
  pushVert(out, x3, y3, z3, nx, ny, nz, u0, v0, aoTop);
}

const MT_SPAN = (16 - 0.08) / ATLAS_SIZE;

function makeMeta(overrides: Partial<IndoorSolidPartitionMeta> = {}): IndoorSolidPartitionMeta {
  const width = overrides.width ?? 6;
  const height = overrides.height ?? 6;
  const minimap = overrides.minimap ?? new Uint8Array(width * height).fill(1);
  return {
    width,
    height,
    minimap,
    isOutdoor: overrides.isOutdoor ?? false,
    isCave: overrides.isCave ?? false,
    isUnderwater: overrides.isUnderwater ?? false,
  };
}

describe('partitionIndoorSolidGeometry', () => {
  it('leaves outdoor, cave, and underwater scenes completely untouched in solid', () => {
    const verts: number[] = [];
    // Valid siding panel facing +Z from cell (2, 1)
    pushQuad(verts, 2, 0.15, 2, 3, 0.15, 2, 3, 1.88, 2, 2, 1.88, 2, 0, 0, 1, 0.25, 0.25, 0.25, 0.25, 0.82, 0.89);
    const data = new Float32Array(verts);

    for (const flags of [
      { isOutdoor: true },
      { isCave: true },
      { isUnderwater: true },
    ]) {
      const res = partitionIndoorSolidGeometry(data, 6, makeMeta(flags));
      expect(res.solid).toBe(data);
      expect(res.solidCount).toBe(6);
      expect(res.sidingCount).toBe(0);
      expect(res.atlasCount).toBe(0);
    }
  });

  it('routes addSidingWall panels to sidingWalls and full/stacked indoorWall quads to atlasWalls', () => {
    const verts: number[] = [];
    // Single-texel addSidingWall south face at z=2 (owned by cell (2,1))
    pushQuad(verts, 2, 0.15, 2, 3, 0.15, 2, 3, 1.88, 2, 2, 1.88, 2, 0, 0, 1, 0.1, 0.2, 0.1, 0.2, 0.82, 0.89);
    // Full-height non-plain indoorWall east face at x=1 (owned by cell (0,2))
    pushQuad(verts, 1, 0, 3, 1, 0, 2, 1, 2.02, 2, 1, 2.02, 3, 1, 0, 0, 0.0313, 0.0313, 0.0313 + MT_SPAN, 0.0313 + MT_SPAN, 0.82, 0.98);
    // Stacked lower + upper indoorWall north face at z=4 (owned by cell (3,4))
    pushQuad(verts, 4, 0, 4, 3, 0, 4, 3, 1.01, 4, 4, 1.01, 4, 0, 0, -1, 0.0625, 0.0313, 0.0625 + MT_SPAN, 0.0313 + MT_SPAN, 0.82, 0.92);
    pushQuad(verts, 4, 1.01, 4, 3, 1.01, 4, 3, 2.02, 4, 4, 2.02, 4, 0, 0, -1, 0.0938, 0.0313, 0.0938 + MT_SPAN, 0.0313 + MT_SPAN, 0.92, 0.98);

    const data = new Float32Array(verts);
    const res = partitionIndoorSolidGeometry(data, verts.length / VERTEX_FLOATS, makeMeta());
    expect(res.solidCount).toBe(0);
    expect(res.sidingCount).toBe(6);
    expect(res.atlasCount).toBe(18);
    expect(res.sidingMinY).toBeCloseTo(0.15, 5);
    expect(res.sidingMaxY).toBeCloseTo(1.88, 5);
    expect(res.wallHeight).toBeCloseTo(2.02, 5);
  });

  it('preserves doors, exit apertures, trim strips, caps, props, and mixed triangle rings in solid', () => {
    const verts: number[] = [];
    // 1. Standalone prop triangle (e.g. tapered ring from vase/trashCan) before a valid siding wall
    pushVert(verts, 1.4, 0.0, 1.5, 0.7, 0.7, 0.0, 0.1, 0.1, 0.8);
    pushVert(verts, 1.6, 0.0, 1.5, 0.7, 0.7, 0.0, 0.1, 0.1, 0.8);
    pushVert(verts, 1.5, 0.4, 1.5, 0.7, 0.7, 0.0, 0.1, 0.1, 0.9);
    // 2. Valid siding wall right after the odd triangle (must NOT misalign!)
    pushQuad(verts, 2, 0.15, 2, 3, 0.15, 2, 3, 1.88, 2, 2, 1.88, 2, 0, 0, 1, 0.1, 0.2, 0.1, 0.2, 0.82, 0.89);
    // 3. Interior door quad (recessed at z + 0.92, doorH = 1.7372)
    pushQuad(verts, 2, 0, 2.92, 3, 0, 2.92, 3, 1.7372, 2.92, 2, 1.7372, 2.92, 0, 0, 1, 0.0313, 0.0313, 0.0313 + MT_SPAN, 0.0313 + MT_SPAN, 0.85, 1.0);
    // 4. Exit aperture (offset z=3.04, width=0.84, emissive ao=1.35..1.55)
    pushQuad(verts, 4.92, 0, 3.04, 4.08, 0, 3.04, 4.08, 1.7372, 3.04, 4.92, 1.7372, 3.04, 0, 0, 1, 0.1, 0.2, 0.1, 0.2, 1.35, 1.55);
    // 5. Baseboard trim strip (pushed +0.012, height 0.14)
    pushQuad(verts, 2, 0, 2.012, 3, 0, 2.012, 3, 0.14, 2.012, 2, 0.14, 2.012, 0, 0, 1, 0.3, 0.3, 0.3, 0.3, 0.70, 0.94);
    // 6. Top cap (+Y normal)
    pushQuad(verts, 2, 2.02, 2, 3, 2.02, 2, 3, 2.02, 1, 2, 2.02, 1, 0, 1, 0, 0.0313, 0.0313, 0.0313 + MT_SPAN, 0.0313 + MT_SPAN, 0.88, 0.88);
    // 7. Sub-tile front decal prop (pad 0.06, height 1.13)
    pushQuad(verts, 4.06, 0, 4.94, 4.94, 0, 4.94, 4.94, 1.13, 4.94, 4.06, 1.13, 4.94, 0, 0, 1, 0.0313, 0.0313, 0.0313 + MT_SPAN, 0.0313 + MT_SPAN, 0.80, 1.0);
    // 8. Integer-aligned full quad owned by a minimap door/warp cell (code 5)
    pushQuad(verts, 4, 0, 2, 5, 0, 2, 5, 2.02, 2, 4, 2.02, 2, 0, 0, 1, 0.0313, 0.0313, 0.0313 + MT_SPAN, 0.0313 + MT_SPAN, 0.82, 0.98);

    const minimap = new Uint8Array(6 * 6).fill(1);
    minimap[1 * 6 + 4] = 5; // Owning cell (4,1) behind z=2 face with normal +Z
    const data = new Float32Array(verts);
    const totalVerts = verts.length / VERTEX_FLOATS;
    const res = partitionIndoorSolidGeometry(data, totalVerts, makeMeta({ minimap }));

    expect(res.sidingCount).toBe(6);
    expect(res.atlasCount).toBe(0);
    expect(res.solidCount).toBe(totalVerts - 6);
    expect(res.solidCount + res.sidingCount + res.atlasCount).toBe(totalVerts);
  });
});

describe('createIndoorWallMaterials', () => {
  it('patches real Three.js MeshStandardMaterial shader chunks cleanly with distinct program keys', () => {
    const atlasTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const set = createIndoorWallMaterials(atlasTex);
    try {
      expect(set.sidingMat.customProgramCacheKey()).not.toBe(set.atlasWallMat.customProgramCacheKey());
      expect(set.sidingMat.map).toBe(atlasTex);
      expect(set.atlasWallMat.map).toBe(atlasTex);

      set.setWallBounds(2.1, 0.16, 1.94);

      const compileShader = (mat: THREE.MeshStandardMaterial) => {
        const shader = {
          shaderID: 'standard',
          shaderName: 'MeshStandardMaterial',
          vertexShader: THREE.ShaderLib.standard.vertexShader,
          fragmentShader: THREE.ShaderLib.standard.fragmentShader,
          uniforms: {},
          defines: {},
        } as unknown as THREE.WebGLProgramParametersWithUniforms;
        mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
        return shader;
      };

      const sidingShader = compileShader(set.sidingMat);
      expect(sidingShader.uniforms.uSidingMinY.value).toBeCloseTo(0.16, 5);
      expect(sidingShader.uniforms.uSidingMaxY.value).toBeCloseTo(1.94, 5);
      expect(sidingShader.vertexShader).toContain('vIndoorWorldPos');
      expect(sidingShader.vertexShader).toContain('vIndoorWorldNormal');
      expect(sidingShader.fragmentShader).toContain('iwPanelHeight');
      expect(sidingShader.fragmentShader).toContain('iwPerturbWorld');
      expect(sidingShader.fragmentShader).toContain('roughnessFactor = clamp');

      const atlasShader = compileShader(set.atlasWallMat);
      expect(atlasShader.uniforms.uWallHeight.value).toBeCloseTo(2.1, 5);
      expect(atlasShader.vertexShader).toContain('vIndoorWorldPos');
      expect(atlasShader.fragmentShader).toContain('iwAtlasSampleClean');
      expect(atlasShader.fragmentShader).toContain('iwBevelSlope');
      expect(atlasShader.fragmentShader).toContain('iwAtlasPlasterTooth');
      expect(atlasShader.fragmentShader).toContain('iwFloorAo');
      expect(atlasShader.fragmentShader).toContain('iwCeilAo');
      expect(atlasShader.fragmentShader).toContain('mat3( viewMatrix ) * iwPerturbWorld');
      expect(atlasShader.fragmentShader).not.toContain('iwPanelHeight');

      // Defaults remain exported cleanly
      expect(DEFAULT_INDOOR_WALL_HEIGHT).toBeCloseTo(2.02, 5);
      expect(DEFAULT_SIDING_MIN_Y).toBeCloseTo(0.15, 5);
      expect(DEFAULT_SIDING_MAX_Y).toBeCloseTo(1.88, 5);
    } finally {
      set.dispose();
      atlasTex.dispose();
    }
  });
});
