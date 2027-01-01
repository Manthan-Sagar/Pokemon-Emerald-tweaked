// A door and its lintel identify a whole frontage more reliably than tile
// colour. The same pale stone can be a quay, a cliff or a museum window.
export type BuildingStyle = 'cottage' | 'garden' | 'clinic' | 'shop' | 'arena' | 'laboratory'
  | 'pier' | 'gallery' | 'hall' | 'brick' | 'office' | 'market' | 'observatory' | 'island'
  | 'coast' | 'bungalow' | 'lodge' | 'station' | 'festival' | 'workshop' | 'league' | 'inn';
type Plot = [lintel: number, style: BuildingStyle, left: number, right: number, depth: number];
type Book = Partial<Record<number, Plot>>;
const general: Book = {
  0x21:[0x19,'cottage',1,2,3],
  0x41:[0x39,'shop',1,2,3],
  0x61:[0x59,'clinic',1,2,3],
  0x1cd:[0x1c5,'arena',3,2,5],
  0x1db:[0x1d3,'festival',3,3,5],
};
const regional: Record<string, Book> = {
  petalburg: {
    0x248:[0x240,'garden',1,3,4], 0x249:[0x241,'laboratory',4,2,4],
    0x287:[0x27f,'cottage',1,2,3],
  },
  slateport: {
    0x2b4:[0x2ac,'workshop',2,5,6], 0x393:[0x38b,'festival',2,2,5],
    0x25a:[0x252,'hall',2,2,4], 0x32a:[0x322,'gallery',2,3,5],
    0x2dc:[0x2d4,'coast',1,2,3], 0x2c6:[0x2be,'pier',3,3,6],
    0x2db:[0x2d3,'coast',2,2,3],
  },
  rustboro: {
    0x22f:[0x227,'brick',2,2,5], 0x21f:[0x217,'brick',2,2,4],
    0x2b5:[0x2ad,'office',4,5,9],
    0x282:[0x27a,'coast',2,2,3], 0x262:[0x25a,'garden',2,3,4],
  },
  lilycove: {
    0x30c:[0x304,'market',4,4,7], 0x28e:[0x286,'inn',1,4,4],
    0x20a:[0x202,'gallery',4,5,4], 0x246:[0x23e,'coast',1,2,4],
    0x2e7:[0x34d,'pier',3,3,5], 0x32d:[0x325,'lodge',2,2,4],
  },
  mauville: {
    0x2ac:[0x2a4,'workshop',1,2,4], 0x2d3:[0x2ea,'hall',3,3,3],
    0x3a1:[0x399,'garden',1,2,3], 0x3d4:[0x3cc,'festival',2,2,5],
    0x289:[0x281,'station',1,4,4], 0x397:[0x3ad,'hall',1,1,3],
  },
  mossdeep: { 0x2a1:[0x299,'coast',1,2,3], 0x2ed:[0x2e5,'observatory',4,4,8] },
  sootopolis: { 0x21c:[0x214,'island',1,1,4], 0x21e:[0x216,'island',1,1,4] },
  ever_grande: { 0x21d:[0x215,'league',5,5,6] },
  pacifidlog: { 0x21a:[0x212,'bungalow',1,1,2] },
  dewford: { 0x225:[0x21d,'coast',1,2,3] },
  fallarbor: {
    0x36c:[0x364,'festival',2,2,5], 0x2a5:[0x29d,'lodge',1,2,3],
    0x2f7:[0x2ef,'workshop',1,2,3],
  },
  lavaridge: { 0x241:[0x239,'station',1,3,4] },
  fortree: { 0x2ca:[0x2c2,'laboratory',4,4,7] },
};

interface Cell {
  mt: number;
  col: number;
  isDoor: boolean;
  isWater: boolean;
  surfaceY: number;
  kind: string;
  isSolid: boolean;
}
export interface BuildingLot {
  style: BuildingStyle;
  base: number;
  door: number;
}

// Return the same lot for every tile in a building. Adjoining houses often
// touch all the way up to the ridge and must still have independent roofs.
export function identifyBuildings(cells: Cell[], width: number, foreign: Uint8Array, key: string) {
  const lots = new Map<number, BuildingLot>();
  for (let i=width; i<cells.length-width; i++) {
    const c = cells[i];
    if (!c.isDoor || foreign[i] || foreign[i-width] || lots.has(i)) continue;
    const plot = c.mt < 0x200 ? general[c.mt] : regional[key]?.[c.mt];
    if (!plot || cells[i-width].mt !== plot[0]) continue;
    let [,style,left,right,depth] = plot;
    const x = i%width;
    const at = (dx: number) => x+dx < 0 || x+dx >= width ? -1 : cells[i+dx].mt;
    if (c.mt===0x21) {
      if (at(-1)===0x13) left=2;
      if (key==='lavaridge' || key==='fallarbor') style='lodge';
      if (key==='mossdeep') style='coast';
    }
    if (key==='petalburg' && c.mt===0x248 && at(-1)===0x238) { left=3; right=1; }
    if (key==='dewford' && c.mt===0x225 && at(-1)===0x227) left=2;
    if (key==='lilycove' && c.mt===0x246 && at(-1)===0x24c) left=2;
    if (key==='rustboro' && (c.mt===0x21f || c.mt===0x22f)) {
      const middle = c.mt===0x21f ? 0x21d : 0x241;
      while (at(-left)===middle) left++;
      while (at(right)===middle) right++;
    }
    if (key==='mauville') {
      if (c.mt===0x3a1 && at(-1)===0x393) left=2;
      if (c.mt===0x2ac && at(-1)===0x2ab) { left=2; depth=5; style='lodge'; }
      if (c.mt===0x2ac && at(-2)===0x292) { left=2; right=3; }
      if (c.mt===0x2ac && at(-1)===0x2a8) { right=3; style='brick'; }
      if (c.mt===0x289 && at(-1)===0x29c) { left=2; right=2; style='cottage'; }
    }
    const approach = cells[i+width];
    const lot = { style, door:i, base: !approach.col && !approach.isWater ? approach.surfaceY : c.surfaceY };
    for (let row=0; row<depth && i-row*width>=0; row++) {
      for (let u=-left; u<=right; u++) {
        if (x+u<0 || x+u>=width) continue;
        const k = i-row*width+u, tile=cells[k];
        // Keep the game's walkable cut-outs, signs and any loaded map seam.
        if (foreign[k] || lots.has(k) || tile.isWater || tile.kind==='sign' ||
            (!tile.col && !tile.isDoor) || (row && tile.isDoor)) continue;
        if (!tile.isDoor) tile.kind=row<2 ? 'wall' : 'roof';
        tile.isSolid=true;
        tile.surfaceY=lot.base;
        lots.set(k,lot);
      }
    }
  }
  return lots;
}
