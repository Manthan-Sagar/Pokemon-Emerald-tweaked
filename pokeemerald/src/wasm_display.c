#if WASM

#include "global.h"
#include "gba/defines.h"
#include "gba/io_reg.h"
#include "wasm_display.h"

#define DISPLAY_WIDTH 240
#define DISPLAY_HEIGHT 160
#define DISPLAY_PIXELS (DISPLAY_WIDTH * DISPLAY_HEIGHT)

#define LAYER_BG0 0x01
#define LAYER_BG1 0x02
#define LAYER_BG2 0x04
#define LAYER_BG3 0x08
#define LAYER_OBJ 0x10
#define LAYER_BACKDROP 0x20
#define WINDOW_ALL_LAYERS 0x3f

#define REG_OFFSET_DMA0 0xb0
#define DMA_REG_SIZE 12
#define DMA_DEST_MASK 0x0060
#define DMA_DEST_DEC 0x0020
#define DMA_DEST_FIXED 0x0040
#define DMA_DEST_RELOAD 0x0060
#define DMA_SRC_MASK 0x0180
#define DMA_SRC_DEC 0x0080
#define DMA_SRC_FIXED 0x0100
#define DMA_REPEAT 0x0200
#define DMA_32BIT 0x0400
#define DMA_START_HBLANK 0x2000
#define DMA_START_MASK 0x3000
#define DMA_ENABLE 0x8000
#define GPU_REG_U16_COUNT (REG_OFFSET_DMA0 / 2)

#define PLTT_U16_COUNT (PLTT_SIZE / 2)
#define OAM_U16_COUNT (OAM_SIZE / 2)

struct HblankDmaChannel
{
    bool8 active;
    bool8 is32;
    bool8 destReload;
    bool8 hitsGpuRegs;
    bool8 hitsPltt;
    bool8 hitsOam;
    u32 count;
    u32 src;
    u32 dest;
    s32 srcStep;
    s32 destStep;
};

struct BgLayer
{
    u8 bg;
    u8 type;
};

// Window registers resolved for one scanline.
struct WindowLine
{
    bool8 win0Active;
    bool8 win1Active;
    bool8 objWinActive;
    u16 win0h;
    u16 win1h;
    u8 win0Mask;
    u8 win1Mask;
    u8 objWinMask;
    u8 outsideMask;
};

struct BlendState
{
    u8 effect;
    u8 sourceTargets;
    u8 destTargets;
    u8 eva;
    u8 evb;
};

// Pixels are stored as little-endian words holding the bytes R, G, B, A.
static u32 sWasmDisplayRgba[DISPLAY_PIXELS];
static u8 sLayerData[DISPLAY_PIXELS];

// Per-scanline GPU register state for CPU HBlank callbacks and HBlank DMA.
static u16 sPreHblankRegs[GPU_REG_U16_COUNT];
static u16 sScanlineRegs[DISPLAY_HEIGHT][GPU_REG_U16_COUNT];
static bool8 sHblankCpuModified[GPU_REG_U16_COUNT];
static bool8 sHblankDmaRegActive[GPU_REG_U16_COUNT];
static struct HblankDmaChannel sHblankDmaChannels[4];
static bool8 sHasHblankCpuRegs;
static bool8 sHasHblankDma;
static bool8 sHasHblankPlttDma;
static bool8 sHasHblankOamDma;
static bool8 sHasScanlineEffects;

static u16 sHblankPlttScratch[PLTT_U16_COUNT];
static u32 sScanlinePlttRgba[DISPLAY_HEIGHT][PLTT_U16_COUNT];
static u16 sHblankOam[DISPLAY_HEIGHT][OAM_U16_COUNT];

// Registers and palettes cannot change during a render, so everything that
// depends only on the frame or the scanline is resolved once per frame.
static u32 sPaletteRgba[PLTT_U16_COUNT];
static u8 sWindowMasks[DISPLAY_PIXELS];
static struct WindowLine sLineWindowLines[DISPLAY_HEIGHT];
static u8 sBlendEvy[DISPLAY_HEIGHT];
static struct BlendState sBlend;
static struct BlendState sScanlineBlend[DISPLAY_HEIGHT];

// A scanline whose pixels all share one window mask stores it here, which
// settles a layer's visibility and blending for the whole line at once.
static u8 sLineMasks[DISPLAY_HEIGHT];
static bool8 sLineMaskUniform[DISPLAY_HEIGHT];

// Brightness effects depend only on the color and the line's BLDY, so they
// are applied to the palette. BLDY_NONE marks the palette as not built.
#define BLDY_NONE 0xff
static u32 sBrightnessPaletteRgba[PLTT_U16_COUNT];
static u8 sBrightnessPaletteEvy;
static u8 sBrightnessPaletteEffect;

// About half of the background tiles on screen are fully transparent. Each
// 32-byte VRAM tile slot is classified at most once per frame. A 256-color
// tile spans two slots, and the last character block can address tiles up
// to 0x1C000.
enum
{
    TILE_SLOT_UNKNOWN,
    TILE_SLOT_EMPTY,
    TILE_SLOT_DRAWN,
};
#define TILE_SLOT_SIZE 32
static u8 sTileSlots[0x1C000 / TILE_SLOT_SIZE];

static inline u16 *Ptr16(u32 address)
{
    return (u16 *)address;
}

static inline u16 ReadU16(u32 address)
{
    return *Ptr16(address);
}

static inline u32 ReadU32(u32 address)
{
    return ((u32)ReadU16(address)) | ((u32)ReadU16(address + 2) << 16);
}

static inline s16 Signed16(u16 value)
{
    return (s16)value;
}

static inline s32 Signed28(u32 value)
{
    return ((s32)(value << 4)) >> 4;
}

static inline u32 Word(u32 offset)
{
    return ReadU32(REG_BASE + offset);
}

static inline u32 ClampBlend(u32 value)
{
    return value > 255 ? 255 : value;
}

static inline u32 PackRgba(u32 r, u32 g, u32 b)
{
    return r | (g << 8) | (b << 16) | 0xff000000;
}

static inline u32 GbaColor(u16 value)
{
    return PackRgba((value & 31) * 255 / 31,
                    ((value >> 5) & 31) * 255 / 31,
                    ((value >> 10) & 31) * 255 / 31);
}

static inline u32 AlphaBlendColors(u32 top, u32 bottom, u8 eva, u8 evb)
{
    return PackRgba(ClampBlend(((top & 0xff) * eva + (bottom & 0xff) * evb) >> 4),
                    ClampBlend((((top >> 8) & 0xff) * eva + ((bottom >> 8) & 0xff) * evb) >> 4),
                    ClampBlend((((top >> 16) & 0xff) * eva + ((bottom >> 16) & 0xff) * evb) >> 4));
}

static inline u32 BrightnessColor(u32 color, u8 effect, u32 evy)
{
    u32 r = color & 0xff;
    u32 g = (color >> 8) & 0xff;
    u32 b = (color >> 16) & 0xff;

    if (effect == 2)
    {
        r = r + (((255 - r) * evy) >> 4);
        g = g + (((255 - g) * evy) >> 4);
        b = b + (((255 - b) * evy) >> 4);
    }
    else
    {
        r = r - ((r * evy) >> 4);
        g = g - ((g * evy) >> 4);
        b = b - ((b * evy) >> 4);
    }

    return PackRgba(r, g, b);
}

static bool8 InWindowRange(u8 value, u16 range)
{
    const u8 start = range >> 8;
    const u8 end = range & 0xff;

    return start <= end ? value >= start && value < end : value >= start || value < end;
}

void WasmBeginHblankScanlines(void)
{
    for (u32 i = 0; i < GPU_REG_U16_COUNT; i++)
    {
        sPreHblankRegs[i] = ReadU16(REG_BASE + i * 2);
        sHblankCpuModified[i] = FALSE;
    }
    sHasHblankCpuRegs = TRUE;
}

void WasmRecordHblankScanline(u32 y)
{
    if (y >= DISPLAY_HEIGHT)
        return;

    for (u32 i = 0; i < GPU_REG_U16_COUNT; i++)
    {
        u16 val = ReadU16(REG_BASE + i * 2);
        sScanlineRegs[y][i] = val;
        if (val != sPreHblankRegs[i])
            sHblankCpuModified[i] = TRUE;
    }
}

void WasmEndHblankScanlines(void)
{
    for (u32 i = 0; i < GPU_REG_U16_COUNT; i++)
    {
        u32 offset = i * 2;
        if (offset == REG_OFFSET_DISPSTAT || offset == REG_OFFSET_VCOUNT)
            continue;
        *Ptr16(REG_BASE + offset) = sPreHblankRegs[i];
    }
}

void WasmClearHblankScanlines(void)
{
    sHasHblankCpuRegs = FALSE;
}

static inline bool8 RangeOverlaps(u32 addr, u32 size, u32 regionStart, u32 regionEnd)
{
    return addr < regionEnd && addr + size > regionStart;
}

static void RefreshHblankDmaGpuRegs(void)
{
    sHasHblankDma = FALSE;
    sHasHblankPlttDma = FALSE;
    sHasHblankOamDma = FALSE;

    for (u32 i = 0; i < GPU_REG_U16_COUNT; i++)
        sHblankDmaRegActive[i] = FALSE;

    for (u32 channel = 0; channel < 4; channel++)
    {
        const u32 dma = REG_BASE + REG_OFFSET_DMA0 + channel * DMA_REG_SIZE;
        const u16 control = ReadU16(dma + 10);
        struct HblankDmaChannel *ch = &sHblankDmaChannels[channel];
        u32 count;
        u32 unitSize;
        u16 destMode;
        u16 srcMode;
        u32 src;
        u32 dest;
        s32 destStep;
        bool8 destReload;
        u32 spanStart;
        u32 spanBytes;

        ch->active = FALSE;
        if (!(control & DMA_ENABLE)
         || !(control & DMA_REPEAT)
         || (control & DMA_START_MASK) != DMA_START_HBLANK)
            continue;

        count = ReadU16(dma + 8);
        if (count == 0)
            count = channel == 3 ? 0x10000 : 0x4000;

        ch->is32 = (control & DMA_32BIT) != 0;
        unitSize = ch->is32 ? 4 : 2;
        src = ReadU32(dma);
        dest = ReadU32(dma + 4);
        if (ch->is32)
        {
            src &= ~3u;
            dest &= ~3u;
        }
        else
        {
            src &= ~1u;
            dest &= ~1u;
        }

        destMode = control & DMA_DEST_MASK;
        srcMode = control & DMA_SRC_MASK;
        destReload = (destMode == DMA_DEST_RELOAD || destMode == DMA_DEST_FIXED);
        destStep = (destMode == DMA_DEST_FIXED) ? 0 : (destMode == DMA_DEST_DEC ? -(s32)unitSize : (s32)unitSize);

        spanBytes = (destStep == 0) ? unitSize : count * unitSize;
        if (destStep < 0)
        {
            spanStart = dest - (count - 1) * unitSize;
        }
        else
        {
            spanStart = dest;
        }

        // Check both per-line span (reload/fixed) and multi-line range (inc/dec).
        {
            u32 fullStart = spanStart;
            u32 fullBytes = spanBytes;
            if (!destReload && destStep != 0)
            {
                u32 totalBytes = count * unitSize * (DISPLAY_HEIGHT - 1);
                if (totalBytes > 0x2000)
                    totalBytes = 0x2000;
                fullStart = destStep < 0 ? (dest >= totalBytes ? dest - totalBytes : 0) : dest;
                fullBytes = totalBytes;
            }

            ch->hitsGpuRegs = RangeOverlaps(fullStart, fullBytes, REG_BASE, REG_BASE + REG_OFFSET_DMA0);
            ch->hitsPltt = RangeOverlaps(fullStart, fullBytes, PLTT, PLTT + PLTT_SIZE);
            ch->hitsOam = RangeOverlaps(fullStart, fullBytes, OAM, OAM + OAM_SIZE);
        }

        if (!ch->hitsGpuRegs && !ch->hitsPltt && !ch->hitsOam)
            continue;

        ch->active = TRUE;
        ch->destReload = destReload;
        ch->count = count;
        ch->src = src;
        ch->dest = dest;
        ch->srcStep = srcMode == DMA_SRC_FIXED ? 0 : (srcMode == DMA_SRC_DEC ? -(s32)unitSize : (s32)unitSize);
        ch->destStep = destStep;

        sHasHblankDma = TRUE;
        if (ch->hitsPltt)
            sHasHblankPlttDma = TRUE;
        if (ch->hitsOam)
            sHasHblankOamDma = TRUE;

        if (ch->hitsGpuRegs)
        {
            u32 d = dest;
            for (u32 n = 0; n < count; n++)
            {
                s32 offset = (s32)(d - REG_BASE);
                if (offset >= 0 && offset < REG_OFFSET_DMA0)
                {
                    sHblankDmaRegActive[offset >> 1] = TRUE;
                    if (ch->is32 && offset + 2 < REG_OFFSET_DMA0)
                        sHblankDmaRegActive[(offset + 2) >> 1] = TRUE;
                }
                d += destStep;
            }
        }
    }
}

static inline void WriteScanlineDma16(u32 y, u32 addr, u16 val)
{
    if (addr >= REG_BASE && addr < REG_BASE + REG_OFFSET_DMA0)
    {
        sScanlineRegs[y][(addr - REG_BASE) >> 1] = val;
    }
    else if (sHasHblankPlttDma && addr >= PLTT && addr < PLTT + PLTT_SIZE)
    {
        u32 idx = (addr - PLTT) >> 1;
        sHblankPlttScratch[idx] = val;
        sScanlinePlttRgba[y][idx] = GbaColor(val);
    }
    else if (sHasHblankOamDma && addr >= OAM && addr < OAM + OAM_SIZE)
    {
        sHblankOam[y][(addr - OAM) >> 1] = val;
    }
}

static inline void WriteScanlineDma32(u32 y, u32 addr, u32 val)
{
    WriteScanlineDma16(y, addr, (u16)val);
    WriteScanlineDma16(y, addr + 2, (u16)(val >> 16));
}

static void BuildScanlineTables(void)
{
    const u16 *pltt = (const u16 *)PLTT;
    const u16 *oam = (const u16 *)OAM;
    u32 curSrc[4];
    u32 curDest[4];

    if (!sHasHblankCpuRegs)
    {
        for (u32 i = 0; i < GPU_REG_U16_COUNT; i++)
            sScanlineRegs[0][i] = ReadU16(REG_BASE + i * 2);
    }

    if (sHasHblankPlttDma)
    {
        for (u32 i = 0; i < PLTT_U16_COUNT; i++)
        {
            sHblankPlttScratch[i] = pltt[i];
            sScanlinePlttRgba[0][i] = GbaColor(pltt[i]);
        }
    }

    if (sHasHblankOamDma)
    {
        for (u32 i = 0; i < OAM_U16_COUNT; i++)
            sHblankOam[0][i] = oam[i];
    }

    for (u32 c = 0; c < 4; c++)
    {
        curSrc[c] = sHblankDmaChannels[c].src;
        curDest[c] = sHblankDmaChannels[c].dest;
    }

    for (u32 y = 1; y < DISPLAY_HEIGHT; y++)
    {
        if (!sHasHblankCpuRegs)
        {
            for (u32 i = 0; i < GPU_REG_U16_COUNT; i++)
                sScanlineRegs[y][i] = sScanlineRegs[y - 1][i];
        }

        if (sHasHblankPlttDma)
        {
            for (u32 i = 0; i < PLTT_U16_COUNT; i++)
                sScanlinePlttRgba[y][i] = sScanlinePlttRgba[y - 1][i];
        }

        if (sHasHblankOamDma)
        {
            for (u32 i = 0; i < OAM_U16_COUNT; i++)
                sHblankOam[y][i] = sHblankOam[y - 1][i];
        }

        if (!sHasHblankDma)
            continue;

        for (u32 c = 0; c < 4; c++)
        {
            const struct HblankDmaChannel *ch = &sHblankDmaChannels[c];
            u32 s;
            u32 d;

            if (!ch->active)
                continue;

            s = curSrc[c];
            d = curDest[c];
            for (u32 n = 0; n < ch->count; n++)
            {
                if (ch->is32)
                    WriteScanlineDma32(y, d, ReadU32(s));
                else
                    WriteScanlineDma16(y, d, ReadU16(s));
                s += ch->srcStep;
                d += ch->destStep;
            }
            curSrc[c] = s;
            if (!ch->destReload)
                curDest[c] = d;
        }
    }
}

static inline u16 ScanlineGpuReg(u32 offset, u8 y)
{
    if (sHasScanlineEffects && offset < REG_OFFSET_DMA0 && y < DISPLAY_HEIGHT)
        return sScanlineRegs[y][offset >> 1];

    return ReadU16(REG_BASE + offset);
}

static inline u32 ScanlineGpuReg32(u32 offset, u8 y)
{
    return (u32)ScanlineGpuReg(offset, y) | ((u32)ScanlineGpuReg(offset + 2, y) << 16);
}

static inline bool8 HblankRegModified(u32 offset)
{
    u32 idx = offset >> 1;
    return (sHasHblankDma && sHblankDmaRegActive[idx])
        || (sHasHblankCpuRegs && sHblankCpuModified[idx]);
}

static inline const u32 *ScanlinePalette(u32 y)
{
    return sHasHblankPlttDma ? sScanlinePlttRgba[y] : sPaletteRgba;
}

static void LoadWindowLine(u8 y, struct WindowLine *line)
{
    const u16 dispcnt = ScanlineGpuReg(REG_OFFSET_DISPCNT, y);
    const u16 windowsEnabled = dispcnt & 0xe000;
    const u16 winin = ScanlineGpuReg(REG_OFFSET_WININ, y);
    const u16 winout = ScanlineGpuReg(REG_OFFSET_WINOUT, y);

    line->win0Active = (dispcnt & 0x2000) && InWindowRange(y, ScanlineGpuReg(REG_OFFSET_WIN0V, y));
    line->win1Active = (dispcnt & 0x4000) && InWindowRange(y, ScanlineGpuReg(REG_OFFSET_WIN1V, y));
    line->objWinActive = (dispcnt & 0x8000) && (dispcnt & 0x1000);
    if (line->win0Active)
        line->win0h = ScanlineGpuReg(REG_OFFSET_WIN0H, y);
    if (line->win1Active)
        line->win1h = ScanlineGpuReg(REG_OFFSET_WIN1H, y);
    line->win0Mask = winin & WINDOW_ALL_LAYERS;
    line->win1Mask = (winin >> 8) & WINDOW_ALL_LAYERS;
    line->objWinMask = (winout >> 8) & WINDOW_ALL_LAYERS;
    line->outsideMask = windowsEnabled ? (winout & WINDOW_ALL_LAYERS) : WINDOW_ALL_LAYERS;
}

static u16 ObjTileOffset(u16 tileBase, u8 tileX, u8 tileY, u8 width, bool8 color256, bool8 mapping1d)
{
    if (mapping1d)
        return tileBase + tileY * (color256 ? width >> 2 : width >> 3) + tileX * (color256 ? 2 : 1);
    return tileBase + tileY * 32 + tileX * (color256 ? 2 : 1);
}

static inline u8 ObjColorIndex(u16 tileBase, u8 x, u8 y, u8 width, bool8 color256, bool8 mapping1d)
{
    const u8 *tiles = (const u8 *)(VRAM + 0x10000);
    const u16 tileOffset = ObjTileOffset(tileBase, x >> 3, y >> 3, width, color256, mapping1d);

    if (color256)
        return tiles[tileOffset * 32 + (y & 7) * 8 + (x & 7)];

    {
        const u8 packed = tiles[tileOffset * 32 + (y & 7) * 4 + ((x & 7) >> 1)];
        return x & 1 ? packed >> 4 : packed & 15;
    }
}

static inline bool8 ObjPixel(u16 tileBase, u8 x, u8 y, u8 width, bool8 color256, u8 palette, bool8 mapping1d, const u32 *objPalette, u32 *color)
{
    const u8 colorIndex = ObjColorIndex(tileBase, x, y, width, color256, mapping1d);

    if (!colorIndex)
        return FALSE;

    *color = objPalette[color256 ? colorIndex : palette * 16 + colorIndex];
    return TRUE;
}

static inline s32 MosaicFloor(s32 coord, u8 size)
{
    s32 rem;

    if (size <= 1)
        return coord;

    rem = coord % size;
    if (rem < 0)
        rem += size;
    return coord - rem;
}

static inline u32 ObjMosaicCoord(s32 origin, u32 localCoord, u8 mosaicSize)
{
    s32 screenCoord;
    s32 snapped;

    if (mosaicSize <= 1)
        return localCoord;

    screenCoord = origin + (s32)localCoord;
    snapped = MosaicFloor(screenCoord, mosaicSize);
    if (snapped < origin)
        snapped = origin;
    return (u32)(snapped - origin);
}

static void GetObjDimensions(u16 a0, u16 a1, u8 *w, u8 *h, s32 *ox, s32 *oy)
{
    static const u8 sizes[3][4][2] = {
        {{8, 8}, {16, 16}, {32, 32}, {64, 64}},
        {{16, 8}, {32, 8}, {32, 16}, {64, 32}},
        {{8, 16}, {8, 32}, {16, 32}, {32, 64}},
    };
    const u8 shape = (a0 >> 14) & 3;
    const u8 sizeIdx = (a1 >> 14) & 3;

    *w = sizes[shape][sizeIdx][0];
    *h = sizes[shape][sizeIdx][1];
    *ox = a1 & 511;
    *oy = a0 & 255;
    if (*ox >= 240)
        *ox -= 512;
    if (*oy >= 160)
        *oy -= 256;
}

static bool8 ObjPointOpaque(const u16 *oam, u32 index, s32 sx, s32 sy, bool8 mapping1d, u8 objH, u8 objV)
{
    const u16 a0 = oam[index * 4];
    const u16 a1 = oam[index * 4 + 1];
    const u16 a2 = oam[index * 4 + 2];
    const u8 affineMode = (a0 >> 8) & 3;
    const bool8 affine = affineMode & 1;
    const u8 shape = (a0 >> 14) & 3;
    const bool8 color256 = (a0 & 0x2000) != 0;
    const bool8 mosaic = (a0 & 0x1000) != 0;
    const u16 tileBase = a2 & 0x3ff;
    u8 w;
    u8 h;
    s32 ox;
    s32 oy;
    u16 drawW;
    u16 drawH;
    u32 lx;
    u32 ly;

    if (!affine && (a0 & 0x0200))
        return FALSE;
    if (shape == 3)
        return FALSE;

    GetObjDimensions(a0, a1, &w, &h, &ox, &oy);
    drawW = (affine && affineMode == 3) ? w * 2 : w;
    drawH = (affine && affineMode == 3) ? h * 2 : h;
    if (sx < ox || sx >= ox + (s32)drawW || sy < oy || sy >= oy + (s32)drawH)
        return FALSE;

    lx = (u32)(sx - ox);
    ly = (u32)(sy - oy);
    if (mosaic)
    {
        lx = ObjMosaicCoord(ox, lx, objH);
        ly = ObjMosaicCoord(oy, ly, objV);
    }

    if (affine)
    {
        const u16 *matrix = &oam[((a1 >> 9) & 31) * 16];
        const s16 pa = Signed16(matrix[3]);
        const s16 pb = Signed16(matrix[7]);
        const s16 pc = Signed16(matrix[11]);
        const s16 pd = Signed16(matrix[15]);
        const s32 dx = (s32)lx - (s32)(drawW / 2);
        const s32 dy = (s32)ly - (s32)(drawH / 2);
        const s32 px = ((pa * dx + pb * dy) >> 8) + (s32)(w / 2);
        const s32 py = ((pc * dx + pd * dy) >> 8) + (s32)(h / 2);

        if (px < 0 || py < 0 || px >= w || py >= h)
            return FALSE;
        return ObjColorIndex(tileBase, px, py, w, color256, mapping1d) != 0;
    }
    else
    {
        const u8 px = a1 & 0x1000 ? w - 1 - lx : lx;
        const u8 py = a1 & 0x2000 ? h - 1 - ly : ly;
        return ObjColorIndex(tileBase, px, py, w, color256, mapping1d) != 0;
    }
}

static bool8 ObjWinCoversPixel(u8 x, u8 y)
{
    const u16 dispcnt = ScanlineGpuReg(REG_OFFSET_DISPCNT, y);
    const bool8 mapping1d = (dispcnt & 0x40) != 0;
    const u16 mosaicReg = ScanlineGpuReg(REG_OFFSET_MOSAIC, y);
    const u8 objH = ((mosaicReg >> 8) & 15) + 1;
    const u8 objV = ((mosaicReg >> 12) & 15) + 1;
    const u16 *oam = sHasHblankOamDma ? sHblankOam[y] : (const u16 *)OAM;

    for (u32 i = 0; i < 128; i++)
    {
        if (((oam[i * 4] >> 10) & 3) != 2)
            continue;
        if (ObjPointOpaque(oam, i, x, y, mapping1d, objH, objV))
            return TRUE;
    }

    return FALSE;
}

static inline u8 WindowMaskAt(u8 x, u8 y, const struct WindowLine *line)
{
    if (line->win0Active && InWindowRange(x, line->win0h))
        return line->win0Mask;
    if (line->win1Active && InWindowRange(x, line->win1h))
        return line->win1Mask;
    if (line->objWinActive && ObjWinCoversPixel(x, y))
        return line->objWinMask;
    return line->outsideMask;
}

static u8 WindowMask(u8 x, u8 y)
{
    struct WindowLine line;

    LoadWindowLine(y, &line);
    return WindowMaskAt(x, y, &line);
}

static inline u32 ActiveBlendColor(u32 color, u8 layer, u32 pixel, bool8 effectsEnabled, u8 y, bool8 forceAlphaBlend)
{
    const struct BlendState *b = sHasScanlineEffects ? &sScanlineBlend[y] : &sBlend;

    // Semi-transparent OBJs always alpha-blend against valid 2nd targets regardless
    // of BLDCNT effect bits, 1st-target OBJ bit, or window color-effect enable.
    if (forceAlphaBlend && (b->destTargets & sLayerData[pixel]))
        return AlphaBlendColors(color, sWasmDisplayRgba[pixel], b->eva, b->evb);

    if (!effectsEnabled || !(b->sourceTargets & layer) || b->effect == 0)
        return color;

    if (b->effect != 1)
        return BrightnessColor(color, b->effect, sBlendEvy[y]);

    if (!(b->destTargets & sLayerData[pixel]))
        return color;

    return AlphaBlendColors(color, sWasmDisplayRgba[pixel], b->eva, b->evb);
}

// Callers guarantee x < DISPLAY_WIDTH and y < DISPLAY_HEIGHT.
static inline void PutPixel(u32 x, u32 y, u32 color, u8 layer, bool8 forceAlphaBlend)
{
    const u32 pixel = y * DISPLAY_WIDTH + x;
    const u8 mask = sWindowMasks[pixel];

    if (layer != LAYER_BACKDROP && !(mask & layer))
        return;

    sWasmDisplayRgba[pixel] = ActiveBlendColor(color, layer, pixel, mask & LAYER_BACKDROP, y, forceAlphaBlend);
    sLayerData[pixel] = layer;
}

// The browser build links no libc, so fills are written as loops.
static inline void FillBytes(u8 *dest, u8 value, u32 count)
{
    for (u32 i = 0; i < count; i++)
        dest[i] = value;
}

// Covers the same pixels as InWindowRange, including ranges that wrap.
static void FillWindowRange(u8 *masks, u16 range, u8 mask)
{
    const u32 rawStart = range >> 8;
    const u32 rawEnd = range & 0xff;
    const u32 start = rawStart > DISPLAY_WIDTH ? DISPLAY_WIDTH : rawStart;
    const u32 end = rawEnd > DISPLAY_WIDTH ? DISPLAY_WIDTH : rawEnd;

    if (rawStart <= rawEnd)
    {
        FillBytes(masks + start, mask, end - start);
    }
    else
    {
        FillBytes(masks + start, mask, DISPLAY_WIDTH - start);
        FillBytes(masks, mask, end);
    }
}

static void StampObjWinRow(const u16 *oam, u32 index, u32 y, bool8 mapping1d, u8 objH, u8 objV, u8 objWinMask)
{
    const u16 a0 = oam[index * 4];
    const u16 a1 = oam[index * 4 + 1];
    const u16 a2 = oam[index * 4 + 2];
    const u8 affineMode = (a0 >> 8) & 3;
    const bool8 affine = affineMode & 1;
    const u8 shape = (a0 >> 14) & 3;
    const bool8 color256 = (a0 & 0x2000) != 0;
    const bool8 mosaic = (a0 & 0x1000) != 0;
    const u16 tileBase = a2 & 0x3ff;
    u8 *masks = &sWindowMasks[y * DISPLAY_WIDTH];
    u8 w;
    u8 h;
    s32 ox;
    s32 oy;
    u16 drawW;
    u16 drawH;
    u32 ly;

    if (((a0 >> 10) & 3) != 2)
        return;
    if (!affine && (a0 & 0x0200))
        return;
    if (shape == 3)
        return;

    GetObjDimensions(a0, a1, &w, &h, &ox, &oy);
    drawW = (affine && affineMode == 3) ? w * 2 : w;
    drawH = (affine && affineMode == 3) ? h * 2 : h;
    if ((s32)y < oy || (s32)y >= oy + (s32)drawH)
        return;

    ly = (u32)((s32)y - oy);
    if (mosaic)
        ly = ObjMosaicCoord(oy, ly, objV);

    if (affine)
    {
        const u16 *matrix = &oam[((a1 >> 9) & 31) * 16];
        const s16 pa = Signed16(matrix[3]);
        const s16 pb = Signed16(matrix[7]);
        const s16 pc = Signed16(matrix[11]);
        const s16 pd = Signed16(matrix[15]);
        const s32 drawCx = drawW / 2;
        const s32 drawCy = drawH / 2;
        const s32 texCx = w / 2;
        const s32 texCy = h / 2;
        const s32 dy = (s32)ly - drawCy;

        for (u32 x = 0; x < drawW; x++)
        {
            const s32 sx = ox + (s32)x;
            u32 lx;
            s32 dx;
            s32 px;
            s32 py;

            if ((u32)sx >= DISPLAY_WIDTH)
                continue;
            lx = mosaic ? ObjMosaicCoord(ox, x, objH) : x;
            dx = (s32)lx - drawCx;
            px = ((pa * dx + pb * dy) >> 8) + texCx;
            py = ((pc * dx + pd * dy) >> 8) + texCy;
            if (px < 0 || py < 0 || px >= w || py >= h)
                continue;
            if (ObjColorIndex(tileBase, px, py, w, color256, mapping1d))
                masks[sx] = objWinMask;
        }
    }
    else
    {
        const u8 py = a1 & 0x2000 ? h - 1 - ly : ly;

        for (u32 x = 0; x < w; x++)
        {
            const s32 sx = ox + (s32)x;
            u32 lx;
            u8 px;

            if ((u32)sx >= DISPLAY_WIDTH)
                continue;
            lx = mosaic ? ObjMosaicCoord(ox, x, objH) : x;
            px = a1 & 0x1000 ? w - 1 - lx : lx;
            if (ObjColorIndex(tileBase, px, py, w, color256, mapping1d))
                masks[sx] = objWinMask;
        }
    }
}

static void StampObjWinMasks(void)
{
    for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
    {
        const struct WindowLine *line = &sLineWindowLines[y];
        u16 dispcnt;
        bool8 mapping1d;
        u16 mosaicReg;
        u8 objH;
        u8 objV;
        const u16 *oam;

        if (!line->objWinActive)
            continue;

        dispcnt = ScanlineGpuReg(REG_OFFSET_DISPCNT, y);
        mapping1d = (dispcnt & 0x40) != 0;
        mosaicReg = ScanlineGpuReg(REG_OFFSET_MOSAIC, y);
        objH = ((mosaicReg >> 8) & 15) + 1;
        objV = ((mosaicReg >> 12) & 15) + 1;
        oam = sHasHblankOamDma ? sHblankOam[y] : (const u16 *)OAM;

        for (u32 i = 0; i < 128; i++)
            StampObjWinRow(oam, i, y, mapping1d, objH, objV, line->objWinMask);
    }
}

static void ReadBlendState(u16 bldcnt, u16 alpha, struct BlendState *out)
{
    u8 eva = alpha & 0x1f;
    u8 evb = (alpha >> 8) & 0x1f;

    out->effect = (bldcnt >> 6) & 3;
    out->sourceTargets = bldcnt & WINDOW_ALL_LAYERS;
    out->destTargets = (bldcnt >> 8) & WINDOW_ALL_LAYERS;
    out->eva = eva > 16 ? 16 : eva;
    out->evb = evb > 16 ? 16 : evb;
}

static void FinalizeWindowRow(u32 y, const struct WindowLine *line)
{
    u8 *masks = &sWindowMasks[y * DISPLAY_WIDTH];
    u8 differing = 0;

    if (line->win1Active)
        FillWindowRange(masks, line->win1h, line->win1Mask);
    if (line->win0Active)
        FillWindowRange(masks, line->win0h, line->win0Mask);

    for (u32 x = 1; x < DISPLAY_WIDTH; x++)
        differing |= masks[x] ^ masks[0];
    sLineMasks[y] = masks[0];
    sLineMaskUniform[y] = !differing;
}

static void PrepareFrame(void)
{
    const u16 *pltt = (const u16 *)PLTT;
    bool8 anyObjWin = FALSE;

    RefreshHblankDmaGpuRegs();
    sHasScanlineEffects = sHasHblankCpuRegs || sHasHblankDma;

    if (sHasScanlineEffects)
    {
        BuildScanlineTables();
    }
    else
    {
        for (u32 i = 0; i < ARRAY_COUNT(sPaletteRgba); i++)
            sPaletteRgba[i] = GbaColor(pltt[i]);
        ReadBlendState(REG_BLDCNT, REG_BLDALPHA, &sBlend);
    }

    sBrightnessPaletteEvy = BLDY_NONE;
    sBrightnessPaletteEffect = 0;
    FillBytes(sTileSlots, TILE_SLOT_UNKNOWN, sizeof(sTileSlots));

    for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
    {
        struct WindowLine line;
        u8 *masks = &sWindowMasks[y * DISPLAY_WIDTH];

        LoadWindowLine(y, &line);
        sLineWindowLines[y] = line;
        anyObjWin |= line.objWinActive;
        FillBytes(masks, line.outsideMask, DISPLAY_WIDTH);

        if (sHasScanlineEffects)
        {
            ReadBlendState(ScanlineGpuReg(REG_OFFSET_BLDCNT, y),
                           ScanlineGpuReg(REG_OFFSET_BLDALPHA, y),
                           &sScanlineBlend[y]);
            if (sScanlineBlend[y].effect >= 2)
            {
                const u8 evy = ScanlineGpuReg(REG_OFFSET_BLDY, y) & 0x1f;
                sBlendEvy[y] = evy > 16 ? 16 : evy;
            }
        }
        else if (sBlend.effect >= 2)
        {
            const u8 evy = ReadU16(REG_BASE + REG_OFFSET_BLDY) & 0x1f;
            sBlendEvy[y] = evy > 16 ? 16 : evy;
        }
    }

    if (anyObjWin)
    {
        StampObjWinMasks();
        for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
            FinalizeWindowRow(y, &sLineWindowLines[y]);
    }
    else
    {
        for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
            FinalizeWindowRow(y, &sLineWindowLines[y]);
    }
}

static const u32 *BrightnessPalette(u8 effect, u8 evy)
{
    if (sBrightnessPaletteEvy != evy || sBrightnessPaletteEffect != effect)
    {
        for (u32 i = 0; i < ARRAY_COUNT(sPaletteRgba); i++)
            sBrightnessPaletteRgba[i] = BrightnessColor(sPaletteRgba[i], effect, evy);
        sBrightnessPaletteEvy = evy;
        sBrightnessPaletteEffect = effect;
    }

    return sBrightnessPaletteRgba;
}

enum
{
    LINE_HIDDEN,  // The window hides the layer on the whole line.
    LINE_DIRECT,  // Every pixel is a plain store from the returned palette.
    LINE_GENERAL, // Pixels need PutPixel's per-pixel window and blend checks.
};

// Decides once how a layer reaches a scanline. Alpha blending reads the
// pixel below, so it always takes the general path.
static u8 ResolveLine(u8 layer, u32 y, const u32 **palette)
{
    const u8 mask = sLineMasks[y];
    const struct BlendState *b = sHasScanlineEffects ? &sScanlineBlend[y] : &sBlend;
    const u32 *basePalette = ScanlinePalette(y);

    if (!sLineMaskUniform[y])
        return LINE_GENERAL;
    if (layer != LAYER_BACKDROP && !(mask & layer))
        return LINE_HIDDEN;

    *palette = basePalette;
    if (b->effect == 0 || !(b->sourceTargets & layer) || !(mask & LAYER_BACKDROP))
        return LINE_DIRECT;
    if (b->effect == 1)
        return LINE_GENERAL;
    if (sHasHblankPlttDma)
        return LINE_GENERAL;

    *palette = BrightnessPalette(b->effect, sBlendEvy[y]);
    return LINE_DIRECT;
}

static void ClearScreen(void)
{
    for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
    {
        const u32 *palette;

        if (ResolveLine(LAYER_BACKDROP, y, &palette) == LINE_DIRECT)
        {
            u32 *dest = &sWasmDisplayRgba[y * DISPLAY_WIDTH];

            for (u32 x = 0; x < DISPLAY_WIDTH; x++)
                dest[x] = palette[0];
            FillBytes(&sLayerData[y * DISPLAY_WIDTH], LAYER_BACKDROP, DISPLAY_WIDTH);
        }
        else
        {
            const u32 backdrop = ScanlinePalette(y)[0];
            for (u32 x = 0; x < DISPLAY_WIDTH; x++)
                PutPixel(x, y, backdrop, LAYER_BACKDROP, FALSE);
        }
    }
}

static inline u32 ReverseNibbles(u32 value)
{
    value = ((value >> 4) & 0x0f0f0f0f) | ((value & 0x0f0f0f0f) << 4);
    value = ((value >> 8) & 0x00ff00ff) | ((value & 0x00ff00ff) << 8);
    return (value >> 16) | (value << 16);
}

static inline u64 ReverseBytes(u64 value)
{
    value = ((value >> 8) & 0x00ff00ff00ff00ffULL) | ((value & 0x00ff00ff00ff00ffULL) << 8);
    value = ((value >> 16) & 0x0000ffff0000ffffULL) | ((value & 0x0000ffff0000ffffULL) << 16);
    return (value >> 32) | (value << 32);
}

// The tile-row plotters take color indices packed lowest-first in screen
// order, with zero for every pixel outside the run. A row with no
// transparent pixel is always a whole tile.
static inline void PlotTileRow4(u32 *dest, u8 *layers, u32 packed, const u32 *palette, u8 layer)
{
    if (!((packed - 0x11111111) & ~packed & 0x88888888))
    {
        for (u32 i = 0; i < 8; i++)
        {
            dest[i] = palette[(packed >> (i * 4)) & 15];
            layers[i] = layer;
        }
        return;
    }

    for (; packed; packed >>= 4, dest++, layers++)
    {
        if (packed & 15)
        {
            *dest = palette[packed & 15];
            *layers = layer;
        }
    }
}

static inline void PlotTileRow8(u32 *dest, u8 *layers, u64 packed, const u32 *palette, u8 layer)
{
    if (!((packed - 0x0101010101010101ULL) & ~packed & 0x8080808080808080ULL))
    {
        for (u32 i = 0; i < 8; i++)
        {
            dest[i] = palette[(packed >> (i * 8)) & 255];
            layers[i] = layer;
        }
        return;
    }

    for (; packed; packed >>= 8, dest++, layers++)
    {
        if (packed & 255)
        {
            *dest = palette[packed & 255];
            *layers = layer;
        }
    }
}

static void RenderBitmapMode3Row(u32 y, u16 bg2cnt, u16 mosaicReg)
{
    const u16 *vram = (const u16 *)VRAM;
    const bool8 mosaicOn = (bg2cnt & 0x0040) && ((mosaicReg & 0xff) != 0);
    const u8 bgH = mosaicOn ? (mosaicReg & 0xf) + 1 : 1;
    const u8 bgV = mosaicOn ? ((mosaicReg >> 4) & 0xf) + 1 : 1;
    const u32 my = bgV > 1 ? y - (y % bgV) : y;
    const u32 *linePalette;

    if (!mosaicOn && ResolveLine(LAYER_BG2, y, &linePalette) == LINE_DIRECT && !sHasScanlineEffects && sBlend.effect == 0)
    {
        const u16 *src = &vram[y * DISPLAY_WIDTH];
        u32 *dest = &sWasmDisplayRgba[y * DISPLAY_WIDTH];
        for (u32 x = 0; x < DISPLAY_WIDTH; x++)
            dest[x] = GbaColor(src[x]);
        FillBytes(&sLayerData[y * DISPLAY_WIDTH], LAYER_BG2, DISPLAY_WIDTH);
        return;
    }

    for (u32 x = 0; x < DISPLAY_WIDTH; x++)
    {
        const u32 mx = bgH > 1 ? x - (x % bgH) : x;
        PutPixel(x, y, GbaColor(vram[my * DISPLAY_WIDTH + mx]), LAYER_BG2, FALSE);
    }
}

static void RenderBitmapMode4Row(u32 y, u16 dispcnt, u16 bg2cnt, u16 mosaicReg)
{
    const u8 *vram = (const u8 *)VRAM + (dispcnt & 0x10 ? 0xA000 : 0);
    const bool8 mosaicOn = (bg2cnt & 0x0040) && ((mosaicReg & 0xff) != 0);
    const u8 bgH = mosaicOn ? (mosaicReg & 0xf) + 1 : 1;
    const u8 bgV = mosaicOn ? ((mosaicReg >> 4) & 0xf) + 1 : 1;
    const u32 my = bgV > 1 ? y - (y % bgV) : y;
    const u32 *pal = ScanlinePalette(y);

    for (u32 x = 0; x < DISPLAY_WIDTH; x++)
    {
        const u32 mx = bgH > 1 ? x - (x % bgH) : x;
        const u8 colorIndex = vram[my * DISPLAY_WIDTH + mx];
        if (colorIndex)
            PutPixel(x, y, pal[colorIndex], LAYER_BG2, FALSE);
    }
}

static void RenderBitmapMode5Row(u32 y, u16 dispcnt, u16 bg2cnt, u16 mosaicReg)
{
    const u16 *vram = (const u16 *)(VRAM + (dispcnt & 0x10 ? 0xA000 : 0));
    const bool8 mosaicOn = (bg2cnt & 0x0040) && ((mosaicReg & 0xff) != 0);
    const u8 bgH = mosaicOn ? (mosaicReg & 0xf) + 1 : 1;
    const u8 bgV = mosaicOn ? ((mosaicReg >> 4) & 0xf) + 1 : 1;
    const u32 my = bgV > 1 ? y - (y % bgV) : y;

    if (my >= 128)
        return;

    for (u32 x = 0; x < 160; x++)
    {
        const u32 mx = bgH > 1 ? x - (x % bgH) : x;
        if (mx < 160)
            PutPixel(x, y, GbaColor(vram[my * 160 + mx]), LAYER_BG2, FALSE);
    }
}

static bool8 TileSlotEmpty(u32 slot)
{
    if (sTileSlots[slot] == TILE_SLOT_UNKNOWN)
    {
        const u32 *words = (const u32 *)(VRAM + slot * TILE_SLOT_SIZE);
        u32 drawn = 0;

        for (u32 i = 0; i < TILE_SLOT_SIZE / 4; i++)
            drawn |= words[i];
        sTileSlots[slot] = drawn ? TILE_SLOT_DRAWN : TILE_SLOT_EMPTY;
    }

    return sTileSlots[slot] == TILE_SLOT_EMPTY;
}

// Returns one bit per map column whose tile draws anything. A 32-column map
// repeats its bits in the upper half, so rotating the result by the first
// visible column wraps the same way the map does.
static u64 DrawnTileColumns(const u16 *mapRow, u32 columns, u32 charSlot, bool8 color256)
{
    u64 drawn = 0;

    for (u32 column = 0; column < columns; column++)
    {
        const u16 tile = mapRow[(column >> 5) * 0x400 + (column & 31)] & 0x3ff;
        const u32 slot = charSlot + (color256 ? tile * 2 : tile);

        if (!TileSlotEmpty(slot) || (color256 && !TileSlotEmpty(slot + 1)))
            drawn |= 1ULL << column;
    }

    return columns == 32 ? drawn | (drawn << 32) : drawn;
}

static void RenderTextBg(u8 bg, s8 priority)
{
    const u8 *vram = (const u8 *)VRAM;
    const u32 cntOffset = REG_OFFSET_BG0CNT + bg * 2;
    const u32 hofsOffset = REG_OFFSET_BG0HOFS + bg * 4;
    const u8 layer = 1 << bg;
    const u16 *drawnRow = NULL;
    u16 drawnCnt = 0;
    u64 drawnColumns = 0;
    u16 cnt = ReadU16(REG_BASE + cntOffset);
    u16 mosaicReg = ReadU16(REG_BASE + REG_OFFSET_MOSAIC);
    const u8 *chars = vram + ((cnt >> 2) & 3) * 0x4000;
    const u8 *screen = vram + ((cnt >> 8) & 31) * 0x800;
    bool8 color256 = (cnt & 0x80) != 0;
    u8 size = (cnt >> 14) & 3;
    u16 width = size & 1 ? 512 : 256;
    u16 height = size & 2 ? 512 : 256;
    bool8 mosaicOn = (cnt & 0x0040) && ((mosaicReg & 0xff) != 0);
    u8 bgH = mosaicOn ? (mosaicReg & 0xf) + 1 : 1;
    u8 bgV = mosaicOn ? ((mosaicReg >> 4) & 0xf) + 1 : 1;
    u16 prevCnt = cnt;
    u16 prevMosaicReg = mosaicReg;

    for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
    {
        u16 hofs;
        u16 vofs;
        u16 sy;
        u8 rowBlock;
        const u16 *mapRow;
        const u32 *linePalette;
        u8 lineMode;

        if (sHasScanlineEffects)
        {
            const u16 lineDispcnt = ScanlineGpuReg(REG_OFFSET_DISPCNT, y);
            if (!(lineDispcnt & (0x100 << bg)))
                continue;
            cnt = ScanlineGpuReg(cntOffset, y);
            if (priority >= 0 && (cnt & 3) != priority)
                continue;
            mosaicReg = ScanlineGpuReg(REG_OFFSET_MOSAIC, y);
            if (cnt != prevCnt || mosaicReg != prevMosaicReg)
            {
                chars = vram + ((cnt >> 2) & 3) * 0x4000;
                screen = vram + ((cnt >> 8) & 31) * 0x800;
                color256 = (cnt & 0x80) != 0;
                size = (cnt >> 14) & 3;
                width = size & 1 ? 512 : 256;
                height = size & 2 ? 512 : 256;
                mosaicOn = (cnt & 0x0040) && ((mosaicReg & 0xff) != 0);
                bgH = mosaicOn ? (mosaicReg & 0xf) + 1 : 1;
                bgV = mosaicOn ? ((mosaicReg >> 4) & 0xf) + 1 : 1;
                prevCnt = cnt;
                prevMosaicReg = mosaicReg;
            }
        }

        lineMode = ResolveLine(layer, y, &linePalette);
        if (lineMode == LINE_HIDDEN)
            continue;

        if (mosaicOn)
        {
            const u32 my = bgV > 1 ? y - (y % bgV) : y;
            const u32 *basePalette = ScanlinePalette(y);

            hofs = ScanlineGpuReg(hofsOffset, my) & 511;
            vofs = ScanlineGpuReg(hofsOffset + 2, my) & 511;
            sy = (my + vofs) & (height - 1);
            rowBlock = sy >= 256 ? (size == 3 ? 2 : 1) : 0;
            mapRow = (const u16 *)(screen + rowBlock * 0x800 + ((sy & 255) >> 3) * 64);

            for (u32 x = 0; x < DISPLAY_WIDTH; x++)
            {
                const u32 mx = bgH > 1 ? x - (x % bgH) : x;
                const u16 sx = (mx + hofs) & (width - 1);
                const u16 entry = mapRow[(sx >> 8) * 0x400 + ((sx & 255) >> 3)];
                const u16 tile = entry & 0x3ff;
                const u8 px = entry & 0x400 ? 7 - (sx & 7) : sx & 7;
                const u8 py = entry & 0x800 ? 7 - (sy & 7) : sy & 7;

                if (color256)
                {
                    const u8 colorIndex = chars[tile * 64 + py * 8 + px];
                    if (colorIndex)
                        PutPixel(x, y, basePalette[colorIndex], layer, FALSE);
                }
                else
                {
                    const u8 packed = chars[tile * 32 + py * 4 + (px >> 1)];
                    const u8 colorIndex = px & 1 ? packed >> 4 : packed & 15;
                    if (colorIndex)
                        PutPixel(x, y, basePalette[((entry >> 12) & 15) * 16 + colorIndex], layer, FALSE);
                }
            }
            continue;
        }

        hofs = ScanlineGpuReg(hofsOffset, y) & 511;
        vofs = ScanlineGpuReg(hofsOffset + 2, y) & 511;
        sy = (y + vofs) & (height - 1);
        rowBlock = sy >= 256 ? (size == 3 ? 2 : 1) : 0;
        mapRow = (const u16 *)(screen + rowBlock * 0x800 + ((sy & 255) >> 3) * 64);

        // The eight scanlines that cross a map row share its drawn columns.
        if (mapRow != drawnRow || cnt != drawnCnt)
        {
            drawnColumns = DrawnTileColumns(mapRow, width >> 3, (chars - vram) / TILE_SLOT_SIZE, color256);
            drawnRow = mapRow;
            drawnCnt = cnt;
        }

        {
            const u32 slots = (DISPLAY_WIDTH + (hofs & 7) + 7) >> 3;
            u64 visible = (drawnColumns >> (hofs >> 3)) | (drawnColumns << ((64 - (hofs >> 3)) & 63));
            visible &= (1ULL << slots) - 1;

            // Each run stays inside one tile, so its map entry is read once.
            for (; visible; visible &= visible - 1)
            {
                const s32 tileX = __builtin_ctzll(visible) * 8 - (hofs & 7);
                const u32 x = tileX < 0 ? 0 : tileX;
                const u16 sx = (x + hofs) & (width - 1);
                const u16 entry = mapRow[(sx >> 8) * 0x400 + ((sx & 255) >> 3)];
                const u16 tile = entry & 0x3ff;
                const bool8 flipX = (entry & 0x400) != 0;
                const u8 py = entry & 0x800 ? 7 - (sy & 7) : sy & 7;
                u32 run = 8 - (sx & 7);

                if (run > DISPLAY_WIDTH - x)
                    run = DISPLAY_WIDTH - x;

                if (lineMode == LINE_DIRECT)
                {
                    u32 *dest = &sWasmDisplayRgba[y * DISPLAY_WIDTH + x];
                    u8 *layers = &sLayerData[y * DISPLAY_WIDTH + x];

                    if (color256)
                    {
                        const u8 *tileRow = chars + tile * 64 + py * 8;
                        u64 packed = 0;

                        for (u32 i = 0; i < 8; i++)
                            packed |= (u64)tileRow[i] << (i * 8);
                        if (flipX)
                            packed = ReverseBytes(packed);
                        packed >>= (sx & 7) * 8;
                        if (run < 8)
                            packed &= (1ULL << (run * 8)) - 1;
                        PlotTileRow8(dest, layers, packed, linePalette, layer);
                    }
                    else
                    {
                        const u8 *tileRow = chars + tile * 32 + py * 4;
                        u32 packed = tileRow[0] | (tileRow[1] << 8) | (tileRow[2] << 16) | ((u32)tileRow[3] << 24);

                        if (flipX)
                            packed = ReverseNibbles(packed);
                        packed >>= (sx & 7) * 4;
                        if (run < 8)
                            packed &= (1u << (run * 4)) - 1;
                        PlotTileRow4(dest, layers, packed, &linePalette[((entry >> 12) & 15) * 16], layer);
                    }
                }
                else
                {
                    const u32 *basePalette = ScanlinePalette(y);

                    if (color256)
                    {
                        const u8 *tileRow = chars + tile * 64 + py * 8;

                        for (u32 i = 0; i < run; i++)
                        {
                            const u8 px = flipX ? 7 - ((sx + i) & 7) : (sx + i) & 7;
                            const u8 colorIndex = tileRow[px];

                            if (colorIndex)
                                PutPixel(x + i, y, basePalette[colorIndex], layer, FALSE);
                        }
                    }
                    else
                    {
                        const u8 *tileRow = chars + tile * 32 + py * 4;
                        const u32 packed = tileRow[0] | (tileRow[1] << 8) | (tileRow[2] << 16) | ((u32)tileRow[3] << 24);
                        const u32 *palette = &basePalette[((entry >> 12) & 15) * 16];

                        for (u32 i = 0; packed && i < run; i++)
                        {
                            const u8 px = flipX ? 7 - ((sx + i) & 7) : (sx + i) & 7;
                            const u8 colorIndex = (packed >> (px * 4)) & 15;

                            if (colorIndex)
                                PutPixel(x + i, y, palette[colorIndex], layer, FALSE);
                        }
                    }
                }
            }
        }
    }
}

static void RenderAffineBg(u8 bg, s8 priority)
{
    static const u16 sizes[] = {128, 256, 512, 1024};
    const u8 *vram = (const u8 *)VRAM;
    const u32 cntOffset = REG_OFFSET_BG0CNT + bg * 2;
    const u8 reg = bg == 2 ? REG_OFFSET_BG2PA : REG_OFFSET_BG3PA;
    const u8 layer = 1 << bg;

    if (!sHasScanlineEffects)
    {
        const u16 cnt = ReadU16(REG_BASE + cntOffset);
        const u8 *chars = vram + ((cnt >> 2) & 3) * 0x4000;
        const u8 *screen = vram + ((cnt >> 8) & 31) * 0x800;
        const u16 size = sizes[(cnt >> 14) & 3];
        const bool8 wrap = (cnt & 0x2000) != 0;
        const s16 pa = Signed16(ReadU16(REG_BASE + reg));
        const s16 pb = Signed16(ReadU16(REG_BASE + reg + 2));
        const s16 pc = Signed16(ReadU16(REG_BASE + reg + 4));
        const s16 pd = Signed16(ReadU16(REG_BASE + reg + 6));
        const s32 refX = Signed28(Word(reg + 8));
        const s32 refY = Signed28(Word(reg + 12));
        const u16 mosaicReg = ReadU16(REG_BASE + REG_OFFSET_MOSAIC);
        const bool8 mosaicOn = (cnt & 0x0040) && ((mosaicReg & 0xff) != 0);
        const u8 bgH = mosaicOn ? (mosaicReg & 0xf) + 1 : 1;
        const u8 bgV = mosaicOn ? ((mosaicReg >> 4) & 0xf) + 1 : 1;

        for (s32 y = 0; y < DISPLAY_HEIGHT; y++)
        {
            const s32 my = bgV > 1 ? y - (y % bgV) : y;

            if (sLineMaskUniform[y] && !(sLineMasks[y] & layer))
                continue;

            for (s32 x = 0; x < DISPLAY_WIDTH; x++)
            {
                const s32 mx = bgH > 1 ? x - (x % bgH) : x;
                s32 sx = (refX + pa * mx + pb * my) >> 8;
                s32 sy = (refY + pc * mx + pd * my) >> 8;
                u16 tile;
                u8 colorIndex;

                if (wrap)
                {
                    sx &= size - 1;
                    sy &= size - 1;
                }
                else if (sx < 0 || sy < 0 || sx >= size || sy >= size)
                {
                    continue;
                }

                tile = screen[(sy >> 3) * (size >> 3) + (sx >> 3)];
                colorIndex = chars[tile * 64 + (sy & 7) * 8 + (sx & 7)];
                if (colorIndex)
                    PutPixel(x, y, sPaletteRgba[colorIndex], layer, FALSE);
            }
        }
        return;
    }

    {
        const bool8 refXWritten = HblankRegModified(reg + 8) || HblankRegModified(reg + 10);
        const bool8 refYWritten = HblankRegModified(reg + 12) || HblankRegModified(reg + 14);
        s32 curX = Signed28(ScanlineGpuReg32(reg + 8, 0));
        s32 curY = Signed28(ScanlineGpuReg32(reg + 12, 0));
        s16 prevPb = 0;
        s16 prevPd = 0;
        s32 mosaicX = curX;
        s32 mosaicY = curY;
        s16 mosaicPa = Signed16(ScanlineGpuReg(reg, 0));
        s16 mosaicPc = Signed16(ScanlineGpuReg(reg + 4, 0));

        for (s32 y = 0; y < DISPLAY_HEIGHT; y++)
        {
            const u16 lineDispcnt = ScanlineGpuReg(REG_OFFSET_DISPCNT, y);
            const u16 cnt = ScanlineGpuReg(cntOffset, y);
            const s16 pa = Signed16(ScanlineGpuReg(reg, y));
            const s16 pb = Signed16(ScanlineGpuReg(reg + 2, y));
            const s16 pc = Signed16(ScanlineGpuReg(reg + 4, y));
            const s16 pd = Signed16(ScanlineGpuReg(reg + 6, y));
            const u16 mosaicReg = ScanlineGpuReg(REG_OFFSET_MOSAIC, y);
            const bool8 mosaicOn = (cnt & 0x0040) && ((mosaicReg & 0xff) != 0);
            const u8 bgH = mosaicOn ? (mosaicReg & 0xf) + 1 : 1;
            const u8 bgV = mosaicOn ? ((mosaicReg >> 4) & 0xf) + 1 : 1;

            if (refXWritten)
                curX = Signed28(ScanlineGpuReg32(reg + 8, y));
            else if (y > 0)
                curX += prevPb;

            if (refYWritten)
                curY = Signed28(ScanlineGpuReg32(reg + 12, y));
            else if (y > 0)
                curY += prevPd;

            prevPb = pb;
            prevPd = pd;

            if (!mosaicOn || (y % bgV) == 0)
            {
                mosaicX = curX;
                mosaicY = curY;
                mosaicPa = pa;
                mosaicPc = pc;
            }

            if (!(lineDispcnt & (0x100 << bg)))
                continue;
            if (priority >= 0 && (cnt & 3) != priority)
                continue;
            if (sLineMaskUniform[y] && !(sLineMasks[y] & layer))
                continue;

            {
                const u8 *chars = vram + ((cnt >> 2) & 3) * 0x4000;
                const u8 *screen = vram + ((cnt >> 8) & 31) * 0x800;
                const u16 size = sizes[(cnt >> 14) & 3];
                const bool8 wrap = (cnt & 0x2000) != 0;
                const u32 *pal = ScanlinePalette(y);
                const s32 lineX = mosaicOn ? mosaicX : curX;
                const s32 lineY = mosaicOn ? mosaicY : curY;
                const s16 linePa = mosaicOn ? mosaicPa : pa;
                const s16 linePc = mosaicOn ? mosaicPc : pc;

                for (s32 x = 0; x < DISPLAY_WIDTH; x++)
                {
                    const s32 mx = bgH > 1 ? x - (x % bgH) : x;
                    s32 sx = (lineX + linePa * mx) >> 8;
                    s32 sy = (lineY + linePc * mx) >> 8;
                    u16 tile;
                    u8 colorIndex;

                    if (wrap)
                    {
                        sx &= size - 1;
                        sy &= size - 1;
                    }
                    else if (sx < 0 || sy < 0 || sx >= size || sy >= size)
                    {
                        continue;
                    }

                    tile = screen[(sy >> 3) * (size >> 3) + (sx >> 3)];
                    colorIndex = chars[tile * 64 + (sy & 7) * 8 + (sx & 7)];
                    if (colorIndex)
                        PutPixel(x, y, pal[colorIndex], layer, FALSE);
                }
            }
        }
    }
}

static u8 BgLayersForMode(u16 dispcnt, struct BgLayer *layers)
{
    const u8 mode = dispcnt & 7;
    u8 count = 0;

    for (u8 bg = 0; bg < 4; bg++)
    {
        if (!sHasScanlineEffects && !(dispcnt & (0x100 << bg)))
            continue;

        if (mode == 0)
        {
            layers[count].bg = bg;
            layers[count].type = 0;
            count++;
        }
        else if (mode == 1 && bg < 2)
        {
            layers[count].bg = bg;
            layers[count].type = 0;
            count++;
        }
        else if (mode == 1 && bg == 2)
        {
            layers[count].bg = bg;
            layers[count].type = 1;
            count++;
        }
        else if (mode == 2 && bg >= 2)
        {
            layers[count].bg = bg;
            layers[count].type = 1;
            count++;
        }
    }

    return count;
}

static void RenderBgLayer(u8 bg, u8 type, s8 priority)
{
    if (type)
        RenderAffineBg(bg, priority);
    else
        RenderTextBg(bg, priority);
}

static void RenderSpriteRow(const u16 *oam, u32 index, u32 screenY, bool8 mapping1d, u8 objH, u8 objV, const u32 *objPalette)
{
    const u16 a0 = oam[index * 4];
    const u16 a1 = oam[index * 4 + 1];
    const u16 a2 = oam[index * 4 + 2];
    const u8 affineMode = (a0 >> 8) & 3;
    const u8 objMode = (a0 >> 10) & 3;
    const bool8 forceAlphaBlend = objMode == 1;
    const bool8 affine = affineMode & 1;
    const u8 shape = (a0 >> 14) & 3;
    const bool8 color256 = (a0 & 0x2000) != 0;
    const bool8 mosaic = (a0 & 0x1000) != 0;
    const u8 palette = (a2 >> 12) & 15;
    const u16 tileBase = a2 & 0x3ff;
    u8 w;
    u8 h;
    s32 ox;
    s32 oy;
    u16 drawW;
    u16 drawH;
    u32 ly;
    u32 color;

    if (objMode >= 2)
        return;
    if (!affine && (a0 & 0x0200))
        return;
    if (shape == 3)
        return;

    GetObjDimensions(a0, a1, &w, &h, &ox, &oy);
    drawW = (affine && affineMode == 3) ? w * 2 : w;
    drawH = (affine && affineMode == 3) ? h * 2 : h;
    if ((s32)screenY < oy || (s32)screenY >= oy + (s32)drawH)
        return;

    ly = (u32)((s32)screenY - oy);
    if (mosaic)
        ly = ObjMosaicCoord(oy, ly, objV);

    if (affine)
    {
        const u16 *matrix = &oam[((a1 >> 9) & 31) * 16];
        const s16 pa = Signed16(matrix[3]);
        const s16 pb = Signed16(matrix[7]);
        const s16 pc = Signed16(matrix[11]);
        const s16 pd = Signed16(matrix[15]);
        const s32 drawCx = drawW / 2;
        const s32 drawCy = drawH / 2;
        const s32 texCx = w / 2;
        const s32 texCy = h / 2;
        const s32 dy = (s32)ly - drawCy;

        for (u32 x = 0; x < drawW; x++)
        {
            const s32 sx = ox + (s32)x;
            u32 lx;
            s32 dx;
            s32 px;
            s32 py;

            if ((u32)sx >= DISPLAY_WIDTH)
                continue;
            lx = mosaic ? ObjMosaicCoord(ox, x, objH) : x;
            dx = (s32)lx - drawCx;
            px = ((pa * dx + pb * dy) >> 8) + texCx;
            py = ((pc * dx + pd * dy) >> 8) + texCy;
            if (px < 0 || py < 0 || px >= w || py >= h)
                continue;
            if (ObjPixel(tileBase, px, py, w, color256, palette, mapping1d, objPalette, &color))
                PutPixel(sx, screenY, color, LAYER_OBJ, forceAlphaBlend);
        }
    }
    else
    {
        const u8 py = a1 & 0x2000 ? h - 1 - ly : ly;

        for (u32 x = 0; x < w; x++)
        {
            const s32 sx = ox + (s32)x;
            u32 lx;
            u8 px;

            if ((u32)sx >= DISPLAY_WIDTH)
                continue;
            lx = mosaic ? ObjMosaicCoord(ox, x, objH) : x;
            px = a1 & 0x1000 ? w - 1 - lx : lx;
            if (ObjPixel(tileBase, px, py, w, color256, palette, mapping1d, objPalette, &color))
                PutPixel(sx, screenY, color, LAYER_OBJ, forceAlphaBlend);
        }
    }
}

static void RenderSprites(u16 dispcnt, s8 priority)
{
    if (!sHasHblankOamDma && !sHasScanlineEffects)
    {
        const bool8 mapping1d = (dispcnt & 0x40) != 0;
        const u16 mosaicReg = ReadU16(REG_BASE + REG_OFFSET_MOSAIC);
        const u8 objH = ((mosaicReg >> 8) & 15) + 1;
        const u8 objV = ((mosaicReg >> 12) & 15) + 1;
        const u16 *oam = (const u16 *)OAM;
        const u32 *objPalette = &sPaletteRgba[256];

        if (!(dispcnt & 0x1000))
            return;

        for (s32 i = 127; i >= 0; i--)
        {
            const u16 a0 = oam[i * 4];
            const u16 a1 = oam[i * 4 + 1];
            const u16 a2 = oam[i * 4 + 2];
            const u8 affineMode = (a0 >> 8) & 3;
            const u8 objMode = (a0 >> 10) & 3;
            const bool8 affine = affineMode & 1;
            const u8 shape = (a0 >> 14) & 3;
            const u8 spritePriority = (a2 >> 10) & 3;
            u8 w;
            u8 h;
            s32 ox;
            s32 oy;
            u16 drawH;

            if (objMode >= 2)
                continue;
            if (!affine && (a0 & 0x0200))
                continue;
            if (shape == 3)
                continue;
            if (priority >= 0 && spritePriority != priority)
                continue;

            GetObjDimensions(a0, a1, &w, &h, &ox, &oy);
            drawH = (affine && affineMode == 3) ? h * 2 : h;
            for (u32 y = 0; y < drawH; y++)
            {
                const s32 sy = oy + (s32)y;
                if ((u32)sy < DISPLAY_HEIGHT)
                    RenderSpriteRow(oam, i, sy, mapping1d, objH, objV, objPalette);
            }
        }
        return;
    }

    if (sHasHblankOamDma)
    {
        for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
        {
            const u16 lineDispcnt = ScanlineGpuReg(REG_OFFSET_DISPCNT, y);
            const bool8 mapping1d = (lineDispcnt & 0x40) != 0;
            const u16 mosaicReg = ScanlineGpuReg(REG_OFFSET_MOSAIC, y);
            const u8 objH = ((mosaicReg >> 8) & 15) + 1;
            const u8 objV = ((mosaicReg >> 12) & 15) + 1;
            const u16 *oam = sHblankOam[y];
            const u32 *objPalette = &ScanlinePalette(y)[256];

            if (!(lineDispcnt & 0x1000))
                continue;

            for (s32 i = 127; i >= 0; i--)
            {
                const u8 spritePriority = (oam[i * 4 + 2] >> 10) & 3;
                if (priority >= 0 && spritePriority != priority)
                    continue;
                RenderSpriteRow(oam, i, y, mapping1d, objH, objV, objPalette);
            }
        }
        return;
    }

    {
        const u16 *oam = (const u16 *)OAM;
        for (s32 i = 127; i >= 0; i--)
        {
            const u16 a0 = oam[i * 4];
            const u16 a1 = oam[i * 4 + 1];
            const u16 a2 = oam[i * 4 + 2];
            const u8 affineMode = (a0 >> 8) & 3;
            const u8 objMode = (a0 >> 10) & 3;
            const bool8 affine = affineMode & 1;
            const u8 shape = (a0 >> 14) & 3;
            const u8 spritePriority = (a2 >> 10) & 3;
            u8 w;
            u8 h;
            s32 ox;
            s32 oy;
            u16 drawH;

            if (objMode >= 2)
                continue;
            if (!affine && (a0 & 0x0200))
                continue;
            if (shape == 3)
                continue;
            if (priority >= 0 && spritePriority != priority)
                continue;

            GetObjDimensions(a0, a1, &w, &h, &ox, &oy);
            drawH = (affine && affineMode == 3) ? h * 2 : h;
            for (u32 y = 0; y < drawH; y++)
            {
                const s32 sy = oy + (s32)y;
                u16 lineDispcnt;
                u16 mosaicReg;

                if ((u32)sy >= DISPLAY_HEIGHT)
                    continue;
                lineDispcnt = ScanlineGpuReg(REG_OFFSET_DISPCNT, sy);
                if (!(lineDispcnt & 0x1000))
                    continue;
                mosaicReg = ScanlineGpuReg(REG_OFFSET_MOSAIC, sy);
                RenderSpriteRow(oam, i, sy, (lineDispcnt & 0x40) != 0,
                                ((mosaicReg >> 8) & 15) + 1, ((mosaicReg >> 12) & 15) + 1,
                                &ScanlinePalette(sy)[256]);
            }
        }
    }
}

static void RenderBitmapMode(u16 dispcnt, u8 mode)
{
    ClearScreen();

    for (s8 priority = 3; priority >= 0; priority--)
    {
        for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
        {
            const u16 lineDispcnt = ScanlineGpuReg(REG_OFFSET_DISPCNT, y);
            const u16 bg2cnt = ScanlineGpuReg(REG_OFFSET_BG2CNT, y);
            const u16 mosaicReg = ScanlineGpuReg(REG_OFFSET_MOSAIC, y);

            if (!(lineDispcnt & DISPCNT_BG2_ON) || (bg2cnt & 3) != priority)
                continue;

            if (mode == 3)
                RenderBitmapMode3Row(y, bg2cnt, mosaicReg);
            else if (mode == 4)
                RenderBitmapMode4Row(y, lineDispcnt, bg2cnt, mosaicReg);
            else
                RenderBitmapMode5Row(y, lineDispcnt, bg2cnt, mosaicReg);
        }
        RenderSprites(dispcnt, priority);
    }
}

static void RenderTiled(u16 dispcnt)
{
    struct BgLayer layers[4];
    const u8 count = BgLayersForMode(dispcnt, layers);

    ClearScreen();
    for (s8 priority = 3; priority >= 0; priority--)
    {
        for (s8 i = (s8)count - 1; i >= 0; i--)
        {
            const u8 bg = layers[i].bg;
            if (sHasScanlineEffects || (ReadU16(REG_BASE + REG_OFFSET_BG0CNT + bg * 2) & 3) == priority)
                RenderBgLayer(bg, layers[i].type, priority);
        }
        RenderSprites(dispcnt, priority);
    }
}

void WasmRefreshHblankDmaGpuRegs(void)
{
    RefreshHblankDmaGpuRegs();
}

u32 WasmWindowMask(u32 x, u32 y)
{
    return WindowMask(x, y);
}

u32 WasmHblankDmaGpuRegActive(u32 offset)
{
    return offset < REG_OFFSET_DMA0 && sHblankDmaRegActive[offset >> 1];
}

void WasmRenderFrame(void)
{
    const u16 dispcnt = REG_DISPCNT;
    const u8 mode = dispcnt & 7;

    RefreshHblankDmaGpuRegs();
    if (!sHasHblankCpuRegs && !sHasHblankDma && (dispcnt & DISPCNT_FORCED_BLANK))
    {
        const u32 white = PackRgba(255, 255, 255);
        for (u32 i = 0; i < DISPLAY_PIXELS; i++)
            sWasmDisplayRgba[i] = white;
        FillBytes(sLayerData, LAYER_BACKDROP, DISPLAY_PIXELS);
        return;
    }

    PrepareFrame();
    if (mode >= 3 && mode <= 5)
        RenderBitmapMode(dispcnt, mode);
    else
        RenderTiled(dispcnt);

    if (sHasScanlineEffects)
    {
        const u32 white = PackRgba(255, 255, 255);
        for (u32 y = 0; y < DISPLAY_HEIGHT; y++)
        {
            if (ScanlineGpuReg(REG_OFFSET_DISPCNT, y) & DISPCNT_FORCED_BLANK)
            {
                u32 *dest = &sWasmDisplayRgba[y * DISPLAY_WIDTH];
                for (u32 x = 0; x < DISPLAY_WIDTH; x++)
                    dest[x] = white;
            }
        }
    }
}

u8 *WasmDisplayBuffer(void)
{
    return (u8 *)sWasmDisplayRgba;
}

u32 WasmDisplayBufferSize(void)
{
    return sizeof(sWasmDisplayRgba);
}

#endif // WASM
