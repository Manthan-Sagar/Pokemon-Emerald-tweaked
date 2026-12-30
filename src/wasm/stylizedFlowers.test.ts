import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  STYLIZED_FLOWER_ROLES,
  createStylizedFlowerParts,
  isStylizedFlowerRole,
} from './stylizedFlowers';

function computeSignedVolume(geometry: THREE.BufferGeometry): number {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const idx = geometry.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let sum = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    cross.crossVectors(b, c);
    sum += a.dot(cross) / 6;
  }
  return sum;
}

function getTriangleCount(geometry: THREE.BufferGeometry): number {
  const idx = geometry.getIndex();
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  return idx ? idx.count / 3 : pos.count / 3;
}

function disposeParts(parts: ReturnType<typeof createStylizedFlowerParts>): void {
  for (const part of parts) {
    part.geometry.dispose();
    part.material.dispose();
  }
}

describe('stylizedFlowers', () => {
  it('matches only flowerRed and flowerYellow roles', () => {
    expect(STYLIZED_FLOWER_ROLES).toEqual(['flowerRed', 'flowerYellow']);
    expect(isStylizedFlowerRole('flowerRed')).toBe(true);
    expect(isStylizedFlowerRole('flowerYellow')).toBe(true);
    expect(isStylizedFlowerRole('grass')).toBe(false);
    expect(isStylizedFlowerRole('fence')).toBe(false);
    expect(isStylizedFlowerRole('bush')).toBe(false);
  });

  it('builds compact closed outward-wound multi-bloom clumps with natural foliage and petal colors', () => {
    for (const role of STYLIZED_FLOWER_ROLES) {
      const parts = createStylizedFlowerParts(role);
      try {
        expect(parts).toHaveLength(1);
        const { geometry, material } = parts[0];
        const stdMat = material as THREE.MeshStandardMaterial;
        expect(stdMat.vertexColors).toBe(true);
        expect(stdMat.side).toBe(THREE.FrontSide);
        expect(stdMat.map).toBeNull();
        expect(stdMat.metalness).toBe(0);
        expect(stdMat.roughness).toBeGreaterThan(0.65);

        const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
        const norm = geometry.getAttribute('normal') as THREE.BufferAttribute;
        const col = geometry.getAttribute('color') as THREE.BufferAttribute;
        expect(pos.count).toBeGreaterThan(0);
        expect(norm.count).toBe(pos.count);
        expect(col.count).toBe(pos.count);
        expect(pos.array.findIndex((v) => !Number.isFinite(v))).toBe(-1);
        expect(col.array.findIndex((v) => !Number.isFinite(v) || v < 0 || v > 1)).toBe(-1);
        let maxNormErr = 0;
        for (let i = 0; i < norm.count; i++) {
          maxNormErr = Math.max(maxNormErr, Math.abs(Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i)) - 1));
        }
        expect(maxNormErr).toBeCloseTo(0, 3);

        expect(computeSignedVolume(geometry)).toBeGreaterThan(0);
        const tris = getTriangleCount(geometry);
        expect(tris).toBeGreaterThan(250);
        expect(tris).toBeLessThan(1200);

        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        const size = box.getSize(new THREE.Vector3());
        expect(box.min.y).toBeLessThanOrEqual(0);
        expect(box.min.y).toBeGreaterThan(-0.04);
        expect(box.max.y).toBeGreaterThan(0.24);
        expect(box.max.y).toBeLessThan(0.34);
        // Wider multi-bloom cluster footprint than a single vertical stick.
        expect(size.x).toBeGreaterThan(0.30);
        expect(size.z).toBeGreaterThan(0.26);

        let foliageCount = 0;
        let mintSticks = 0;
        let redPetals = 0;
        let yellowPetals = 0;
        let warmCenters = 0;
        const bloomQuadrants = new Set<number>();

        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const r = col.getX(i);
          const g = col.getY(i);
          const b = col.getZ(i);

          if (g > r * 1.6 && g > b * 1.6) foliageCount++;
          // Reject washed-out mint cyan stems where blue rivals green.
          if (g > 0.2 && b > g * 0.72 && r < g * 0.85) mintSticks++;

          if (y > 0.14) {
            if (r > 0.30 && r > g * 2.2 && r > b * 2.0) {
              redPetals++;
              bloomQuadrants.add((x >= 0 ? 1 : 0) | (z >= 0 ? 2 : 0));
            }
            if (r > 0.55 && g > 0.35 && b < 0.16) {
              yellowPetals++;
              bloomQuadrants.add((x >= 0 ? 1 : 0) | (z >= 0 ? 2 : 0));
            }
            if (r > 0.45 && g > 0.14 && g < r * 0.82 && b < 0.06) {
              warmCenters++;
            }
          }
        }

        expect(foliageCount).toBeGreaterThan(40);
        expect(mintSticks).toBe(0);
        expect(warmCenters).toBeGreaterThan(10);
        expect(bloomQuadrants.size).toBeGreaterThanOrEqual(3);
        if (role === 'flowerRed') {
          expect(redPetals).toBeGreaterThan(40);
        } else {
          expect(yellowPetals).toBeGreaterThan(40);
        }
      } finally {
        disposeParts(parts);
      }
    }
  });

  it('adds a restrained non-owning contact shadow quad when shadowTex is supplied', () => {
    const tex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const texDispose = vi.spyOn(tex, 'dispose');
    const redParts = createStylizedFlowerParts('flowerRed', tex);
    const yellowParts = createStylizedFlowerParts('flowerYellow', tex);
    try {
      expect(redParts).toHaveLength(2);
      expect(yellowParts).toHaveLength(2);
      const geos = new Set([...redParts, ...yellowParts].map((p) => p.geometry));
      const mats = new Set([...redParts, ...yellowParts].map((p) => p.material));
      expect(geos.size).toBe(4);
      expect(mats.size).toBe(4);

      const shadowGeo = redParts[1].geometry;
      const shadowMat = redParts[1].material as THREE.MeshBasicMaterial;
      shadowGeo.computeBoundingBox();
      const box = shadowGeo.boundingBox!;
      expect(box.min.y).toBeGreaterThan(0.005);
      expect(box.max.y).toBeLessThan(0.02);
      expect(box.max.x - box.min.x).toBeLessThanOrEqual(0.62);
      expect(shadowMat.map).toBe(tex);
      expect(shadowMat.transparent).toBe(true);
      expect(shadowMat.depthWrite).toBe(false);
      expect(shadowMat.opacity).toBeLessThanOrEqual(0.30);
    } finally {
      disposeParts(redParts);
      disposeParts(yellowParts);
      expect(texDispose).not.toHaveBeenCalled();
      tex.dispose();
    }
  });
});
