import * as THREE from 'three';
import type { StylizedMaterialSet } from './stylizedMaterials';

type Field = { width: number; height: number; minimap: Uint8Array; isOutdoor: boolean; isCave: boolean; isUnderwater: boolean; residential?: boolean };

// Distance to nearby walls and trunks, in map coordinates. Bake only on map
// changes so the shadow stays anchored as the camera turns or changes height.
export function contactMap({ width, height, minimap }: Field) {
  const scale = Math.min(6, Math.max(1, Math.floor(2048 / Math.max(width,height))));
  const w = width * scale, h = height * scale;
  const data = new Uint8Array(w*h);
  for (let z=0; z<height; z++) for (let x=0; x<width; x++) {
    const kind = minimap[z*width+x];
    if (kind !== 1 && kind !== 3 && kind !== 4) continue;
    const tree = kind === 3;
    const extent = tree ? 0.12 : 0.5;
    for (let j=Math.max(0,(z-1)*scale); j<Math.min(h,(z+2)*scale); j++) {
      const dz = Math.max(0,Math.abs((j+0.5)/scale-z-0.5)-extent);
      for (let i=Math.max(0,(x-1)*scale); i<Math.min(w,(x+2)*scale); i++) {
        const dx = Math.max(0,Math.abs((i+0.5)/scale-x-0.5)-extent);
        const t = Math.max(0,1-Math.sqrt(dx*dx+dz*dz));
        data[j*w+i] = Math.max(data[j*w+i], Math.round(255*t*t*t));
      }
    }
  }
  const texture = new THREE.DataTexture(data,w,h,THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class FieldLighting {
  private readonly mask = { value: null as THREE.DataTexture | null };
  private readonly field = { value: new THREE.Vector3() };

  constructor(materials: StylizedMaterialSet['materials']) {
    for (const material of Object.values(materials)) {
      material.onBeforeCompile = shader => {
        shader.uniforms.uFieldMask = this.mask;
        shader.uniforms.uField = this.field;
        shader.vertexShader = 'varying vec4 vField;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\n vField = vec4(position, normal.y);');
        shader.fragmentShader = `
          varying vec4 vField;
          uniform sampler2D uFieldMask;
          uniform vec3 uField;
        ` + shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          vec2 grid = vField.xz;
          vec2 fieldUv = grid*uField.xy;
          vec2 beyond = max(abs(fieldUv-0.5)-0.5,vec2(0.0))/uField.xy;
          float contact = texture2D(uFieldMask,fieldUv).r*(1.0-smoothstep(0.0,0.8,length(beyond)));
          float floorWeight = smoothstep(0.55,0.95,vField.w);
          float wallBase = (1.0-smoothstep(0.0,0.45,vField.y))*(1.0-abs(vField.w));
          diffuseColor.rgb *= 1.0-vec3(0.68,0.59,0.46)*contact*max(floorWeight,wallBase);
          if (uField.z > 1.5) {
            // Timber boards, cross beams and a warm circular glass shade.
            vec2 local = mod(grid, 4.0)-2.0;
            float radius = length(local);
            float pool = exp(-0.86*radius*radius);
            if (vField.w < -0.95 && vField.y > 1.9) {
              float plank = fract(grid.x*3.0);
              float grain = sin(grid.x*90.0 + 1.8*sin(grid.y*3.0));
              float beam = abs(mod(grid.y, 2.0)-1.0);
              vec3 timber = vec3(0.65,0.41,0.22)*(0.94+0.035*grain);
              timber *= 0.7 + 0.3*smoothstep(0.0,0.06,min(plank,1.0-plank));
              timber = mix(vec3(0.22,0.095,0.042),timber,smoothstep(0.08,0.11,beam));
              diffuseColor.rgb = timber*(0.9+0.6*pool)*(1.0-0.5*contact);
              diffuseColor.rgb = mix(vec3(0.18,0.075,0.028),diffuseColor.rgb,smoothstep(0.32,0.35,radius));
              totalEmissiveRadiance += vec3(1.15,0.80,0.40)*(1.0-smoothstep(0.25,0.29,radius));
            } else {
              diffuseColor.rgb *= vec3(0.83,0.77,0.74)+vec3(0.47,0.37,0.23)*pool;
            }
          } else if (uField.z > 0.5) {
            // Recessed ceiling panels and matching pools of warm light.
            vec2 cell = abs(mod(grid,4.0)-2.0);
            float r = max(cell.x,cell.y);
            float glow = exp(-0.74*dot(cell,cell));
            if (vField.w < -0.95 && vField.y > 1.9) {
              float rim = smoothstep(1.87,1.94,r);
              diffuseColor.rgb = mix(vec3(0.34,0.36,0.39),vec3(0.09,0.10,0.15),rim);
              diffuseColor.rgb *= 1.0-contact*0.5;
              diffuseColor.rgb += vec3(0.51,0.39,0.21)*glow;
              float lens = 1.0-smoothstep(0.34,0.38,r);
              float trim = 1.0-smoothstep(0.39,0.45,r);
              diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.22,0.13,0.08),trim);
              totalEmissiveRadiance += lens*vec3(1.25,1.03,0.72);
            } else {
              diffuseColor.rgb *= vec3(0.67,0.72,0.84)+vec3(0.65,0.51,0.31)*glow;
            }
          }
        `);
      };
    }
  }

  update(scene: Field) {
    this.dispose();
    this.mask.value = contactMap(scene);
    this.field.value.set(1/scene.width,1/scene.height,
      scene.isOutdoor || scene.isCave || scene.isUnderwater ? 0 : scene.residential ? 2 : 1);
  }

  dispose() {
    this.mask.value?.dispose();
    this.mask.value = null;
  }
}
