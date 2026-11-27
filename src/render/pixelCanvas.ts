import { GBA_HEIGHT, GBA_WIDTH, type Renderer } from '../types';

/** RGB tuple with channels in 0..255. */
export type RgbTuple = [number, number, number];

/** Horizontal run-length pixel span for fast, crisp Canvas2D rendering. */
export interface PixelSpan {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly color: string;
}

/** Pre-compiled crisp pixel sprite made of horizontal color spans. */
export interface CompiledSprite {
  readonly width: number;
  readonly height: number;
  readonly spans: readonly PixelSpan[];
}

/** Options for stamping a compiled pixel sprite onto a Canvas 2D context. */
export interface DrawSpriteOptions {
  scale?: number;
  flipX?: boolean;
  tintColor?: string;
  alpha?: number;
  clipTopRows?: number;
  clipBottomRows?: number;
}

/** Parses a #RGB or #RRGGBB hex string into an RGB tuple. */
export function parseHexColor(hex: string): RgbTuple {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [Number.isNaN(r) ? 0 : r, Number.isNaN(g) ? 0 : g, Number.isNaN(b) ? 0 : b];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [Number.isNaN(r) ? 0 : r, Number.isNaN(g) ? 0 : g, Number.isNaN(b) ? 0 : b];
  }
  return [128, 128, 128];
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/** Converts integer RGB channels (0..255) into lowercase #rrggbb hex. */
export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number): string => clampByte(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Linearly blends two hex colors (`t = 0` -> a, `t = 1` -> b). */
export function mixColors(hexA: string, hexB: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = parseHexColor(hexA);
  const [br, bg, bb] = parseHexColor(hexB);
  return rgbToHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

/**
 * Shades a hex color with slight GBA-style hue temperature shift:
 * lighter tones warm slightly toward cream; darker tones cool toward slate-indigo.
 */
export function shadeColor(hex: string, factor: number): string {
  const [r, g, b] = parseHexColor(hex);
  if (factor >= 1) {
    const boost = Math.min(1, (factor - 1) * 0.9);
    return rgbToHex(
      r + (255 - r) * boost,
      g + (252 - g) * boost,
      b + (240 - b) * boost * 0.92,
    );
  }
  const keep = Math.max(0, factor);
  return rgbToHex(r * keep * 0.96, g * keep * 0.97, b * keep * 1.04);
}

/** Shifts a hex color's HSL hue (used for shiny fallback generation). */
export function shiftHue(
  hex: string,
  degrees: number,
  saturationScale = 1,
  lightnessScale = 1,
): string {
  const [r0, g0, b0] = parseHexColor(hex).map((c) => c / 255);
  const max = Math.max(r0, g0, b0);
  const min = Math.min(r0, g0, b0);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  let s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    if (max === r0) h = ((g0 - b0) / d) % 6;
    else if (max === g0) h = (b0 - r0) / d + 2;
    else h = (r0 - g0) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  h = (h + degrees + 360) % 360;
  s = Math.max(0, Math.min(1, s * saturationScale));
  const lOut = Math.max(0.08, Math.min(0.92, l * lightnessScale));

  const c = (1 - Math.abs(2 * lOut - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lOut - c / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) {
    rp = c;
    gp = x;
  } else if (h < 120) {
    rp = x;
    gp = c;
  } else if (h < 180) {
    gp = c;
    bp = x;
  } else if (h < 240) {
    gp = x;
    bp = c;
  } else if (h < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return rgbToHex((rp + m) * 255, (gp + m) * 255, (bp + m) * 255);
}

/** Converts hex + alpha into an rgba() CSS string. */
export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseHexColor(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

/**
 * Software pixel buffer for authoring crisp GBA sprites, tiles, and outlines
 * without relying on ImageData or browser anti-aliasing.
 */
export class PixelGrid {
  readonly width: number;
  readonly height: number;
  private readonly pixels: (string | null)[];

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Array<string | null>(width * height).fill(null);
  }

  set(x: number, y: number, color: string | null): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return;
    this.pixels[iy * this.width + ix] = color;
  }

  get(x: number, y: number): string | null {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return null;
    return this.pixels[iy * this.width + ix];
  }

  fillRect(x: number, y: number, w: number, h: number, color: string | null): void {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.floor(x + w);
    const y1 = Math.floor(y + h);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.set(px, py, color);
      }
    }
  }

  fillEllipse(cx: number, cy: number, rx: number, ry: number, color: string): void {
    if (rx <= 0 || ry <= 0) return;
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const dx = (px + 0.5 - cx) / rx;
        const dy = (py + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1.0) {
          this.set(px, py, color);
        }
      }
    }
  }

  fillCircle(cx: number, cy: number, radius: number, color: string): void {
    this.fillEllipse(cx, cy, radius, radius, color);
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, color: string, thickness = 1): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0);
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;

    while (true) {
      if (thickness <= 1) {
        this.set(ix0, iy0, color);
      } else {
        this.fillRect(
          ix0 - Math.floor(thickness / 2),
          iy0 - Math.floor(thickness / 2),
          thickness,
          thickness,
          color,
        );
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  fillPolygon(points: readonly [number, number][], color: string): void {
    if (points.length < 3) return;
    let minY = this.height;
    let maxY = 0;
    for (const [, py] of points) {
      if (py < minY) minY = Math.floor(py);
      if (py > maxY) maxY = Math.ceil(py);
    }
    minY = Math.max(0, minY);
    maxY = Math.min(this.height - 1, maxY);

    for (let y = minY; y <= maxY; y++) {
      const sy = y + 0.5;
      const nodes: number[] = [];
      let j = points.length - 1;
      for (let i = 0; i < points.length; i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if ((yi < sy && yj >= sy) || (yj < sy && yi >= sy)) {
          nodes.push(xi + ((sy - yi) / (yj - yi)) * (xj - xi));
        }
        j = i;
      }
      nodes.sort((a, b) => a - b);
      for (let k = 0; k + 1 < nodes.length; k += 2) {
        const start = Math.max(0, Math.floor(nodes[k]));
        const end = Math.min(this.width - 1, Math.floor(nodes[k + 1]));
        for (let x = start; x <= end; x++) {
          this.set(x, y, color);
        }
      }
    }
  }

  /** Stamps ASCII pixel rows where `.` or space is transparent. */
  stampAscii(
    rows: readonly string[],
    offsetX: number,
    offsetY: number,
    palette: Record<string, string>,
  ): void {
    for (let ry = 0; ry < rows.length; ry++) {
      const row = rows[ry];
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        if (ch === '.' || ch === ' ') continue;
        const color = palette[ch];
        if (color) {
          this.set(offsetX + rx, offsetY + ry, color);
        }
      }
    }
  }

  /**
   * Adds directional cel-shading onto pixels matching `baseColor`:
   * top-left exposed edges get `highlightColor`, bottom-right exposed edges get `shadowColor`.
   */
  applyCelShading(
    baseColor: string,
    highlightColor: string,
    shadowColor: string,
  ): void {
    const updates: { x: number; y: number; color: string }[] = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.get(x, y) !== baseColor) continue;
        const upEmpty = this.get(x, y - 1) === null;
        const leftEmpty = this.get(x - 1, y) === null;
        const downEmpty = this.get(x, y + 1) === null;
        const rightEmpty = this.get(x + 1, y) === null;
        if (downEmpty || (rightEmpty && !upEmpty)) {
          updates.push({ x, y, color: shadowColor });
        } else if (upEmpty || leftEmpty) {
          updates.push({ x, y, color: highlightColor });
        }
      }
    }
    for (const u of updates) {
      this.set(u.x, u.y, u.color);
    }
  }

  /** Adds a crisp 1px 4-connected dark outline in transparent pixels touching filled pixels. */
  applyOutline(outlineColor: string): void {
    const toOutline: [number, number][] = [];
    const dirs: readonly [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.get(x, y) !== null) continue;
        for (const [dx, dy] of dirs) {
          if (this.get(x + dx, y + dy) !== null) {
            toOutline.push([x, y]);
            break;
          }
        }
      }
    }
    for (const [x, y] of toOutline) {
      this.set(x, y, outlineColor);
    }
  }

  /** Compiles the pixel grid into merged horizontal spans for fast Canvas2D drawing. */
  compile(): CompiledSprite {
    const spans: PixelSpan[] = [];
    for (let y = 0; y < this.height; y++) {
      let x = 0;
      while (x < this.width) {
        const color = this.pixels[y * this.width + x];
        if (color === null) {
          x++;
          continue;
        }
        let w = 1;
        while (x + w < this.width && this.pixels[y * this.width + x + w] === color) {
          w++;
        }
        spans.push({ x, y, w, color });
        x += w;
      }
    }
    return { width: this.width, height: this.height, spans };
  }
}

/** Draws a compiled sprite onto CanvasRenderingContext2D with crisp integer coordinates. */
export function drawCompiledSprite(
  ctx: CanvasRenderingContext2D,
  sprite: CompiledSprite,
  x: number,
  y: number,
  options: DrawSpriteOptions = {},
): void {
  const scale = Math.max(1, Math.round(options.scale ?? 1));
  const ix = Math.round(x);
  const iy = Math.round(y);
  const flipX = Boolean(options.flipX);
  const clipTop = Math.max(0, Math.floor(options.clipTopRows ?? 0));
  const clipBottom = Math.max(0, Math.floor(options.clipBottomRows ?? 0));
  const maxRow = sprite.height - clipBottom;
  const useAlpha = options.alpha !== undefined && options.alpha < 1;
  const prevAlpha = ctx.globalAlpha;

  if (useAlpha) {
    ctx.globalAlpha = Math.max(0, Math.min(1, options.alpha!)) * prevAlpha;
  }

  let lastColor = '';
  if (options.tintColor) {
    ctx.fillStyle = options.tintColor;
  }

  for (let i = 0; i < sprite.spans.length; i++) {
    const span = sprite.spans[i];
    if (span.y < clipTop || span.y >= maxRow) continue;
    if (!options.tintColor && span.color !== lastColor) {
      ctx.fillStyle = span.color;
      lastColor = span.color;
    }
    const drawX = flipX
      ? ix + (sprite.width - span.x - span.w) * scale
      : ix + span.x * scale;
    const drawY = iy + span.y * scale;
    ctx.fillRect(drawX, drawY, span.w * scale, scale);
  }

  if (useAlpha) {
    ctx.globalAlpha = prevAlpha;
  }
}

// ============================================================================
// Crisp GBA Bitmap Font (5x7 proportional pixel glyphs)
// ============================================================================

interface BitmapGlyph {
  readonly width: number;
  readonly rows: readonly number[];
}

function glyph(width: number, rowStrings: readonly string[]): BitmapGlyph {
  const rows = rowStrings.map((row) => {
    let bits = 0;
    for (let i = 0; i < width; i++) {
      bits = (bits << 1) | (row[i] === '#' ? 1 : 0);
    }
    return bits;
  });
  return { width, rows };
}

const FONT_HEIGHT = 7;

const PIXEL_GLYPHS: Record<string, BitmapGlyph> = {
  ' ': glyph(3, ['...', '...', '...', '...', '...', '...', '...']),
  A: glyph(5, ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#']),
  B: glyph(5, ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.']),
  C: glyph(5, ['.####', '#....', '#....', '#....', '#....', '#....', '.####']),
  D: glyph(5, ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.']),
  E: glyph(5, ['#####', '#....', '#....', '####.', '#....', '#....', '#####']),
  F: glyph(5, ['#####', '#....', '#....', '####.', '#....', '#....', '#....']),
  G: glyph(5, ['.####', '#....', '#....', '#..##', '#...#', '#...#', '.####']),
  H: glyph(5, ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#']),
  I: glyph(3, ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###']),
  J: glyph(5, ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..']),
  K: glyph(5, ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#']),
  L: glyph(5, ['#....', '#....', '#....', '#....', '#....', '#....', '#####']),
  M: glyph(5, ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#']),
  N: glyph(5, ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#']),
  O: glyph(5, ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.']),
  P: glyph(5, ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....']),
  Q: glyph(5, ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#']),
  R: glyph(5, ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#']),
  S: glyph(5, ['.####', '#....', '#....', '.###.', '....#', '....#', '####.']),
  T: glyph(5, ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..']),
  U: glyph(5, ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.']),
  V: glyph(5, ['#...#', '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..']),
  W: glyph(5, ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#']),
  X: glyph(5, ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#']),
  Y: glyph(5, ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..']),
  Z: glyph(5, ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####']),

  a: glyph(4, ['....', '....', '.###', '...#', '.###', '#..#', '.###']),
  b: glyph(4, ['#...', '#...', '###.', '#..#', '#..#', '#..#', '###.']),
  c: glyph(4, ['....', '....', '.###', '#...', '#...', '#...', '.###']),
  d: glyph(4, ['...#', '...#', '.###', '#..#', '#..#', '#..#', '.###']),
  e: glyph(4, ['....', '....', '.##.', '#..#', '####', '#...', '.###']),
  f: glyph(4, ['..##', '.#..', '####', '.#..', '.#..', '.#..', '.#..']),
  g: glyph(4, ['....', '.###', '#..#', '#..#', '.###', '...#', '###.']),
  h: glyph(4, ['#...', '#...', '###.', '#..#', '#..#', '#..#', '#..#']),
  i: glyph(2, ['.#', '..', '.#', '.#', '.#', '.#', '.#']),
  j: glyph(3, ['..#', '...', '..#', '..#', '..#', '#.#', '.#.']),
  k: glyph(4, ['#...', '#...', '#..#', '#.#.', '##..', '#.#.', '#..#']),
  l: glyph(2, ['#.', '#.', '#.', '#.', '#.', '#.', '.#']),
  m: glyph(5, ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#...#', '#...#']),
  n: glyph(4, ['....', '....', '###.', '#..#', '#..#', '#..#', '#..#']),
  o: glyph(4, ['....', '....', '.##.', '#..#', '#..#', '#..#', '.##.']),
  p: glyph(4, ['....', '###.', '#..#', '#..#', '###.', '#...', '#...']),
  q: glyph(4, ['....', '.###', '#..#', '#..#', '.###', '...#', '...#']),
  r: glyph(4, ['....', '....', '#.##', '##..', '#...', '#...', '#...']),
  s: glyph(4, ['....', '....', '.###', '#...', '.##.', '...#', '###.']),
  t: glyph(3, ['.#.', '.#.', '###', '.#.', '.#.', '.#.', '..#']),
  u: glyph(4, ['....', '....', '#..#', '#..#', '#..#', '#..#', '.###']),
  v: glyph(4, ['....', '....', '#..#', '#..#', '#..#', '.##.', '.##.']),
  w: glyph(5, ['.....', '.....', '#...#', '#...#', '#.#.#', '#.#.#', '.#.#.']),
  x: glyph(4, ['....', '....', '#..#', '.##.', '.##.', '#..#', '#..#']),
  y: glyph(4, ['....', '#..#', '#..#', '.###', '...#', '...#', '###.']),
  z: glyph(4, ['....', '....', '####', '..#.', '.#..', '#...', '####']),

  '0': glyph(5, ['.###.', '#..##', '#.#.#', '#.#.#', '##..#', '#...#', '.###.']),
  '1': glyph(4, ['..#.', '.##.', '..#.', '..#.', '..#.', '..#.', '.###']),
  '2': glyph(5, ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####']),
  '3': glyph(5, ['####.', '....#', '....#', '.###.', '....#', '....#', '####.']),
  '4': glyph(5, ['#...#', '#...#', '#...#', '#####', '....#', '....#', '....#']),
  '5': glyph(5, ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.']),
  '6': glyph(5, ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.']),
  '7': glyph(5, ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...']),
  '8': glyph(5, ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.']),
  '9': glyph(5, ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.']),

  '!': glyph(2, ['#.', '#.', '#.', '#.', '#.', '..', '#.']),
  '?': glyph(5, ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..']),
  '.': glyph(2, ['..', '..', '..', '..', '..', '..', '##']),
  ',': glyph(2, ['..', '..', '..', '..', '..', '.#', '#.']),
  ':': glyph(2, ['..', '##', '##', '..', '##', '##', '..']),
  ';': glyph(2, ['..', '.#', '..', '..', '.#', '.#', '#.']),
  "'": glyph(2, ['#.', '#.', '..', '..', '..', '..', '..']),
  '\u2018': glyph(2, ['#.', '#.', '..', '..', '..', '..', '..']),
  '\u2019': glyph(2, ['#.', '#.', '..', '..', '..', '..', '..']),
  '"': glyph(4, ['#.#.', '#.#.', '....', '....', '....', '....', '....']),
  '\u201c': glyph(4, ['#.#.', '#.#.', '....', '....', '....', '....', '....']),
  '\u201d': glyph(4, ['#.#.', '#.#.', '....', '....', '....', '....', '....']),
  '-': glyph(4, ['....', '....', '....', '####', '....', '....', '....']),
  '\u2013': glyph(4, ['....', '....', '....', '####', '....', '....', '....']),
  '\u2014': glyph(5, ['.....', '.....', '.....', '#####', '.....', '.....', '.....']),
  '+': glyph(5, ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....']),
  '=': glyph(4, ['....', '....', '####', '....', '####', '....', '....']),
  '/': glyph(4, ['...#', '..#.', '..#.', '.#..', '.#..', '#...', '#...']),
  '\\': glyph(4, ['#...', '.#..', '.#..', '..#.', '..#.', '...#', '...#']),
  '(': glyph(3, ['..#', '.#.', '#..', '#..', '#..', '.#.', '..#']),
  ')': glyph(3, ['#..', '.#.', '..#', '..#', '..#', '.#.', '#..']),
  '[': glyph(3, ['###', '#..', '#..', '#..', '#..', '#..', '###']),
  ']': glyph(3, ['###', '..#', '..#', '..#', '..#', '..#', '###']),
  '<': glyph(4, ['...#', '..#.', '.#..', '#...', '.#..', '..#.', '...#']),
  '>': glyph(4, ['#...', '.#..', '..#.', '...#', '..#.', '.#..', '#...']),
  '_': glyph(5, ['.....', '.....', '.....', '.....', '.....', '.....', '#####']),
  '*': glyph(5, ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....']),
  '#': glyph(5, ['.#.#.', '#####', '.#.#.', '.#.#.', '#####', '.#.#.', '.....']),
  '%': glyph(5, ['##..#', '##.#.', '..#..', '..#..', '.#...', '#..##', '.....']),
  '&': glyph(5, ['.###.', '#...#', '.###.', '#.#..', '#..#.', '#...#', '.##.#']),
  '@': glyph(5, ['.###.', '#...#', '#.###', '#.#.#', '#.###', '#....', '.###.']),
  '~': glyph(5, ['.....', '.....', '.#.#.', '#.#.#', '.....', '.....', '.....']),
  '$': glyph(5, ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..']),
  '\u20bd': glyph(5, ['####.', '#...#', '####.', '#....', '#####', '#....', '#####']),
  '¥': glyph(5, ['#...#', '.#.#.', '..#..', '#####', '..#..', '#####', '..#..']),
  'é': glyph(4, ['..##', '.#..', '.###', '#..#', '####', '#...', '.###']),
  'É': glyph(5, ['..##.', '#####', '#....', '####.', '#....', '#....', '#####']),
  '♂': glyph(5, ['..###', '...##', '..#.#', '.###.', '#...#', '#...#', '.###.']),
  '♀': glyph(5, ['.###.', '#...#', '#...#', '.###.', '..#..', '#####', '..#..']),
  '×': glyph(5, ['.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....']),
  '…': glyph(5, ['.....', '.....', '.....', '.....', '.....', '.....', '#.#.#']),
  '→': glyph(5, ['.....', '..#..', '...#.', '#####', '...#.', '..#..', '.....']),
  '←': glyph(5, ['.....', '..#..', '.#...', '#####', '.#...', '..#..', '.....']),
  '↑': glyph(5, ['..#..', '.###.', '#.#.#', '..#..', '..#..', '..#..', '.....']),
  '↓': glyph(5, ['..#..', '..#..', '..#..', '..#..', '#.#.#', '.###.', '..#..']),
  '▼': glyph(5, ['.....', '#####', '.###.', '..#..', '.....', '.....', '.....']),
  '▲': glyph(5, ['.....', '..#..', '.###.', '#####', '.....', '.....', '.....']),
  '♥': glyph(5, ['.....', '.#.#.', '#####', '#####', '.###.', '..#..', '.....']),
  '♪': glyph(5, ['..###', '..#.#', '..#..', '..#..', '.##..', '###..', '.#...']),
};

const FALLBACK_GLYPH = PIXEL_GLYPHS['?'];

function resolveGlyph(char: string): BitmapGlyph {
  return PIXEL_GLYPHS[char] ?? PIXEL_GLYPHS[char.toUpperCase()] ?? FALLBACK_GLYPH;
}

/** Options for rendering and measuring GBA bitmap pixel text. */
export interface PixelTextOptions {
  color?: string;
  shadowColor?: string | null;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  scale?: number;
  align?: 'left' | 'center' | 'right';
  maxWidth?: number;
  wrap?: boolean;
  lineHeight?: number;
  letterSpacing?: number;
}

/** Measured bounds for pixel bitmap text. */
export interface PixelTextMetrics {
  readonly width: number;
  readonly height: number;
  readonly lines: readonly string[];
}

function measureSingleLineWidth(text: string, scale: number, letterSpacing: number): number {
  if (text.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const g = resolveGlyph(text[i]);
    total += g.width * scale;
    if (i < text.length - 1) {
      total += letterSpacing * scale;
    }
  }
  return total;
}

/** Wraps text into lines that fit within `maxWidth` pixels when `wrap` is enabled. */
export function wrapPixelText(
  text: string,
  maxWidth: number,
  scale = 1,
  letterSpacing = 1,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (para.length === 0) {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const candidate = current.length === 0 ? word : `${current} ${word}`;
      if (
        current.length > 0 &&
        measureSingleLineWidth(candidate, scale, letterSpacing) > maxWidth
      ) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current.length > 0 || para.endsWith(' ')) {
      lines.push(current);
    }
  }

  return lines.length > 0 ? lines : [''];
}

/** Measures rendered width, height, and wrapped lines for pixel bitmap text. */
export function measurePixelText(
  text: string,
  options: PixelTextOptions | number = {},
): PixelTextMetrics {
  const opts: PixelTextOptions =
    typeof options === 'number' ? { scale: options } : options;
  const scale = Math.max(1, Math.round(opts.scale ?? 1));
  const letterSpacing = opts.letterSpacing ?? 1;
  const lineHeight = opts.lineHeight ?? (FONT_HEIGHT + 2) * scale;

  const rawLines =
    opts.wrap && opts.maxWidth !== undefined
      ? wrapPixelText(text, opts.maxWidth, scale, letterSpacing)
      : text.split('\n');

  let maxLineWidth = 0;
  for (const line of rawLines) {
    const w = measureSingleLineWidth(line, scale, letterSpacing);
    if (w > maxLineWidth) maxLineWidth = w;
  }

  const height =
    rawLines.length === 0
      ? 0
      : (rawLines.length - 1) * lineHeight + FONT_HEIGHT * scale;

  return {
    width: maxLineWidth,
    height,
    lines: rawLines,
  };
}

function drawGlyphRun(
  ctx: CanvasRenderingContext2D,
  line: string,
  startX: number,
  startY: number,
  scale: number,
  letterSpacing: number,
  color: string,
): void {
  ctx.fillStyle = color;
  let cursorX = startX;
  for (let i = 0; i < line.length; i++) {
    const g = resolveGlyph(line[i]);
    for (let row = 0; row < FONT_HEIGHT; row++) {
      const bits = g.rows[row];
      if (bits === 0) continue;
      for (let col = 0; col < g.width; col++) {
        const mask = 1 << (g.width - 1 - col);
        if ((bits & mask) !== 0) {
          ctx.fillRect(
            cursorX + col * scale,
            startY + row * scale,
            scale,
            scale,
          );
        }
      }
    }
    cursorX += (g.width + letterSpacing) * scale;
  }
}

/** Renders crisp pixel-perfect GBA bitmap text with optional drop shadow and alignment. */
export function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: PixelTextOptions = {},
): PixelTextMetrics {
  const scale = Math.max(1, Math.round(options.scale ?? 1));
  const letterSpacing = options.letterSpacing ?? 1;
  const lineHeight = options.lineHeight ?? (FONT_HEIGHT + 2) * scale;
  const color = options.color ?? '#303840';
  const shadowColor =
    options.shadowColor === undefined ? '#d0d8d8' : options.shadowColor;
  const shadowOffsetX = (options.shadowOffsetX ?? 1) * scale;
  const shadowOffsetY = (options.shadowOffsetY ?? 1) * scale;
  const align = options.align ?? 'left';

  const metrics = measurePixelText(text, {
    ...options,
    scale,
    letterSpacing,
    lineHeight,
  });

  const baseX = Math.round(x);
  const baseY = Math.round(y);

  for (let idx = 0; idx < metrics.lines.length; idx++) {
    let line = metrics.lines[idx];
    if (!options.wrap && options.maxWidth !== undefined) {
      while (
        line.length > 0 &&
        measureSingleLineWidth(line, scale, letterSpacing) > options.maxWidth
      ) {
        line = line.slice(0, -1);
      }
    }

    const lineW = measureSingleLineWidth(line, scale, letterSpacing);
    let drawX = baseX;
    if (align === 'center') {
      drawX = Math.round(baseX - lineW / 2);
    } else if (align === 'right') {
      drawX = Math.round(baseX - lineW);
    }
    const drawY = baseY + idx * lineHeight;

    if (shadowColor) {
      drawGlyphRun(
        ctx,
        line,
        drawX + shadowOffsetX,
        drawY + shadowOffsetY,
        scale,
        letterSpacing,
        shadowColor,
      );
    }
    drawGlyphRun(ctx, line, drawX, drawY, scale, letterSpacing, color);
  }

  return metrics;
}

// ============================================================================
// GBA Emerald Window Frames, HP Bar, EXP Bar
// ============================================================================

export type GbaWindowVariant =
  | 'emerald'
  | 'dialogue'
  | 'gold'
  | 'dark'
  | 'sign'
  | 'hud';

export interface GbaWindowOptions {
  variant?: GbaWindowVariant;
  fillColor?: string;
  outerBorderColor?: string;
  accentColor?: string;
  innerBorderColor?: string;
  highlightColor?: string;
}

interface WindowPalette {
  outer: string;
  trim: string;
  accent: string;
  inner: string;
  fill: string;
  cornerDot: string;
}

const WINDOW_PALETTES: Record<GbaWindowVariant, WindowPalette> = {
  emerald: {
    outer: '#183028',
    trim: '#38a078',
    accent: '#f0c040',
    inner: '#d0ece0',
    fill: '#f8f8f0',
    cornerDot: '#f8d858',
  },
  dialogue: {
    outer: '#203038',
    trim: '#309878',
    accent: '#e8b838',
    inner: '#e0eee8',
    fill: '#f8f8f4',
    cornerDot: '#f8d858',
  },
  gold: {
    outer: '#402810',
    trim: '#d89828',
    accent: '#f8d858',
    inner: '#f8ecc0',
    fill: '#fcfaf0',
    cornerDot: '#fff8c8',
  },
  dark: {
    outer: '#101820',
    trim: '#305060',
    accent: '#58b098',
    inner: '#486878',
    fill: '#20303c',
    cornerDot: '#f0c848',
  },
  sign: {
    outer: '#382414',
    trim: '#885830',
    accent: '#c08848',
    inner: '#e8d0a8',
    fill: '#f8ecd0',
    cornerDot: '#f8d890',
  },
  hud: {
    outer: '#283038',
    trim: '#507078',
    accent: '#f0c848',
    inner: '#d8e4e0',
    fill: '#f8f8e8',
    cornerDot: '#48b890',
  },
};

/**
 * Draws an authentic Pokémon Emerald double-bordered GBA window frame.
 */
export function drawGbaWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  options: GbaWindowOptions = {},
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  const iw = Math.max(8, Math.round(width));
  const ih = Math.max(8, Math.round(height));

  const base = WINDOW_PALETTES[options.variant ?? 'emerald'];
  const outer = options.outerBorderColor ?? base.outer;
  const trim = options.accentColor ?? base.trim;
  const accent = options.highlightColor ?? base.accent;
  const inner = options.innerBorderColor ?? base.inner;
  const fill = options.fillColor ?? base.fill;

  // Outer clipped silhouette (rounded GBA corners by omitting extreme 1px corners)
  ctx.fillStyle = outer;
  ctx.fillRect(ix + 1, iy, iw - 2, ih);
  ctx.fillRect(ix, iy + 1, iw, ih - 2);

  // Colored Emerald / Gold / Teal frame band
  ctx.fillStyle = trim;
  ctx.fillRect(ix + 1, iy + 1, iw - 2, ih - 2);

  // Inner metallic/gold bevel line
  if (iw >= 10 && ih >= 10) {
    ctx.fillStyle = accent;
    ctx.fillRect(ix + 2, iy + 2, iw - 4, ih - 4);
  }

  // Light crisp inner bevel
  if (iw >= 12 && ih >= 12) {
    ctx.fillStyle = inner;
    ctx.fillRect(ix + 3, iy + 3, iw - 6, ih - 6);
  }

  // Interior fill
  const inset = iw >= 12 && ih >= 12 ? 4 : 2;
  ctx.fillStyle = fill;
  ctx.fillRect(ix + inset, iy + inset, iw - inset * 2, ih - inset * 2);

  // Authentic GBA corner pixel ornaments
  if (iw >= 14 && ih >= 14) {
    ctx.fillStyle = base.cornerDot;
    ctx.fillRect(ix + 2, iy + 2, 2, 2);
    ctx.fillRect(ix + iw - 4, iy + 2, 2, 2);
    ctx.fillRect(ix + 2, iy + ih - 4, 2, 2);
    ctx.fillRect(ix + iw - 4, iy + ih - 4, 2, 2);
  }
}

export interface HpBarOptions {
  height?: number;
  showLabel?: boolean;
  borderColor?: string;
  troughColor?: string;
}

/**
 * Draws an authentic Gen 3 Pokémon Emerald HP bar with green/yellow/red thresholds.
 */
export function drawHpBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  currentHp: number,
  maxHp: number,
  options: HpBarOptions = {},
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  const totalW = Math.max(8, Math.round(width));
  const ih = Math.max(4, Math.round(options.height ?? 5));
  const border = options.borderColor ?? '#283038';
  const trough = options.troughColor ?? '#485058';

  let barX = ix;
  let barW = totalW;

  if (options.showLabel && totalW > 20) {
    // Crisp dark pill housing the gold "HP" badge
    ctx.fillStyle = border;
    ctx.fillRect(ix, iy - 1, 13, ih + 2);
    ctx.fillStyle = '#f89828';
    // Tiny 3x3 pixel 'H' & 'P' glyphs
    ctx.fillRect(ix + 2, iy, 1, 4);
    ctx.fillRect(ix + 4, iy, 1, 4);
    ctx.fillRect(ix + 3, iy + 1, 1, 1);
    ctx.fillStyle = '#f8d848';
    ctx.fillRect(ix + 7, iy, 1, 4);
    ctx.fillRect(ix + 8, iy, 2, 1);
    ctx.fillRect(ix + 9, iy + 1, 1, 1);
    ctx.fillRect(ix + 8, iy + 2, 1, 1);
    barX = ix + 13;
    barW = totalW - 13;
  }

  // Outer bar housing
  ctx.fillStyle = border;
  ctx.fillRect(barX, iy, barW, ih);

  const innerW = Math.max(1, barW - 2);
  const innerH = Math.max(2, ih - 2);
  ctx.fillStyle = trough;
  ctx.fillRect(barX + 1, iy + 1, innerW, innerH);

  const safeMax = Math.max(1, maxHp);
  const ratio = Math.max(0, Math.min(1, currentHp / safeMax));
  if (ratio <= 0 || currentHp <= 0) return;

  const fillW = Math.max(1, Math.round(innerW * ratio));
  let hiColor = '#60e870';
  let loColor = '#38b048';
  if (ratio <= 0.2) {
    hiColor = '#f86050';
    loColor = '#c02820';
  } else if (ratio <= 0.5) {
    hiColor = '#f8d848';
    loColor = '#c89818';
  }

  const hiH = Math.max(1, Math.floor(innerH / 2));
  ctx.fillStyle = hiColor;
  ctx.fillRect(barX + 1, iy + 1, fillW, hiH);
  if (innerH - hiH > 0) {
    ctx.fillStyle = loColor;
    ctx.fillRect(barX + 1, iy + 1 + hiH, fillW, innerH - hiH);
  }
}

export interface ExpBarOptions {
  height?: number;
  showLabel?: boolean;
  borderColor?: string;
  troughColor?: string;
}

/**
 * Draws a crisp Gen 3 cyan/blue EXP progress bar (`progress` in 0..1).
 */
export function drawExpBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  progress: number,
  options: ExpBarOptions = {},
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  const totalW = Math.max(8, Math.round(width));
  const ih = Math.max(3, Math.round(options.height ?? 4));
  const border = options.borderColor ?? '#283038';
  const trough = options.troughColor ?? '#384050';

  let barX = ix;
  let barW = totalW;

  if (options.showLabel && totalW > 22) {
    ctx.fillStyle = border;
    ctx.fillRect(ix, iy, 14, ih);
    ctx.fillStyle = '#f8c840';
    ctx.fillRect(ix + 2, iy + 1, 2, 1);
    ctx.fillRect(ix + 5, iy + 1, 2, 1);
    ctx.fillRect(ix + 8, iy + 1, 2, 1);
    barX = ix + 14;
    barW = totalW - 14;
  }

  ctx.fillStyle = border;
  ctx.fillRect(barX, iy, barW, ih);

  const innerW = Math.max(1, barW - 2);
  const innerH = Math.max(1, ih - 2);
  ctx.fillStyle = trough;
  ctx.fillRect(barX + 1, iy + 1, innerW, innerH);

  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0) return;

  const fillW = Math.max(1, Math.round(innerW * clamped));
  ctx.fillStyle = '#68d0f8';
  ctx.fillRect(barX + 1, iy + 1, fillW, 1);
  if (innerH > 1) {
    ctx.fillStyle = '#3088e8';
    ctx.fillRect(barX + 1, iy + 2, fillW, innerH - 1);
  }
}

// ============================================================================
// PixelCanvasRenderer implementing Renderer
// ============================================================================

/**
 * Crisp 240x160 GBA Canvas 2D renderer with imageSmoothingEnabled forced off.
 */
export class PixelCanvasRenderer implements Renderer {
  readonly width = GBA_WIDTH;
  readonly height = GBA_HEIGHT;
  private readonly ctx: CanvasRenderingContext2D;
  readonly canvas: HTMLCanvasElement | null;

  constructor(target?: HTMLCanvasElement | CanvasRenderingContext2D) {
    if (target && 'getContext' in target) {
      target.width = GBA_WIDTH;
      target.height = GBA_HEIGHT;
      const context = target.getContext('2d');
      if (!context) {
        throw new Error('Failed to acquire 2D rendering context from canvas.');
      }
      this.canvas = target;
      this.ctx = context;
    } else if (target) {
      this.canvas = target.canvas ?? null;
      this.ctx = target;
    } else if (typeof document !== 'undefined') {
      const el = document.createElement('canvas');
      el.width = GBA_WIDTH;
      el.height = GBA_HEIGHT;
      const context = el.getContext('2d');
      if (!context) {
        throw new Error('Failed to create offscreen 2D rendering context.');
      }
      this.canvas = el;
      this.ctx = context;
    } else {
      throw new Error('PixelCanvasRenderer requires a canvas or CanvasRenderingContext2D in headless environments.');
    }

    this.configureCrispContext();
  }

  private configureCrispContext(): void {
    this.ctx.imageSmoothingEnabled = false;
  }

  clear(color = '#000000'): void {
    this.configureCrispContext();
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  getContext(): CanvasRenderingContext2D {
    this.configureCrispContext();
    return this.ctx;
  }

  drawText(text: string, x: number, y: number, options?: PixelTextOptions): PixelTextMetrics {
    this.configureCrispContext();
    return drawPixelText(this.ctx, text, x, y, options);
  }

  measureText(text: string, options?: PixelTextOptions | number): PixelTextMetrics {
    return measurePixelText(text, options);
  }

  drawWindow(
    x: number,
    y: number,
    width: number,
    height: number,
    options?: GbaWindowOptions,
  ): void {
    this.configureCrispContext();
    drawGbaWindow(this.ctx, x, y, width, height, options);
  }

  drawHpBar(
    x: number,
    y: number,
    width: number,
    currentHp: number,
    maxHp: number,
    options?: HpBarOptions,
  ): void {
    this.configureCrispContext();
    drawHpBar(this.ctx, x, y, width, currentHp, maxHp, options);
  }

  drawExpBar(
    x: number,
    y: number,
    width: number,
    progress: number,
    options?: ExpBarOptions,
  ): void {
    this.configureCrispContext();
    drawExpBar(this.ctx, x, y, width, progress, options);
  }
}
