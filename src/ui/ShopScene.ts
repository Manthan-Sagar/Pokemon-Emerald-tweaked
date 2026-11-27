import { MAX_ITEM_QUANTITY, addItem, consumeItem, getItemCount } from '../core';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type ItemData,
} from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawPixelText,
  drawScrollArrows,
  drawWindow,
  wrapPixelText,
} from './primitives';
import { getItemDisplayName, safePlayBgm, safePlaySfx, type UiContext } from './types';

export interface ShopScenePayload {
  items?: string[];
  shopName?: string;
  onClose?: () => void;
}

const MODE_MENU_OPTIONS = ['BUY', 'SELL', 'SEE YA!'] as const;

/** Poké Mart Shop Scene supporting Buy & Sell with live quantity selector and wallet validation. */
export class ShopScene implements GameScene<'shop'> {
  readonly mode = 'shop' as const;

  private readonly context: UiContext;
  private readonly messageOverlay: DialogueOverlay;
  private stockItemIds: string[] = [];
  private shopName = 'POKé MART';
  private phase: 'menu' | 'buy' | 'buy_qty' | 'sell' | 'sell_qty' = 'menu';
  private menuCursor = 0;
  private listCursor = 0;
  private scrollOffset = 0;
  private quantity = 1;
  private timerMs = 0;
  private onClose?: () => void;

  private static readonly VISIBLE_ROWS = 6;

  constructor(context: UiContext) {
    this.context = context;
    this.messageOverlay = new DialogueOverlay(context);
  }

  enter(payload?: ShopScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    const p =
      payload && typeof payload === 'object' ? (payload as ShopScenePayload) : {};
    this.stockItemIds = p.items ? [...p.items] : [];
    this.shopName = p.shopName ?? 'POKé MART';
    this.onClose = p.onClose;
    this.phase = 'menu';
    this.menuCursor = 0;
    this.listCursor = 0;
    this.scrollOffset = 0;
    this.quantity = 1;
    this.timerMs = 0;
    this.messageOverlay.close();
    safePlayBgm(this.context, 'shop');
  }

  exit(): void {
    this.messageOverlay.close();
  }

  getPhase(): 'menu' | 'buy' | 'buy_qty' | 'sell' | 'sell_qty' {
    return this.phase;
  }

  getMenuCursor(): number {
    return this.menuCursor;
  }

  getListCursor(): number {
    return this.listCursor;
  }

  getQuantity(): number {
    return this.quantity;
  }

  getSellableEntries(): { itemId: string; quantity: number; data: ItemData }[] {
    const save = this.context.getSaveState();
    if (!save) return [];
    const list: { itemId: string; quantity: number; data: ItemData }[] = [];
    for (const [itemId, qty] of Object.entries(save.bag)) {
      if (qty <= 0) continue;
      const item = this.context.data.getItem(itemId);
      if (!item || item.pocket === 'key_items' || item.sellPrice <= 0) continue;
      list.push({ itemId, quantity: qty, data: item });
    }
    return list;
  }

  private clampListScroll(totalRows: number): void {
    if (this.listCursor >= totalRows) {
      this.listCursor = Math.max(0, totalRows - 1);
    }
    if (this.listCursor < this.scrollOffset) {
      this.scrollOffset = this.listCursor;
    } else if (this.listCursor >= this.scrollOffset + ShopScene.VISIBLE_ROWS) {
      this.scrollOffset = this.listCursor - ShopScene.VISIBLE_ROWS + 1;
    }
  }

  private close(): void {
    safePlaySfx(this.context, 'cancel');
    if (this.onClose) {
      this.onClose();
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  private updateMenu(input: InputState): void {
    if (input.justPressed.up) {
      this.menuCursor =
        (this.menuCursor + MODE_MENU_OPTIONS.length - 1) % MODE_MENU_OPTIONS.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.menuCursor = (this.menuCursor + 1) % MODE_MENU_OPTIONS.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.a) {
      const choice = MODE_MENU_OPTIONS[this.menuCursor];
      if (choice === 'BUY') {
        safePlaySfx(this.context, 'confirm');
        this.listCursor = 0;
        this.scrollOffset = 0;
        this.phase = 'buy';
      } else if (choice === 'SELL') {
        const sellables = this.getSellableEntries();
        if (sellables.length === 0) {
          safePlaySfx(this.context, 'bump');
          this.messageOverlay.open(["You don't have anything to sell!"], {
            textSpeed: 'fast',
          });
        } else {
          safePlaySfx(this.context, 'confirm');
          this.listCursor = 0;
          this.scrollOffset = 0;
          this.phase = 'sell';
        }
      } else {
        this.close();
      }
      return;
    }
    if (input.justPressed.b) {
      this.close();
    }
  }

  private getMaxBuyQty(item: ItemData): number {
    const save = this.context.getSaveState();
    if (!save || item.price <= 0) return 0;
    const owned = getItemCount(save, item.id);
    const bagRoom = Math.max(0, MAX_ITEM_QUANTITY - owned);
    const affordable = Math.floor(save.money / item.price);
    return Math.min(99, bagRoom, affordable);
  }

  private updateBuyList(input: InputState): void {
    const totalRows = this.stockItemIds.length + 1;
    if (input.justPressed.up) {
      this.listCursor = (this.listCursor + totalRows - 1) % totalRows;
      this.clampListScroll(totalRows);
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.listCursor = (this.listCursor + 1) % totalRows;
      this.clampListScroll(totalRows);
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.b) {
      safePlaySfx(this.context, 'cancel');
      this.phase = 'menu';
      return;
    }
    if (input.justPressed.a) {
      if (this.listCursor >= this.stockItemIds.length) {
        safePlaySfx(this.context, 'cancel');
        this.phase = 'menu';
        return;
      }
      const itemId = this.stockItemIds[this.listCursor];
      const item = this.context.data.getItem(itemId);
      if (!item) return;
      const maxQty = this.getMaxBuyQty(item);
      if (maxQty <= 0) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(["You don't have enough money!"], {
          textSpeed: 'fast',
        });
        return;
      }
      safePlaySfx(this.context, 'confirm');
      this.quantity = 1;
      this.phase = 'buy_qty';
    }
  }

  private updateBuyQty(input: InputState): void {
    const itemId = this.stockItemIds[this.listCursor];
    const item = this.context.data.getItem(itemId);
    const save = this.context.getSaveState();
    if (!item || !save) {
      this.phase = 'buy';
      return;
    }
    const maxQty = Math.max(1, this.getMaxBuyQty(item));

    if (input.justPressed.up) {
      this.quantity = this.quantity >= maxQty ? 1 : this.quantity + 1;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.quantity = this.quantity <= 1 ? maxQty : this.quantity - 1;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.right) {
      this.quantity = Math.min(maxQty, this.quantity + 10);
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.left) {
      this.quantity = Math.max(1, this.quantity - 10);
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.b) {
      safePlaySfx(this.context, 'cancel');
      this.phase = 'buy';
      return;
    }
    if (input.justPressed.a) {
      const totalCost = item.price * this.quantity;
      if (save.money < totalCost) {
        safePlaySfx(this.context, 'bump');
        this.phase = 'buy';
        return;
      }
      save.money -= totalCost;
      addItem(save, item.id, this.quantity);
      safePlaySfx(this.context, 'item_get');
      const name = getItemDisplayName(item.id, this.context.data);
      this.phase = 'buy';
      this.messageOverlay.open(
        [`Here you are! Purchased ${this.quantity} ${name}. Thank you!`],
        { textSpeed: 'fast', instant: true },
      );
    }
  }

  private updateSellList(input: InputState): void {
    const sellables = this.getSellableEntries();
    const totalRows = sellables.length + 1;
    if (input.justPressed.up) {
      this.listCursor = (this.listCursor + totalRows - 1) % totalRows;
      this.clampListScroll(totalRows);
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.listCursor = (this.listCursor + 1) % totalRows;
      this.clampListScroll(totalRows);
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.b) {
      safePlaySfx(this.context, 'cancel');
      this.phase = 'menu';
      return;
    }
    if (input.justPressed.a) {
      if (this.listCursor >= sellables.length) {
        safePlaySfx(this.context, 'cancel');
        this.phase = 'menu';
        return;
      }
      safePlaySfx(this.context, 'confirm');
      this.quantity = 1;
      this.phase = 'sell_qty';
    }
  }

  private updateSellQty(input: InputState): void {
    const sellables = this.getSellableEntries();
    const entry = sellables[this.listCursor];
    const save = this.context.getSaveState();
    if (!entry || !save) {
      this.phase = 'sell';
      return;
    }
    const maxQty = entry.quantity;

    if (input.justPressed.up) {
      this.quantity = this.quantity >= maxQty ? 1 : this.quantity + 1;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.quantity = this.quantity <= 1 ? maxQty : this.quantity - 1;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.right) {
      this.quantity = Math.min(maxQty, this.quantity + 10);
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.left) {
      this.quantity = Math.max(1, this.quantity - 10);
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.b) {
      safePlaySfx(this.context, 'cancel');
      this.phase = 'sell';
      return;
    }
    if (input.justPressed.a) {
      const gain = entry.data.sellPrice * this.quantity;
      if (!consumeItem(save, entry.itemId, this.quantity)) {
        safePlaySfx(this.context, 'bump');
        this.phase = 'sell';
        return;
      }
      save.money += gain;
      safePlaySfx(this.context, 'confirm');
      const name = getItemDisplayName(entry.itemId, this.context.data);
      this.phase = 'sell';
      this.clampListScroll(this.getSellableEntries().length + 1);
      this.messageOverlay.open([`Turned over ${this.quantity} ${name} for $${gain}.`], {
        textSpeed: 'fast',
      });
    }
  }

  update(dtMs: number, input: InputState): void {
    this.timerMs += dtMs;

    if (this.messageOverlay.isActive()) {
      this.messageOverlay.update(dtMs, input);
      return;
    }

    switch (this.phase) {
      case 'menu':
        this.updateMenu(input);
        break;
      case 'buy':
        this.updateBuyList(input);
        break;
      case 'buy_qty':
        this.updateBuyQty(input);
        break;
      case 'sell':
        this.updateSellList(input);
        break;
      case 'sell_qty':
        this.updateSellQty(input);
        break;
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const save = this.context.getSaveState();
    const money = save?.money ?? 0;

    ctx.fillStyle = '#245888';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    // Top wallet & shop bar
    drawWindow(ctx, 4, 4, 134, 24, { style: 'emerald' });
    drawPixelText(ctx, this.shopName.toUpperCase(), 12, 12, {
      color: EMERALD_PALETTE.emeraldDeep,
    });
    drawWindow(ctx, 140, 4, 96, 24, { style: 'hud' });
    drawPixelText(ctx, `MONEY $${money}`, 228, 12, {
      color: EMERALD_PALETTE.textDark,
      align: 'right',
    });

    if (this.phase === 'menu') {
      drawWindow(ctx, 4, 32, 92, 54, { style: 'standard' });
      for (let i = 0; i < MODE_MENU_OPTIONS.length; i++) {
        const y = 40 + i * 15;
        if (i === this.menuCursor) drawCursorArrow(ctx, 10, y);
        drawPixelText(ctx, MODE_MENU_OPTIONS[i], 20, y, {
          color: EMERALD_PALETTE.textDark,
        });
      }

      drawWindow(ctx, 4, 112, 232, 44, { style: 'standard' });
      drawPixelText(ctx, 'Welcome to our POKé MART!', 14, 122, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, 'How may I serve you?', 14, 136, {
        color: EMERALD_PALETTE.textDark,
      });
      if (this.messageOverlay.isActive()) {
        this.messageOverlay.render(ctx);
      }
      return;
    }

    const isBuy = this.phase === 'buy' || this.phase === 'buy_qty';
    const sellables = isBuy ? [] : this.getSellableEntries();
    const totalRows = (isBuy ? this.stockItemIds.length : sellables.length) + 1;

    drawWindow(ctx, 4, 30, 232, 84, { style: 'standard' });
    const end = Math.min(totalRows, this.scrollOffset + ShopScene.VISIBLE_ROWS);
    let highlightedDesc = '';
    let highlightedOwned = 0;

    for (let i = this.scrollOffset; i < end; i++) {
      const ry = 37 + (i - this.scrollOffset) * 12;
      const selected = i === this.listCursor;
      if (selected) {
        drawCursorArrow(ctx, 10, ry);
      }

      if (isBuy && i < this.stockItemIds.length) {
        const itemId = this.stockItemIds[i];
        const item = this.context.data.getItem(itemId);
        const label = getItemDisplayName(itemId, this.context.data).slice(0, 16);
        drawPixelText(ctx, label, 20, ry, {
          color: selected ? EMERALD_PALETTE.textBlue : EMERALD_PALETTE.textDark,
        });
        drawPixelText(ctx, `$${item?.price ?? 0}`, 220, ry, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });
        if (selected && item) {
          highlightedDesc = item.description;
          highlightedOwned = save ? getItemCount(save, item.id) : 0;
        }
      } else if (!isBuy && i < sellables.length) {
        const entry = sellables[i];
        const label = getItemDisplayName(entry.itemId, this.context.data).slice(0, 14);
        drawPixelText(ctx, `${label} x${entry.quantity}`, 20, ry, {
          color: selected ? EMERALD_PALETTE.textBlue : EMERALD_PALETTE.textDark,
        });
        drawPixelText(ctx, `$${entry.data.sellPrice}`, 220, ry, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });
        if (selected) {
          highlightedDesc = entry.data.description;
          highlightedOwned = entry.quantity;
        }
      } else {
        drawPixelText(ctx, 'CANCEL', 20, ry, { color: EMERALD_PALETTE.textRed });
        if (selected) highlightedDesc = 'Return to mart options.';
      }
    }

    drawScrollArrows(
      ctx,
      224,
      36,
      102,
      this.scrollOffset > 0,
      end < totalRows,
      this.timerMs,
    );

    // Bottom description + owned count
    drawWindow(ctx, 4, 116, 232, 40, { style: 'emerald', fill: '#f8f8f4' });
    const descLines = wrapPixelText(highlightedDesc, 33);
    drawPixelText(ctx, descLines[0] ?? '', 12, 121, {
      color: EMERALD_PALETTE.textDark,
    });
    drawPixelText(ctx, descLines[1] ?? '', 12, 132, {
      color: EMERALD_PALETTE.textDark,
    });
    drawPixelText(ctx, `IN BAG: ${highlightedOwned}`, 226, 142, {
      color: EMERALD_PALETTE.emeraldDeep,
      align: 'right',
    });

    // Quantity popup
    if (this.phase === 'buy_qty' || this.phase === 'sell_qty') {
      const unitPrice = isBuy
        ? (this.context.data.getItem(this.stockItemIds[this.listCursor])?.price ?? 0)
        : (sellables[this.listCursor]?.data.sellPrice ?? 0);
      const total = unitPrice * this.quantity;
      drawWindow(ctx, 134, 72, 102, 40, { style: 'hud' });
      drawPixelText(
        ctx,
        `x${this.quantity.toString().padStart(2, '0')}`,
        144,
        82,
        { color: EMERALD_PALETTE.textDark },
      );
      drawPixelText(
        ctx,
        `${isBuy ? '' : '+'}$${total}`,
        228,
        82,
        { color: EMERALD_PALETTE.textBlue, align: 'right' },
      );
      drawPixelText(ctx, 'A:OK B:NO', 185, 96, {
        color: EMERALD_PALETTE.borderMid,
        align: 'center',
      });
    }

    if (this.messageOverlay.isActive()) {
      this.messageOverlay.render(ctx);
    }
  }
}
