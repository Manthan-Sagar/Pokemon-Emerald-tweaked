import { DEFAULT_PC_BOX_CAPACITY, MAX_PARTY_SIZE } from '../core';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type PokemonInstance,
} from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawGenderSymbol,
  drawPixelText,
  drawWindow,
  measurePixelText,
  renderPokemonSprite,
} from './primitives';
import { getPokemonDisplayName, safePlaySfx, type UiContext } from './types';

export interface PcBoxScenePayload {
  onClose?: () => void;
}

/** Gen 3 Pokémon Storage System ("SOMEONE'S PC") supporting Deposit, Withdraw, and Box switching. */
export class PcBoxScene implements GameScene<'pc'> {
  readonly mode = 'pc' as const;

  private readonly context: UiContext;
  private readonly messageOverlay: DialogueOverlay;
  private pane: 'party' | 'box' = 'party';
  private partyCursor = 0;
  private boxIndex = 0;
  private boxSlotCursor = 0; // 0..29 (5 rows x 6 cols)
  private actionOpen = false;
  private actionOptions: string[] = [];
  private actionCursor = 0;
  private holdingMon: {
    pokemon: PokemonInstance;
    from: 'party' | 'box';
    boxIndex?: number;
    slotIndex: number;
  } | null = null;
  private onClose?: () => void;

  private static readonly BOX_COLS = 6;
  private static readonly BOX_ROWS = 5;

  constructor(context: UiContext) {
    this.context = context;
    this.messageOverlay = new DialogueOverlay(context);
  }

  enter(payload?: PcBoxScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    const p =
      payload && typeof payload === 'object' ? (payload as PcBoxScenePayload) : {};
    this.onClose = p.onClose;
    this.pane = 'party';
    this.partyCursor = 0;
    this.boxIndex = 0;
    this.boxSlotCursor = 0;
    this.actionOpen = false;
    this.holdingMon = null;
    this.messageOverlay.close();
  }

  exit(): void {
    this.messageOverlay.close();
  }

  getPane(): 'party' | 'box' {
    return this.pane;
  }

  getBoxIndex(): number {
    return this.boxIndex;
  }

  getPartyCursor(): number {
    return this.partyCursor;
  }

  getBoxSlotCursor(): number {
    return this.boxSlotCursor;
  }

  isActionMenuOpen(): boolean {
    return this.actionOpen;
  }

  private getInspectedPokemon(): PokemonInstance | undefined {
    const save = this.context.getSaveState();
    if (!save) return undefined;
    if (this.pane === 'party') {
      return save.party[this.partyCursor];
    }
    return save.pcBoxes[this.boxIndex]?.[this.boxSlotCursor];
  }

  private switchBox(delta: -1 | 1): void {
    const save = this.context.getSaveState();
    const count = save?.pcBoxes.length ?? 0;
    if (count <= 0) return;
    this.boxIndex = (this.boxIndex + delta + count) % count;
    safePlaySfx(this.context, 'cursor');
  }

  private close(): void {
    safePlaySfx(this.context, 'cancel');
    if (this.onClose) {
      this.onClose();
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  private depositPartyMon(partyIdx: number): void {
    const save = this.context.getSaveState();
    if (!save) return;
    if (save.party.length <= 1) {
      safePlaySfx(this.context, 'bump');
      this.messageOverlay.open(["You can't deposit your last POKéMON!"], {
        textSpeed: 'fast',
        instant: true,
      });
      return;
    }
    const box = save.pcBoxes[this.boxIndex];
    if (!box || box.length >= DEFAULT_PC_BOX_CAPACITY) {
      safePlaySfx(this.context, 'bump');
      this.messageOverlay.open([`BOX ${this.boxIndex + 1} is full!`], {
        textSpeed: 'fast',
        instant: true,
      });
      return;
    }
    const [removed] = save.party.splice(partyIdx, 1);
    box.push(removed);
    if (this.partyCursor >= save.party.length) {
      this.partyCursor = Math.max(0, save.party.length - 1);
    }
    const name = getPokemonDisplayName(removed, this.context.data);
    safePlaySfx(this.context, 'confirm');
    this.messageOverlay.open([`Deposited ${name} into BOX ${this.boxIndex + 1}.`], {
      textSpeed: 'fast',
      instant: true,
    });
  }

  private withdrawBoxMon(slotIdx: number): void {
    const save = this.context.getSaveState();
    const box = save?.pcBoxes[this.boxIndex];
    if (!save || !box || !box[slotIdx]) return;
    if (save.party.length >= MAX_PARTY_SIZE) {
      safePlaySfx(this.context, 'bump');
      this.messageOverlay.open(['Your party is full!'], { textSpeed: 'fast', instant: true });
      return;
    }
    const [withdrawn] = box.splice(slotIdx, 1);
    save.party.push(withdrawn);
    const name = getPokemonDisplayName(withdrawn, this.context.data);
    safePlaySfx(this.context, 'confirm');
    this.messageOverlay.open([`Withdrew ${name} to your party.`], {
      textSpeed: 'fast',
      instant: true,
    });
  }

  private openActionMenu(): void {
    const mon = this.getInspectedPokemon();
    if (!mon) {
      safePlaySfx(this.context, 'bump');
      return;
    }
    this.actionOptions =
      this.pane === 'party'
        ? ['DEPOSIT', 'MOVE', 'CANCEL']
        : ['WITHDRAW', 'MOVE', 'CANCEL'];
    this.actionCursor = 0;
    this.actionOpen = true;
    safePlaySfx(this.context, 'confirm');
  }

  private executeAction(): void {
    const save = this.context.getSaveState();
    const action = this.actionOptions[this.actionCursor];
    this.actionOpen = false;
    if (!save) return;

    if (action === 'CANCEL') {
      safePlaySfx(this.context, 'cancel');
      return;
    }

    if (action === 'DEPOSIT') {
      this.depositPartyMon(this.partyCursor);
      return;
    }

    if (action === 'WITHDRAW') {
      this.withdrawBoxMon(this.boxSlotCursor);
      return;
    }

    if (action === 'MOVE') {
      if (this.pane === 'party') {
        if (save.party.length <= 1) {
          safePlaySfx(this.context, 'bump');
          this.messageOverlay.open(["Can't pick up your last POKéMON!"], {
            textSpeed: 'fast',
          });
          return;
        }
        const [picked] = save.party.splice(this.partyCursor, 1);
        this.holdingMon = {
          pokemon: picked,
          from: 'party',
          slotIndex: this.partyCursor,
        };
      } else {
        const box = save.pcBoxes[this.boxIndex];
        const [picked] = box.splice(this.boxSlotCursor, 1);
        if (picked) {
          this.holdingMon = {
            pokemon: picked,
            from: 'box',
            boxIndex: this.boxIndex,
            slotIndex: this.boxSlotCursor,
          };
        }
      }
      safePlaySfx(this.context, 'confirm');
    }
  }

  private placeHeldPokemon(): void {
    const save = this.context.getSaveState();
    if (!save || !this.holdingMon) return;

    if (this.pane === 'party') {
      if (save.party.length >= MAX_PARTY_SIZE) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(['Your party is full!'], { textSpeed: 'fast' });
        return;
      }
      save.party.push(this.holdingMon.pokemon);
      this.holdingMon = null;
      safePlaySfx(this.context, 'confirm');
      return;
    }

    const box = save.pcBoxes[this.boxIndex];
    if (box.length >= DEFAULT_PC_BOX_CAPACITY) {
      safePlaySfx(this.context, 'bump');
      this.messageOverlay.open([`BOX ${this.boxIndex + 1} is full!`], {
        textSpeed: 'fast',
      });
      return;
    }
    const targetIdx = Math.min(this.boxSlotCursor, box.length);
    box.splice(targetIdx, 0, this.holdingMon.pokemon);
    this.holdingMon = null;
    safePlaySfx(this.context, 'confirm');
  }

  update(dtMs: number, input: InputState): void {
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

    if (input.justPressed.select) {
      this.switchBox(1);
      return;
    }

    if (this.pane === 'party') {
      if (input.justPressed.up) {
        this.partyCursor = (this.partyCursor + MAX_PARTY_SIZE - 1) % MAX_PARTY_SIZE;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.down) {
        this.partyCursor = (this.partyCursor + 1) % MAX_PARTY_SIZE;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.right || input.justPressed.left) {
        this.pane = 'box';
        safePlaySfx(this.context, 'cursor');
        return;
      }
    } else {
      const col = this.boxSlotCursor % PcBoxScene.BOX_COLS;
      const row = Math.floor(this.boxSlotCursor / PcBoxScene.BOX_COLS);

      if (input.justPressed.left) {
        if (col === 0) {
          this.pane = 'party';
        } else {
          this.boxSlotCursor = row * PcBoxScene.BOX_COLS + (col - 1);
        }
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.right) {
        if (col === PcBoxScene.BOX_COLS - 1) {
          this.switchBox(1);
          this.boxSlotCursor = row * PcBoxScene.BOX_COLS;
        } else {
          this.boxSlotCursor = row * PcBoxScene.BOX_COLS + (col + 1);
        }
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.up) {
        const nextRow = (row + PcBoxScene.BOX_ROWS - 1) % PcBoxScene.BOX_ROWS;
        this.boxSlotCursor = nextRow * PcBoxScene.BOX_COLS + col;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.down) {
        const nextRow = (row + 1) % PcBoxScene.BOX_ROWS;
        this.boxSlotCursor = nextRow * PcBoxScene.BOX_COLS + col;
        safePlaySfx(this.context, 'cursor');
        return;
      }
    }

    if (input.justPressed.a) {
      if (this.holdingMon) {
        this.placeHeldPokemon();
      } else {
        this.openActionMenu();
      }
      return;
    }

    if (input.justPressed.b) {
      if (this.holdingMon) {
        // Cancel hold back to original location
        const save = this.context.getSaveState();
        if (save) {
          if (this.holdingMon.from === 'party') {
            save.party.splice(this.holdingMon.slotIndex, 0, this.holdingMon.pokemon);
          } else {
            const boxIdx = this.holdingMon.boxIndex ?? this.boxIndex;
            save.pcBoxes[boxIdx]?.splice(
              this.holdingMon.slotIndex,
              0,
              this.holdingMon.pokemon,
            );
          }
        }
        this.holdingMon = null;
        safePlaySfx(this.context, 'cancel');
      } else {
        this.close();
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const save = this.context.getSaveState();
    const party = save?.party ?? [];
    const box = save?.pcBoxes[this.boxIndex] ?? [];

    ctx.fillStyle = '#183848';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    // Left Party pane
    drawWindow(ctx, 4, 4, 92, 110, {
      style: this.pane === 'party' ? 'emerald' : 'standard',
    });
    drawPixelText(ctx, 'PARTY', 50, 10, {
      color: EMERALD_PALETTE.emeraldDeep,
      align: 'center',
    });
    for (let i = 0; i < MAX_PARTY_SIZE; i++) {
      const mon = party[i];
      const ry = 22 + i * 15;
      const selected = this.pane === 'party' && this.partyCursor === i;
      if (selected) {
        ctx.fillStyle = '#d0f0e0';
        ctx.fillRect(9, ry - 2, 82, 12);
        drawCursorArrow(ctx, 9, ry);
      }
      if (mon) {
        drawPixelText(
          ctx,
          getPokemonDisplayName(mon, this.context.data).slice(0, 8),
          18,
          ry,
          { color: EMERALD_PALETTE.textDark },
        );
        drawPixelText(ctx, `${mon.level}`, 88, ry, {
          color: EMERALD_PALETTE.borderMid,
          align: 'right',
        });
      } else {
        drawPixelText(ctx, '---', 18, ry, { color: EMERALD_PALETTE.borderMid });
      }
    }

    // Right Box Grid pane
    drawWindow(ctx, 98, 4, 138, 110, {
      style: this.pane === 'box' ? 'emerald' : 'standard',
    });
    drawPixelText(ctx, `BOX ${this.boxIndex + 1} (SEL)`, 167, 10, {
      color: EMERALD_PALETTE.emeraldDeep,
      align: 'center',
    });

    for (let idx = 0; idx < DEFAULT_PC_BOX_CAPACITY; idx++) {
      const col = idx % PcBoxScene.BOX_COLS;
      const row = Math.floor(idx / PcBoxScene.BOX_COLS);
      const sx = 106 + col * 21;
      const sy = 24 + row * 17;
      const selected = this.pane === 'box' && this.boxSlotCursor === idx;
      const mon = box[idx];

      ctx.fillStyle = selected ? '#38b880' : '#c0d0d8';
      ctx.fillRect(sx, sy, 18, 15);
      ctx.fillStyle = selected ? '#e8fff2' : '#eef4f8';
      ctx.fillRect(sx + 1, sy + 1, 16, 13);

      if (mon) {
        const sp = this.context.data.getSpecies(mon.speciesId);
        renderPokemonSprite(ctx, this.context.sprites, sp, mon.speciesId, sx + 2, sy + 1, 14);
      }
    }

    // Bottom Inspector bar
    drawWindow(ctx, 4, 116, 232, 40, { style: 'hud' });
    if (this.holdingMon) {
      const heldName = getPokemonDisplayName(this.holdingMon.pokemon, this.context.data);
      drawPixelText(ctx, `HOLDING: ${heldName}`, 12, 123, {
        color: EMERALD_PALETTE.textBlue,
      });
      drawPixelText(ctx, 'A: PLACE   B: CANCEL', 12, 138, {
        color: EMERALD_PALETTE.textDark,
      });
    } else {
      const inspected = this.getInspectedPokemon();
      if (inspected) {
        const sp = this.context.data.getSpecies(inspected.speciesId);
        const inspectedName = getPokemonDisplayName(inspected, this.context.data);
        renderPokemonSprite(
          ctx,
          this.context.sprites,
          sp,
          inspected.speciesId,
          10,
          120,
          32,
          { shiny: inspected.shiny },
        );
        drawPixelText(
          ctx,
          inspectedName,
          48,
          124,
          { color: EMERALD_PALETTE.textDark },
        );
        drawGenderSymbol(ctx, inspected.gender, 48 + measurePixelText(inspectedName) + 2, 124);
        drawPixelText(ctx, `Lv${inspected.level}`, 48, 137, {
          color: EMERALD_PALETTE.emeraldDeep,
        });
        drawPixelText(ctx, `HP ${inspected.currentHp}/${inspected.stats.hp}`, 100, 137, {
          color: EMERALD_PALETTE.textDark,
        });
      } else {
        drawPixelText(ctx, 'EMPTY SLOT', 12, 123, {
          color: EMERALD_PALETTE.borderMid,
        });
        drawPixelText(ctx, 'SELECT: NEXT BOX   B: EXIT', 12, 138, {
          color: EMERALD_PALETTE.borderMid,
        });
      }
    }

    if (this.actionOpen) {
      const h = this.actionOptions.length * 13 + 10;
      const sy = 114 - h;
      drawWindow(ctx, 152, sy, 84, h, { style: 'standard' });
      for (let i = 0; i < this.actionOptions.length; i++) {
        const oy = sy + 7 + i * 13;
        if (i === this.actionCursor) drawCursorArrow(ctx, 158, oy);
        drawPixelText(ctx, this.actionOptions[i], 167, oy, {
          color: EMERALD_PALETTE.textDark,
        });
      }
    }

    if (this.messageOverlay.isActive()) {
      this.messageOverlay.render(ctx);
    }
  }
}
