import * as THREE from 'three';

type Plan = { width: number; height: number; minimap: Uint8Array; ceremonial?: boolean };

// Only decorate straight, uninterrupted three-wide runs. Leave junctions,
// door cells and the first and last steps clear.
export function findGalleries({ width, height, minimap, ceremonial }: Plan) {
  const runs: { x: number; start: number; end: number }[] = [];
  for (let x = 2; x < width - 2; x++) {
    let start = 0;
    for (let z = 0; z <= height; z++) {
      const i = z * width + x;
      if (minimap[i-2] === 1 && minimap[i+2] === 1 &&
          !minimap[i-1] && !minimap[i] && !minimap[i+1]) continue;
      // Short approach halls share the same three clear lanes. Keep the
      // longer cutoff elsewhere to avoid archways across ordinary rooms.
      if (z - start >= (ceremonial ? 7 : 12)) runs.push({ x: x + 0.5, start: start + 1, end: z - 1 });
      start = z + 1;
    }
  }
  return runs;
}

export function galleryMaterial() {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vGallery;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vGallery = vec3(uv.x, position.y, uv.y);',
    );
    shader.fragmentShader = 'varying vec3 vGallery;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float x = abs(vGallery.x);
      float y = vGallery.y;
      float z = abs(mod(vGallery.z+2.0,4.0)-2.0);
      vec3 offset = vec3(x-1.24,y-1.16,z);
      float lamp = 1.0 / (1.0 + 5.0*dot(offset,offset));
      float wash = exp(-1.35*z*z);
      float contact = smoothstep(0.65,1.42,x) * (1.0-smoothstep(0.0,0.5,y));
      float grain = fract(sin(dot(floor(vGallery*96.0),vec3(12.71,3.11,7.87)))*4375.5);
      vec3 light = vec3(0.46,0.5,0.63) + vec3(0.54,0.41,0.26)*wash;
      light += vec3(1.1,0.7,0.31)*lamp;
      light *= (1.0-0.6*contact)*(0.94+0.12*grain);
      if (y<0.04) light *= 1.0-0.4*smoothstep(0.3,1.0,x);
      diffuseColor.rgb *= light;
      diffuseColor.rgb += vec3(0.48,0.31,0.11)*pow(lamp,3.0);`,
    );
  };
  return material;
}

export function buildGallery(plan: Plan, material: THREE.Material) {
  const runs = findGalleries(plan);
  if (!runs.length) return null;
  // Bake the trim into one mesh per scene. No extra light or shadow passes.
  const cube = new THREE.BoxGeometry().toNonIndexed();
  const p = cube.getAttribute('position');
  const n = cube.getAttribute('normal');
  const positions: number[] = [], colors: number[] = [];
  const uv: number[] = [];
  let center = 0, firstLamp = 0;
  function box(x: number, y: number, z: number, w: number, h: number, d: number,
               tint: number, angle = 0, diamond = false) {
    const color = new THREE.Color(tint);
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i)*w, v = p.getY(i)*h, t = p.getZ(i)*d;
      if (diamond) positions.push(x + (u-t)*0.7071, y+v, z+(u+t)*0.7071);
      else positions.push(x+c*u-s*v, y+s*u+c*v, z+t);
      uv.push(positions[positions.length-3]-center, positions[positions.length-1]-firstLamp);
      const light = 0.74 + 0.26*n.getY(i) - 0.16*n.getZ(i);
      colors.push(color.r*light, color.g*light, color.b*light);
    }
  }
  const stone = 0xffe4b8, bronze = 0xba743b, gold = 0xffcd6f, ink = 0x293453;
  for (const {x,start,end} of runs) {
    center = x;
    firstLamp = end-2;
    const mid = (start+end)/2, length = end-start;
    box(x,0.005,mid,1.92,0.01,length,ink);
    box(x,0.011,mid,1.72,0.006,length,0x365681);
    for (const side of [-1,1]) {
      for (const offset of [0.77,0.89]) box(x+side*offset,0.016,mid,0.027,0.004,length,gold);
      const wall = x + side*1.46;
      box(wall,0.115,mid,0.08,0.23,length,ink);
      box(wall,0.24,mid,0.09,0.035,length,gold);
      box(wall,1.93,mid,0.11,0.16,length,bronze);
      box(wall,1.84,mid,0.13,0.04,length,gold);
    }
    for (let z = end-2; z >= start+1; z-=4) {
      box(x,0.017,z,0.49,0.004,0.49,gold,0,true);
      box(x,0.021,z,0.39,0.004,0.39,ink,0,true);
      box(x,0.025,z,0.21,0.004,0.21,0x75d3dc,0,true);
      box(x,1.96,z,3,0.12,0.26,ink);
      box(x,1.89,z,2.88,0.03,0.18,gold);
      for (const side of [-1,1]) {
        const a = x + side*1.39;
        box(a,0.92,z,0.19,1.84,0.24,stone);
        box(a,0.15,z,0.29,0.3,0.34,ink);
        for (const y of [0.31,1.53,1.64]) box(a,y,z,0.31,0.055,0.35,gold);
        box(x+side*1.1,1.75,z,0.61,0.12,0.22,stone,-side*0.57);
        const lamp = x+side*1.24;
        box(lamp,1.16,z,0.15,0.38,0.18,0xfffac7);
        box(lamp,1.16,z,0.16,0.022,0.19,bronze);
        for (const y of [0.96,1.36]) box(lamp,y,z,0.2,0.055,0.24,bronze);
        box(lamp,1.42,z,0.1,0.08,0.12,gold);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  return new THREE.Mesh(geometry, material);
}
