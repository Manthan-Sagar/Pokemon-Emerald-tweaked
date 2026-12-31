import * as T from 'three';
import type { Duel } from './battleView';

const hues = [0xdd7950,0xb55143,0xa2b9ea,0x9957ad,0xbb7956,0xae926d,0xb0c84a,0x8871c4,
  0x98abc1,0x82abbe,0xff5e32,0x279cd8,0x50ad66,0xffbf27,0xf45b91,0x80dee8,0x686ee1,0x624975];

// Original clay guardians represent the two sides. Their glaze follows the
// active combatant's primary type. All gameplay UI comes from the live frame.
export class DuelStage {
  private scene = new T.Scene();
  private eye = new T.PerspectiveCamera(37,1.5,0.08,65);
  private ui = new T.Scene();
  private flat = new T.OrthographicCamera(-1,1,1,-1,0,2);
  private pixels = new Uint8Array(240*160*4);
  private texture = new T.DataTexture(this.pixels,240,160);
  private plane = new T.PlaneGeometry(2,2);
  private overlay = new T.MeshBasicMaterial({map:this.texture,transparent:true,depthTest:false,toneMapped:false});
  private ball = new T.IcosahedronGeometry(1,1);
  private cone = new T.ConeGeometry(1,1,9);
  private drum = new T.CylinderGeometry(1,1,1,36);
  private paint = new Map<number,T.MeshLambertMaterial>();
  private fighters: {body:T.Group; glaze:T.MeshLambertMaterial}[] = [];

  constructor() {
    this.texture.flipY = true;
    this.texture.colorSpace = T.SRGBColorSpace;
    this.flat.position.z = 1;
    this.ui.add(new T.Mesh(this.plane,this.overlay));
    this.eye.position.set(0,1.95,6);
    this.eye.lookAt(0,0.08,0);
    this.scene.background = new T.Color(0x84d9ff);
    this.scene.fog = new T.FogExp2(0xb3e8ed,0.047);
    const sun = new T.DirectionalLight(0xffecd0,2.15);
    sun.position.set(-4,8,4);
    this.scene.add(sun,new T.HemisphereLight(0xfff7ef,0x94adb9,1.8));
    const part = (parent:T.Object3D, shape:T.BufferGeometry, color:number|T.Material,
                  x:number,y:number,z:number,w:number,h:number,d:number) => {
      if (typeof color === 'number' && !this.paint.has(color)) {
        this.paint.set(color,new T.MeshLambertMaterial({color,flatShading:true}));
      }
      const mesh = new T.Mesh(shape,typeof color === 'number' ? this.paint.get(color) : color);
      mesh.position.set(x,y,z);
      mesh.scale.set(w,h,d);
      parent.add(mesh);
      return mesh;
    };
    const ground = new T.Group();
    this.scene.add(ground);
    part(ground,this.drum,0x69ad62,0,-0.22,0,26,0.4,26);
    for (let i=0;i<16;i++) {
      const x = (i-8)*2.3;
      const h = 2.6+2*Math.sin(i*7.23);
      part(ground,this.ball,0x497e96,x,0,-18,4.2,h+2,4);
      part(ground,this.ball,0x397b65,x,0,-11,3,h*0.63,2.5);
      const z = -7+Math.cos(i*3.7);
      part(ground,this.drum,0x684539,x,1,z,0.24,2.2,0.24);
      for(let j=0;j<3;j++) {
        const r = 1.55-j*0.32;
        part(ground,this.cone,[0x176358,0x208660,0x51a94e][j],x,1.75+h*0.18+j*0.83,z,r,2.4,r);
      }
    }
    for (let i=0;i<48;i++) {
      const x = Math.sin(i*3.11)*6;
      const z = -3.5+Math.sin(i*7.7)*0.48;
      const r = 0.32+0.15*Math.cos(i*4.4);
      part(ground,this.ball,i%2 ? 0x4e933a : 0x86ba38,x,0.04,z,r,r,r);
      part(ground,this.ball,i%3 ? 0xffcb4b : 0xffeee0,x,r,z+0.14,0.075,0.09,0.065);
    }
    // Batch the static scenery by geometry and paint.
    const batches = new Map<string,T.Mesh[]>();
    for (const mesh of ground.children as T.Mesh[]) {
      const key = mesh.geometry.uuid+':'+(mesh.material as T.Material).uuid;
      const batch = batches.get(key) ?? [];
      batch.push(mesh);
      batches.set(key,batch);
    }
    ground.clear();
    for (const batch of batches.values()) {
      const group = new T.InstancedMesh(batch[0].geometry,batch[0].material,batch.length);
      batch.forEach((m,i)=>{m.updateMatrix();group.setMatrixAt(i,m.matrix);});
      ground.add(group);
    }
    for (const ally of [true,false]) {
      const root = new T.Group();
      this.scene.add(root);
      root.position.set(ally ? -1.22 : 1.55,0,ally ? 1.18 : -1.12);
      root.rotation.y = ally ? 2.26 : -0.55;
      const pad = (r:number,y:number,color:number) => part(root,this.drum,color,0,y,0,r,0.04,r);
      pad(1.5,0,0x517f48);
      pad(1.42,0.03,0xe0bf78);
      pad(1.35,0.06,0xdbc185);
      pad(1.19,0.085,0xf6de9a);
      part(root,this.ball,0x93784f,0,0.115,0,0.64,0.02,0.39);
      const body = new T.Group();
      const glaze = new T.MeshLambertMaterial({flatShading:true});
      this.fighters.push({body,glaze});
      root.add(body);
      if (ally) body.scale.setScalar(0.77);
      const gold = 0xffbc44, dark = 0x20314b;
      part(body,this.ball,glaze,0,0.64,0,0.53,0.56,0.45);
      part(body,this.ball,0xffe7af,0,0.63,0.19,0.43,0.47,0.34);
      part(body,this.ball,glaze,0,1.12,0,0.67,0.53,0.54);
      part(body,this.ball,dark,0,1.09,0.29,0.58,0.36,0.32);
      part(body,this.ball,gold,0,0.95,0.6,0.09,0.068,0.07);
      for (const s of [-1,1]) {
        part(body,this.ball,dark,s*0.25,0.18,0.07,0.21,0.12,0.23);
        part(body,this.ball,glaze,s*0.5,0.67,0,0.18,0.35,0.26).rotation.z = s*0.42;
        part(body,this.ball,0xffed91,s*0.225,1.14,0.569,0.078,0.119,0.04);
        part(body,this.cone,gold,s*0.43,1.57,0,0.16,0.44,0.16).rotation.z = -s*0.61;
        part(body,this.ball,glaze,s*0.42,1.42,0,0.21,0.2,0.22);
      }
      part(body,this.drum,0xe46a37,0,0.804,0,0.52,0.13,0.48);
      part(body,this.ball,gold,0,0.78,0.49,0.104,0.104,0.056);
    }
  }

  draw(renderer:T.WebGLRenderer, duel:Duel, frame:ImageData) {
    const t = performance.now()*0.003;
    this.fighters.forEach(({body,glaze},i)=>{
      glaze.color.setHex(hues[i ? duel.rival : duel.ally] ?? 0x759999);
      body.scale.y = body.scale.x*(1+0.022*Math.sin(t+i*2));
      body.rotation.z = Math.sin(t*0.57+i)*0.025;
    });
    // Copy only the live status panels and complete command strip. Nearest
    // filtering keeps the original pixel font readable at fractional scales.
    const copy = (x:number,y:number,width:number,height:number,destY=y,radius=0) => {
      for(let row=y;row<y+height;row++) {
        const inset = Math.max(0,radius-Math.min(row-y,y+height-1-row));
        const offset = 4*(row*240+x+inset);
        this.pixels.set(frame.data.subarray(offset,offset+4*(width-2*inset)),offset+4*240*(destY-y));
      }
    };
    copy(13,16,91,25,3,4);
    copy(135,75,95,37,75,4);
    copy(0,112,240,48);
    this.texture.needsUpdate = true;
    renderer.clear();
    renderer.render(this.scene,this.eye);
    renderer.clearDepth();
    renderer.render(this.ui,this.flat);
  }

  dispose() {
    this.scene.traverse(obj=>{if(obj instanceof T.InstancedMesh) obj.dispose();});
    for (const item of [this.ball,this.drum,this.cone,this.plane,this.texture,this.overlay,
      ...this.paint.values(),...this.fighters.map(f=>f.glaze)]) item.dispose();
  }
}
