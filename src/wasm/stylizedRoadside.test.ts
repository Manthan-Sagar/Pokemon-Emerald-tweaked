import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  STYLIZED_ROADSIDE_ROLES,
  createStylizedRoadsideParts,
  isStylizedRoadsideRole,
} from './stylizedRoadside';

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

function computePartBounds(parts: ReturnType<typeof createStylizedRoadsideParts>): THREE.Box3 {
  const box = new THREE.Box3();
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    box.union(part.geometry.boundingBox!);
  }
  return box;
}

function disposeParts(parts: ReturnType<typeof createStylizedRoadsideParts>): void {
  for (const part of parts) {
    part.geometry.dispose();
    part.material.dispose();
  }
}

describe('stylizedRoadside', () => {
  it('matches only sign and fence roles', () => {
    expect(STYLIZED_ROADSIDE_ROLES).toEqual(['sign', 'fence']);
    expect(isStylizedRoadsideRole('sign')).toBe(true);
    expect(isStylizedRoadsideRole('fence')).toBe(true);
    expect(isStylizedRoadsideRole('rock')).toBe(false);
    expect(isStylizedRoadsideRole('treeOak')).toBe(false);
    expect(isStylizedRoadsideRole('lantern')).toBe(false);
  });

  it('builds efficient closed outward-wound sign and fence batches with finite attributes', () => {
    for (const role of STYLIZED_ROADSIDE_ROLES) {
      const parts = createStylizedRoadsideParts(role);
      try {
        expect(parts).toHaveLength(2);
        const [matte, brass] = parts;
        expect(matte.material.vertexColors).toBe(true);
        expect(brass.material.vertexColors).toBe(true);
        expect(brass.material.metalness).toBeGreaterThan(matte.material.metalness);
        expect(brass.material.roughness).toBeLessThan(matte.material.roughness);
        expect(matte.material.map).toBeNull();
        expect(brass.material.map).toBeNull();

        let totalTris = 0;
        for (const part of parts) {
          const geo = part.geometry;
          const pos = geo.getAttribute('position') as THREE.BufferAttribute;
          const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
          const col = geo.getAttribute('color') as THREE.BufferAttribute;
          const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
          expect(pos.count).toBeGreaterThan(0);
          expect(norm.count).toBe(pos.count);
          expect(col.count).toBe(pos.count);
          expect(uv.count).toBe(pos.count);

          // Inspect every component, but only construct matchers per buffer.
          expect(pos.array.findIndex(v => !Number.isFinite(v))).toBe(-1);
          expect(uv.array.findIndex(v => !Number.isFinite(v))).toBe(-1);
          expect(col.array.findIndex(v => !Number.isFinite(v) || v < 0 || v > 1)).toBe(-1);
          let maxNormalError = 0;
          for (let i = 0; i < norm.count; i++) {
            const length = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
            maxNormalError = Math.max(maxNormalError, Math.abs(length - 1));
          }
          expect(maxNormalError).toBeCloseTo(0, 3);

          expect(computeSignedVolume(geo)).toBeGreaterThan(0);
          expect(geo.boundingBox).not.toBeNull();
          expect(geo.boundingSphere).not.toBeNull();
          totalTris += getTriangleCount(geo);
        }

        // Compact enough for cheap instanced batching.
        expect(totalTris).toBeGreaterThan(200);
        expect(totalTris).toBeLessThan(2600);
      } finally {
        disposeParts(parts);
      }
    }
  });

  it('builds a grounded, double-sided notice board with brass corner studs and rich color contrast', () => {
    const parts = createStylizedRoadsideParts('sign');
    try {
      const box = computePartBounds(parts);
      const size = box.getSize(new THREE.Vector3());
      expect(box.min.y).toBeLessThanOrEqual(0);
      expect(box.min.y).toBeGreaterThan(-0.05);
      expect(size.y).toBeGreaterThan(0.92);
      expect(size.y).toBeLessThan(1.08);
      expect(size.x).toBeGreaterThan(0.74);
      expect(size.x).toBeLessThan(0.92);
      expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.02);

      // Front (+Z) and back (-Z) both have framed panel detail and brass corner studs.
      const mattePos = parts[0].geometry.getAttribute('position') as THREE.BufferAttribute;
      const matteNorm = parts[0].geometry.getAttribute('normal') as THREE.BufferAttribute;
      const matteCol = parts[0].geometry.getAttribute('color') as THREE.BufferAttribute;
      let frontPanelVerts = 0;
      let backPanelVerts = 0;
      let hasDarkStroke = false;
      let hasSkyBlue = false;
      let hasParchment = false;
      for (let i = 0; i < mattePos.count; i++) {
        const y = mattePos.getY(i);
        const z = mattePos.getZ(i);
        const r = matteCol.getX(i);
        const g = matteCol.getY(i);
        const b = matteCol.getZ(i);
        if (y >= 0.47 && y <= 0.81 && Math.abs(mattePos.getX(i)) <= 0.29) {
          if (z > 0.048 && matteNorm.getZ(i) > 0.9) frontPanelVerts++;
          if (z < -0.048 && matteNorm.getZ(i) < -0.9) backPanelVerts++;
          if (r < 0.03 && g < 0.02 && b < 0.02) hasDarkStroke = true;
          if (b > r * 2.2 && b > 0.35) hasSkyBlue = true;
          if (r > 0.7 && g > 0.65 && b > 0.45) hasParchment = true;
        }
      }
      expect(frontPanelVerts).toBeGreaterThan(40);
      expect(backPanelVerts).toBeGreaterThan(40);
      expect(hasDarkStroke).toBe(true);
      expect(hasSkyBlue).toBe(true);
      expect(hasParchment).toBe(true);

      const brassPos = parts[1].geometry.getAttribute('position') as THREE.BufferAttribute;
      let brassFrontCorners = 0;
      let brassBackCorners = 0;
      for (let i = 0; i < brassPos.count; i++) {
        if (Math.abs(brassPos.getX(i)) > 0.30 && brassPos.getY(i) > 0.40) {
          if (brassPos.getZ(i) > 0.072) brassFrontCorners++;
          if (brassPos.getZ(i) < -0.072) brassBackCorners++;
        }
      }
      expect(brassFrontCorners).toBeGreaterThan(0);
      expect(brassBackCorners).toBeGreaterThan(0);
    } finally {
      disposeParts(parts);
    }
  });

  it('builds a grounded X-aligned fence within one tile width with capped posts, light edges, and dark seams', () => {
    const parts = createStylizedRoadsideParts('fence');
    try {
      const box = computePartBounds(parts);
      const size = box.getSize(new THREE.Vector3());
      expect(box.min.y).toBeLessThanOrEqual(0);
      expect(box.min.y).toBeGreaterThan(-0.05);
      expect(size.y).toBeGreaterThan(0.75);
      expect(size.y).toBeLessThan(0.88);
      // Aligned along X for yaw=0 and stays within tile span so neighbors meet cleanly.
      expect(box.min.x).toBeGreaterThanOrEqual(-0.501);
      expect(box.max.x).toBeLessThanOrEqual(0.501);
      expect(size.x).toBeGreaterThan(0.98);
      expect(size.z).toBeLessThan(0.20);

      // Post caps reach above the horizontal rails at both ends.
      const pos = parts[0].geometry.getAttribute('position') as THREE.BufferAttribute;
      const col = parts[0].geometry.getAttribute('color') as THREE.BufferAttribute;
      let hasLeftCap = false;
      let hasRightCap = false;
      let minLuma = 1;
      let maxLuma = 0;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        if (y > 0.76 && x < -0.35) hasLeftCap = true;
        if (y > 0.76 && x > 0.35) hasRightCap = true;
        const luma = 0.2126 * col.getX(i) + 0.7152 * col.getY(i) + 0.0722 * col.getZ(i);
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
      }
      expect(hasLeftCap).toBe(true);
      expect(hasRightCap).toBe(true);
      // Strong linear contrast between dark seam grooves and lighter honey rail edges.
      expect(maxLuma - minLuma).toBeGreaterThan(0.45);
      expect(minLuma).toBeLessThan(0.03);
      expect(maxLuma).toBeGreaterThan(0.48);
    } finally {
      disposeParts(parts);
    }
  });

  it('allocates fresh independent geometries and materials per call for safe 1:1 disposal', () => {
    const signParts = createStylizedRoadsideParts('sign');
    const fenceParts = createStylizedRoadsideParts('fence');
    try {
      const geos = new Set([...signParts, ...fenceParts].map((p) => p.geometry));
      const mats = new Set([...signParts, ...fenceParts].map((p) => p.material));
      expect(geos.size).toBe(4);
      expect(mats.size).toBe(4);
    } finally {
      disposeParts(signParts);
      disposeParts(fenceParts);
    }
  });
});
