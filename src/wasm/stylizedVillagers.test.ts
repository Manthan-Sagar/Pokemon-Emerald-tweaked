import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GENERIC_VILLAGER_GRAPHICS_IDS,
  OBJ_EVENT_GFX,
  StylizedVillagerLibrary,
  facingDirToYaw,
  getVillagerSpec,
  isGenericVillagerGraphicsId,
} from './stylizedVillagers';
import type { SpriteAtlasEntry } from './voxelAtlas';

function computeSignedVolume(geometry: THREE.BufferGeometry): number {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const idx = geometry.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let sum = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    cross.crossVectors(b, c);
    sum += a.dot(cross) / 6;
  }
  return sum;
}

function hexLuminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = ((n >> 16) & 0xff) / 255;
  const g = ((n >> 8) & 0xff) / 255;
  const b = (n & 0xff) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function makeSprite(overrides: Partial<SpriteAtlasEntry> = {}): SpriteAtlasEntry {
  return {
    slot: 0,
    wx: 5.5,
    wz: 6.5,
    width: 16,
    height: 32,
    u0: 0,
    v0: 0,
    u1: 0.1,
    v1: 0.1,
    isPlayer: false,
    hasShadow: true,
    localId: 1,
    elevation: 3,
    graphicsId: OBJ_EVENT_GFX.GIRL_3,
    facingDir: 1,
    ...overrides,
  };
}

describe('stylizedVillagers', () => {
  let group: THREE.Group;
  let shadowTex: THREE.Texture;
  let lib: StylizedVillagerLibrary;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    group = new THREE.Group();
    shadowTex = new THREE.Texture();
    lib = new StylizedVillagerLibrary(group, shadowTex);
  });

  afterEach(() => {
    lib.dispose(true);
    shadowTex.dispose();
    vi.restoreAllMocks();
  });

  it('whitelists only ordinary generic human villagers and excludes named characters, player, creatures, items, and vehicles', () => {
    const included = [
      OBJ_EVENT_GFX.GIRL_3,
      OBJ_EVENT_GFX.MART_EMPLOYEE,
      OBJ_EVENT_GFX.MANIAC,
      OBJ_EVENT_GFX.TWIN,
      OBJ_EVENT_GFX.FAT_MAN,
      OBJ_EVENT_GFX.BOY_2,
      OBJ_EVENT_GFX.YOUNGSTER,
      OBJ_EVENT_GFX.WOMAN_2,
      OBJ_EVENT_GFX.WOMAN_5,
      OBJ_EVENT_GFX.POKEFAN_F,
      OBJ_EVENT_GFX.SCHOOL_KID_M,
      OBJ_EVENT_GFX.BOY_1,
      OBJ_EVENT_GFX.GENTLEMAN,
      OBJ_EVENT_GFX.OLD_MAN,
      OBJ_EVENT_GFX.OLD_WOMAN,
    ];
    for (const id of included) {
      expect(isGenericVillagerGraphicsId(id)).toBe(true);
      expect(getVillagerSpec(id)).not.toBeNull();
    }

    const excluded = [
      undefined,
      0, // BRENDAN_NORMAL
      1, // BRENDAN_MACH_BIKE
      4, // QUINTY_PLUMP
      5, // NINJA_BOY
      41, // RAYQUAZA_STILL
      58, // NURSE
      59, // ITEM_BALL
      60, // BERRY_TREE
      64, // PROF_BIRCH
      82, // CUTTABLE_TREE
      85, // TEALA
      89, // MAY_NORMAL
      94, // TRUCK
      97, // BIRCHS_BAG
      98, // ZIGZAGOON_1
      100, // RIVAL_BRENDAN_NORMAL
      105, // RIVAL_MAY_NORMAL
      125, // ROXANNE
      129, // NORMAN
      134, // STEVEN
      135, // WALLY
      143, // PIKACHU_DOLL
      195, // ARCHIE
      196, // MAXIE
      209, // PIKACHU
      215, // MOM
      219, // SCOTT
      227, // UNION_ROOM_NURSE
      230, // RED
      231, // LEAF
      240, // OBJ_EVENT_GFX_VAR_0
      255, // OBJ_EVENT_GFX_VAR_F
    ];
    for (const id of excluded) {
      expect(isGenericVillagerGraphicsId(id)).toBe(false);
    }
    expect(GENERIC_VILLAGER_GRAPHICS_IDS.size).toBe(35);
  });

  it('maps Emerald facing nibbles to world yaw with local +Z facing South', () => {
    expect(facingDirToYaw(1)).toBeCloseTo(0);
    expect(facingDirToYaw(2)).toBeCloseTo(Math.PI);
    expect(facingDirToYaw(3)).toBeCloseTo(-Math.PI * 0.5);
    expect(facingDirToYaw(4)).toBeCloseTo(Math.PI * 0.5);
    expect(facingDirToYaw(5)).toBeCloseTo(-Math.PI * 0.25);
    expect(facingDirToYaw(6)).toBeCloseTo(Math.PI * 0.25);
    expect(facingDirToYaw(7)).toBeCloseTo(-Math.PI * 0.75);
    expect(facingDirToYaw(8)).toBeCloseTo(Math.PI * 0.75);
    expect(facingDirToYaw(0)).toBeNull();
    expect(facingDirToYaw(undefined)).toBeNull();
  });

  it('builds grounded, outward-wound, bright-peach, dark-iris, snug-neck, clear-shoulder rigs with minimized draw calls across all 35 archetypes', () => {
    const seen = new Set<string>();
    const dyn = new Map<string, number>();
    const bodyMats = new Set<THREE.Material>();
    const hairMats = new Set<THREE.Material>();

    for (const id of GENERIC_VILLAGER_GRAPHICS_IDS) {
      lib.syncAndAnimate(
        makeSprite({ localId: id, graphicsId: id, wx: 2, wz: 2, facingDir: 1 }),
        0,
        0,
        0,
        seen,
        dyn,
      );
      const tpl = lib.getTemplate(id)!;
      expect(tpl).toBeDefined();
      bodyMats.add(tpl.bodyMat);
      hairMats.add(tpl.hairMat);

      // Bright peach faces & deep mainly-dark irises with subtle blush
      expect(hexLuminance(tpl.spec.skin)).toBeGreaterThan(0.80);
      expect(hexLuminance(tpl.spec.eyeTop)).toBeLessThan(0.13);
      expect(hexLuminance(tpl.spec.eyeMid)).toBeLessThan(0.32);
      expect(tpl.spec.blushAlpha).toBeLessThanOrEqual(0.30);

      // Short cozy neck tucked solidly under head so head never appears detached
      expect(tpl.metrics.neckH).toBeLessThanOrEqual(0.02);

      const closedMeshes: THREE.BufferGeometry[] = [
        tpl.hairMainGeo,
        tpl.torsoGeo,
        tpl.leftArmGeo,
        tpl.rightArmGeo,
        tpl.legShoeGeo,
      ];
      if (tpl.hairTails?.left) closedMeshes.push(tpl.hairTails.left);
      if (tpl.hairTails?.right) closedMeshes.push(tpl.hairTails.right);
      if (tpl.hairTails?.back) closedMeshes.push(tpl.hairTails.back);

      let badPos = false;
      let badNorm = false;
      for (const geo of closedMeshes) {
        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
            badPos = true;
          }
          const nLen = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
          if (!Number.isFinite(nLen) || Math.abs(nLen - 1) > 0.02) {
            badNorm = true;
          }
        }
        expect(computeSignedVolume(geo)).toBeGreaterThan(0);
      }
      expect(badPos).toBe(false);
      expect(badNorm).toBe(false);

      // Face hemisphere stays in front (+Z) with finite unit normals
      const facePos = tpl.faceGeo.getAttribute('position') as THREE.BufferAttribute;
      const faceNorm = tpl.faceGeo.getAttribute('normal') as THREE.BufferAttribute;
      let minFaceZ = Infinity;
      let badFaceNorm = false;
      for (let i = 0; i < facePos.count; i++) {
        minFaceZ = Math.min(minFaceZ, facePos.getZ(i));
        const nLen = Math.hypot(faceNorm.getX(i), faceNorm.getY(i), faceNorm.getZ(i));
        if (!Number.isFinite(nLen) || Math.abs(nLen - 1) > 0.02) badFaceNorm = true;
      }
      expect(minFaceZ).toBeGreaterThanOrEqual(-1e-4);
      expect(badFaceNorm).toBe(false);

      // Shoe soles grounded strictly at world y = 0.000
      tpl.legShoeGeo.computeBoundingBox();
      expect(tpl.legShoeGeo.boundingBox!.min.y + tpl.metrics.hipY).toBeCloseTo(0, 4);

      const inst = lib.getActiveInstances().find((v) => v.graphicsId === id)!;
      inst.root.updateMatrixWorld(true);

      // Minimize draw calls: merged static parts keep every villager <= 11 meshes (9 without tails)
      let meshCount = 0;
      inst.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) meshCount++;
      });
      const tailCount = (inst.hairTailL ? 1 : 0) + (inst.hairTailR ? 1 : 0) + (inst.hairTailB ? 1 : 0);
      expect(meshCount).toBe(9 + tailCount);

      // Verify arms visibly extend clear past torso max width (prevents FAT_MAN swallowed arms!)
      const torsoBox = new THREE.Box3().setFromObject(inst.torsoGroup.children[0]);
      const armBoxL = new THREE.Box3().setFromObject(inst.leftArmPivot);
      const armBoxR = new THREE.Box3().setFromObject(inst.rightArmPivot);
      const maxTorsoHalfX = Math.max(
        Math.abs(torsoBox.min.x - inst.root.position.x),
        Math.abs(torsoBox.max.x - inst.root.position.x),
      );
      expect(armBoxL.max.x - inst.root.position.x).toBeGreaterThan(maxTorsoHalfX - (tpl.spec.satchel ? 0.05 : 0));
      expect(inst.root.position.x - armBoxR.min.x).toBeGreaterThan(0.18);
      if (id === OBJ_EVENT_GFX.FAT_MAN) {
        // Stout belly has zero satchel; BOTH outer arm edges must clear the belly strongly!
        expect(armBoxL.max.x - inst.root.position.x).toBeGreaterThan(maxTorsoHalfX + 0.04);
        expect(inst.root.position.x - armBoxR.min.x).toBeGreaterThan(maxTorsoHalfX + 0.04);
      }

      // Grounded & fits cleanly inside 1-tile eye-level camera frame
      const box = new THREE.Box3().setFromObject(inst.bodyPivot);
      expect(box.min.y).toBeCloseTo(0, 3);
      expect(box.max.y).toBeGreaterThan(0.75);
      expect(box.max.y).toBeLessThan(1.16);
    }

    // All 35 archetypes share ONE bodyMat and ONE hairMat!
    expect(bodyMats.size).toBe(1);
    expect(hairMats.size).toBe(1);
    expect(lib.getTemplateCount()).toBe(GENERIC_VILLAGER_GRAPHICS_IDS.size);
  });

  it('keeps hair cap rim high above eyes while framing both sides of the face', () => {
    const seen = new Set<string>();
    const dyn = new Map<string, number>();
    lib.syncAndAnimate(makeSprite({ graphicsId: OBJ_EVENT_GFX.WOMAN_5, localId: 1 }), 0, 0, 0, seen, dyn);
    const tpl = lib.getTemplate(OBJ_EVENT_GFX.WOMAN_5)!;
    const hairPos = tpl.hairMainGeo.getAttribute('position') as THREE.BufferAttribute;
    const { headRx: rx, headRy: ry, headRz: rz } = tpl.metrics;

    let leftFrameVerts = 0;
    let rightFrameVerts = 0;
    for (let i = 0; i < hairPos.count; i++) {
      const hx = hairPos.getX(i);
      const hy = hairPos.getY(i);
      const hz = hairPos.getZ(i);
      const coversEyeZone =
        hz > 0.55 * rz &&
        Math.abs(hx) < 0.65 * rx &&
        hy > -0.30 * ry &&
        hy < 0.08 * ry;
      expect(coversEyeZone).toBe(false);
      if (hy < 0.1 * ry && hy > -0.6 * ry && hz > 0.1 * rz) {
        if (hx > rx * 0.72) leftFrameVerts++;
        if (hx < -rx * 0.72) rightFrameVerts++;
      }
    }
    expect(leftFrameVerts).toBeGreaterThan(8);
    expect(rightFrameVerts).toBeGreaterThan(8);
  });

  it('drives walking stride from movement and turns smoothly toward facingDir, not camera', () => {
    const seen = new Set<string>();
    const dyn = new Map<string, number>();

    lib.syncAndAnimate(makeSprite({ wx: 4.5, wz: 6.5, facingDir: 4 }), 0, 0, 0, seen, dyn);
    const inst = lib.getActiveInstances()[0];
    expect(inst.root.rotation.y).toBeCloseTo(Math.PI * 0.5, 4);
    expect(inst.walkBlend).toBe(0);

    let maxLegSwing = 0;
    let maxBodyLift = 0;
    for (let f = 1; f <= 12; f++) {
      seen.clear();
      dyn.clear();
      lib.syncAndAnimate(
        makeSprite({ wx: 4.5 + f * 0.06, wz: 6.5, facingDir: 4 }),
        0,
        f * 0.016,
        0.016,
        seen,
        dyn,
      );
      maxLegSwing = Math.max(maxLegSwing, Math.abs(inst.leftLegPivot.rotation.x));
      maxBodyLift = Math.max(maxBodyLift, inst.bodyPivot.position.y);
      expect(inst.bodyPivot.position.y).toBeGreaterThanOrEqual(0);
    }
    expect(inst.walkBlend).toBeGreaterThan(0.5);
    expect(maxLegSwing).toBeGreaterThan(0.2);
    expect(maxBodyLift).toBeGreaterThan(0.005);
    expect(inst.leftLegPivot.rotation.x * inst.leftArmPivot.rotation.x).toBeLessThanOrEqual(0);

    const finalX = 4.5 + 12 * 0.06;
    for (let f = 1; f <= 40; f++) {
      seen.clear();
      dyn.clear();
      lib.syncAndAnimate(
        makeSprite({ wx: finalX, wz: 6.5, facingDir: 2 }),
        0,
        0.2 + f * 0.025,
        0.025,
        seen,
        dyn,
      );
    }
    expect(inst.walkBlend).toBeLessThan(0.08);
    expect(Math.abs(inst.root.rotation.y)).toBeCloseTo(Math.PI, 1);
  });

  it('reuses shared templates and pooled instances and disposes owned GPU resources once', () => {
    const seen = new Set<string>();
    const dyn = new Map<string, number>();

    lib.syncAndAnimate(makeSprite({ localId: 1, graphicsId: OBJ_EVENT_GFX.GIRL_3, wx: 1, wz: 1 }), 0, 0, 0, seen, dyn);
    lib.syncAndAnimate(makeSprite({ localId: 2, graphicsId: OBJ_EVENT_GFX.GIRL_3, wx: 3, wz: 1 }), 0, 0, 0, seen, dyn);
    lib.endFrame(seen);
    expect(lib.getActiveCount()).toBe(2);
    expect(lib.getTemplateCount()).toBe(1);

    const tpl = lib.getTemplate(OBJ_EVENT_GFX.GIRL_3)!;
    const faceGeoDispose = vi.spyOn(tpl.faceGeo, 'dispose');
    const faceMatDispose = vi.spyOn(tpl.faceMat, 'dispose');
    const bodyMatDispose = vi.spyOn(tpl.bodyMat, 'dispose');
    const hairMatDispose = vi.spyOn(tpl.hairMat, 'dispose');
    const faceTexDispose = vi.spyOn(tpl.textures[0], 'dispose');
    const sharedShadowDispose = vi.spyOn(shadowTex, 'dispose');

    lib.clearInstances();
    expect(lib.getActiveCount()).toBe(0);
    expect(group.children).toHaveLength(0);
    expect(faceGeoDispose).not.toHaveBeenCalled();

    lib.dispose(true);
    lib.dispose(true);
    expect(faceGeoDispose).toHaveBeenCalledTimes(1);
    expect(faceMatDispose).toHaveBeenCalledTimes(1);
    expect(bodyMatDispose).toHaveBeenCalledTimes(1);
    expect(hairMatDispose).toHaveBeenCalledTimes(1);
    expect(faceTexDispose).toHaveBeenCalledTimes(1);
    expect(sharedShadowDispose).not.toHaveBeenCalled();
  });
});
