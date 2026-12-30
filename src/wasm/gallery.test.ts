import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildGallery, findGalleries } from './gallery';

describe('indoor gallery trim', () => {
  const plan = () => ({
    width: 5, height: 20,
    minimap: Uint8Array.from({length: 100}, (_, i) => Number(i%5 === 0 || i%5 === 4)),
  });
  it('does not span a doorway, obstacle or side passage', () => {
    for (const [column, value] of [[2,5],[1,1],[4,0]]) {
      const scene = plan();
      scene.minimap[50+column] = value;
      expect(findGalleries(scene)).toEqual([]);
    }
  });
  it('keeps all three walking lanes open and both ends clear', () => {
    const scene = plan();
    expect(findGalleries(scene)).toEqual([{x:2.5,start:1,end:19}]);
    const mesh = buildGallery(scene, new THREE.MeshBasicMaterial())!;
    const pos = mesh.geometry.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);
    const blocked = [];
    for (let i=0; i<pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (z < 1 || z > 19 || (y > 0.04 && y < 1.45 && x >= 1.45 && x <= 3.55)) blocked.push(i);
    }
    expect(blocked).toEqual([]);
  });
});
