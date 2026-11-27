import { canDrawEmeraldImage, getEmeraldAsset } from '../render/emeraldAssets';
import {
  EMERALD_FONT_BASELINE_Y_OFFSET,
  EMERALD_FONT_HEIGHT,
  EMERALD_GLYPHS,
  type EmeraldGlyph,
} from '../render/emeraldFontData';
import type {
  ItemData,
  MoveCategory,
  PokemonGender,
  PokemonType,
  SpeciesData,
  StatusCondition,
} from '../types';
import type { SpriteDrawer } from './types';

export const EMERALD_PALETTE = {
  bgDark: '#0b221a',
  emeraldDeep: '#0d4732',
  emeraldMid: '#18885c',
  emeraldBright: '#32c882',
  emeraldGlow: '#8ef5c0',
  windowBg: '#f8f8f8',
  windowAltBg: '#f0f4f8',
  windowDarkBg: '#1c2630',
  windowHudBg: '#f8f2d8',
  borderOuter: '#283038',
  borderMid: '#687888',
  borderInner: '#c8d4dc',
  emeraldBorder: '#187854',
  emeraldTrim: '#38b880',
  textDark: '#303840',
  textShadowLight: '#c8d0d8',
  textLight: '#f8f8f8',
  textShadowDark: '#182028',
  textGold: '#f8d030',
  textRed: '#e04038',
  textBlue: '#3888e8',
  textPink: '#f06898',
  hpGreen: '#30d058',
  hpYellow: '#f0c828',
  hpRed: '#e84038',
  hpTrack: '#303840',
  expBlue: '#38a8f8',
  expTrack: '#283040',
  cursorRed: '#e04838',
} as const;

export const TYPE_COLORS: Record<PokemonType, { bg: string; border: string; label: string }> = {
  normal: { bg: '#a8a878', border: '#6d6d4e', label: 'NORMAL' },
  fire: { bg: '#f08030', border: '#9c531f', label: 'FIRE' },
  water: { bg: '#6890f0', border: '#445e9c', label: 'WATER' },
  grass: { bg: '#78c850', border: '#4e8234', label: 'GRASS' },
  electric: { bg: '#f8d030', border: '#a1871f', label: 'ELECTR' },
  ice: { bg: '#98d8d8', border: '#638d8d', label: 'ICE' },
  fighting: { bg: '#c03028', border: '#7d1f1a', label: 'FIGHT' },
  poison: { bg: '#a040a0', border: '#682a68', label: 'POISON' },
  ground: { bg: '#e0c068', border: '#927d44', label: 'GROUND' },
  flying: { bg: '#a890f0', border: '#6d5e9c', label: 'FLYING' },
  psychic: { bg: '#f85888', border: '#a13959', label: 'PSYCHC' },
  bug: { bg: '#a8b820', border: '#6d7815', label: 'BUG' },
  rock: { bg: '#b8a038', border: '#786824', label: 'ROCK' },
  ghost: { bg: '#705898', border: '#493963', label: 'GHOST' },
  dragon: { bg: '#7038f8', border: '#4924a1', label: 'DRAGON' },
  dark: { bg: '#705848', border: '#49392f', label: 'DARK' },
  steel: { bg: '#b8b8d0', border: '#787887', label: 'STEEL' },
};

export const STATUS_BADGES: Record<
  Exclude<StatusCondition, 'none'>,
  { label: string; bg: string }
> = {
  burn: { label: 'BRN', bg: '#e85038' },
  freeze: { label: 'FRZ', bg: '#58b8e8' },
  paralysis: { label: 'PAR', bg: '#e0b020' },
  poison: { label: 'PSN', bg: '#a040a0' },
  bad_poison: { label: 'TOX', bg: '#782880' },
  sleep: { label: 'SLP', bg: '#788898' },
};

export const CATEGORY_BADGES: Record<
  MoveCategory,
  { label: string; bg: string }
> = {
  physical: { label: 'PHY', bg: '#c85030' },
  special: { label: 'SPC', bg: '#4878d0' },
  status: { label: 'STA', bg: '#707880' },
};

export type WindowStyle = 'standard' | 'emerald' | 'dark' | 'hud' | 'sign';

export interface WindowDrawOptions {
  style?: WindowStyle;
  fill?: string;
  borderOuter?: string;
  borderInner?: string;
  radius?: number;
}

export interface PixelTextOptions {
  color?: string;
  shadowColor?: string | null;
  scale?: number;
  align?: 'left' | 'center' | 'right';
  letterSpacing?: number;
}

function resolveEmeraldGlyph(ch: string): EmeraldGlyph {
  return (
    EMERALD_GLYPHS[ch] ??
    EMERALD_GLYPHS[ch.toUpperCase()] ??
    EMERALD_GLYPHS['?']
  );
}

export function measurePixelText(
  text: string,
  scale: number = 1,
  letterSpacing: number = 0,
): number {
  if (text.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += resolveEmeraldGlyph(text[i]).w * scale;
    if (i < text.length - 1) {
      total += letterSpacing * scale;
    }
  }
  return total;
}

function drawGlyphLayer(
  ctx: CanvasRenderingContext2D,
  glyph: EmeraldGlyph,
  rows: readonly number[],
  x: number,
  y: number,
  scale: number,
): void {
  const w = glyph.w;
  for (let row = 0; row < EMERALD_FONT_HEIGHT; row++) {
    const bits = rows[row];
    if (bits === 0) continue;
    let col = 0;
    while (col < w) {
      const bit = (bits >> (w - 1 - col)) & 1;
      if (bit === 1) {
        let span = 1;
        while (col + span < w && ((bits >> (w - 1 - (col + span))) & 1) === 1) {
          span++;
        }
        ctx.fillRect(x + col * scale, y + row * scale, span * scale, scale);
        col += span;
      } else {
        col++;
      }
    }
  }
}

/** Renders crisp Gen 3 Emerald pixel-art text with authentic GBA drop shadow. */
export function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: PixelTextOptions = {},
): void {
  if (!text) return;
  const scale = options.scale ?? 1;
  const letterSpacing = options.letterSpacing ?? 0;
  const color = options.color ?? EMERALD_PALETTE.textDark;
  const shadowColor =
    options.shadowColor === undefined
      ? EMERALD_PALETTE.textShadowLight
      : options.shadowColor;
  const align = options.align ?? 'left';

  const totalWidth = measurePixelText(text, scale, letterSpacing);
  let startX = Math.round(x);
  if (align === 'center') {
    startX = Math.round(x - totalWidth / 2);
  } else if (align === 'right') {
    startX = Math.round(x - totalWidth);
  }
  const baseY = Math.round(y) + EMERALD_FONT_BASELINE_Y_OFFSET * scale;

  if (shadowColor) {
    ctx.fillStyle = shadowColor;
    let curX = startX;
    for (let i = 0; i < text.length; i++) {
      const g = resolveEmeraldGlyph(text[i]);
      drawGlyphLayer(ctx, g, g.sh, curX, baseY, scale);
      curX += (g.w + letterSpacing) * scale;
    }
  }

  ctx.fillStyle = color;
  let curX = startX;
  for (let i = 0; i < text.length; i++) {
    const g = resolveEmeraldGlyph(text[i]);
    drawGlyphLayer(ctx, g, g.fg, curX, baseY, scale);
    curX += (g.w + letterSpacing) * scale;
  }
}

/** Word-wraps text cleanly to fit within maxCharsPerLine. */
export function wrapPixelText(text: string, maxCharsPerLine: number): string[] {
  const limit = Math.max(4, maxCharsPerLine);
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      if (current.length === 0) {
        if (word.length <= limit) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += limit) {
            const slice = word.slice(i, i + limit);
            if (slice.length === limit && i + limit < word.length) {
              lines.push(slice);
            } else {
              current = slice;
            }
          }
        }
      } else if (current.length + 1 + word.length <= limit) {
        current += ' ' + word;
      } else {
        lines.push(current);
        if (word.length <= limit) {
          current = word;
        } else {
          current = '';
          for (let i = 0; i < word.length; i += limit) {
            const slice = word.slice(i, i + limit);
            if (slice.length === limit && i + limit < word.length) {
              lines.push(slice);
            } else {
              current = slice;
            }
          }
        }
      }
    }
    if (current.length > 0) {
      lines.push(current);
    }
  }

  return lines.length > 0 ? lines : [''];
}

/** Draws an authentic Gen 3 GBA window frame with real Emerald frame tiles when available. */
export function drawWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  options: WindowDrawOptions = {},
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const pw = Math.max(8, Math.round(w));
  const ph = Math.max(8, Math.round(h));
  const style = options.style ?? 'standard';

  if (
    canDrawEmeraldImage(ctx) &&
    !options.fill &&
    !options.borderOuter &&
    !options.borderInner &&
    pw >= 16 &&
    ph >= 16 &&
    style === 'standard'
  ) {
    const frameImg = getEmeraldAsset('battle_ui/window_frame.png');
    if (frameImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = EMERALD_PALETTE.windowBg;
      ctx.fillRect(px + 4, py + 4, pw - 8, ph - 8);
      // 9-slice from 24x24 window_frame.png (8x8 tiles)
      const innerW = pw - 16;
      const innerH = ph - 16;
      // Corners
      ctx.drawImage(frameImg, 0, 0, 8, 8, px, py, 8, 8);
      ctx.drawImage(frameImg, 16, 0, 8, 8, px + pw - 8, py, 8, 8);
      ctx.drawImage(frameImg, 0, 16, 8, 8, px, py + ph - 8, 8, 8);
      ctx.drawImage(frameImg, 16, 16, 8, 8, px + pw - 8, py + ph - 8, 8, 8);
      // Horizontal edges
      if (innerW > 0) {
        ctx.drawImage(frameImg, 8, 0, 8, 8, px + 8, py, innerW, 8);
        ctx.drawImage(frameImg, 8, 16, 8, 8, px + 8, py + ph - 8, innerW, 8);
      }
      // Vertical edges
      if (innerH > 0) {
        ctx.drawImage(frameImg, 0, 8, 8, 8, px, py + 8, 8, innerH);
        ctx.drawImage(frameImg, 16, 8, 8, 8, px + pw - 8, py + 8, 8, innerH);
      }
      return;
    }
  }

  let fill: string = options.fill ?? EMERALD_PALETTE.windowBg;
  let outer: string = options.borderOuter ?? EMERALD_PALETTE.borderOuter;
  let inner: string = options.borderInner ?? EMERALD_PALETTE.borderMid;
  let accent: string = EMERALD_PALETTE.borderInner;

  if (style === 'emerald') {
    fill = options.fill ?? EMERALD_PALETTE.windowBg;
    outer = options.borderOuter ?? '#106848';
    inner = options.borderInner ?? '#28a878';
    accent = '#d8e8e0';
  } else if (style === 'dark') {
    fill = options.fill ?? EMERALD_PALETTE.windowDarkBg;
    outer = options.borderOuter ?? '#0e141a';
    inner = options.borderInner ?? '#486078';
    accent = '#7898b0';
  } else if (style === 'hud') {
    fill = options.fill ?? EMERALD_PALETTE.windowHudBg;
    outer = options.borderOuter ?? '#283038';
    inner = options.borderInner ?? '#b8b098';
    accent = '#ffffff';
  } else if (style === 'sign') {
    fill = options.fill ?? '#f4f0dc';
    outer = options.borderOuter ?? '#184838';
    inner = options.borderInner ?? '#289068';
    accent = '#88d8b0';
  }

  // Outer pixel frame (cut 1px corners for GBA look)
  ctx.fillStyle = outer;
  ctx.fillRect(px + 1, py, pw - 2, ph);
  ctx.fillRect(px, py + 1, pw, ph - 2);

  // Inner trim ring
  ctx.fillStyle = inner;
  ctx.fillRect(px + 1, py + 1, pw - 2, ph - 2);

  // Inner accent bevel
  ctx.fillStyle = accent;
  ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);

  // Interior fill
  ctx.fillStyle = fill;
  ctx.fillRect(px + 3, py + 3, pw - 6, ph - 6);
}

/** Draws the GBA selection cursor arrow. */
export function drawCursorArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string = EMERALD_PALETTE.cursorRed,
): void {
  drawPixelText(ctx, '▶', x, y, {
    color,
    shadowColor: '#882018',
  });
}

/** Draws a GBA-authentic HP bar with HP tag, notched frame, and dynamic green/yellow/red color. */
export function drawHpBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  barWidth: number,
  currentHp: number,
  maxHp: number,
  showHpLabel: boolean = true,
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const safeMax = Math.max(1, maxHp);
  const ratio = Math.max(0, Math.min(1, currentHp / safeMax));
  let offsetX = px;

  if (showHpLabel) {
    ctx.fillStyle = '#384048';
    ctx.fillRect(px, py - 1, 14, 8);
    drawPixelText(ctx, 'HP', px + 1, py - 1, {
      color: '#f8b838',
      shadowColor: null,
    });
    offsetX += 14;
  }

  const trackW = Math.max(12, Math.round(barWidth));
  ctx.fillStyle = '#283038';
  ctx.fillRect(offsetX, py, trackW + 2, 5);
  ctx.fillStyle = EMERALD_PALETTE.hpTrack;
  ctx.fillRect(offsetX + 1, py + 1, trackW, 3);

  let fillW = Math.round(trackW * ratio);
  if (currentHp > 0 && fillW === 0) {
    fillW = 1;
  }

  if (fillW > 0) {
    let color: string = EMERALD_PALETTE.hpGreen;
    let hi = '#78f898';
    if (ratio <= 0.2) {
      color = EMERALD_PALETTE.hpRed;
      hi = '#f88878';
    } else if (ratio <= 0.5) {
      color = EMERALD_PALETTE.hpYellow;
      hi = '#f8e878';
    }
    ctx.fillStyle = color;
    ctx.fillRect(offsetX + 1, py + 1, fillW, 3);
    ctx.fillStyle = hi;
    ctx.fillRect(offsetX + 1, py + 1, fillW, 1);
  }
}

/** Draws a Gen 3 cyan EXP progress bar. */
export function drawExpBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  ratio: number,
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const w = Math.max(10, Math.round(width));
  const clamped = Math.max(0, Math.min(1, ratio));

  ctx.fillStyle = '#283040';
  ctx.fillRect(px, py, w + 2, 4);
  ctx.fillStyle = EMERALD_PALETTE.expTrack;
  ctx.fillRect(px + 1, py + 1, w, 2);

  const fillW = Math.round(w * clamped);
  if (fillW > 0) {
    ctx.fillStyle = EMERALD_PALETTE.expBlue;
    ctx.fillRect(px + 1, py + 1, fillW, 2);
    ctx.fillStyle = '#88d8ff';
    ctx.fillRect(px + 1, py + 1, fillW, 1);
  }
}

/** Draws a crisp Gen 3 Pokémon Type pill badge. */
export function drawTypeBadge(
  ctx: CanvasRenderingContext2D,
  type: PokemonType,
  x: number,
  y: number,
  width: number = 40,
): void {
  const style = TYPE_COLORS[type] ?? TYPE_COLORS.normal;
  const px = Math.round(x);
  const py = Math.round(y);
  const pw = Math.round(width);

  ctx.fillStyle = style.border;
  ctx.fillRect(px, py, pw, 9);
  ctx.fillStyle = style.bg;
  ctx.fillRect(px + 1, py + 1, pw - 2, 7);

  drawPixelText(ctx, style.label, px + pw / 2, py + 1, {
    color: '#ffffff',
    shadowColor: style.border,
    align: 'center',
  });
}

/** Draws a status condition badge (BRN/FRZ/PAR/PSN/TOX/SLP) if non-empty. */
export function drawStatusBadge(
  ctx: CanvasRenderingContext2D,
  status: StatusCondition,
  x: number,
  y: number,
): void {
  if (status === 'none') return;
  const badge = STATUS_BADGES[status];
  const px = Math.round(x);
  const py = Math.round(y);

  ctx.fillStyle = '#202830';
  ctx.fillRect(px, py, 21, 9);
  ctx.fillStyle = badge.bg;
  ctx.fillRect(px + 1, py + 1, 19, 7);
  drawPixelText(ctx, badge.label, px + 2, py + 1, {
    color: '#ffffff',
    shadowColor: '#202830',
  });
}

/** Draws a move category pill (PHY/SPC/STA). */
export function drawCategoryBadge(
  ctx: CanvasRenderingContext2D,
  category: MoveCategory,
  x: number,
  y: number,
): void {
  const badge = CATEGORY_BADGES[category];
  const px = Math.round(x);
  const py = Math.round(y);
  ctx.fillStyle = '#202830';
  ctx.fillRect(px, py, 21, 9);
  ctx.fillStyle = badge.bg;
  ctx.fillRect(px + 1, py + 1, 19, 7);
  drawPixelText(ctx, badge.label, px + 2, py + 1, {
    color: '#ffffff',
    shadowColor: '#202830',
  });
}

export function drawGenderSymbol(
  ctx: CanvasRenderingContext2D,
  gender: PokemonGender,
  x: number,
  y: number,
): void {
  if (gender === 'genderless') return;
  drawPixelText(ctx, gender === 'male' ? '♂' : '♀', x, y, {
    color: gender === 'male' ? '#3888f0' : '#f05078',
    shadowColor: null,
  });
}

/** Draws a fallback pixel-art Pokémon silhouette when SpriteDrawer isn't injected. */
export function drawFallbackPokemonSprite(
  ctx: CanvasRenderingContext2D,
  species: SpeciesData | undefined,
  speciesId: string,
  x: number,
  y: number,
  size: number = 32,
  options?: { back?: boolean; shiny?: boolean },
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const s = Math.max(12, Math.round(size));
  const primary = options?.shiny
    ? species?.palette.accent ?? '#f8d030'
    : species?.palette.primary ?? '#48a868';
  const secondary = species?.palette.secondary ?? '#286840';
  const accent = species?.palette.accent ?? '#f8e060';

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(px + Math.floor(s * 0.15), py + s - 4, Math.floor(s * 0.7), 3);

  // Body silhouette
  const bodyX = px + Math.floor(s * 0.2);
  const bodyY = py + Math.floor(s * 0.25);
  const bodyW = Math.floor(s * 0.6);
  const bodyH = Math.floor(s * 0.55);

  ctx.fillStyle = '#1c2428';
  ctx.fillRect(bodyX - 1, bodyY - 1, bodyW + 2, bodyH + 2);
  ctx.fillStyle = primary;
  ctx.fillRect(bodyX, bodyY, bodyW, bodyH);

  // Head & crest
  const headW = Math.floor(s * 0.45);
  const headH = Math.floor(s * 0.35);
  const headX = px + Math.floor((s - headW) / 2);
  const headY = py + Math.floor(s * 0.1);
  ctx.fillStyle = '#1c2428';
  ctx.fillRect(headX - 1, headY - 1, headW + 2, headH + 2);
  ctx.fillStyle = primary;
  ctx.fillRect(headX, headY, headW, headH);

  // Belly/secondary accent
  ctx.fillStyle = secondary;
  ctx.fillRect(bodyX + 2, bodyY + Math.floor(bodyH * 0.35), bodyW - 4, Math.floor(bodyH * 0.45));
  ctx.fillStyle = accent;
  ctx.fillRect(headX + 2, headY + 1, Math.max(2, headW - 4), 2);

  // Eyes (front sprite)
  if (!options?.back) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(headX + 2, headY + Math.floor(headH * 0.4), 3, 3);
    ctx.fillRect(headX + headW - 5, headY + Math.floor(headH * 0.4), 3, 3);
    ctx.fillStyle = '#101820';
    ctx.fillRect(headX + 3, headY + Math.floor(headH * 0.4) + 1, 2, 2);
    ctx.fillRect(headX + headW - 4, headY + Math.floor(headH * 0.4) + 1, 2, 2);
  }

  // Species monogram hint for clarity in fallback mode
  if (!species && s >= 24) {
    drawPixelText(ctx, speciesId.slice(0, 2).toUpperCase(), px + s / 2, py + s - 9, {
      color: '#ffffff',
      shadowColor: '#000000',
      align: 'center',
    });
  }
}

/** Draws a crisp pixel Poké Ball icon (with ball variant colors). */
export function drawFallbackPokeball(
  ctx: CanvasRenderingContext2D,
  ballId: string,
  cx: number,
  cy: number,
  radius: number = 8,
  open: boolean = false,
): void {
  const r = Math.max(4, Math.round(radius));
  const x = Math.round(cx);
  const y = Math.round(cy);

  let topColor = '#e83830';
  if (ballId.includes('great')) topColor = '#3878e0';
  else if (ballId.includes('ultra')) topColor = '#383840';
  else if (ballId.includes('master')) topColor = '#8838c8';
  else if (ballId.includes('premier')) topColor = '#f8f8f8';
  else if (ballId.includes('net')) topColor = '#38a8a0';
  else if (ballId.includes('nest')) topColor = '#58b848';

  const topOffset = open ? -2 : 0;

  // Outer circle approximation in pixel art
  ctx.fillStyle = '#182028';
  ctx.fillRect(x - r, y - r + 2, r * 2, r * 2 - 4);
  ctx.fillRect(x - r + 2, y - r, r * 2 - 4, r * 2);

  // Top half
  ctx.fillStyle = topColor;
  ctx.fillRect(x - r + 2, y - r + 1 + topOffset, r * 2 - 4, r - 1);
  ctx.fillRect(x - r + 1, y - r + 2 + topOffset, r * 2 - 2, r - 2);

  // Bottom half
  ctx.fillStyle = '#f8f8f8';
  ctx.fillRect(x - r + 2, y + 1, r * 2 - 4, r - 2);
  ctx.fillRect(x - r + 1, y + 1, r * 2 - 2, r - 3);

  // Center band
  ctx.fillStyle = '#182028';
  ctx.fillRect(x - r, y - 1, r * 2, 2);

  // Center button
  ctx.fillStyle = '#182028';
  ctx.fillRect(x - 3, y - 3, 6, 6);
  ctx.fillStyle = '#f8f8f8';
  ctx.fillRect(x - 2, y - 2, 4, 4);
  if (ballId.includes('ultra')) {
    ctx.fillStyle = '#f8d030';
    ctx.fillRect(x - 2, y - r + 2 + topOffset, 4, 2);
  }
}

/** Draws a fallback trainer portrait/sprite when SpriteDrawer isn't supplied. */
export function drawFallbackTrainer(
  ctx: CanvasRenderingContext2D,
  spriteKey: string,
  x: number,
  y: number,
  size: number = 32,
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const s = Math.max(16, Math.round(size));
  const key = spriteKey.toLowerCase();

  let hatColor = '#e83830';
  let outfitColor = '#d03838';
  if (key.includes('brendan') || key.includes('boy')) {
    hatColor = '#f8f8f8';
    outfitColor = '#d83830';
  } else if (key.includes('may') || key.includes('girl')) {
    hatColor = '#e83838';
    outfitColor = '#e84050';
  } else if (key.includes('birch')) {
    hatColor = '#684830';
    outfitColor = '#f0f0f0';
  } else if (key.includes('aqua')) {
    hatColor = '#284888';
    outfitColor = '#203868';
  } else if (key.includes('roxanne')) {
    hatColor = '#483028';
    outfitColor = '#885848';
  } else if (key.includes('brawly')) {
    hatColor = '#3050a8';
    outfitColor = '#3870c8';
  } else if (key.includes('wattson')) {
    hatColor = '#d8b030';
    outfitColor = '#c09020';
  }

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(px + 4, py + s - 3, s - 8, 3);

  // Body
  ctx.fillStyle = '#182028';
  ctx.fillRect(px + 7, py + Math.floor(s * 0.45) - 1, s - 14, Math.floor(s * 0.46) + 2);
  ctx.fillStyle = outfitColor;
  ctx.fillRect(px + 8, py + Math.floor(s * 0.45), s - 16, Math.floor(s * 0.46));

  // Face
  ctx.fillStyle = '#182028';
  ctx.fillRect(px + 8, py + 6, s - 16, Math.floor(s * 0.34));
  ctx.fillStyle = '#f8c898';
  ctx.fillRect(px + 9, py + 7, s - 18, Math.floor(s * 0.34) - 2);

  // Hat / Hair
  ctx.fillStyle = hatColor;
  ctx.fillRect(px + 7, py + 3, s - 14, Math.floor(s * 0.2));

  // Eyes
  ctx.fillStyle = '#182028';
  ctx.fillRect(px + 11, py + 12, 2, 3);
  ctx.fillRect(px + s - 13, py + 12, 2, 3);
}

/** Helper to draw a Pokémon sprite via injected SpriteDrawer or clean built-in fallback. */
export function renderPokemonSprite(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteDrawer | undefined,
  species: SpeciesData | undefined,
  speciesId: string,
  x: number,
  y: number,
  size: number,
  options?: { back?: boolean; shiny?: boolean; alpha?: number },
): void {
  if (sprites?.drawPokemonSprite) {
    sprites.drawPokemonSprite(ctx, speciesId, x, y, {
      back: options?.back,
      shiny: options?.shiny,
      width: size,
      height: size,
      scale: Math.max(1, Math.round(size / 32)),
      alpha: options?.alpha,
    });
    return;
  }
  drawFallbackPokemonSprite(ctx, species, speciesId, x, y, size, options);
}

/** Helper to draw a Trainer sprite via injected SpriteDrawer or built-in fallback. */
export function renderTrainerSprite(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteDrawer | undefined,
  spriteKey: string,
  x: number,
  y: number,
  size: number,
  options?: { back?: boolean },
): void {
  if (sprites?.drawTrainerSprite) {
    sprites.drawTrainerSprite(ctx, spriteKey, x, y, {
      back: options?.back,
      width: size,
      height: size,
      scale: Math.max(1, Math.round(size / 32)),
    });
    return;
  }
  drawFallbackTrainer(ctx, spriteKey, x, y, size);
}

/** Draws subtle blinking up/down scroll arrows when a list overflows. */
export function drawScrollArrows(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  bottomY: number,
  hasUp: boolean,
  hasDown: boolean,
  timerMs: number,
): void {
  const bob = Math.floor(timerMs / 250) % 2 === 0 ? 0 : 1;
  if (hasUp) {
    drawPixelText(ctx, '▲', x, topY - bob, {
      color: EMERALD_PALETTE.cursorRed,
      shadowColor: null,
    });
  }
  if (hasDown) {
    drawPixelText(ctx, '▼', x, bottomY + bob, {
      color: EMERALD_PALETTE.cursorRed,
      shadowColor: null,
    });
  }
}

/** Draws a crisp Gen 3 pixel-art item icon centered at (cx, cy) for the Bag preview box. */
export function drawFallbackItemIcon(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  item: ItemData | undefined,
  cx: number,
  cy: number,
): void {
  const x = Math.round(cx);
  const y = Math.round(cy);

  if (itemId === '__close__') {
    // Return arrow icon for CLOSE BAG row
    ctx.fillStyle = '#283038';
    ctx.fillRect(x - 6, y - 4, 12, 8);
    ctx.fillStyle = '#e04838';
    ctx.fillRect(x - 5, y - 1, 9, 3);
    ctx.fillRect(x - 3, y - 3, 3, 7);
    ctx.fillRect(x - 1, y - 5, 2, 11);
    ctx.fillStyle = '#f8a898';
    ctx.fillRect(x - 4, y - 1, 7, 1);
    return;
  }

  if (item?.pocket === 'pokeballs' || item?.effect.kind === 'pokeball') {
    drawFallbackPokeball(ctx, itemId, x, y, 7);
    return;
  }

  if (item?.pocket === 'tms_hms' || item?.effect.kind === 'tm_hm') {
    const isHm = item?.effect.kind === 'tm_hm' && item.effect.isHm;
    const discColor = isHm ? '#68a8f0' : '#d868c8';
    const rimColor = isHm ? '#3868b0' : '#903888';
    ctx.fillStyle = '#202830';
    ctx.fillRect(x - 7, y - 5, 14, 10);
    ctx.fillRect(x - 5, y - 7, 10, 14);
    ctx.fillStyle = rimColor;
    ctx.fillRect(x - 6, y - 4, 12, 8);
    ctx.fillRect(x - 4, y - 6, 8, 12);
    ctx.fillStyle = discColor;
    ctx.fillRect(x - 5, y - 4, 10, 8);
    ctx.fillRect(x - 3, y - 5, 6, 10);
    ctx.fillStyle = '#f8f8f8';
    ctx.fillRect(x - 2, y - 2, 4, 4);
    ctx.fillStyle = '#202830';
    ctx.fillRect(x - 1, y - 1, 2, 2);
    return;
  }

  if (item?.pocket === 'berries') {
    const body = itemId.includes('oran')
      ? '#4898f0'
      : itemId.includes('pecha')
        ? '#f888b8'
        : itemId.includes('cheri')
          ? '#e84838'
          : itemId.includes('chesto')
            ? '#6858b8'
            : '#f0a838';
    ctx.fillStyle = '#202830';
    ctx.fillRect(x - 5, y - 4, 10, 10);
    ctx.fillRect(x - 4, y - 5, 8, 12);
    ctx.fillStyle = body;
    ctx.fillRect(x - 4, y - 3, 8, 8);
    ctx.fillRect(x - 3, y - 4, 6, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 2, y - 2, 2, 2);
    ctx.fillStyle = '#38a848';
    ctx.fillRect(x - 2, y - 7, 5, 3);
    ctx.fillRect(x, y - 8, 3, 2);
    return;
  }

  if (item?.pocket === 'key_items') {
    ctx.fillStyle = '#202830';
    ctx.fillRect(x - 6, y - 6, 12, 12);
    ctx.fillStyle = '#f0c030';
    ctx.fillRect(x - 5, y - 5, 10, 10);
    ctx.fillStyle = '#fff090';
    ctx.fillRect(x - 4, y - 4, 4, 4);
    ctx.fillStyle = '#d84038';
    ctx.fillRect(x - 2, y - 2, 4, 4);
    return;
  }

  if (item?.effect.kind === 'evolution_stone') {
    const gem = itemId.includes('fire')
      ? '#f06030'
      : itemId.includes('water')
        ? '#4898f0'
        : itemId.includes('thunder')
          ? '#f8d030'
          : itemId.includes('leaf')
            ? '#48b858'
            : '#c088e8';
    ctx.fillStyle = '#202830';
    ctx.fillRect(x - 5, y - 6, 10, 12);
    ctx.fillStyle = gem;
    ctx.fillRect(x - 4, y - 5, 8, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 2, y - 3, 2, 4);
    return;
  }

  if (item?.effect.kind === 'rare_candy') {
    ctx.fillStyle = '#202830';
    ctx.fillRect(x - 6, y - 4, 12, 8);
    ctx.fillStyle = '#58a8f8';
    ctx.fillRect(x - 4, y - 3, 8, 6);
    ctx.fillStyle = '#f8f8f8';
    ctx.fillRect(x - 2, y - 2, 4, 4);
    ctx.fillRect(x - 6, y - 2, 2, 4);
    ctx.fillRect(x + 4, y - 2, 2, 4);
    return;
  }

  // Medicine / spray / potion bottle default
  const bottleColor = itemId.includes('hyper')
    ? '#f068a8'
    : itemId.includes('super')
      ? '#e85848'
      : itemId.includes('max') || itemId.includes('full')
        ? '#48b868'
        : itemId.includes('antidote')
          ? '#f0d038'
          : '#7868d8';
  ctx.fillStyle = '#202830';
  ctx.fillRect(x - 5, y - 3, 10, 10);
  ctx.fillRect(x - 3, y - 7, 6, 5);
  ctx.fillStyle = '#e0e8f0';
  ctx.fillRect(x - 2, y - 6, 4, 3);
  ctx.fillStyle = bottleColor;
  ctx.fillRect(x - 4, y - 2, 8, 8);
  ctx.fillStyle = '#f8f8f8';
  ctx.fillRect(x - 3, y + 1, 6, 3);
}
