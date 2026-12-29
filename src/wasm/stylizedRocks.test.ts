import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  applyStylizedRockStyle,
  createStylizedRockTextures,
  sampleSlateRock,
  sculptRockGeometry,
} from './stylizedRocks';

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

describe('sampleSlateRock', () => {
  it('tiles seamlessly across positive and negative UVs', () => {
    for (let i = 0; i < 64; i++) {
      const u = i / 64;
      const v = ((i * 29) % 64) / 64;
      const src = sampleSlateRock(u, v);
      for (const value of src) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      for (const [x, y] of [[u - 1, v], [u, v + 1], [u + 1, v - 1]]) {
        sampleSlateRock(x, y).forEach((val, k) => expect(val).toBeCloseTo(src[k], 8));
      }
    }
  });

  it('is deterministic with slate grain, mineral contrast, and matte stone roughness', () => {
    expect(sampleSlateRock(0.23, 0.71)).toEqual(sampleSlateRock(0.23, 0.71));
    const n = 32;
    const samples = Array.from({ length: n * n }, (_, i) =>
      sampleSlateRock((i % n) / n, Math.floor(i / n) / n),
    );
    const lumas = samples.map((s) => (s[0] + s[1] + s[2]) / 3);
    const heights = samples.map((s) => s[3]);
    const roughs = samples.map((s) => s[4]);
    const avgRough = roughs.reduce((a, b) => a + b, 0) / roughs.length;

    expect(Math.max(...lumas) - Math.min(...lumas)).toBeGreaterThan(0.18);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.32);
    expect(avgRough).toBeGreaterThan(0.78);
    expect(lumas.filter((l) => l >= 0.99).length).toBeLessThan(samples.length / 25);
  });
});

describe('createStylizedRockTextures', () => {
  it('creates repeat DataTextures without canvas and disposes idempotently', () => {
    const tex = createStylizedRockTextures(32);
    expect(tex.map.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(tex.normalMap.colorSpace).toBe(THREE.NoColorSpace);
    expect(tex.roughnessMap.colorSpace).toBe(THREE.NoColorSpace);
    for (const t of [tex.map, tex.normalMap, tex.roughnessMap]) {
      expect(t.wrapS).toBe(THREE.RepeatWrapping);
      expect(t.wrapT).toBe(THREE.RepeatWrapping);
      expect(t.generateMipmaps).toBe(true);
      expect(t.image.width).toBe(32);
      expect(t.image.height).toBe(32);
    }

    const mapDispose = vi.spyOn(tex.map, 'dispose');
    const normDispose = vi.spyOn(tex.normalMap, 'dispose');
    const roughDispose = vi.spyOn(tex.roughnessMap, 'dispose');
    tex.dispose();
    tex.dispose();
    expect(mapDispose).toHaveBeenCalledTimes(1);
    expect(normDispose).toHaveBeenCalledTimes(1);
    expect(roughDispose).toHaveBeenCalledTimes(1);
  });
});

describe('sculptRockGeometry & applyStylizedRockStyle', () => {
  it('subdivides in place, keeps positive outward volume, grounds the base, and produces clean box UVs', () => {
    const geo = new THREE.BoxGeometry(0.68, 0.68, 0.88);
    geo.translate(0, 0.34, 0);
    // Mimic broken large UVs seen on Kenney rock_largeA.glb
    const badUv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < badUv.count; i++) {
      badUv.setXY(i, (i % 2 === 0 ? -12 : 14), i * 1.3);
    }

    const origTris = geo.getIndex()!.count / 3;
    sculptRockGeometry(geo, 0.68, 0.88);

    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;

    expect(geo.getIndex()).toBeNull();
    expect(pos.count / 3).toBe(origTris * 4);
    expect(computeSignedVolume(geo)).toBeGreaterThan(0);

    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.y).toBeLessThan(0);
    expect(geo.boundingBox!.max.y).toBeGreaterThan(0.68);
    expect(geo.boundingBox!.max.x - geo.boundingBox!.min.x).toBeGreaterThan(0.68);
    expect(geo.boundingBox!.max.z - geo.boundingBox!.min.z).toBeLessThan(1.06);

    for (let i = 0; i < pos.count; i++) {
      expect(Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i))).toBeCloseTo(1, 2);
      expect(Math.abs(uv.getX(i))).toBeLessThan(1.5);
      expect(Math.abs(uv.getY(i))).toBeLessThan(1.5);
      expect(Number.isFinite(col.getX(i))).toBe(true);
      expect(Number.isFinite(col.getY(i))).toBe(true);
      expect(Number.isFinite(col.getZ(i))).toBe(true);
    }
  });

  it('paints cool blue-gray lower planes and warmer sunlit upper edges without washed-out white', () => {
    const geo = new THREE.BoxGeometry(0.68, 0.68, 0.88);
    geo.translate(0, 0.34, 0);
    sculptRockGeometry(geo, 0.68, 0.88);

    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    let lowR = 0, lowG = 0, lowB = 0, lowN = 0;
    let highR = 0, highG = 0, highB = 0, highN = 0;
    let maxChan = 0;

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const r = col.getX(i);
      const g = col.getY(i);
      const b = col.getZ(i);
      maxChan = Math.max(maxChan, r, g, b);
      if (y < 0.14) {
        lowR += r; lowG += g; lowB += b; lowN++;
      } else if (y > 0.56) {
        highR += r; highG += g; highB += b; highN++;
      }
    }

    expect(lowN).toBeGreaterThan(0);
    expect(highN).toBeGreaterThan(0);
    const lowLuma = (lowR + lowG + lowB) / (3 * lowN);
    const highLuma = (highR + highG + highB) / (3 * highN);
    expect(highLuma).toBeGreaterThan(lowLuma);
    // Cool blue-gray base has stronger blue than red; sunlit upper edge warms toward red.
    expect(lowB / lowN).toBeGreaterThan(lowR / lowN);
    expect(highR / Math.max(1e-4, highB)).toBeGreaterThan(lowR / Math.max(1e-4, lowB));
    // Stay far below the old flat linear RGB (0.66, 0.69, 0.72) washed-out boulder tint.
    expect(maxChan).toBeLessThan(0.45);
  });

  it('keeps separate body and top-cap primitives watertight across the rim seam', () => {
    // Replicate rock_largeA.glb layout: body stops at y=0.68, cap sits flat at y=0.68.
    const body = new THREE.BufferGeometry();
    const cap = new THREE.BufferGeometry();
    const r = 0.32;
    const h = 0.68;
    const bodyVerts: number[] = [];
    const capVerts: number[] = [];
    const sides = 6;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const x0 = Math.cos(a0) * r;
      const z0 = Math.sin(a0) * r;
      const x1 = Math.cos(a1) * r;
      const z1 = Math.sin(a1) * r;
      bodyVerts.push(x0, 0, z0, x1, 0, z1, x1, h, z1);
      bodyVerts.push(x0, 0, z0, x1, h, z1, x0, h, z0);
      capVerts.push(0, h, 0, x0, h, z0, x1, h, z1);
    }
    body.setAttribute('position', new THREE.Float32BufferAttribute(bodyVerts, 3));
    cap.setAttribute('position', new THREE.Float32BufferAttribute(capVerts, 3));

    sculptRockGeometry(body, h, 0.88);
    sculptRockGeometry(cap, h, 0.88);

    const bPos = body.getAttribute('position') as THREE.BufferAttribute;
    const cPos = cap.getAttribute('position') as THREE.BufferAttribute;
    const keyOf = (arr: THREE.BufferAttribute, i: number) =>
      `${arr.getX(i).toFixed(4)},${arr.getY(i).toFixed(4)},${arr.getZ(i).toFixed(4)}`;
    const bodyRim = new Set<string>();
    for (let i = 0; i < bPos.count; i++) {
      if (bPos.getY(i) > 0.55) bodyRim.add(keyOf(bPos, i));
    }
    let matched = 0;
    for (let i = 0; i < cPos.count; i++) {
      if (bodyRim.has(keyOf(cPos, i))) matched++;
    }
    expect(matched).toBeGreaterThanOrEqual(sides * 2);
  });

  it('wires procedural textures to material and disposes them cleanly on material.dispose()', () => {
    const geo = new THREE.BoxGeometry(0.68, 0.68, 0.88);
    geo.translate(0, 0.34, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff00ff, roughness: 0.2, metalness: 0.9 });

    const textures = applyStylizedRockStyle(geo, mat, 0.68, 0.88);
    expect(mat.map).toBe(textures.map);
    expect(mat.normalMap).toBe(textures.normalMap);
    expect(mat.roughnessMap).toBe(textures.roughnessMap);
    expect(mat.color.r).toBe(1);
    expect(mat.color.g).toBe(1);
    expect(mat.color.b).toBe(1);
    expect(mat.vertexColors).toBe(true);
    expect(mat.flatShading).toBe(false);
    expect(mat.roughness).toBe(1);

    const mapDispose = vi.spyOn(textures.map, 'dispose');
    const normDispose = vi.spyOn(textures.normalMap, 'dispose');
    const roughDispose = vi.spyOn(textures.roughnessMap, 'dispose');
    mat.dispose();
    mat.dispose();
    expect(mapDispose).toHaveBeenCalledTimes(1);
    expect(normDispose).toHaveBeenCalledTimes(1);
    expect(roughDispose).toHaveBeenCalledTimes(1);
  });
});
