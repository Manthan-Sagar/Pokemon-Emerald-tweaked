import {
  MAX_PARTY_SIZE,
  addItem,
  consumeItem,
  expForLevel,
  healPokemon,
  recomputePokemonStats,
} from '../core';
import {
  canDrawEmeraldImage,
  getEmeraldAsset,
  getPokemonEmeraldSprite,
} from '../render/emeraldAssets';
import {
  GBA_HEIGHT,
  GBA_WIDTH,
  type GameScene,
  type InputState,
  type PokemonInstance,
} from '../types';
import { DialogueOverlay } from './DialogueOverlay';
import { EvolutionScene } from './EvolutionScene';
import {
  EMERALD_PALETTE,
  drawCursorArrow,
  drawExpBar,
  drawGenderSymbol,
  drawHpBar,
  drawPixelText,
  drawStatusBadge,
  drawTypeBadge,
  drawWindow,
  measurePixelText,
  renderPokemonSprite,
  wrapPixelText,
} from './primitives';
import {
  getItemDisplayName,
  getMoveDisplayName,
  getPokemonDisplayName,
  safePlaySfx,
  type BagUseResult,
  type UiContext,
} from './types';

export type PartySceneMode =
  | 'menu'
  | 'battle_switch'
  | 'forced_switch'
  | 'item_target'
  | 'battle_item_target'
  | 'give_item'
  | 'move_teach';

export interface PartyScenePayload {
  mode?: PartySceneMode;
  party?: PokemonInstance[];
  activePartyIndices?: number[];
  excludedPartyIndices?: number[];
  itemId?: string;
  moveId?: string;
  onSelect?: (partyIndex: number) => void;
  onCancel?: () => void;
}

/** Gen 3 Emerald Party Screen + 2-Tab Summary View + Switch/Item/Heal support. */
export class PartyScene implements GameScene<'party'> {
  readonly mode = 'party' as const;

  private readonly context: UiContext;
  private readonly messageOverlay: DialogueOverlay;
  private readonly evolutionSubScene: EvolutionScene;
  private sceneMode: PartySceneMode = 'menu';
  private payload: PartyScenePayload = {};
  private cursorIndex = 0; // 0..party.length (last index is CANCEL when cancelable)
  private swapSourceIndex: number | null = null;
  private subMenuOpen = false;
  private subMenuOptions: string[] = [];
  private subMenuCursor = 0;
  private summaryOpen = false;
  private summaryTab: 0 | 1 = 0;
  private evolutionOpen = false;

  constructor(context: UiContext) {
    this.context = context;
    this.messageOverlay = new DialogueOverlay(context);
    this.evolutionSubScene = new EvolutionScene(context);
  }

  enter(payload?: PartyScenePayload): void;
  enter(payload?: unknown): void;
  enter(payload?: unknown): void {
    this.payload =
      payload && typeof payload === 'object' ? (payload as PartyScenePayload) : {};
    this.sceneMode = this.payload.mode ?? 'menu';
    this.cursorIndex = 0;
    this.swapSourceIndex = null;
    this.subMenuOpen = false;
    this.subMenuOptions = [];
    this.subMenuCursor = 0;
    this.summaryOpen = false;
    this.summaryTab = 0;
    this.evolutionOpen = false;
    this.messageOverlay.close();
  }

  exit(): void {
    this.messageOverlay.close();
    this.evolutionOpen = false;
  }

  getCursorIndex(): number {
    return this.cursorIndex;
  }

  isSummaryOpen(): boolean {
    return this.summaryOpen;
  }

  isSubMenuOpen(): boolean {
    return this.subMenuOpen;
  }

  isEvolutionOpen(): boolean {
    return this.evolutionOpen;
  }

  private isCancelable(): boolean {
    return this.sceneMode !== 'forced_switch';
  }

  private getParty(): PokemonInstance[] {
    return this.payload.party ?? this.context.getSaveState()?.party ?? [];
  }

  private closeScene(): void {
    safePlaySfx(this.context, 'cancel');
    if (this.payload.onCancel) {
      this.payload.onCancel();
    } else {
      this.context.setScreen?.('overworld');
    }
  }

  private isMonActiveInBattle(idx: number): boolean {
    return this.payload.activePartyIndices?.includes(idx) ?? false;
  }

  private applyItemFallback(partyIndex: number, itemId: string): BagUseResult {
    const save = this.context.getSaveState();
    const mon = save?.party[partyIndex];
    const item = this.context.data.getItem(itemId);
    if (!save || !mon || !item || mon.isEgg) {
      return { used: false, message: "It won't have any effect." };
    }
    const name = getPokemonDisplayName(mon, this.context.data);
    const eff = item.effect;

    if (eff.kind === 'heal_hp') {
      if (mon.currentHp <= 0 || mon.currentHp >= mon.stats.hp) {
        return { used: false, message: "It won't have any effect." };
      }
      const amt = eff.amount === 'full' ? mon.stats.hp : eff.amount;
      mon.currentHp = Math.min(mon.stats.hp, mon.currentHp + amt);
      consumeItem(save, itemId, 1);
      return { used: true, message: `${name}'s HP was restored!` };
    }

    if (eff.kind === 'heal_status') {
      if (mon.currentHp <= 0 || mon.status === 'none') {
        return { used: false, message: "It won't have any effect." };
      }
      const poisonMatch =
        eff.status === 'poison' &&
        (mon.status === 'poison' || mon.status === 'bad_poison');
      if (eff.status !== 'all' && mon.status !== eff.status && !poisonMatch) {
        return { used: false, message: "It won't have any effect." };
      }
      mon.status = 'none';
      delete mon.sleepTurns;
      delete mon.toxicCounter;
      consumeItem(save, itemId, 1);
      return { used: true, message: `${name} was cured of its status!` };
    }

    if (eff.kind === 'heal_hp_status') {
      if (
        mon.currentHp <= 0 ||
        (mon.currentHp >= mon.stats.hp && mon.status === 'none')
      ) {
        return { used: false, message: "It won't have any effect." };
      }
      if (eff.hp === 'full') {
        mon.currentHp = mon.stats.hp;
      } else {
        mon.currentHp = Math.min(mon.stats.hp, mon.currentHp + eff.hp);
      }
      mon.status = 'none';
      delete mon.sleepTurns;
      delete mon.toxicCounter;
      consumeItem(save, itemId, 1);
      return { used: true, message: `${name} was restored to full health!` };
    }

    if (eff.kind === 'revive') {
      if (mon.currentHp > 0) {
        return { used: false, message: "It won't have any effect." };
      }
      mon.currentHp = Math.max(1, Math.floor(mon.stats.hp * eff.hpFraction));
      mon.status = 'none';
      consumeItem(save, itemId, 1);
      return { used: true, message: `${name} recovered from fainting!` };
    }

    if (eff.kind === 'restore_pp') {
      let restored = false;
      for (const move of mon.moves) {
        if (move.pp < move.maxPp) {
          move.pp =
            eff.amount === 'full'
              ? move.maxPp
              : Math.min(move.maxPp, move.pp + eff.amount);
          restored = true;
          if (!eff.allMoves) break;
        }
      }
      if (!restored) {
        return { used: false, message: "It won't have any effect." };
      }
      consumeItem(save, itemId, 1);
      return { used: true, message: `${name}'s PP was restored!` };
    }

    if (eff.kind === 'rare_candy') {
      if (mon.level >= 100) {
        return { used: false, message: "It won't have any effect." };
      }
      mon.level++;
      const species = this.context.data.getSpecies(mon.speciesId);
      if (species) {
        mon.exp = Math.max(mon.exp, expForLevel(species.growthRate, mon.level));
        recomputePokemonStats(mon, species);
      } else {
        healPokemon(mon);
      }
      consumeItem(save, itemId, 1);
      const evoRule = species?.evolutions.find(
        (rule) => rule.method === 'level' && (rule.level ?? 100) <= mon.level,
      );
      return {
        used: true,
        message: `${name} grew to Lv. ${mon.level}!`,
        triggerEvolution: evoRule
          ? { partyIndex, targetSpeciesId: evoRule.targetSpeciesId }
          : undefined,
      };
    }

    if (eff.kind === 'evolution_stone') {
      const species = this.context.data.getSpecies(mon.speciesId);
      const stoneMatch = species?.evolutions.find(
        (rule) =>
          rule.method === 'stone' &&
          (rule.itemId === eff.stoneId || rule.itemId === itemId),
      );
      if (!stoneMatch) {
        return { used: false, message: "It won't have any effect." };
      }
      consumeItem(save, itemId, 1);
      return {
        used: true,
        message: `${name} is reacting to the ${getItemDisplayName(itemId, this.context.data)}!`,
        triggerEvolution: {
          partyIndex,
          targetSpeciesId: stoneMatch.targetSpeciesId,
        },
      };
    }

    if (eff.kind === 'vitamin') {
      const currentEv = mon.evs[eff.stat];
      const totalEv =
        mon.evs.hp +
        mon.evs.atk +
        mon.evs.def +
        mon.evs.spa +
        mon.evs.spd +
        mon.evs.spe;
      if (currentEv >= 100 || totalEv >= 510) {
        return { used: false, message: "It won't have any effect." };
      }
      const gain = Math.min(100 - currentEv, 510 - totalEv, eff.amount);
      if (gain <= 0) {
        return { used: false, message: "It won't have any effect." };
      }
      mon.evs[eff.stat] = currentEv + gain;
      const species = this.context.data.getSpecies(mon.speciesId);
      if (species) {
        recomputePokemonStats(mon, species);
      }
      consumeItem(save, itemId, 1);
      return {
        used: true,
        message: `${name}'s base ${eff.stat.toUpperCase()} rose!`,
      };
    }

    return { used: false, message: "It won't have any effect." };
  }

  private handleSelectPokemon(partyIndex: number): void {
    const save = this.context.getSaveState();
    const party = this.getParty();
    const mon = party[partyIndex];
    if (!save || !mon) return;

    if (this.swapSourceIndex !== null) {
      if (this.swapSourceIndex !== partyIndex) {
        const tmp = party[this.swapSourceIndex];
        party[this.swapSourceIndex] = party[partyIndex];
        party[partyIndex] = tmp;
        safePlaySfx(this.context, 'confirm');
      } else {
        safePlaySfx(this.context, 'cancel');
      }
      this.swapSourceIndex = null;
      return;
    }

    if (this.sceneMode === 'item_target' && this.payload.itemId) {
      const res = this.context.useBagItem
        ? this.context.useBagItem(save, this.payload.itemId, partyIndex)
        : this.applyItemFallback(partyIndex, this.payload.itemId);
      if (res.used) {
        safePlaySfx(this.context, 'heal');
        if (res.triggerEvolution) {
          const evo = res.triggerEvolution;
          const targetMon = save.party[evo.partyIndex] ?? mon;
          this.messageOverlay.open([res.message], {
            textSpeed: 'fast',
            instant: true,
            onComplete: () => {
              this.evolutionOpen = true;
              this.evolutionSubScene.enter({
                pokemon: targetMon,
                fromSpeciesId: targetMon.speciesId,
                toSpeciesId: evo.targetSpeciesId,
                partyIndex: evo.partyIndex,
                onComplete: () => {
                  this.evolutionOpen = false;
                  this.payload.onSelect?.(partyIndex);
                },
              });
            },
          });
        } else {
          this.messageOverlay.open([res.message], {
            textSpeed: 'fast',
            instant: true,
            onComplete: () => {
              this.payload.onSelect?.(partyIndex);
            },
          });
        }
      } else {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open([res.message], { textSpeed: 'fast', instant: true });
      }
      return;
    }

    if (this.sceneMode === 'give_item' && this.payload.itemId) {
      if (mon.isEgg) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(["EGGs can't hold items!"], {
          textSpeed: 'fast',
          instant: true,
        });
        return;
      }
      const itemId = this.payload.itemId;
      const monName = getPokemonDisplayName(mon, this.context.data);
      const itemName = getItemDisplayName(itemId, this.context.data);
      if (this.context.giveHeldItem) {
        const res = this.context.giveHeldItem(save, itemId, partyIndex);
        safePlaySfx(this.context, res.ok ? 'confirm' : 'bump');
        this.messageOverlay.open([res.message], {
          textSpeed: 'fast',
          instant: true,
          onComplete: () => {
            if (res.ok) this.payload.onSelect?.(partyIndex);
          },
        });
        return;
      }
      if (!consumeItem(save, itemId, 1)) {
        safePlaySfx(this.context, 'bump');
        return;
      }
      let msg = `${monName} was given ${itemName} to hold.`;
      if (mon.heldItemId) {
        const prevName = getItemDisplayName(mon.heldItemId, this.context.data);
        addItem(save, mon.heldItemId, 1);
        msg = `Swapped ${prevName} for ${itemName}!`;
      }
      mon.heldItemId = itemId;
      safePlaySfx(this.context, 'confirm');
      this.messageOverlay.open([msg], {
        textSpeed: 'fast',
        instant: true,
        onComplete: () => this.payload.onSelect?.(partyIndex),
      });
      return;
    }

    if (this.sceneMode === 'move_teach') {
      if (mon.isEgg) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(["EGGs can't learn moves!"], {
          textSpeed: 'fast',
          instant: true,
        });
        return;
      }
      safePlaySfx(this.context, 'confirm');
      this.payload.onSelect?.(partyIndex);
      return;
    }

    if (this.sceneMode === 'battle_item_target') {
      const item = this.payload.itemId
        ? this.context.data.getItem(this.payload.itemId)
        : undefined;
      const eff = item?.effect;
      const unusableRevive = eff?.kind === 'revive' && mon.currentHp > 0;
      const unusableHealing =
        (eff?.kind === 'heal_hp' ||
          eff?.kind === 'heal_status' ||
          eff?.kind === 'heal_hp_status') &&
        mon.currentHp <= 0;
      const unusablePp =
        eff?.kind === 'restore_pp' &&
        !mon.moves.some((move) => move.pp < move.maxPp);
      if (mon.isEgg || unusableRevive || unusableHealing || unusablePp) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(["It won't have any effect."], {
          textSpeed: 'fast',
          instant: true,
        });
        return;
      }
      safePlaySfx(this.context, 'confirm');
      this.payload.onSelect?.(partyIndex);
      return;
    }

    // Open contextual action menu
    safePlaySfx(this.context, 'confirm');
    this.subMenuOpen = true;
    this.subMenuCursor = 0;
    if (this.sceneMode === 'battle_switch' || this.sceneMode === 'forced_switch') {
      this.subMenuOptions = ['SHIFT', 'SUMMARY', 'CANCEL'];
    } else if (mon.isEgg) {
      this.subMenuOptions = ['SUMMARY', 'SWITCH', 'CANCEL'];
    } else {
      const opts: string[] = ['SUMMARY', 'SWITCH', 'TAKE ITEM'];
      if (this.sceneMode === 'menu') {
        if (mon.moves.some((m) => m.moveId === 'fly')) opts.push('FLY');
        if (mon.moves.some((m) => m.moveId === 'flash')) opts.push('FLASH');
        if (mon.moves.some((m) => m.moveId === 'dive')) opts.push('DIVE');
      }
      opts.push('CANCEL');
      this.subMenuOptions = opts;
    }
  }

  private handleSubMenuConfirm(): void {
    const save = this.context.getSaveState();
    const party = this.getParty();
    const idx = this.cursorIndex;
    const mon = party[idx];
    const choice = this.subMenuOptions[this.subMenuCursor];
    this.subMenuOpen = false;
    if (!save || !mon) return;

    if (choice === 'CANCEL') {
      safePlaySfx(this.context, 'cancel');
      return;
    }

    if (choice === 'SUMMARY') {
      safePlaySfx(this.context, 'confirm');
      this.summaryOpen = true;
      this.summaryTab = 0;
      if (!mon.isEgg) {
        this.context.playCry?.(mon.speciesId);
      }
      return;
    }

    if (choice === 'SWITCH') {
      if (party.length <= 1) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(['You need at least 2 POKéMON to switch!'], {
          textSpeed: 'fast',
        });
        return;
      }
      safePlaySfx(this.context, 'confirm');
      this.swapSourceIndex = idx;
      return;
    }

    if (choice === 'TAKE ITEM') {
      if (!mon.heldItemId) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(['This POKéMON is not holding any item.'], {
          textSpeed: 'fast',
        });
        return;
      }
      const itemName = getItemDisplayName(mon.heldItemId, this.context.data);
      addItem(save, mon.heldItemId, 1);
      mon.heldItemId = null;
      safePlaySfx(this.context, 'confirm');
      this.messageOverlay.open([`Took ${itemName} and placed it in the BAG.`], {
        textSpeed: 'fast',
      });
      return;
    }

    if (choice === 'FLY' || choice === 'FLASH' || choice === 'DIVE') {
      const moveId = choice.toLowerCase();
      if (this.context.useFieldMove) {
        safePlaySfx(this.context, 'confirm');
        this.context.useFieldMove(moveId, idx);
      } else {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open([`Can't use ${choice} right now!`], {
          textSpeed: 'fast',
        });
      }
      return;
    }

    if (choice === 'SHIFT') {
      if (mon.isEgg) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open(["An EGG can't battle!"], {
          textSpeed: 'fast',
        });
        return;
      }
      const name = getPokemonDisplayName(mon, this.context.data);
      if (mon.currentHp <= 0) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open([`${name} has no energy left to battle!`], {
          textSpeed: 'fast',
        });
        return;
      }
      if (this.isMonActiveInBattle(idx)) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open([`${name} is already in battle!`], {
          textSpeed: 'fast',
        });
        return;
      }
      if (this.payload.excludedPartyIndices?.includes(idx)) {
        safePlaySfx(this.context, 'bump');
        this.messageOverlay.open([`${name} is already switching in!`], {
          textSpeed: 'fast',
        });
        return;
      }
      safePlaySfx(this.context, 'confirm');
      this.payload.onSelect?.(idx);
    }
  }

  private updateSummary(input: InputState): void {
    const party = this.getParty();
    if (input.justPressed.left || input.justPressed.right) {
      this.summaryTab = this.summaryTab === 0 ? 1 : 0;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.up && party.length > 0) {
      this.cursorIndex = (this.cursorIndex + party.length - 1) % party.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down && party.length > 0) {
      this.cursorIndex = (this.cursorIndex + 1) % party.length;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.b || input.justPressed.a) {
      safePlaySfx(this.context, 'cancel');
      this.summaryOpen = false;
    }
  }

  update(dtMs: number, input: InputState): void {
    if (this.evolutionOpen) {
      this.evolutionSubScene.update(dtMs, input);
      return;
    }

    if (this.messageOverlay.isActive()) {
      this.messageOverlay.update(dtMs, input);
      return;
    }

    if (this.summaryOpen) {
      this.updateSummary(input);
      return;
    }

    if (this.subMenuOpen) {
      if (input.justPressed.up) {
        this.subMenuCursor =
          (this.subMenuCursor + this.subMenuOptions.length - 1) %
          this.subMenuOptions.length;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.down) {
        this.subMenuCursor = (this.subMenuCursor + 1) % this.subMenuOptions.length;
        safePlaySfx(this.context, 'cursor');
        return;
      }
      if (input.justPressed.a) {
        this.handleSubMenuConfirm();
        return;
      }
      if (input.justPressed.b) {
        safePlaySfx(this.context, 'cancel');
        this.subMenuOpen = false;
      }
      return;
    }

    const party = this.getParty();
    const totalSlots = party.length + (this.isCancelable() ? 1 : 0);
    if (totalSlots === 0) {
      if (input.justPressed.b || input.justPressed.a) {
        this.closeScene();
      }
      return;
    }

    if (input.justPressed.up) {
      this.cursorIndex = (this.cursorIndex + totalSlots - 1) % totalSlots;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.down) {
      this.cursorIndex = (this.cursorIndex + 1) % totalSlots;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.left && this.cursorIndex > 0) {
      this.cursorIndex = 0;
      safePlaySfx(this.context, 'cursor');
      return;
    }
    if (input.justPressed.right && this.cursorIndex === 0 && totalSlots > 1) {
      this.cursorIndex = 1;
      safePlaySfx(this.context, 'cursor');
      return;
    }

    if (input.justPressed.a) {
      if (this.cursorIndex >= party.length) {
        this.closeScene();
      } else {
        this.handleSelectPokemon(this.cursorIndex);
      }
      return;
    }

    if (input.justPressed.b) {
      if (this.swapSourceIndex !== null) {
        safePlaySfx(this.context, 'cancel');
        this.swapSourceIndex = null;
      } else if (this.isCancelable()) {
        this.closeScene();
      } else {
        safePlaySfx(this.context, 'bump');
      }
    }
  }

  private drawEggGraphic(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const px = Math.round(x);
    const py = Math.round(y);
    const s = Math.max(12, Math.round(size));
    const cx = px + Math.floor(s / 2);
    const topY = py + Math.floor(s * 0.14);
    const w = Math.max(8, Math.floor(s * 0.56));
    const h = Math.max(10, Math.floor(s * 0.72));
    const leftX = cx - Math.floor(w / 2);

    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(leftX + 1, topY + h - 1, w - 2, 2);

    ctx.fillStyle = '#283038';
    ctx.fillRect(leftX + 2, topY - 1, w - 4, h + 2);
    ctx.fillRect(leftX, topY + 2, w, h - 4);

    ctx.fillStyle = '#f8f4e0';
    ctx.fillRect(leftX + 2, topY, w - 4, h);
    ctx.fillRect(leftX + 1, topY + 2, w - 2, h - 4);

    ctx.fillStyle = '#68b868';
    ctx.fillRect(leftX + 2, topY + Math.floor(h * 0.35), Math.max(2, Math.floor(w * 0.28)), Math.max(2, Math.floor(h * 0.2)));
    ctx.fillRect(leftX + w - Math.max(4, Math.floor(w * 0.36)), topY + Math.floor(h * 0.55), Math.max(2, Math.floor(w * 0.26)), Math.max(2, Math.floor(h * 0.18)));
  }

  private renderSummary(ctx: CanvasRenderingContext2D, mon: PokemonInstance): void {
    const species = this.context.data.getSpecies(mon.speciesId);
    const name = getPokemonDisplayName(mon, this.context.data);

    ctx.fillStyle = '#185060';
    ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);

    if (mon.isEgg) {
      drawWindow(ctx, 4, 4, 232, 20, { style: 'emerald' });
      drawPixelText(ctx, 'TRAINER MEMO', 12, 11, {
        color: EMERALD_PALETTE.emeraldDeep,
      });

      drawWindow(ctx, 4, 26, 86, 94, { style: 'standard' });
      this.drawEggGraphic(ctx, 24, 38, 46);
      drawPixelText(ctx, 'EGG', 47, 88, {
        color: EMERALD_PALETTE.textDark,
        align: 'center',
      });

      drawWindow(ctx, 92, 26, 144, 128, { style: 'standard' });
      drawPixelText(ctx, 'THE EGG WATCH', 100, 36, {
        color: EMERALD_PALETTE.emeraldDeep,
      });
      const steps = mon.eggStepsRemaining ?? 200;
      const hint =
        steps <= 40
          ? 'Sounds can be heard coming from inside! It will hatch soon!'
          : steps <= 120
            ? 'It moves occasionally. It appears close to hatching.'
            : 'What will hatch from this? It will take some time.';
      const lines = wrapPixelText(hint, 21);
      for (let i = 0; i < lines.length; i++) {
        drawPixelText(ctx, lines[i], 100, 54 + i * 12, {
          color: EMERALD_PALETTE.textDark,
        });
      }

      drawWindow(ctx, 4, 122, 86, 32, { style: 'hud' });
      drawPixelText(ctx, 'UP/DN: MON', 10, 128, { color: EMERALD_PALETTE.textDark });
      drawPixelText(ctx, 'B: BACK', 10, 140, { color: EMERALD_PALETTE.textRed });
      return;
    }

    // Header tabs
    drawWindow(ctx, 4, 4, 232, 20, { style: 'emerald' });
    drawPixelText(
      ctx,
      this.summaryTab === 0 ? 'POKéMON INFO (L/R)' : 'STATS & MOVES (L/R)',
      12,
      11,
      { color: EMERALD_PALETTE.emeraldDeep },
    );
    drawPixelText(ctx, `Lv${mon.level}`, 226, 11, {
      color: EMERALD_PALETTE.textDark,
      align: 'right',
    });

    // Left sprite card
    drawWindow(ctx, 4, 26, 86, 94, { style: 'standard' });
    renderPokemonSprite(
      ctx,
      this.context.sprites,
      species,
      mon.speciesId,
      24,
      36,
      46,
      { shiny: mon.shiny },
    );
    drawPixelText(ctx, name, 47, 86, {
      color: EMERALD_PALETTE.textDark,
      align: 'center',
    });
    drawGenderSymbol(ctx, mon.gender, 78, 86);
    if (species) {
      drawTypeBadge(ctx, species.types[0], 10, 99, 36);
      if (species.types[1]) {
        drawTypeBadge(ctx, species.types[1], 49, 99, 36);
      }
    }

    // Right panel
    drawWindow(ctx, 92, 26, 144, 128, { style: 'standard' });
    if (this.summaryTab === 0) {
      drawPixelText(ctx, `DEX No.${species?.dexNumber ?? '???'}`, 100, 34, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, `NATURE: ${mon.nature.toUpperCase()}`, 100, 46, {
        color: EMERALD_PALETTE.textBlue,
      });
      drawPixelText(
        ctx,
        `ABILITY: ${mon.ability.replace(/_/g, ' ').toUpperCase().slice(0, 12)}`,
        100,
        58,
        { color: EMERALD_PALETTE.emeraldDeep },
      );
      drawPixelText(ctx, `OT: ${mon.otName.toUpperCase()}`, 100, 70, {
        color: EMERALD_PALETTE.textDark,
      });
      drawPixelText(ctx, `EXP: ${mon.exp}`, 100, 82, {
        color: EMERALD_PALETTE.textDark,
      });
      drawExpBar(ctx, 100, 92, 120, 0.5);
      const held = mon.heldItemId
        ? getItemDisplayName(mon.heldItemId, this.context.data)
        : 'NONE';
      drawPixelText(ctx, `ITEM: ${held.slice(0, 15)}`, 100, 102, {
        color: EMERALD_PALETTE.textDark,
      });
      const metLines = wrapPixelText(`MET AT ${mon.metLocation.toUpperCase()} (Lv${mon.metLevel})`, 21);
      drawPixelText(ctx, metLines[0] ?? '', 100, 116, {
        color: EMERALD_PALETTE.borderMid,
      });
      drawPixelText(ctx, metLines[1] ?? '', 100, 127, {
        color: EMERALD_PALETTE.borderMid,
      });
    } else {
      drawPixelText(
        ctx,
        `HP:${mon.currentHp}/${mon.stats.hp}  ATK:${mon.stats.atk}`,
        100,
        34,
        { color: EMERALD_PALETTE.textDark },
      );
      drawPixelText(
        ctx,
        `DEF:${mon.stats.def}  SPA:${mon.stats.spa}`,
        100,
        45,
        { color: EMERALD_PALETTE.textDark },
      );
      drawPixelText(
        ctx,
        `SPD:${mon.stats.spd}  SPE:${mon.stats.spe}`,
        100,
        56,
        { color: EMERALD_PALETTE.textDark },
      );

      ctx.fillStyle = EMERALD_PALETTE.borderInner;
      ctx.fillRect(98, 67, 132, 1);

      for (let i = 0; i < MAX_PARTY_SIZE && i < mon.moves.length; i++) {
        const slot = mon.moves[i];
        const move = this.context.data.getMove(slot.moveId);
        const my = 72 + i * 19;
        if (move) {
          drawTypeBadge(ctx, move.type, 99, my, 36);
        }
        drawPixelText(
          ctx,
          getMoveDisplayName(slot.moveId, this.context.data).slice(0, 11),
          138,
          my + 1,
          { color: EMERALD_PALETTE.textDark },
        );
        drawPixelText(ctx, `PP ${slot.pp}/${slot.maxPp}`, 228, my + 10, {
          color: EMERALD_PALETTE.borderMid,
          align: 'right',
        });
      }
    }

    drawWindow(ctx, 4, 122, 86, 32, { style: 'hud' });
    drawPixelText(ctx, 'UP/DN: MON', 10, 128, { color: EMERALD_PALETTE.textDark });
    drawPixelText(ctx, 'B: BACK', 10, 140, { color: EMERALD_PALETTE.textRed });
  }

  private getTeachStatusLabel(mon: PokemonInstance): 'LEARNED' | 'ABLE' | 'NO' | null {
    if (this.sceneMode !== 'move_teach' || !this.payload.moveId) return null;
    if (mon.isEgg) return 'NO';
    if (mon.moves.some((m) => m.moveId === this.payload.moveId)) return 'LEARNED';
    const species = this.context.data.getSpecies(mon.speciesId);
    const item = this.payload.itemId
      ? this.context.data.getItem(this.payload.itemId)
      : undefined;
    const tmId =
      item?.effect.kind === 'tm_hm'
        ? item.effect.tmId.toLowerCase()
        : (this.payload.itemId ?? '').toLowerCase();
    const itemId = (this.payload.itemId ?? '').toLowerCase();
    const moveId = this.payload.moveId.toLowerCase();
    const able = Boolean(
      species?.tmCompatibility.some((entry) => {
        const e = entry.toLowerCase();
        return (
          e === tmId ||
          e === itemId ||
          e === moveId ||
          (tmId.length > 0 && e.startsWith(`${tmId}_`))
        );
      }),
    );
    return able ? 'ABLE' : 'NO';
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.evolutionOpen) {
      this.evolutionSubScene.render(ctx);
      return;
    }

    const party = this.getParty();
    if (this.summaryOpen && party[this.cursorIndex]) {
      this.renderSummary(ctx, party[this.cursorIndex]);
      return;
    }

    const bgImg = canDrawEmeraldImage(ctx) ? getEmeraldAsset('intro/party_bg.png') : null;
    const slotMainImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/party_slot_main.png')
      : null;
    const slotMainSelImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/party_slot_main_sel.png')
      : null;
    const slotWideImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/party_slot_wide.png')
      : null;
    const slotWideSelImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/party_slot_wide_sel.png')
      : null;
    const slotEmptyImg = canDrawEmeraldImage(ctx)
      ? getEmeraldAsset('intro/party_slot_empty.png')
      : null;
    const hasEmeraldPartyUi = Boolean(
      bgImg && slotMainImg && slotMainSelImg && slotWideImg && slotWideSelImg && slotEmptyImg,
    );

    if (hasEmeraldPartyUi && bgImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bgImg, 0, 0);
    } else {
      ctx.fillStyle = '#185058';
      ctx.fillRect(0, 0, GBA_WIDTH, GBA_HEIGHT);
    }

    const drawSlotHpFill = (
      barX: number,
      barY: number,
      barW: number,
      curHp: number,
      maxHp: number,
      barH: number = 2,
    ): void => {
      const ratio = Math.max(0, Math.min(1, curHp / Math.max(1, maxHp)));
      let fillW = Math.round(barW * ratio);
      if (curHp > 0 && fillW === 0) fillW = 1;
      if (fillW <= 0) return;
      const color =
        ratio <= 0.2
          ? EMERALD_PALETTE.hpRed
          : ratio <= 0.5
            ? EMERALD_PALETTE.hpYellow
            : EMERALD_PALETTE.hpGreen;
      const hi = ratio <= 0.2 ? '#f88878' : ratio <= 0.5 ? '#f8e878' : '#78f898';
      ctx.fillStyle = color;
      ctx.fillRect(barX, barY, fillW, barH);
      ctx.fillStyle = hi;
      ctx.fillRect(barX, barY, fillW, 1);
    };

    // Lead slot (left)
    const lead = party[0];
    const leadSelected = this.cursorIndex === 0;
    const leadSwapping = this.swapSourceIndex === 0;
    if (hasEmeraldPartyUi && slotMainImg && slotMainSelImg) {
      ctx.drawImage(leadSelected || leadSwapping ? slotMainSelImg : slotMainImg, 4, 16);
    } else {
      drawWindow(ctx, 4, 10, 88, 72, {
        style: leadSelected ? 'emerald' : 'standard',
        fill: leadSwapping
          ? '#fff2c8'
          : lead && lead.currentHp <= 0
            ? '#e8d0d0'
            : leadSelected
              ? '#e8fff2'
              : '#d0e4e8',
      });
    }

    if (lead) {
      const species = this.context.data.getSpecies(lead.speciesId);
      const leadIcon =
        !lead.isEgg && canDrawEmeraldImage(ctx)
          ? getPokemonEmeraldSprite(lead.speciesId, 'icon')
          : null;
      if (lead.isEgg) {
        this.drawEggGraphic(ctx, 8, 18, 26);
      } else if (hasEmeraldPartyUi && leadIcon) {
        const bounceFrame = leadSelected && Math.floor(Date.now() / 220) % 2 === 1 ? 1 : 0;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(leadIcon, 0, bounceFrame * 32, 32, 32, 4, 16, 30, 30);
      } else {
        renderPokemonSprite(
          ctx,
          this.context.sprites,
          species,
          lead.speciesId,
          8,
          16,
          28,
          { shiny: lead.shiny },
        );
      }
      const leadTeach = this.getTeachStatusLabel(lead);
      if (lead.isEgg) {
        drawPixelText(ctx, 'EGG', 36, 28, {
          color: hasEmeraldPartyUi ? '#ffffff' : EMERALD_PALETTE.textDark,
          shadowColor: hasEmeraldPartyUi ? '#303840' : EMERALD_PALETTE.textShadowLight,
        });
      } else if (hasEmeraldPartyUi) {
        const leadName = getPokemonDisplayName(lead, this.context.data).slice(0, 7);
        const lvLabel = `Lv${lead.level}`;
        drawPixelText(ctx, leadName, 35, 21, {
          color: '#ffffff',
          shadowColor: '#303840',
        });
        drawPixelText(ctx, lvLabel, 35, 33, {
          color: '#ffffff',
          shadowColor: '#303840',
        });
        drawGenderSymbol(ctx, lead.gender, 35 + measurePixelText(lvLabel) + 1, 33);
        // Track inside party_slot_main.png (at 4,16): x=24..71 (48px), y=36..37 (2px)
        drawSlotHpFill(28, 52, 48, lead.currentHp, lead.stats.hp, 2);
        if (leadTeach) {
          drawPixelText(ctx, leadTeach, 76, 57, {
            color: leadTeach === 'ABLE' ? '#90ffa8' : '#ff9890',
            shadowColor: '#303840',
            align: 'right',
          });
        } else {
          drawPixelText(ctx, `${lead.currentHp}/${lead.stats.hp}`, 76, 57, {
            color: '#ffffff',
            shadowColor: '#303840',
            align: 'right',
          });
        }
        drawStatusBadge(ctx, lead.status, 8, 56);
      } else {
        drawPixelText(
          ctx,
          getPokemonDisplayName(lead, this.context.data).slice(0, 9),
          38,
          16,
          { color: EMERALD_PALETTE.textDark },
        );
        drawPixelText(ctx, `Lv${lead.level}`, 38, 28, {
          color: EMERALD_PALETTE.emeraldDeep,
        });
        drawGenderSymbol(ctx, lead.gender, 76, 28);
        drawHpBar(ctx, 10, 48, 60, lead.currentHp, lead.stats.hp, true);
        drawPixelText(ctx, `${lead.currentHp}/${lead.stats.hp}`, 84, 57, {
          color: EMERALD_PALETTE.textDark,
          align: 'right',
        });
        drawStatusBadge(ctx, lead.status, 10, 66);
      }
      if (lead.heldItemId && !lead.isEgg) {
        if (hasEmeraldPartyUi) {
          // Small held-item badge tucked in bottom-right corner of sprite without overlapping HP
          ctx.fillStyle = '#283038';
          ctx.fillRect(25, 39, 7, 7);
          ctx.fillStyle = '#f8e058';
          ctx.fillRect(26, 40, 5, 5);
        } else {
          drawPixelText(ctx, 'ITM', 84, 67, {
            color: '#f8e058',
            shadowColor: '#303840',
            align: 'right',
          });
        }
      }
      if (leadTeach && !hasEmeraldPartyUi) {
        drawPixelText(ctx, leadTeach, 80, 67, {
          color:
            leadTeach === 'ABLE'
              ? EMERALD_PALETTE.emeraldDeep
              : EMERALD_PALETTE.textRed,
          align: 'right',
        });
      }
      if (leadSelected && !hasEmeraldPartyUi) {
        drawCursorArrow(ctx, 4, 12);
      }
    } else {
      drawPixelText(ctx, 'NO POKéMON', 44, 42, {
        color: EMERALD_PALETTE.borderMid,
        align: 'center',
      });
    }

    // Slots 1..5 (right column)
    for (let i = 1; i < MAX_PARTY_SIZE; i++) {
      const mon = party[i];
      const ry = 6 + (i - 1) * 25;
      const selected = this.cursorIndex === i;
      const swapping = this.swapSourceIndex === i;

      if (hasEmeraldPartyUi && slotWideImg && slotWideSelImg && slotEmptyImg) {
        const cardImg = !mon
          ? slotEmptyImg
          : selected || swapping
            ? slotWideSelImg
            : slotWideImg;
        ctx.drawImage(cardImg, 90, ry);
      } else {
        drawWindow(ctx, 96, ry, 140, 23, {
          style: selected ? 'emerald' : 'standard',
          fill: !mon
            ? '#204850'
            : swapping
              ? '#fff2c8'
              : mon.currentHp <= 0
                ? '#e8d0d0'
                : selected
                  ? '#e8fff2'
                  : '#d8e8ec',
        });
      }

      if (mon) {
        if (selected && !hasEmeraldPartyUi) {
          drawCursorArrow(ctx, 99, ry + 7);
        }
        const iconImg =
          !mon.isEgg && canDrawEmeraldImage(ctx)
            ? getPokemonEmeraldSprite(mon.speciesId, 'icon')
            : null;
        if (mon.isEgg) {
          this.drawEggGraphic(ctx, hasEmeraldPartyUi ? 94 : 103, ry + 2, 18);
        } else if (iconImg) {
          const bounceFrame = selected && Math.floor(Date.now() / 220) % 2 === 1 ? 1 : 0;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(
            iconImg,
            0,
            bounceFrame * 32,
            32,
            32,
            hasEmeraldPartyUi ? 92 : 101,
            ry + 1,
            20,
            20,
          );
        }
        const nameX = hasEmeraldPartyUi ? 114 : iconImg || mon.isEgg ? 122 : 107;
        const slotName = getPokemonDisplayName(mon, this.context.data).slice(
          0,
          hasEmeraldPartyUi ? 7 : iconImg ? 7 : 9,
        );
        const lvLabel = `Lv${mon.level}`;
        const teachLabel = this.getTeachStatusLabel(mon);
        drawPixelText(ctx, slotName, nameX, ry + 4, {
          color: hasEmeraldPartyUi ? '#ffffff' : EMERALD_PALETTE.textDark,
          shadowColor: hasEmeraldPartyUi ? '#303840' : EMERALD_PALETTE.textShadowLight,
        });
        if (mon.isEgg) {
          if (teachLabel) {
            drawPixelText(ctx, teachLabel, hasEmeraldPartyUi ? 226 : 230, ry + 14, {
              color: hasEmeraldPartyUi ? '#ff9890' : EMERALD_PALETTE.textRed,
              shadowColor: hasEmeraldPartyUi ? '#303840' : EMERALD_PALETTE.textShadowLight,
              align: 'right',
            });
          }
        } else {
          drawPixelText(ctx, lvLabel, nameX, ry + 14, {
            color: hasEmeraldPartyUi ? '#ffffff' : EMERALD_PALETTE.emeraldDeep,
            shadowColor: hasEmeraldPartyUi ? '#303840' : EMERALD_PALETTE.textShadowLight,
          });
          drawGenderSymbol(ctx, mon.gender, nameX + measurePixelText(slotName) + 1, ry + 4);
          if (hasEmeraldPartyUi) {
            // Track inside party_slot_wide.png (at 90,ry): x=88..135 (48px), y=11..12 (2px)
            drawSlotHpFill(178, ry + 11, 48, mon.currentHp, mon.stats.hp, 2);
            if (teachLabel) {
              drawPixelText(ctx, teachLabel, 226, ry + 14, {
                color: teachLabel === 'ABLE' ? '#90ffa8' : '#ff9890',
                shadowColor: '#303840',
                align: 'right',
              });
            } else {
              drawPixelText(ctx, `${mon.currentHp}/${mon.stats.hp}`, 226, ry + 14, {
                color: '#ffffff',
                shadowColor: '#303840',
                align: 'right',
              });
            }
            if (mon.status !== 'none') {
              drawStatusBadge(ctx, mon.status, 141, ry + 13);
            }
          } else {
            drawHpBar(ctx, 162, ry + 6, 52, mon.currentHp, mon.stats.hp, true);
            if (teachLabel) {
              drawPixelText(ctx, teachLabel, 230, ry + 14, {
                color:
                  teachLabel === 'ABLE'
                    ? EMERALD_PALETTE.emeraldDeep
                    : EMERALD_PALETTE.textRed,
                align: 'right',
              });
            } else {
              drawPixelText(ctx, `${mon.currentHp}/${mon.stats.hp}`, 230, ry + 14, {
                color: EMERALD_PALETTE.textDark,
                align: 'right',
              });
            }
            if (mon.status !== 'none') {
              drawStatusBadge(ctx, mon.status, 140, ry + 12);
            }
          }
        }
      }
    }

    // Bottom prompt / CANCEL button
    const cancelSelected = this.cursorIndex >= party.length;
    drawWindow(ctx, 4, 132, 162, 24, { style: 'standard' });
    const promptText =
      this.swapSourceIndex !== null
        ? 'MOVE TO WHERE?'
        : this.sceneMode === 'forced_switch'
          ? 'CHOOSE NEXT POKéMON!'
          : 'CHOOSE A POKéMON.';
    drawPixelText(ctx, promptText, 12, 140, {
      color: EMERALD_PALETTE.textDark,
    });

    if (this.isCancelable()) {
      if (hasEmeraldPartyUi) {
        if (cancelSelected) {
          drawCursorArrow(ctx, 180, 140);
        }
        drawPixelText(ctx, 'CANCEL', 213, 140, {
          color: cancelSelected ? '#fff060' : '#ffffff',
          shadowColor: '#302850',
          align: 'center',
        });
      } else {
        drawWindow(ctx, 170, 132, 66, 24, {
          style: cancelSelected ? 'emerald' : 'standard',
          fill: cancelSelected ? '#ffe8e8' : '#e8ecee',
        });
        if (cancelSelected) {
          drawCursorArrow(ctx, 176, 140);
        }
        drawPixelText(ctx, 'CANCEL', 186, 140, {
          color: EMERALD_PALETTE.textRed,
        });
      }
    }

    if (this.subMenuOpen) {
      const h = this.subMenuOptions.length * 13 + 10;
      const sx = 152;
      const sy = 130 - h;
      drawWindow(ctx, sx, sy, 84, h, { style: 'standard' });
      for (let i = 0; i < this.subMenuOptions.length; i++) {
        const oy = sy + 7 + i * 13;
        if (i === this.subMenuCursor) {
          drawCursorArrow(ctx, sx + 6, oy);
        }
        drawPixelText(ctx, this.subMenuOptions[i], sx + 15, oy, {
          color: EMERALD_PALETTE.textDark,
        });
      }
    }

    if (this.messageOverlay.isActive()) {
      this.messageOverlay.render(ctx);
    }
  }
}
