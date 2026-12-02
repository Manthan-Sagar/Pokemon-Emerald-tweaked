import { consumeItem } from '../core';
import { canDrawEmeraldImage, getEmeraldAsset } from '../render/emeraldAssets';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type ItemData,
  type ItemPocket,
  type PokemonInstance,
  type SpeciesData,
} from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import { MoveLearnScene } from './MoveLearnScene';
import { PartyScene } from './PartyScene';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawFallbackItemIcon,
  drawPixelText,
  drawScrollArrows,
  drawWindow,
  wrapPixelText,
} from './primitives';
import {
  getItemDisplayName,
  getMoveDisplayName,
  getPokemonDisplayName,
  safePlaySfx,
  type UiContext,
} from './types';

export const BAG_POCKETS: readonly ItemPocket[] = [
  'items',
  'pokeballs',
  'tms_hms',
  'berries',
  'key_items',
];

const POCKET_TITLES: Record<ItemPocket, string> = {
  items: 'ITEMS',
  pokeballs: 'POKé BALLS',
  tms_hms: 'TMs & HMs',
  berries: 'BERRIES',
  key_items: 'KEY ITEMS',
};

export interface BagScenePayload {
  mode?: 'overworld' | 'battle';
  initialPocket?: ItemPocket;
  party?: PokemonInstance[];
  activePartyIndices?: number[];
  canCatch?: boolean;
  reservedItems?: Record<string, number>;
  onUseInBattle?: (itemId: string, targetPartyIndex?: number) => void;
  onClose?: () => void;
}

export interface BagSlotView {
  itemId: string;
  quantity: number;
  data?: ItemData;
}

/** Gen 3 Emerald 5-Pocket Bag Menu with Left/Right pocket switching and Use/Give/Cancel actions. */
export class BagScene implements GameScene<'bag'> {
  readonly mode = 'bag' as const;

  private readonly context: UiContext;
  private readonly messageOverlay: DialogueOverlay;
  private readonly partySubScene: PartyScene;
  private readonly moveLearnSubScene: MoveLearnScene;
  private bagMode: 'overworld' | 'battle' = 'overworld';
  private pocketIndex = 0;
  private cursorIndex = 0;
  private scrollOffset = 0;
  private actionOpen = false;
  private actionOptions: string[] = [];
  private actionCursor = 0;
  private partyOpen = false;
  private moveLearnOpen = false;
  private timerMs = 0;
  private payload: BagScenePayload = {};

  private static readonly VISIBLE_ROWS = 6;

  constructor(context: UiContext) {
    this.context = context;
    this.messageOverlay = new DialogueOverlay(context);
    this.partySubScene = new PartyScene(context);
    this.moveLearnSubScene = new MoveLearnScene(context);
  }

  enter(payload?: BagScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    this.payload =
      payload && typeof payload === 'object' ? (payload as BagScenePayload) : {};
    this.bagMode = this.payload.mode ?? 'overworld';
    const initialIdx = this.payload.initialPocket
      ? BAG_POCKETS.indexOf(this.payload.initialPocket)
      : 0;
    this.pocketIndex = initialIdx >= 0 ? initialIdx : 0;
    this.cursorIndex = 0;
    this.scrollOffset = 0;
    this.actionOpen = false;
    this.actionOptions = [];
    this.actionCursor = 0;
    this.partyOpen = false;
    this.moveLearnOpen = false;
    this.timerMs = 0;
    this.messageOverlay.close();
  }

  exit(): void {
    this.messageOverlay.close();
    this.partyOpen = false;
    this.moveLearnOpen = false;
  }

  getActivePocket(): ItemPocket {
    return BAG_POCKETS[this.pocketIndex];
  }

  getPocketIndex(): number {
    return this.pocketIndex;
  }

  getCursorIndex(): number {
    return this.cursorIndex;
  }

  isActionMenuOpen(): boolean {
    return this.actionOpen;
  }

  getItemsInPocket(pocket: ItemPocket = this.getActivePocket()): BagSlotView[] {
    const save = this.context.getSaveState();
    if (!save) return [];
    const entries: BagSlotView[] = [];
    for (const [itemId, qty] of Object.entries(save.bag)) {
      const reserved =
        this.bagMode === 'battle'
          ? (this.payload.reservedItems?.[itemId] ?? 0)
          : 0;
      const effectiveQty = qty - reserved;
      if (effectiveQty <= 0) continue;
      const data = this.context.data.getItem(itemId);
      const itemPocket: ItemPocket = data?.pocket ?? 'items';
      if (itemPocket === pocket) {
        entries.push({ itemId, quantity: effectiveQty, data });
      }
    }
    return entries;
  }

  private clampCursor(): void {
    const entries = this.getItemsInPocket();
    const maxIdx = entries.length; // last row is CLOSE BAG
    if (this.cursorIndex > maxIdx) {
      this.cursorIndex = maxIdx;
    }
    if (this.cursorIndex < this.scrollOffset) {
      this.scrollOffset = this.cursorIndex;
    } else if (this.cursorIndex >= this.scrollOffset + BagScene.VISIBLE_ROWS) {
      this.scrollOffset = this.cursorIndex - BagScene.VISIBLE_ROWS + 1;
    }
  }

  private switchPocket(delta: -1 | 1): void {
    this.pocketIndex =
      (this.pocketIndex + delta + BAG_POCKETS.length) % BAG_POCKETS.length;
    this.cursorIndex = 0;
    this.scrollOffset = 0;
    safePlaySfx(this.context, 'cursor');
  }

  private closeBag(): void {
    safePlaySfx(this.context, 'cancel');
    if (this.payload.onClose) {
      this.payload.onClose();
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  private isItemUsableInOverworld(item?: ItemData): boolean {
    if (!item) return false;
    if (item.usableInOverworld !== undefined) return item.usableInOverworld;
    const k = item.effect.kind;
    return (
      k === 'heal_hp' ||
      k === 'heal_status' ||
      k === 'heal_hp_status' ||
      k === 'revive' ||
      k === 'restore_pp' ||
      k === 'repel' ||
      k === 'rare_candy' ||
      k === 'evolution_stone' ||
      k === 'vitamin' ||
      k === 'tm_hm' ||
      k === 'key_item'
    );
  }

  private isItemUsableInBattle(item?: ItemData): boolean {
    if (!item) return false;
    if (item.pocket === 'pokeballs' || item.effect.kind === 'pokeball') return true;
    if (item.usableInBattle !== undefined) return item.usableInBattle;
    const k = item.effect.kind;
    return (
      k === 'heal_hp' ||
      k === 'heal_status' ||
      k === 'heal_hp_status' ||
      k === 'revive' ||
      k === 'restore_pp'
    );
  }

  private openItemActionMenu(slot: BagSlotView): void {
    const save = this.context.getSaveState();
    const item = slot.data;
    const options: string[] = [];

    if (this.bagMode === 'battle') {
      if (this.isItemUsableInBattle(item)) {
        options.push('USE');
      }
      options.push('CANCEL');
    } else {
      if (this.isItemUsableInOverworld(item)) {
        options.push('USE');
      }
      if (
        item?.pocket !== 'key_items' &&
        item?.holdable !== false &&
        (save?.party.length ?? 0) > 0
      ) {
        options.push('GIVE');
      }
      if (item?.pocket === 'key_items') {
        options.push('REGISTER');
      }
      if (item?.pocket !== 'key_items') {
        options.push('TOSS');
      }
      options.push('CANCEL');
    }

    this.actionOptions = options;
    this.actionCursor = 0;
    this.actionOpen = true;
    safePlaySfx(this.context, 'confirm');
  }

  private isSpeciesCompatibleWithTm(
    species: SpeciesData | undefined,
    itemId: string,
    tmId: string,
    moveId: string,
  ): boolean {
    if (!species) return false;
    const normTm = tmId.toLowerCase();
    const normItem = itemId.toLowerCase();
    const normMove = moveId.toLowerCase();
    return species.tmCompatibility.some((entry) => {
      const e = entry.toLowerCase();
      return (
        e === normTm ||
        e === normItem ||
        e === normMove ||
        e.startsWith(`${normTm}_`)
      );
    });
  }

  private handleTmHmTarget(slot: BagSlotView, partyIndex: number): void {
    const save = this.context.getSaveState();
    const item = slot.data;
    if (!save || !item || item.effect.kind !== 'tm_hm') {
      this.partyOpen = false;
      return;
    }
    const { tmId, moveId, isHm } = item.effect;
    const mon = save.party[partyIndex];
    if (!mon) {
      this.partyOpen = false;
      return;
    }
    if (mon.isEgg) {
      this.partyOpen = false;
      safePlaySfx(this.context, 'bump');
      this.messageOverlay.open(["EGGs can't learn moves!"], {
        textSpeed: 'fast',
        instant: true,
      });
      return;
    }

    const species = this.context.data.getSpecies(mon.speciesId);
    const monName = getPokemonDisplayName(mon, this.context.data);
    const moveName = getMoveDisplayName(moveId, this.context.data);

    if (mon.moves.some((m) => m.moveId === moveId)) {
      this.partyOpen = false;
      safePlaySfx(this.context, 'bump');
      this.messageOverlay.open([`${monName} already knows ${moveName}!`], {
        textSpeed: 'fast',
        instant: true,
      });
      return;
    }

    if (!this.isSpeciesCompatibleWithTm(species, slot.itemId, tmId, moveId)) {
      this.partyOpen = false;
      safePlaySfx(this.context, 'bump');
      this.messageOverlay.open([`${monName} cannot learn ${moveName}!`], {
        textSpeed: 'fast',
        instant: true,
      });
      return;
    }

    if (mon.moves.length < 4) {
      if (this.context.teachMove) {
        const res = this.context.teachMove(mon, moveId);
        if (!res.learned) {
          this.partyOpen = false;
          safePlaySfx(this.context, 'bump');
          this.messageOverlay.open(
            [res.message ?? `${monName} could not learn ${moveName}.`],
            { textSpeed: 'fast', instant: true },
          );
          return;
        }
      } else {
        const moveData = this.context.data.getMove(moveId);
        const pp = moveData?.pp ?? 20;
        mon.moves.push({ moveId, pp, maxPp: pp, ppUps: 0 });
      }
      if (!isHm) {
        consumeItem(save, slot.itemId, 1);
      }
      this.partyOpen = false;
      this.clampCursor();
      safePlaySfx(this.context, 'item_get');
      this.messageOverlay.open([`${monName} learned ${moveName}!`], {
        textSpeed: 'fast',
        instant: true,
      });
      return;
    }

    this.partyOpen = false;
    this.moveLearnOpen = true;
    this.moveLearnSubScene.enter({
      pokemon: mon,
      moveId,
      allowCancel: true,
      mutatePokemon: true,
      onComplete: (outcome) => {
        this.moveLearnOpen = false;
        if (outcome.learned && !isHm) {
          consumeItem(save, slot.itemId, 1);
        }
        this.clampCursor();
      },
    });
  }

  private executeAction(): void {
    const entries = this.getItemsInPocket();
    const slot = entries[this.cursorIndex];
    const action = this.actionOptions[this.actionCursor];
    this.actionOpen = false;
    if (!slot) return;

    const save = this.context.getSaveState();
    const item = slot.data;
    const itemName = getItemDisplayName(slot.itemId, this.context.data);

    if (action === 'CANCEL') {
      safePlaySfx(this.context, 'cancel');
      return;
    }

    if (action === 'REGISTER' && save) {
      save.registeredKeyItemId = slot.itemId;
      safePlaySfx(this.context, 'confirm');
      this.messageOverlay.open([`${itemName} was registered to SELECT!`], {
        textSpeed: 'fast',
      });
      return;
    }

    if (action === 'TOSS' && save) {
      consumeItem(save, slot.itemId, 1);
      safePlaySfx(this.context, 'confirm');
      this.clampCursor();
      this.messageOverlay.open([`Threw away one ${itemName}.`], {
        textSpeed: 'fast',
      });
      return;
    }

    if (action === 'GIVE') {
      this.partyOpen = true;
      this.partySubScene.enter({
        mode: 'give_item',
        itemId: slot.itemId,
        onSelect: () => {
          this.partyOpen = false;
          this.clampCursor();
        },
        onCancel: () => {
          this.partyOpen = false;
        },
      });
      return;
    }

    if (action === 'USE') {
      if (this.bagMode === 'battle') {
        if (item?.pocket === 'pokeballs' || item?.effect.kind === 'pokeball') {
          if (this.payload.canCatch === false) {
            safePlaySfx(this.context, 'bump');
            this.messageOverlay.open(
              ["The TRAINER blocked the BALL! Don't be a thief!"],
              { textSpeed: 'fast', instant: true },
            );
            return;
          }
          safePlaySfx(this.context, 'confirm');
          this.payload.onUseInBattle?.(slot.itemId);
          return;
        }
        // Healing/status items in battle select a party member without consuming early if parent handles it,
        // or return targetPartyIndex cleanly to battle runner
        this.partyOpen = true;
        this.partySubScene.enter({
          mode: 'battle_item_target',
          itemId: slot.itemId,
          party: this.payload.party,
          activePartyIndices: this.payload.activePartyIndices,
          onSelect: (partyIndex) => {
            this.partyOpen = false;
            this.payload.onUseInBattle?.(slot.itemId, partyIndex);
          },
          onCancel: () => {
            this.partyOpen = false;
          },
        });
        return;
      }

      // Overworld item use
      if (item?.effect.kind === 'repel' && save) {
        if (this.context.useBagItem) {
          const res = this.context.useBagItem(save, slot.itemId);
          safePlaySfx(this.context, res.used ? 'item_get' : 'bump');
          this.clampCursor();
          this.messageOverlay.open([res.message], { textSpeed: 'fast' });
        } else {
          consumeItem(save, slot.itemId, 1);
          save.repelSteps = Math.max(save.repelSteps, item.effect.steps);
          safePlaySfx(this.context, 'item_get');
          this.clampCursor();
          this.messageOverlay.open([`${save.name.toUpperCase()} used ${itemName}!`], {
            textSpeed: 'fast',
          });
        }
        return;
      }

      if (item?.effect.kind === 'key_item' && save) {
        if (this.context.useBagItem) {
          const res = this.context.useBagItem(save, slot.itemId);
          safePlaySfx(this.context, res.used ? 'confirm' : 'bump');
          this.messageOverlay.open([res.message], { textSpeed: 'fast' });
        } else {
          this.messageOverlay.open([`Used ${itemName}!`], { textSpeed: 'fast' });
        }
        return;
      }

      if ((save?.party.length ?? 0) === 0) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(['You have no POKéMON!'], { textSpeed: 'fast' });
        return;
      }

      this.partyOpen = true;
      const isTmHm = item?.effect.kind === 'tm_hm';
      this.partySubScene.enter({
        mode: isTmHm ? 'move_teach' : 'item_target',
        itemId: slot.itemId,
        moveId: item?.effect.kind === 'tm_hm' ? item.effect.moveId : undefined,
        onSelect: (partyIndex) => {
          if (isTmHm) {
            this.handleTmHmTarget(slot, partyIndex);
          } else {
            this.partyOpen = false;
            this.clampCursor();
          }
        },
        onCancel: () => {
          this.partyOpen = false;
        },
      });
    }
  }

  update(dtMs: number, input: InputState): void {
    this.timerMs += dtMs;

    if (this.moveLearnOpen) {
      this.moveLearnSubScene.update(dtMs, input);
      return;
    }

    if (this.partyOpen) {
      this.partySubScene.update(dtMs, input);
      return;
    }

    if (this.messageOverlay.isActive()) {
      this.messageOverlay.update(dtMs, input);
      return;
    }

    if (this.actionOpen) {
      if (input.justPressed.up) {
        this.actionCursor =
          (this.actionCursor + this.actionOptions.length - 1) %
          this.actionOptions.length;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.down) {
        this.actionCursor = (this.actionCursor + 1) % this.actionOptions.length;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.a) {
        this.executeAction();
        return;
      }
      if (input.justPressed.b) {
        safePlaySfx(this.context, 'cancel');
        this.actionOpen = false;
      }
      return;
    }

    if (input.justPressed.left) {
      this.switchPocket(-1);
      return;
    }
    if (input.justPressed.right) {
      this.switchPocket(1);
      return;
    }

    const entries = this.getItemsInPocket();
    const totalRows = entries.length + 1; // + CLOSE BAG

    if (input.justPressed.up) {
      this.cursorIndex = (this.cursorIndex + totalRows - 1) % totalRows;
      this.clampCursor();
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.cursorIndex = (this.cursorIndex + 1) % totalRows;
      this.clampCursor();
      safePlaySfx(this.context, 'cursor');
      return;
    }

    if (input.justPressed.a) {
      if (this.cursorIndex >= entries.length) {
        this.closeBag();
      } else {
        this.openItemActionMenu(entries[this.cursorIndex]);
      }
      return;
    }

    if (input.justPressed.b) {
      this.closeBag();
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.moveLearnOpen) {
      this.moveLearnSubScene.render(ctx);
      return;
    }

    if (this.partyOpen) {
      this.partySubScene.render(ctx);
      return;
    }

    const isGirl = this.context.getSaveState()?.gender === 'girl';
    const bagBgKey = isGirl ? 'intro/bag_bg_female.png' : 'intro/bag_bg_male.png';
    const bagBgImg = canDrawEmeraldImage(ctx) ? getEmeraldAsset(bagBgKey) : null;
    const bagGenderKey = isGirl ? 'intro/bag_female.png' : 'intro/bag_male.png';
    const bagImg = canDrawEmeraldImage(ctx) ? getEmeraldAsset(bagGenderKey) : null;
    const hasEmeraldBagUi = Boolean(bagBgImg && bagImg);

    if (hasEmeraldBagUi && bagBgImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bagBgImg, 0, 0);
    } else {
      ctx.fillStyle = '#d89038';
      ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
      ctx.fillStyle = '#c07828';
      ctx.fillRect(0, 0, GBA_WIDTH, 26);
    }

    const pocket = this.getActivePocket();
    const entries = this.getItemsInPocket();
    const selectedSlot = entries[this.cursorIndex];

    if (hasEmeraldBagUi && bagImg) {
      // Pocket title centered inside top-left yellow banner (open text area x=24..102, y=10..21)
      drawPixelText(ctx, POCKET_TITLES[pocket], 63, 12, {
        color: EMERALD_PALETTE.textDark,
        align: 'center',
      });
      // Active pocket dot indicator aligned on baked 2x2 dots at x=43,51,59,67,75, y=28
      for (let i = 0; i < BAG_POCKETS.length; i++) {
        if (i === this.pocketIndex) {
          ctx.fillStyle = '#e04838';
          ctx.fillRect(43 + i * 8, 28, 2, 2);
        }
      }
      // Native 1:1 64x64 bag sprite centered in x=36..105, y=31..98
      const frame = Math.min(5, this.pocketIndex + 1);
      ctx.drawImage(bagImg, 0, frame * 64, 64, 64, 39, 32, 64, 64);

      // Crisp animated ◀ / ▶ pocket switch arrows flanking the bag
      const arrowBob = Math.floor(this.timerMs / 280) % 2 === 0 ? 0 : 1;
      drawPixelText(ctx, '◀', 37 - arrowBob, 59, {
        color: '#ffffff',
        shadowColor: '#303840',
      });
      drawPixelText(ctx, '▶', 98 + arrowBob, 59, {
        color: '#ffffff',
        shadowColor: '#303840',
      });

      // Item icon inside bottom-left preview box (x=5..34, y=71..97, center=20,84)
      if (selectedSlot) {
        if (this.context.sprites?.drawItemIcon) {
          this.context.sprites.drawItemIcon(ctx, selectedSlot.itemId, 12, 76);
        } else {
          drawFallbackItemIcon(ctx, selectedSlot.itemId, selectedSlot.data, 20, 84);
        }
      } else {
        drawFallbackItemIcon(ctx, '__close__', undefined, 20, 84);
      }
    } else {
      // Left Pocket card & tabs
      drawWindow(ctx, 4, 4, 82, 22, { style: 'emerald' });
      drawPixelText(ctx, POCKET_TITLES[pocket], 45, 11, {
        color: EMERALD_PALETTE.emeraldDeep,
        align: 'center',
      });

      // Pocket indicator dots (5 pockets)
      drawWindow(ctx, 4, 28, 82, 74, { style: 'standard', fill: '#f8ecc8' });
      for (let i = 0; i < BAG_POCKETS.length; i++) {
        const dx = 15 + i * 13;
        const active = i === this.pocketIndex;
        ctx.fillStyle = active ? '#e04838' : '#a89878';
        ctx.fillRect(dx, 35, 8, 5);
      }

      if (bagImg) {
        const frame = Math.min(5, this.pocketIndex + 1);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bagImg, 0, frame * 64, 64, 64, 17, 39, 54, 54);
      } else {
        ctx.fillStyle = '#a85028';
        ctx.fillRect(26, 48, 38, 34);
        ctx.fillStyle = '#d06838';
        ctx.fillRect(28, 50, 34, 30);
        ctx.fillStyle = '#f8d058';
        ctx.fillRect(40, 62, 10, 6);
      }
      drawPixelText(ctx, '◀ / ▶', 45, 89, {
        color: EMERALD_PALETTE.borderMid,
        align: 'center',
      });
    }

    // Right Item list (cream panel in bag_bg_*.png spans x=112..231, y=16..143)
    const listCursorX = hasEmeraldBagUi ? 114 : 92;
    const listTextX = hasEmeraldBagUi ? 123 : 102;
    const listRightX = hasEmeraldBagUi ? 226 : 226;
    if (!hasEmeraldBagUi) {
      drawWindow(ctx, 88, 4, 148, 98, { style: 'standard' });
    }

    const totalRows = entries.length + 1;
    const endRow = Math.min(totalRows, this.scrollOffset + BagScene.VISIBLE_ROWS);
    for (let r = this.scrollOffset; r < endRow; r++) {
      const localIdx = r - this.scrollOffset;
      const ry = (hasEmeraldBagUi ? 24 : 12) + localIdx * (hasEmeraldBagUi ? 18 : 15);
      const selected = r === this.cursorIndex;
      if (selected) {
        drawCursorArrow(ctx, listCursorX, ry);
      }

      if (r < entries.length) {
        const slot = entries[r];
        const name = getItemDisplayName(slot.itemId, this.context.data).slice(0, 12);
        drawPixelText(ctx, name, listTextX, ry, {
          color: selected ? EMERALD_PALETTE.emeraldDeep : EMERALD_PALETTE.textDark,
        });
        if (pocket !== 'key_items') {
          drawPixelText(ctx, `x${slot.quantity}`, listRightX, ry, {
            color: EMERALD_PALETTE.borderMid,
            align: 'right',
          });
        }
      } else {
        drawPixelText(ctx, 'CLOSE BAG', listTextX, ry, {
          color: EMERALD_PALETTE.textRed,
        });
      }
    }

    drawScrollArrows(
      ctx,
      hasEmeraldBagUi ? 223 : 225,
      hasEmeraldBagUi ? 17 : 10,
      hasEmeraldBagUi ? 133 : 90,
      this.scrollOffset > 0,
      endRow < totalRows,
      this.timerMs,
    );

    // Bottom description window (in bag_bg_*.png, white desc box is x=3..105, y=104..152)
    const desc = selectedSlot?.data?.description
      ? selectedSlot.data.description
      : this.cursorIndex >= entries.length
        ? 'Close the BAG and return.'
        : 'Select an item.';
    if (hasEmeraldBagUi) {
      const wrapped = wrapPixelText(desc, 16);
      drawPixelText(ctx, wrapped[0] ?? '', 7, 109, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, wrapped[1] ?? '', 7, 121, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, wrapped[2] ?? '', 7, 133, {
        color: EMERALD_PALETTE.borderMid,
      });
    } else {
      drawWindow(ctx, 4, 106, 232, 50, { style: 'emerald', fill: '#f8f8f4' });
      const wrapped = wrapPixelText(desc, 34);
      drawPixelText(ctx, wrapped[0] ?? '', 12, 114, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, wrapped[1] ?? '', 12, 127, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, wrapped[2] ?? '', 12, 140, {
        color: EMERALD_PALETTE.borderMid,
      });
    }

    if (this.actionOpen) {
      const h = this.actionOptions.length * 13 + 10;
      const sy = 104 - h;
      drawWindow(ctx, 160, sy, 76, h, { style: 'standard' });
      for (let i = 0; i < this.actionOptions.length; i++) {
        const oy = sy + 7 + i * 13;
        if (i === this.actionCursor) {
          drawCursorArrow(ctx, 166, oy);
        }
        drawPixelText(ctx, this.actionOptions[i], 175, oy, {
          color: EMERALD_PALETTE.textDark,
        });
      }
    }

    if (this.messageOverlay.isActive()) {
      this.messageOverlay.render(ctx);
    }
  }
}
