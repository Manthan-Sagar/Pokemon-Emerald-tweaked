import * as THREE from 'three';
import type { HybridPropRole, PropPlacement } from './voxelSceneBuilder';

export const FIELD_PLANTS = ['grass', 'bush', 'hedge'] as const;
type Plant = (typeof FIELD_PLANTS)[number];
type Color = [number, number, number];

export function isFieldPlant(role: HybridPropRole): role is Plant {
  return role === 'grass' || role === 'bush' || role === 'hedge';
}

// Keep variations tied to the cell. A camera turn, a scene rebuild and a
// context restore must all give the same patch the same silhouette.
export function plantVariation(p: PropPlacement) {
  const k = Math.sin(p.cellX * 2.371 + p.cellZ * 5.13) * 513.87;
  const light = 0.5 + 0.5 * Math.cos(k * 3.27);
  const warmth = 0.5 + 0.5 * Math.sin(k);
  const joined = p.role === 'hedge';
  const shrub = p.role === 'bush';
  return {
    width: joined ? 1 : 0.92 + 0.16 * light,
    height: 1 + Math.sin(k * 2.73) * (joined ? 0.036 : shrub ? 0.21 : 0.107),
    tint: new THREE.Color(0.68 + 0.46 * warmth, 0.80 + 0.20 * light, 1.13 - 0.36 * warmth),
    yaw: joined ? Math.PI / 2 * Math.floor(warmth * 3.999) : p.yaw,
  };
}

// Indexed ribbons and broad leaves share one draw with the body of the
// shrub. All colors are linear. A cool base keeps tufts rooted in shade.
export function createFieldPlant(role: Plant) {
  const pos: number[] = [], color: number[] = [], index: number[] = [];
  const vertex = (x: number, y: number, z: number, tint: Color) => {
    const i = pos.length / 3;
    pos.push(x, y, z);
    color.push(...tint);
    return i;
  };
  const blade = (x: number, z: number, angle: number, h: number, reach: number, width: number, sun: number) => {
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const v = (out: number, side: number, y: number, tint: Color) =>
      vertex(x + out * dx - side * dz, y, z + out * dz + side * dx, tint);
    const root: Color = [0.009, 0.092, 0.043];
    const mid: Color = [0.050 + sun * 0.035, 0.31 + sun * 0.11, 0.043];
    const tip: Color = [0.18 + 0.18 * sun, 0.56 + 0.17 * sun, 0.066];
    const a = v(0, -width * 0.67, 0, root), b = v(0, width * 0.67, 0, root);
    const c = v(0.31 * reach, -width, h * 0.72, mid), d = v(0.31 * reach, width, h * 0.72, mid);
    const e = v(reach, 0.37 * width, h, tip);
    index.push(a, b, c, c, b, d, c, d, e);
  };
  if (role === 'grass') {
    // A loose, asymmetric group of fans. Each blade bends out from a
    // common root, and the short outer blades turn nearly horizontal.
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4, r = Math.sqrt(i) * 0.141;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      const scale = 0.91 + 0.09 * Math.cos(i * 4);
      for (let j = 0; j < 6; j++) {
        const spread = j / 5;
        const sun = 0.5 + 0.5 * Math.sin(i * 13.1 + j * 2.67);
        blade(x, z, a + j * 2.4, (0.385 - 0.23 * spread) * scale,
          0.07 + spread * 0.132, 0.031 + 0.014 * sun, sun);
      }
    }
  } else {
    const hedge = role === 'hedge';
    const sphere = new THREE.SphereGeometry(1, 9, 6);
    const points = sphere.getAttribute('position');
    const crowns: { x: number; y: number; z: number; radius: number; height: number }[] = [];
    const lobe = (x: number, y: number, z: number, radius: number, height: number, warmth: number) => {
      crowns.push({ x, y, z, radius, height });
      const offset = pos.length / 3;
      for (let i = 0; i < points.count; i++) {
        const dx = points.getX(i), dy = points.getY(i), dz = points.getZ(i);
        const t = Math.max(0, dy * 0.65 + 0.35);
        const waviness = 1 + 0.052 * Math.cos(9 * dx + 5 * dy) * Math.sin(7 * dz + warmth * 12);
        const u = Math.max(0, y + dy * height * waviness);
        vertex(x + dx * radius * waviness, u, z + dz * radius * waviness,
          [0.012 + (0.068 + 0.083 * warmth) * t * t, 0.052 + 0.31 * t, 0.036 + 0.040 * t]);
      }
      for (const i of sphere.index!.array) index.push(offset + i);
    };
    if (hedge) {
      for (let i = 0; i < 4; i++) {
        lobe(i % 2 ? 0.231 : -0.231, 0.395, i < 2 ? 0.231 : -0.231, 0.323,
          0.448 + 0.02 * Math.sin(i * 4), i * 0.24);
      }
    } else {
      lobe(-0.089, 0.31, 0.067, 0.35, 0.34, 0.63);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.571 + 0.29;
        lobe(0.245 * Math.cos(a), 0.245, 0.245 * Math.sin(a), 0.278,
          0.315 + 0.098 * Math.sin(a * 3), 0.27 + i * 0.13);
      }
    }
    sphere.dispose();

    // Small folded pairs catch the sun above the mass of each crown.
    for (let i = 0; i < 21; i++) {
      const a = i * 2.4, radius = Math.sqrt((i + 0.5) / 21) * (hedge ? 0.48 : 0.42);
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      let y = 0;
      for (const c of crowns) {
        const depth = 1 - ((x - c.x) ** 2 + (z - c.z) ** 2) / (c.radius ** 2);
        if (depth > 0.24) y = Math.max(y, c.y + c.height * Math.sqrt(depth));
      }
      if (!y) continue;
      for (const side of [-1, 1]) {
        const dx = Math.cos(a + side * 0.78), dz = Math.sin(a + side * 0.78);
        const length = 0.117 + 0.021 * Math.sin(i * 9);
        const v = (out: number, across: number, lift: number, tint: Color) =>
          vertex(x + dx * out - dz * across, y + lift, z + dz * out + dx * across, tint);
        const root = v(0, 0, -0.14, [0.023, 0.19, 0.04]);
        const left = v(0.043, -0.043, 0.022, [0.135, 0.39, 0.032]);
        const mid = v(0.04, 0, 0.06, [0.27, 0.55, 0.055]);
        const right = v(0.043, 0.043, 0.022, [0.071, 0.29, 0.03]);
        const tip = v(length, 0, 0.068 + 0.04 * Math.cos(a), [0.34, 0.64, 0.08]);
        index.push(root, right, mid, root, mid, left, left, mid, tip, mid, right, tip);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  return { geometry, material };
}
