import { GBA_FLASH_SECTOR_SIZE } from './types';

export const WASM_SAVE_STORAGE_KEY = 'pokeemerald.wasm.flash.v1';

const SAVE_SECTORS_PER_SLOT = 14;
const SAVE_SECTOR_SIGNATURE = 0x08012025;
const SAVE_SECTOR_DATA_SIZES = [
  0x0f2c,
  0x0f80, 0x0f80, 0x0f80, 0x0f08,
  0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
];
const VANILLA_SAVE_SECTOR_DATA_SIZES = SAVE_SECTOR_DATA_SIZES;
const LEGACY_0F0C_SAVE_SECTOR_DATA_SIZES = [
  0x0f2c,
  0x0f80, 0x0f80, 0x0f80, 0x0f0c,
  0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
];
const LEGACY_WASM_SAVE_SECTOR_DATA_SIZES = [
  0x0f08,
  0x0f80, 0x0f80, 0x0f80, 0x0dc4,
  0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
];
const LEGACY_WASM_FRONTEND_SAVE_SECTOR_DATA_SIZES = [
  0x0f08,
  0x0f80, 0x0f80, 0x0f80, 0x0dc0,
  0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0,
];

const SAVE_BLOCK2_SIZE = 0x0f2c;
const SAVE_BLOCK1_SIZE = 0x3d88;
const LEGACY_SAVE_BLOCK2_SIZE = 0x0f08;
const LEGACY_SAVE_BLOCK1_SIZE = 0x3c44;
const SAVE_BLOCK2_ENCRYPTION_KEY_OFFSET = 0x0ac;
const SAVE_BLOCK1_COINS_OFFSET = 0x494;
const SAVE_BAG_POCKETS: ReadonlyArray<readonly [number, number, number]> = [
  [0x560, 30, 99],
  [0x5d8, 30, 99],
  [0x650, 16, 99],
  [0x690, 64, 99],
  [0x790, 46, 999],
];

export function hashBytes(bytes: Uint8Array): number {
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    const chunk = bytes.subarray(i, i + 0x8000);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function readSaveU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readSaveU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function writeSaveU16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
}

export function saveSectorChecksum(
  bytes: Uint8Array,
  offset: number,
  size: number,
): number {
  let sum = 0;
  let i = 0;
  for (; i + 3 < size; i += 4) {
    sum = (sum + readSaveU32(bytes, offset + i)) >>> 0;
  }
  for (; i < size; i++) {
    sum = (sum + (bytes[offset + i] << ((i & 3) * 8))) >>> 0;
  }
  return ((sum >>> 16) + (sum & 0xffff)) & 0xffff;
}

export function hasValidEmeraldSaveSlot(
  bytes: Uint8Array,
  slot: number,
  sectorDataSizes: readonly number[] = SAVE_SECTOR_DATA_SIZES,
): boolean {
  let validSectorFlags = 0;
  const firstSector = slot * SAVE_SECTORS_PER_SLOT;

  for (let i = 0; i < SAVE_SECTORS_PER_SLOT; i++) {
    const sectorOffset = (firstSector + i) * GBA_FLASH_SECTOR_SIZE;
    if (sectorOffset + GBA_FLASH_SECTOR_SIZE > bytes.length) return false;
    const id = readSaveU16(bytes, sectorOffset + 0x0ff4);
    const checksum = readSaveU16(bytes, sectorOffset + 0x0ff6);
    const signature = readSaveU32(bytes, sectorOffset + 0x0ff8);
    const dataSize = sectorDataSizes[id];

    if (
      signature === SAVE_SECTOR_SIGNATURE &&
      dataSize !== undefined &&
      checksum === saveSectorChecksum(bytes, sectorOffset, dataSize)
    ) {
      validSectorFlags |= 1 << id;
    }
  }

  return validSectorFlags === (1 << SAVE_SECTORS_PER_SLOT) - 1;
}

export function isValidEmeraldSave(
  bytes: Uint8Array,
  sectorDataSizes: readonly number[] = SAVE_SECTOR_DATA_SIZES,
): boolean {
  return (
    hasValidEmeraldSaveSlot(bytes, 0, sectorDataSizes) ||
    hasValidEmeraldSaveSlot(bytes, 1, sectorDataSizes)
  );
}

function isValidCurrentBuildSave(bytes: Uint8Array): boolean {
  return (
    isValidEmeraldSave(bytes, SAVE_SECTOR_DATA_SIZES) ||
    isValidEmeraldSave(bytes, VANILLA_SAVE_SECTOR_DATA_SIZES)
  );
}

function copyRange(
  dst: Uint8Array,
  dstOffset: number,
  src: Uint8Array,
  srcOffset: number,
  size: number,
): void {
  dst.set(src.subarray(srcOffset, srcOffset + size), dstOffset);
}

function copyLegacyArray(
  dst: Uint8Array,
  dstOffset: number,
  dstElementSize: number,
  src: Uint8Array,
  srcOffset: number,
  srcElementSize: number,
  count: number,
): void {
  for (let i = 0; i < count; i++) {
    copyRange(
      dst,
      dstOffset + i * dstElementSize,
      src,
      srcOffset + i * srcElementSize,
      srcElementSize,
    );
  }
}

function readSlotSaveBlocks(
  bytes: Uint8Array,
  slot: number,
  sectorDataSizes: readonly number[],
  saveBlock2Size: number,
  saveBlock1Size: number,
): { saveBlock1: Uint8Array; saveBlock2: Uint8Array } {
  const saveBlock2 = new Uint8Array(saveBlock2Size);
  const saveBlock1 = new Uint8Array(saveBlock1Size);
  const firstSector = slot * SAVE_SECTORS_PER_SLOT;

  for (let i = 0; i < SAVE_SECTORS_PER_SLOT; i++) {
    const sectorOffset = (firstSector + i) * GBA_FLASH_SECTOR_SIZE;
    const id = readSaveU16(bytes, sectorOffset + 0x0ff4);
    const size = sectorDataSizes[id];
    if (size === undefined) continue;

    if (id === 0) {
      copyRange(saveBlock2, 0, bytes, sectorOffset, Math.min(size, saveBlock2.length));
    } else if (id >= 1 && id <= 4) {
      copyRange(
        saveBlock1,
        (id - 1) * 0x0f80,
        bytes,
        sectorOffset,
        Math.min(size, saveBlock1.length - (id - 1) * 0x0f80),
      );
    }
  }

  return { saveBlock1, saveBlock2 };
}

function saveKeyScore(saveBlock1: Uint8Array, key: number): number {
  let score = (readSaveU32(saveBlock1, 0x490) ^ key) <= 999999 ? 20 : -20;

  for (const [offset, count, maxQuantity] of SAVE_BAG_POCKETS) {
    for (let i = 0; i < count; i++) {
      const itemOffset = offset + i * 4;
      const itemId = readSaveU16(saveBlock1, itemOffset);
      const quantity = (readSaveU16(saveBlock1, itemOffset + 2) ^ key) & 0xffff;
      if (itemId === 0) score += quantity === 0 ? 1 : -1;
      else if (itemId < 377 && quantity > 0 && quantity <= maxQuantity) score += 3;
      else score -= 3;
    }
  }

  return score;
}

function isLikelyLegacyWasmSaveBlock(blocks: {
  saveBlock1: Uint8Array;
  saveBlock2: Uint8Array;
}): boolean {
  const legacyKey = readSaveU32(blocks.saveBlock2, 0x0a8);
  const currentKey = readSaveU32(blocks.saveBlock2, SAVE_BLOCK2_ENCRYPTION_KEY_OFFSET);
  if (legacyKey === currentKey) return false;
  return (
    saveKeyScore(blocks.saveBlock1, legacyKey) >
    saveKeyScore(blocks.saveBlock1, currentKey) + 20
  );
}

function isPlausibleBagQuantity(
  itemId: number,
  quantity: number,
  maxQuantity: number,
): boolean {
  if (itemId === 0) return quantity === 0;
  return itemId < 377 && quantity > 0 && quantity <= maxQuantity;
}

function bagQuantityKeyScore(saveBlock1: Uint8Array, key: number): number {
  let score = 0;
  const keyLow = key & 0xffff;

  for (const [offset, count, maxQuantity] of SAVE_BAG_POCKETS) {
    for (let i = 0; i < count; i++) {
      const itemOffset = offset + i * 4;
      const itemId = readSaveU16(saveBlock1, itemOffset);
      const quantity = (readSaveU16(saveBlock1, itemOffset + 2) ^ keyLow) & 0xffff;
      if (isPlausibleBagQuantity(itemId, quantity, maxQuantity)) {
        score += itemId === 0 ? 2 : 5;
      } else {
        score += itemId === 0 ? -2 : -5;
      }
    }
  }

  return score;
}

function staleBagQuantityKey(saveBlock1: Uint8Array, currentKey: number): number | null {
  const currentKeyLow = currentKey & 0xffff;
  const candidates = new Set<number>();

  for (const [offset, count] of SAVE_BAG_POCKETS) {
    for (let i = 0; i < count; i++) {
      const itemOffset = offset + i * 4;
      if (readSaveU16(saveBlock1, itemOffset) === 0) {
        const rawQuantity = readSaveU16(saveBlock1, itemOffset + 2);
        if (rawQuantity !== currentKeyLow) candidates.add(rawQuantity);
      }
    }
  }

  const currentScore = bagQuantityKeyScore(saveBlock1, currentKeyLow);
  let bestKey = currentKeyLow;
  let bestScore = currentScore;
  for (const candidate of candidates) {
    const score = bagQuantityKeyScore(saveBlock1, candidate);
    if (score > bestScore) {
      bestKey = candidate;
      bestScore = score;
    }
  }

  return bestKey !== currentKeyLow && bestScore > currentScore + 100 && bestScore > 100
    ? bestKey
    : null;
}

function repairStaleBagEncryption(blocks: {
  saveBlock1: Uint8Array;
  saveBlock2: Uint8Array;
}): { saveBlock1: Uint8Array; saveBlock2: Uint8Array } | null {
  const currentKey = readSaveU32(blocks.saveBlock2, SAVE_BLOCK2_ENCRYPTION_KEY_OFFSET);
  const currentKeyLow = currentKey & 0xffff;
  const oldKey = staleBagQuantityKey(blocks.saveBlock1, currentKey);
  if (oldKey === null) return null;

  const saveBlock1 = new Uint8Array(blocks.saveBlock1);
  let didRepair = false;
  for (const [offset, count, maxQuantity] of SAVE_BAG_POCKETS) {
    for (let i = 0; i < count; i++) {
      const quantityOffset = offset + i * 4 + 2;
      const itemId = readSaveU16(saveBlock1, quantityOffset - 2);
      const rawQuantity = readSaveU16(saveBlock1, quantityOffset);
      const currentQuantity = (rawQuantity ^ currentKeyLow) & 0xffff;
      const oldQuantity = (rawQuantity ^ oldKey) & 0xffff;
      if (
        isPlausibleBagQuantity(itemId, currentQuantity, maxQuantity) ||
        !isPlausibleBagQuantity(itemId, oldQuantity, maxQuantity)
      ) {
        continue;
      }

      const decoded = (readSaveU16(saveBlock1, quantityOffset) ^ oldKey) & 0xffff;
      writeSaveU16(saveBlock1, quantityOffset, decoded ^ currentKeyLow);
      didRepair = true;
    }
  }

  const rawCoins = readSaveU16(saveBlock1, SAVE_BLOCK1_COINS_OFFSET);
  const currentCoins = (rawCoins ^ currentKeyLow) & 0xffff;
  const oldCoins = (rawCoins ^ oldKey) & 0xffff;
  if (oldCoins <= 9999 && (currentCoins > 9999 || rawCoins === oldKey)) {
    writeSaveU16(saveBlock1, SAVE_BLOCK1_COINS_OFFSET, oldCoins ^ currentKeyLow);
    didRepair = true;
  }

  return didRepair ? { saveBlock1, saveBlock2: blocks.saveBlock2 } : null;
}

function migrateLegacySaveBlock2(src: Uint8Array): Uint8Array {
  const dst = new Uint8Array(0x0f2c);
  copyRange(dst, 0, src, 0, 0x98);
  copyRange(dst, 0x98, src, 0x98, 5);
  copyRange(dst, 0xa0, src, 0x9e, 5);
  copyRange(dst, 0xa8, src, 0xa4, 0xe64);
  return dst;
}

function migrateLegacySaveBlock1(src: Uint8Array): Uint8Array {
  const dst = new Uint8Array(SAVE_BLOCK1_SIZE);
  copyRange(dst, 0, src, 0, 0x848);
  copyLegacyArray(dst, 0x848, 8, src, 0x848, 7, 40);
  copyRange(dst, 0x988, src, 0x960, 0x166c - 0x960);
  copyLegacyArray(dst, 0x169c, 8, src, 0x1674, 6, 128);
  copyRange(dst, 0x1a9c, src, 0x1974, 0x2be0 - 0x1974);
  copyLegacyArray(dst, 0x2be0, 36, src, 0x2ab8, 34, 16);
  copyRange(dst, 0x2e20, src, 0x2cd8, 0x3150 - 0x2cd8);
  copyRange(dst, 0x3150, src, 0x3008, 85);
  copyRange(dst, 0x31a8, src, 0x305e, 11);
  copyRange(dst, 0x31b3, src, 0x306c, 20);
  copyRange(dst, 0x31c7, src, 0x3080, 21);
  copyRange(dst, 0x31dc, src, 0x3098, 0x3c44 - 0x3098);
  return dst;
}

function writeCurrentSaveSlot(
  out: Uint8Array,
  source: Uint8Array,
  slot: number,
  currentBlocks: { saveBlock1: Uint8Array; saveBlock2: Uint8Array },
): void {
  const firstSector = slot * SAVE_SECTORS_PER_SLOT;

  for (let i = 0; i < SAVE_SECTORS_PER_SLOT; i++) {
    const sectorOffset = (firstSector + i) * GBA_FLASH_SECTOR_SIZE;
    const id = readSaveU16(source, sectorOffset + 0x0ff4);
    const size = SAVE_SECTOR_DATA_SIZES[id];
    if (size === undefined) continue;

    out.fill(0, sectorOffset, sectorOffset + 0x0ff4);
    if (id === 0) {
      copyRange(
        out,
        sectorOffset,
        currentBlocks.saveBlock2,
        0,
        Math.min(size, currentBlocks.saveBlock2.length),
      );
    } else if (id >= 1 && id <= 4) {
      const blockOffset = (id - 1) * 0x0f80;
      const available = Math.max(0, currentBlocks.saveBlock1.length - blockOffset);
      copyRange(
        out,
        sectorOffset,
        currentBlocks.saveBlock1,
        blockOffset,
        Math.min(size, available),
      );
    } else {
      copyRange(out, sectorOffset, source, sectorOffset, size);
    }
    writeSaveU16(
      out,
      sectorOffset + 0x0ff6,
      saveSectorChecksum(out, sectorOffset, size),
    );
  }
}

function migrateLegacyWasmSave(bytes: Uint8Array): Uint8Array | null {
  const out = new Uint8Array(bytes);
  let didMigrate = false;

  for (let slot = 0; slot < 2; slot++) {
    for (const legacySizes of [
      LEGACY_WASM_SAVE_SECTOR_DATA_SIZES,
      LEGACY_WASM_FRONTEND_SAVE_SECTOR_DATA_SIZES,
    ]) {
      if (!hasValidEmeraldSaveSlot(bytes, slot, legacySizes)) continue;
      const blocks = readSlotSaveBlocks(
        bytes,
        slot,
        legacySizes,
        LEGACY_SAVE_BLOCK2_SIZE,
        LEGACY_SAVE_BLOCK1_SIZE,
      );
      if (!isLikelyLegacyWasmSaveBlock(blocks)) continue;
      writeCurrentSaveSlot(out, bytes, slot, {
        saveBlock2: migrateLegacySaveBlock2(blocks.saveBlock2),
        saveBlock1: migrateLegacySaveBlock1(blocks.saveBlock1),
      });
      didMigrate = true;
      break;
    }
  }

  return didMigrate ? out : null;
}

function repairStaleBagEncryptionSave(bytes: Uint8Array): Uint8Array | null {
  const out = new Uint8Array(bytes);
  let didRepair = false;

  for (let slot = 0; slot < 2; slot++) {
    let sectorDataSizes: readonly number[] | null = null;
    if (hasValidEmeraldSaveSlot(bytes, slot, SAVE_SECTOR_DATA_SIZES)) {
      sectorDataSizes = SAVE_SECTOR_DATA_SIZES;
    } else if (hasValidEmeraldSaveSlot(bytes, slot, LEGACY_0F0C_SAVE_SECTOR_DATA_SIZES)) {
      sectorDataSizes = LEGACY_0F0C_SAVE_SECTOR_DATA_SIZES;
    }
    if (!sectorDataSizes) continue;

    const blocks = readSlotSaveBlocks(
      bytes,
      slot,
      sectorDataSizes,
      SAVE_BLOCK2_SIZE,
      SAVE_BLOCK1_SIZE,
    );
    const repaired = repairStaleBagEncryption(blocks);
    if (repaired) {
      writeCurrentSaveSlot(out, bytes, slot, repaired);
      didRepair = true;
    } else if (sectorDataSizes === LEGACY_0F0C_SAVE_SECTOR_DATA_SIZES) {
      writeCurrentSaveSlot(out, bytes, slot, blocks);
      didRepair = true;
    }
  }

  return didRepair ? out : null;
}

export function normalizeSaveForCurrentBuild(bytes: Uint8Array): Uint8Array | null {
  const migrated = migrateLegacyWasmSave(bytes);
  if (migrated) return repairStaleBagEncryptionSave(migrated) ?? migrated;

  const repaired = repairStaleBagEncryptionSave(bytes);
  if (repaired) return repaired;

  return isValidCurrentBuildSave(bytes) ? bytes : null;
}
