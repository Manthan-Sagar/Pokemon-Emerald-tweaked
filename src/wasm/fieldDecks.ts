// The map's multi-level marker means both paths are legal. The object
// keeps its previous elevation while crossing, including when it is below.
export interface Deck {
  style: 'pier' | 'logs' | 'raft' | 'canopy' | 'steps' | 'landing' | 'span' | 'cycle';
  dx: number;
  dz: number;
}
export interface DeckCell {
  mt: number;
  beh: number;
  elev: number;
  col: number;
  isWater: boolean;
  surfaceY: number;
  deck?: Deck;
  overWater?: boolean;
}
export const SPAN_HEIGHT = 1.46;

export function deckStyle(key: string, mt: number, b: number, e: number, col: number): Deck['style'] | undefined {
  if (col !== 0 || e === 1) return;
  // The ramps and landings at the ends of a span use ordinary floor
  // attributes, as does the middle of one of the high suspension bridges.
  if (b === 0x2b) return 'pier';
  if (b >= 0x74 && b <= 0x77) return 'logs';
  if (b === 0x78) return 'canopy';
  if (key === 'pacifidlog' && b === 0x0a) return 'raft';
  if (key === 'fortree') {
    if (b === 0x0a && (mt === 0x245 || mt === 0x24d)) return 'steps';
    if (b === 0x0a && e === 4) return 'landing';
    if ((e === 4 || e === 15) &&
        ((mt >= 0x210 && mt <= 0x21f) || mt === 0x2fe || mt === 0x306 || mt === 0x2f5)) return 'span';
  }
  if (b === 0x7f || (b === 0x70 && key === 'mauville')) return 'cycle';
  if ((b >= 0x70 && b <= 0x73) || (b >= 0x7a && b <= 0x7d)) return 'span';
}

// Some bridge tiles only describe the reflection or shadow at water level.
export function isBridgeShadow(b: number, e: number) {
  return e === 1 && b >= 0x70 && b <= 0x73;
}

export function resolveDecks(cells: DeckCell[], width: number) {
  const at = (x: number, z: number) => x >= 0 && x < width ? cells[x + z * width] : undefined;
  // Medium pond bridges use a plain elevated approach before the first
  // marked plank. Reserve it at both ends before deriving either grade.
  for (let i = 0; i < cells.length; i++) {
    const edge = cells[i];
    if (edge.deck?.style !== 'span' || (edge.beh !== 0x7a && edge.beh !== 0x7b)) continue;
    const approach = at(i % width + (edge.beh === 0x7a ? -1 : 1), Math.floor(i / width));
    if (approach && !approach.col && approach.beh === 0 && approach.elev === 4 && !approach.deck) {
      approach.deck = { style: 'span', dx: 0, dz: 0 };
    }
  }
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], deck = c.deck;
    if (!deck) continue;
    const x = i % width, z = Math.floor(i / width);
    c.surfaceY = SPAN_HEIGHT;
    switch (deck.style) {
      case 'pier': case 'logs': case 'raft':
        c.surfaceY = deck.style === 'raft' ? 0.095 : 0.064;
        c.overWater = true;
        break;
      case 'steps':
        deck.dz = -SPAN_HEIGHT / 2;
        c.surfaceY = SPAN_HEIGHT * (c.mt === 0x245 ? 0.75 : 0.25);
        break;
      case 'span': {
        // A pair of pass-through boards above the walking trail use a
        // ground-level path instead of a water channel.
        c.overWater = c.elev === 15 && !(c.beh === 0 && (c.mt === 0x213 || c.mt === 0x21b));
        // Leave the navigable water at full clearance. The two shore
        // tiles at either end form a ramp down to the adjoining path.
        if (c.elev === 15) break;
        for (const dir of [-1, 1]) {
          const distance = at(x + dir, z)?.deck?.style !== 'span' ? 1
            : at(x + 2 * dir, z)?.deck?.style !== 'span' ? 2 : 0;
          if (!distance) continue;
          const shore = at(x + dir * distance, z);
          const base = shore?.surfaceY ?? 0;
          const length = distance === 1 && at(x-dir,z)?.elev === 15 ? 1 : 2;
          const grade = (SPAN_HEIGHT - base) / length;
          deck.dx = -dir * grade;
          c.surfaceY = base + (distance - 0.5) * grade;
          break;
        }
        break;
      }
      case 'cycle':
        if (c.mt === 0x2d4) {
          let steps = 0;
          while (steps < 2 && at(x, z + steps + 1)?.mt === c.mt) steps++;
          deck.dz = -SPAN_HEIGHT / 3;
          c.surfaceY = -deck.dz * (steps + 0.5);
        } else {
          // The elevated road crosses both footpaths and channels. Look
          // past the two outer lanes for the surface at the same crossing.
          for (let r = 1; r <= 4; r++) {
            const others = [at(x-r,z), at(x+r,z), at(x,z-r), at(x,z+r)];
            const side = others.find(n => n && !n.deck && !n.col && (n.isWater || n.elev === 3));
            if (side) { c.overWater = side.isWater; break; }
          }
          c.overWater ??= c.elev === 15;
        }
        break;
    }
  }
}

export interface FieldFloors {
  width: number;
  surface: Float32Array;
  // Optional lanes store the X/Z slopes and level below a bridge. A
  // single floor has the same height for every actor.
  crossings?: Float32Array;
}

export function fieldFloors(width: number, cells: readonly DeckCell[]): FieldFloors {
  const surface = new Float32Array(cells.length);
  let crossings: Float32Array | undefined;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    surface[i] = c.surfaceY;
    if (!c.deck) continue;
    crossings ??= new Float32Array(cells.length * 3).fill(NaN);
    crossings[3*i] = c.deck.dx;
    crossings[3*i+1] = c.deck.dz;
    if (c.elev === 15) crossings[3*i+2] = c.overWater ? -0.09 : 0;
  }
  return { width, surface, crossings };
}

export function floorAt(f: FieldFloors | undefined, x: number, z: number, elevation: number): number | undefined {
  if (!f || x < 0 || z < 0 || x >= f.width) return;
  const tx = Math.floor(x), tz = Math.floor(z);
  const index = tx + f.width * tz, k = index * 3;
  const lanes = f.crossings;
  if (!lanes || !Number.isFinite(lanes[k])) return f.surface[index];
  if (elevation > 0 && elevation < 4 && Number.isFinite(lanes[k+2])) return lanes[k+2];
  return f.surface[index] + (x - tx - 0.5) * lanes[k] + (z - tz - 0.5) * lanes[k+1];
}

// Interpolate grades at tile centers. Start looking up half a tile before
// the first step and ease out at the crest. Turning across a slope returns
// to horizontal without adjusting the field's movement or interaction axis.
export function deckPitch(f: FieldFloors | undefined, x: number, z: number, yaw: number) {
  if (!f?.crossings) return 0;
  const ix = Math.floor(x-0.5), iz = Math.floor(z-0.5);
  const fx = x-0.5-ix, fz = z-0.5-iz;
  let dx = 0, dz = 0;
  for (let v=0; v<2; v++) for (let u=0; u<2; u++) {
    if (ix+u < 0 || ix+u >= f.width || iz+v < 0) continue;
    const k = 3 * (ix+u + (iz+v) * f.width);
    if (!Number.isFinite(f.crossings[k])) continue;
    const weight = (u ? fx : 1-fx) * (v ? fz : 1-fz);
    dx += f.crossings[k] * weight;
    dz += f.crossings[k+1] * weight;
  }
  const grade = dx * Math.cos(yaw) + dz * Math.sin(yaw);
  return Math.max(-0.22, Math.min(0.34, Math.atan(grade)*0.54));
}
