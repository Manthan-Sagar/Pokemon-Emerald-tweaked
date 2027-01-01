import { block, pole, strip, triangle, wallFrame, type Frame, type Ink, type Surface } from './fieldGeometry';

// A non-animated door is also used for ordinary doorways. Only the following
// tiles are stair landings, and the same number can mean a different direction
// in another tileset. Positive is upstairs, negative is downstairs.
const flights: Record<string, Record<number, 1 | -1>> = {
  brendans_mays_house: { 0x211: 1, 0x214: -1 },
  generic_building: { 0x20b: 1, 0x219: -1 },
  lab: { 0x285: 1, 0x283: -1 },
  facility: { 0x2bc: 1, 0x2cc: -1, 0x393: 1, 0x396: -1 },
  shop: { 0x250: 1, 0x251: -1, 0x25f: -1 },
  oceanic_museum: { 0x20e: 1, 0x20f: -1 },
  lilycove_museum: { 0x20e: 1, 0x273: -1 },
  mystery_events_house: { 0x20b: 1, 0x241: -1 },
  trainer_hill: { 0x219: -1, 0x21e: 1, 0x343: 1, 0x382: -1 },
};

type Flight = 'up' | 'down' | 'escalatorUp' | 'escalatorDown';

export function indoorFlight(key: string, mt: number, behavior: number): Flight | undefined {
  if (behavior === 0x6a) return 'escalatorUp';
  if (behavior === 0x6b) return 'escalatorDown';
  if (behavior !== 0x60) return;
  const direction = flights[key]?.[mt];
  if (direction) return direction > 0 ? 'up' : 'down';
}

const brass: Ink = [1.04, 0.64, 0.17];
const light: Ink = [1.62, 1.32, 0.76];

function arrow(s: Surface, p: Frame, x: number, y: number, d: number, side: number, r: number) {
  const a = p(x-r,y-r*side,d), b = p(x+r,y-r*side,d), c = p(x,y+r*side,d);
  triangle(s, side > 0 ? a : b, side > 0 ? b : a, c, light);
}

// Stay inside the single warp cell. The game fades out at the landing. Keep
// the first part level so that entering or leaving never puts the camera in a step.
export function emitIndoorFlight(s: Surface, x: number, y: number, z: number, flight: Flight, accent: Ink) {
  const moving = flight === 'escalatorUp' || flight === 'escalatorDown';
  const side = flight === 'up' || flight === 'escalatorUp' ? 1 : -1;
  const p = moving ? wallFrame(x+1,y,z+0.5,1,0) : wallFrame(x+0.5,y,z+1,0,1);
  const post: Ink = moving ? [0.41,0.55,0.65] : [0.39,0.16,0.066];
  const rail: Ink = moving ? [0.045,0.072,0.093] : [0.74,0.365,0.118];
  const tread: Ink = moving ? [0.27,0.38,0.49] : [0.76,0.39,0.155];
  const rise = (moving ? 0.078 : 0.112) * side;
  const back = -0.987, landing = -0.18, run = (landing - back) / 7;
  const low = Math.min(0, 7*rise);
  const span = 0.397;
  block(s,p,-0.5,-0.048,landing,0.5,0,0,post);
  // Opaque recess and side returns keep the lower flight dark as it descends.
  const top = moving ? Math.max(0,7*rise)+0.47 : 1.63;
  strip(s,p(-0.5,low,back),p(0.5,low,back),p(0.5,top,back),p(-0.5,top,back),
    moving ? [0.17,0.29,0.36] : [0.73,0.47,0.23],0.12,side>0 ? 1.28 : 0.87);
  if (!moving) {
    block(s,p,-0.5,1.59,-0.11,0.5,2.021,0.006,[0.93,0.78,0.55]);
    block(s,p,-0.5,1.51,-0.13,0.5,1.63,0.048,post);
    block(s,p,-0.5,1.61,-0.01,0.5,1.646,0.056,rail);
    block(s,p,-0.195,1.466,-0.13,0.195,1.518,-0.044,light);
    // A lintel sign disappears above the player's view when approaching.
    // Put the sign and a brass picture light on the recessed landing instead.
    const v = side>0 ? 1.145 : 0.62;
    block(s,p,-0.393,v-0.294,back,0.393,v-0.257,back+0.025,post);
    block(s,p,-0.151,v-0.154,back+0.001,0.151,v+0.154,back+0.031,brass);
    block(s,p,-0.133,v-0.136,back+0.03,0.133,v+0.136,back+0.037,accent);
    arrow(s,p,0,v+side*0.045,back+0.04,side,0.081);
    block(s,p,-0.028,v+(side>0?-0.098:0),back+0.038,0.028,v+(side>0?0:0.098),back+0.041,light);
    block(s,p,-0.185,v+0.233,back,0.185,v+0.282,back+0.12,brass);
    block(s,p,-0.144,v+0.21,back+0.027,0.144,v+0.238,back+0.111,light);
  }
  for (let i=0; i<7; i++) {
    const depth = landing - i*run, v = (i+1)*rise;
    const shade = 1 - i * (side > 0 ? 0.042 : 0.108);
    strip(s,p(-span,v,depth),p(span,v,depth),p(span,v,depth-run),p(-span,v,depth-run),tread,shade*1.15,shade*0.66);
    const a = Math.min(v,v-rise), b = Math.max(v,v-rise);
    strip(s,p(-span,a,depth),p(span,a,depth),p(span,b,depth),p(-span,b,depth),post,0.44*shade,0.87*shade);
    const rim = side>0 ? depth : depth-run;
    strip(s,p(-span,v+0.002,rim+0.011),p(span,v+0.002,rim+0.011),p(span,v+0.002,rim-0.01),p(-span,v+0.002,rim-0.01),
      moving ? brass : [1,0.62,0.29],shade,shade);
  }
  for (const sign of [-1,1]) {
    const u = 0.447*sign;
    if (moving) {
      // Sloping glazed balustrades. The sides stay open above hand height.
      block(s,p,u-0.052,low-0.01,back,u+0.052,0.025,0,post);
      const min = u-0.047, max = u+0.047;
      for (const edge of [min,max]) {
        const a = p(edge,low,landing), b = p(edge,low,back);
        const c = p(edge,7*rise+0.456,back), d = p(edge,0.456,landing);
        const glass: Ink = [0.22,0.65,0.71];
        if (edge===max) strip(s,a,b,c,d,glass,0.37,1.03);
        else strip(s,b,a,d,c,glass,0.37,1.03);
      }
      strip(s,p(min,0.456,landing),p(max,0.456,landing),p(max,7*rise+0.456,back),p(min,7*rise+0.456,back),post);
      block(s,p,min,0,landing,max,0.46,-0.061,post);
      block(s,p,min,0.24,-0.065,max,0.38,-0.056,accent);
      arrow(s,p,u,0.31,-0.05,side,0.035);
      pole(s,p(u,0.42,-0.06),p(u,0.47,landing),0.048,0.048,rail);
      pole(s,p(u,0.47,landing),p(u,7*rise+0.47,back),0.048,0.048,rail);
    } else {
      block(s,p,u-0.052,low,back,u+0.052,2.01,-0.06,[0.685,0.46,0.29]);
      block(s,p,u-0.053,0,-0.10,u+0.053,1.535,0.034,post);
      block(s,p,u-0.029,0.07,0.033,u+0.029,1.46,0.039,rail);
      block(s,p,u-0.052,0.086,0.031,u+0.052,0.122,0.044,brass);
      const q = sign*0.349;
      for (let i=0; i<=6; i+=2) {
        const v = i*rise, d = landing-i*run;
        pole(s,p(q,v-0.006,d),p(q,v+0.58,d),0.022,0.016,post,6,false);
      }
      pole(s,p(q,0.58,landing+0.035),p(q,7*rise+0.58,back),0.03,0.028,rail);
      pole(s,p(q,0,landing),p(q,0.62,landing),0.045,0.037,post,8);
      pole(s,p(q,0.619,landing),p(q,0.654,landing),0.044,0.031,brass,8);
    }
  }
}
