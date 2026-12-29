import * as THREE from 'three';
import type { SpriteAtlasEntry } from './voxelAtlas';

/**
 * Explicitly whitelisted generic ordinary human villager graphics IDs from
 * pokeemerald/include/constants/event_objects.h.
 * Excludes player avatars, rivals, named characters (Mom, Birch, Norman, gym
 * leaders, Frontier brains, villains, Scott, etc.), Nurse, Scientist, Teala,
 * Pokémon, dolls/cushions, vehicles, bikes, swimmers, items, and dynamic vars.
 */
export const OBJ_EVENT_GFX = {
  TWIN: 6,
  BOY_1: 7,
  GIRL_1: 8,
  BOY_2: 9,
  GIRL_2: 10,
  LITTLE_BOY: 11,
  LITTLE_GIRL: 12,
  BOY_3: 13,
  GIRL_3: 14,
  RICH_BOY: 15,
  WOMAN_1: 16,
  FAT_MAN: 17,
  POKEFAN_F: 18,
  MAN_1: 19,
  WOMAN_2: 20,
  EXPERT_M: 21,
  EXPERT_F: 22,
  MAN_2: 23,
  WOMAN_3: 24,
  POKEFAN_M: 25,
  WOMAN_4: 26,
  OLD_MAN: 29,
  OLD_WOMAN: 30,
  MAN_3: 33,
  WOMAN_5: 34,
  YOUNGSTER: 35,
  SCHOOL_KID_M: 38,
  MANIAC: 39,
  BEAUTY: 45,
  LASS: 47,
  GENTLEMAN: 48,
  MAN_4: 65,
  MAN_5: 66,
  MART_EMPLOYEE: 83,
  LITTLE_BOY_3: 136,
} as const;

export const GENERIC_VILLAGER_GRAPHICS_IDS: ReadonlySet<number> = new Set<number>(
  Object.values(OBJ_EVENT_GFX),
);

export function isGenericVillagerGraphicsId(
  graphicsId: number | undefined,
): graphicsId is number {
  return typeof graphicsId === 'number' && GENERIC_VILLAGER_GRAPHICS_IDS.has(graphicsId);
}

/**
 * Converts Emerald DIR_* facing nibble (offset 0x18 low nibble) into Three.js
 * rotation.y for a character sculpted facing local +Z.
 * DIR_SOUTH=1 (+Z -> 0), DIR_NORTH=2 (-Z -> PI), DIR_WEST=3 (-X -> -PI/2), DIR_EAST=4 (+X -> PI/2).
 */
export function facingDirToYaw(facingDir: number | undefined): number | null {
  switch (facingDir) {
    case 1: return 0;
    case 2: return Math.PI;
    case 3: return -Math.PI * 0.5;
    case 4: return Math.PI * 0.5;
    case 5: return -Math.PI * 0.25;
    case 6: return Math.PI * 0.25;
    case 7: return -Math.PI * 0.75;
    case 8: return Math.PI * 0.75;
    default: return null;
  }
}

export type BodyClass = 'little' | 'kid' | 'adultF' | 'adultM' | 'stout' | 'elderM' | 'elderF';
export type HairStyle =
  | 'bob'
  | 'twinTails'
  | 'ponytail'
  | 'longWaves'
  | 'bun'
  | 'shortTidy'
  | 'spikyBoy'
  | 'sweptSide'
  | 'elderSide';
export type OutfitStyle =
  | 'dressApron'
  | 'pinafore'
  | 'clerkVest'
  | 'travelerCardigan'
  | 'sportJacket'
  | 'stoutVest'
  | 'gentlemanSuit'
  | 'elderCoat'
  | 'elderShawl'
  | 'chicBlouse';
export type HatStyle = 'none' | 'visorCap' | 'sportCap' | 'sunHat' | 'bowlerHat' | 'flatCap' | 'beret' | 'headband' | 'flowerClip';
export type BrowStyle = 'soft' | 'bright' | 'playful' | 'calm' | 'bushy';
export type MouthStyle = 'smile' | 'happy' | 'grin' | 'gentle' | 'mustacheSmile';
export type EyeShape = 'large' | 'round' | 'almond' | 'serene';

export interface VillagerSpec {
  id: number;
  label: string;
  body: BodyClass;
  hair: HairStyle;
  outfit: OutfitStyle;
  hat: HatStyle;
  glasses?: boolean;
  cane?: boolean;
  satchel?: boolean;
  skin: string;
  blush: string;
  blushAlpha: number;
  hairColor: string;
  hairHighlight: string;
  eyeTop: string;
  eyeMid: string;
  eyeBot: string;
  eyeShape: EyeShape;
  brow: BrowStyle;
  mouth: MouthStyle;
  primary: string;
  secondary: string;
  accent: string;
  bottoms: string;
  socks: string;
  shoes: string;
  sole: string;
  hatColor: string;
  hatTrim: string;
  bagColor?: string;
}

interface BodyMetrics {
  hipY: number;
  hipX: number;
  legLen: number;
  legRTop: number;
  legRBot: number;
  shoeLen: number;
  shoeW: number;
  shoeH: number;
  torsoH: number;
  torsoRx: number;
  torsoRz: number;
  waistScale: number;
  bellyBulge: number;
  shoulderX: number;
  armRestZ: number;
  armLen: number;
  armR: number;
  handR: number;
  neckH: number;
  neckR: number;
  headRx: number;
  headRy: number;
  headRz: number;
  shadowRx: number;
  shadowRz: number;
  strideSwing: number;
  strideBounce: number;
}

// Short cozy chibi necks & shoulders extending strictly past torso max width so
// heads sit warmly on collars and arms always read crisply from every angle.
const BODY_METRICS: Readonly<Record<BodyClass, BodyMetrics>> = {
  little: {
    hipY: 0.215, hipX: 0.064, legLen: 0.135, legRTop: 0.044, legRBot: 0.036,
    shoeLen: 0.125, shoeW: 0.056, shoeH: 0.080,
    torsoH: 0.225, torsoRx: 0.124, torsoRz: 0.100, waistScale: 0.90, bellyBulge: 0.04,
    shoulderX: 0.146, armRestZ: 0.22, armLen: 0.188, armR: 0.040, handR: 0.041,
    neckH: 0.012, neckR: 0.052,
    headRx: 0.194, headRy: 0.172, headRz: 0.168,
    shadowRx: 0.26, shadowRz: 0.22, strideSwing: 0.56, strideBounce: 0.026,
  },
  kid: {
    hipY: 0.275, hipX: 0.072, legLen: 0.185, legRTop: 0.048, legRBot: 0.038,
    shoeLen: 0.145, shoeW: 0.060, shoeH: 0.090,
    torsoH: 0.275, torsoRx: 0.140, torsoRz: 0.110, waistScale: 0.88, bellyBulge: 0.03,
    shoulderX: 0.164, armRestZ: 0.20, armLen: 0.232, armR: 0.042, handR: 0.041,
    neckH: 0.014, neckR: 0.054,
    headRx: 0.202, headRy: 0.180, headRz: 0.174,
    shadowRx: 0.28, shadowRz: 0.24, strideSwing: 0.58, strideBounce: 0.030,
  },
  adultF: {
    hipY: 0.315, hipX: 0.076, legLen: 0.220, legRTop: 0.050, legRBot: 0.037,
    shoeLen: 0.150, shoeW: 0.058, shoeH: 0.095,
    torsoH: 0.312, torsoRx: 0.142, torsoRz: 0.110, waistScale: 0.82, bellyBulge: 0.02,
    shoulderX: 0.166, armRestZ: 0.19, armLen: 0.258, armR: 0.041, handR: 0.040,
    neckH: 0.016, neckR: 0.052,
    headRx: 0.198, headRy: 0.178, headRz: 0.172,
    shadowRx: 0.29, shadowRz: 0.25, strideSwing: 0.52, strideBounce: 0.026,
  },
  adultM: {
    hipY: 0.320, hipX: 0.080, legLen: 0.222, legRTop: 0.054, legRBot: 0.042,
    shoeLen: 0.160, shoeW: 0.064, shoeH: 0.098,
    torsoH: 0.324, torsoRx: 0.162, torsoRz: 0.124, waistScale: 0.92, bellyBulge: 0.03,
    shoulderX: 0.190, armRestZ: 0.20, armLen: 0.270, armR: 0.046, handR: 0.043,
    neckH: 0.016, neckR: 0.058,
    headRx: 0.200, headRy: 0.180, headRz: 0.174,
    shadowRx: 0.31, shadowRz: 0.26, strideSwing: 0.54, strideBounce: 0.028,
  },
  stout: {
    hipY: 0.292, hipX: 0.094, legLen: 0.194, legRTop: 0.062, legRBot: 0.047,
    shoeLen: 0.166, shoeW: 0.068, shoeH: 0.098,
    torsoH: 0.342, torsoRx: 0.196, torsoRz: 0.164, waistScale: 1.00, bellyBulge: 0.10,
    shoulderX: 0.232, armRestZ: 0.26, armLen: 0.264, armR: 0.051, handR: 0.046,
    neckH: 0.014, neckR: 0.062,
    headRx: 0.206, headRy: 0.182, headRz: 0.178,
    shadowRx: 0.34, shadowRz: 0.30, strideSwing: 0.44, strideBounce: 0.024,
  },
  elderM: {
    hipY: 0.298, hipX: 0.078, legLen: 0.203, legRTop: 0.052, legRBot: 0.041,
    shoeLen: 0.156, shoeW: 0.062, shoeH: 0.095,
    torsoH: 0.312, torsoRx: 0.158, torsoRz: 0.126, waistScale: 0.94, bellyBulge: 0.06,
    shoulderX: 0.186, armRestZ: 0.20, armLen: 0.258, armR: 0.044, handR: 0.042,
    neckH: 0.014, neckR: 0.056,
    headRx: 0.198, headRy: 0.178, headRz: 0.173,
    shadowRx: 0.30, shadowRz: 0.26, strideSwing: 0.42, strideBounce: 0.020,
  },
  elderF: {
    hipY: 0.292, hipX: 0.074, legLen: 0.200, legRTop: 0.048, legRBot: 0.038,
    shoeLen: 0.148, shoeW: 0.058, shoeH: 0.092,
    torsoH: 0.298, torsoRx: 0.150, torsoRz: 0.122, waistScale: 0.90, bellyBulge: 0.05,
    shoulderX: 0.174, armRestZ: 0.19, armLen: 0.244, armR: 0.041, handR: 0.039,
    neckH: 0.014, neckR: 0.052,
    headRx: 0.196, headRy: 0.176, headRz: 0.172,
    shadowRx: 0.29, shadowRz: 0.25, strideSwing: 0.40, strideBounce: 0.018,
  },
};

function makeSpec(spec: VillagerSpec): VillagerSpec {
  return spec;
}

// Bright warm peach faces + deep rich mainly-dark irises with crisp white glints
// and tasteful subtle cheek blush for lively handheld-JRPG warmth.
const VILLAGER_SPECS: Readonly<Record<number, VillagerSpec>> = {
  // OldaleTown & LittlerootTown key generic residents (all original designs)
  [OBJ_EVENT_GFX.GIRL_3]: makeSpec({
    id: OBJ_EVENT_GFX.GIRL_3, label: 'TownGirlApron',
    body: 'kid', hair: 'bob', outfit: 'dressApron', hat: 'flowerClip',
    skin: '#ffe1cb', blush: '#f7989f', blushAlpha: 0.26,
    hairColor: '#8d5b34', hairHighlight: '#c6935f',
    eyeTop: '#0f1629', eyeMid: '#1d3b66', eyeBot: '#4d92d4',
    eyeShape: 'large', brow: 'bright', mouth: 'happy',
    primary: '#5e92cf', secondary: '#efeae0', accent: '#df6c76',
    bottoms: '#5e92cf', socks: '#eeeff2', shoes: '#c95b6a', sole: '#ece6da',
    hatColor: '#f7ecd2', hatTrim: '#e57c6c',
  }),
  [OBJ_EVENT_GFX.MART_EMPLOYEE]: makeSpec({
    id: OBJ_EVENT_GFX.MART_EMPLOYEE, label: 'ShopClerk',
    body: 'adultM', hair: 'shortTidy', outfit: 'clerkVest', hat: 'visorCap',
    skin: '#f9d8be', blush: '#ec9a94', blushAlpha: 0.13,
    hairColor: '#364463', hairHighlight: '#6479a3',
    eyeTop: '#101826', eyeMid: '#1d415a', eyeBot: '#4890aa',
    eyeShape: 'almond', brow: 'calm', mouth: 'smile',
    primary: '#2c76b6', secondary: '#eef0f2', accent: '#2fa89c',
    bottoms: '#31415a', socks: '#dde2e8', shoes: '#2c3442', sole: '#ddd8ce',
    hatColor: '#2c76b6', hatTrim: '#63d1c2',
  }),
  [OBJ_EVENT_GFX.MANIAC]: makeSpec({
    id: OBJ_EVENT_GFX.MANIAC, label: 'CuriousTraveler',
    body: 'adultM', hair: 'sweptSide', outfit: 'travelerCardigan', hat: 'none',
    glasses: true, satchel: true,
    skin: '#fbdcc2', blush: '#ef9c94', blushAlpha: 0.15,
    hairColor: '#7d442b', hairHighlight: '#b96d49',
    eyeTop: '#18190e', eyeMid: '#374820', eyeBot: '#7da142',
    eyeShape: 'round', brow: 'playful', mouth: 'grin',
    primary: '#d49535', secondary: '#f0eade', accent: '#486d4c',
    bottoms: '#4c5e4a', socks: '#dcd6c8', shoes: '#6e452d', sole: '#dcccb6',
    hatColor: '#d49535', hatTrim: '#486d4c', bagColor: '#8c5332',
  }),
  [OBJ_EVENT_GFX.TWIN]: makeSpec({
    id: OBJ_EVENT_GFX.TWIN, label: 'LittleTwin',
    body: 'little', hair: 'twinTails', outfit: 'pinafore', hat: 'headband',
    skin: '#ffe4cf', blush: '#f898a6', blushAlpha: 0.28,
    hairColor: '#6f4232', hairHighlight: '#b1735a',
    eyeTop: '#240f21', eyeMid: '#59234a', eyeBot: '#c25792',
    eyeShape: 'large', brow: 'bright', mouth: 'happy',
    primary: '#e26a7f', secondary: '#f2ede5', accent: '#efc44f',
    bottoms: '#e26a7f', socks: '#f0eff2', shoes: '#b83f5b', sole: '#ede7de',
    hatColor: '#efc44f', hatTrim: '#e26a7f',
  }),
  [OBJ_EVENT_GFX.FAT_MAN]: makeSpec({
    id: OBJ_EVENT_GFX.FAT_MAN, label: 'JollyTownsman',
    body: 'stout', hair: 'shortTidy', outfit: 'stoutVest', hat: 'none',
    skin: '#f7d2b4', blush: '#e9908a', blushAlpha: 0.18,
    hairColor: '#6c4d35', hairHighlight: '#a17a55',
    eyeTop: '#141d1a', eyeMid: '#26443a', eyeBot: '#53907c',
    eyeShape: 'round', brow: 'bushy', mouth: 'mustacheSmile',
    primary: '#368d84', secondary: '#f1eadc', accent: '#d2933f',
    bottoms: '#8f7554', socks: '#e2dbce', shoes: '#583d2c', sole: '#d8cebc',
    hatColor: '#368d84', hatTrim: '#d2933f',
  }),
  [OBJ_EVENT_GFX.BOY_2]: makeSpec({
    id: OBJ_EVENT_GFX.BOY_2, label: 'SportyBoy',
    body: 'kid', hair: 'spikyBoy', outfit: 'sportJacket', hat: 'sportCap',
    skin: '#fad9be', blush: '#f19a92', blushAlpha: 0.18,
    hairColor: '#4c3526', hairHighlight: '#876046',
    eyeTop: '#10182f', eyeMid: '#1f3e78', eyeBot: '#4c8ce0',
    eyeShape: 'round', brow: 'playful', mouth: 'grin',
    primary: '#3468b8', secondary: '#ee8940', accent: '#eff0ee',
    bottoms: '#384664', socks: '#eaedf0', shoes: '#3468b8', sole: '#edeae4',
    hatColor: '#3468b8', hatTrim: '#f2f1ec',
  }),
  [OBJ_EVENT_GFX.YOUNGSTER]: makeSpec({
    id: OBJ_EVENT_GFX.YOUNGSTER, label: 'RouteYoungster',
    body: 'kid', hair: 'spikyBoy', outfit: 'sportJacket', hat: 'sportCap',
    skin: '#f9d8be', blush: '#f1998f', blushAlpha: 0.20,
    hairColor: '#693c23', hairHighlight: '#a56740',
    eyeTop: '#24140d', eyeMid: '#593018', eyeBot: '#b87439',
    eyeShape: 'round', brow: 'playful', mouth: 'happy',
    primary: '#dc733c', secondary: '#2f8a88', accent: '#f0ece2',
    bottoms: '#8f7c58', socks: '#ecece8', shoes: '#c64b4b', sole: '#ece7dc',
    hatColor: '#dc733c', hatTrim: '#f2ede0',
  }),
  // Oldale interiors
  [OBJ_EVENT_GFX.WOMAN_2]: makeSpec({
    id: OBJ_EVENT_GFX.WOMAN_2, label: 'MintBlouseWoman',
    body: 'adultF', hair: 'longWaves', outfit: 'chicBlouse', hat: 'none', satchel: true,
    skin: '#ffe0c9', blush: '#f4999d', blushAlpha: 0.22,
    hairColor: '#5c3136', hairHighlight: '#9b585f',
    eyeTop: '#11211f', eyeMid: '#1f4e45', eyeBot: '#469c88',
    eyeShape: 'large', brow: 'soft', mouth: 'smile',
    primary: '#62b39c', secondary: '#f1eee8', accent: '#df8c5d',
    bottoms: '#cf7c55', socks: '#ece9e4', shoes: '#6e4532', sole: '#e5dbd0',
    hatColor: '#62b39c', hatTrim: '#df8c5d', bagColor: '#e0d2ba',
  }),
  [OBJ_EVENT_GFX.POKEFAN_F]: makeSpec({
    id: OBJ_EVENT_GFX.POKEFAN_F, label: 'SunhatLady',
    body: 'adultF', hair: 'bun', outfit: 'dressApron', hat: 'sunHat',
    skin: '#fedec6', blush: '#f59aa4', blushAlpha: 0.22,
    hairColor: '#7a4530', hairHighlight: '#b77453',
    eyeTop: '#211428', eyeMid: '#4c2c5e', eyeBot: '#9c66ba',
    eyeShape: 'round', brow: 'soft', mouth: 'gentle',
    primary: '#b37ab5', secondary: '#f0eae0', accent: '#3d8f93',
    bottoms: '#3d8f93', socks: '#eeeae4', shoes: '#72464b', sole: '#e5ddd2',
    hatColor: '#e6d39c', hatTrim: '#c95c73',
  }),
  [OBJ_EVENT_GFX.SCHOOL_KID_M]: makeSpec({
    id: OBJ_EVENT_GFX.SCHOOL_KID_M, label: 'AcademyBoy',
    body: 'kid', hair: 'shortTidy', outfit: 'travelerCardigan', hat: 'none',
    glasses: true, satchel: true,
    skin: '#fdddc5', blush: '#f29e98', blushAlpha: 0.18,
    hairColor: '#363f57', hairHighlight: '#67779d',
    eyeTop: '#121826', eyeMid: '#243a63', eyeBot: '#5786c7',
    eyeShape: 'round', brow: 'calm', mouth: 'smile',
    primary: '#993d4b', secondary: '#f0ede6', accent: '#d8a846',
    bottoms: '#2e3952', socks: '#e8eaee', shoes: '#4d3629', sole: '#dfd8ce',
    hatColor: '#993d4b', hatTrim: '#d8a846', bagColor: '#9c6c3f',
  }),
  [OBJ_EVENT_GFX.WOMAN_5]: makeSpec({
    id: OBJ_EVENT_GFX.WOMAN_5, label: 'PonytailWoman',
    body: 'adultF', hair: 'ponytail', outfit: 'chicBlouse', hat: 'headband',
    skin: '#ffe0c9', blush: '#f59aa0', blushAlpha: 0.22,
    hairColor: '#a6763a', hairHighlight: '#dab96a',
    eyeTop: '#101829', eyeMid: '#1f3f6b', eyeBot: '#4e8ed1',
    eyeShape: 'large', brow: 'bright', mouth: 'smile',
    primary: '#e5c66b', secondary: '#f1ede5', accent: '#dd6c5e',
    bottoms: '#3b6496', socks: '#eef0f2', shoes: '#7d4d32', sole: '#e4d9ca',
    hatColor: '#dd6c5e', hatTrim: '#f2e6cf',
  }),
  [OBJ_EVENT_GFX.BOY_1]: makeSpec({
    id: OBJ_EVENT_GFX.BOY_1, label: 'HoodieBoy',
    body: 'kid', hair: 'spikyBoy', outfit: 'sportJacket', hat: 'none',
    skin: '#fad9be', blush: '#f19a92', blushAlpha: 0.18,
    hairColor: '#6d4026', hairHighlight: '#aa6c45',
    eyeTop: '#102218', eyeMid: '#1f5236', eyeBot: '#4ea374',
    eyeShape: 'round', brow: 'bright', mouth: 'happy',
    primary: '#3f9662', secondary: '#e4be4a', accent: '#efefef',
    bottoms: '#4a5c78', socks: '#eaedf0', shoes: '#3c4a64', sole: '#e9e6de',
    hatColor: '#3f9662', hatTrim: '#e4be4a',
  }),
  [OBJ_EVENT_GFX.GENTLEMAN]: makeSpec({
    id: OBJ_EVENT_GFX.GENTLEMAN, label: 'TownGentleman',
    body: 'elderM', hair: 'elderSide', outfit: 'gentlemanSuit', hat: 'bowlerHat',
    cane: true,
    skin: '#f6d5bc', blush: '#e69790', blushAlpha: 0.12,
    hairColor: '#c9cfd8', hairHighlight: '#edf1f6',
    eyeTop: '#181c24', eyeMid: '#313d52', eyeBot: '#677c9c',
    eyeShape: 'almond', brow: 'bushy', mouth: 'mustacheSmile',
    primary: '#2c3d59', secondary: '#d8ab4c', accent: '#b83c4c',
    bottoms: '#2a3446', socks: '#d4d8e0', shoes: '#262428', sole: '#544a42',
    hatColor: '#2c3d59', hatTrim: '#d8ab4c',
  }),
  // Remaining generic residents across Hoenn towns
  [OBJ_EVENT_GFX.GIRL_1]: makeSpec({
    id: OBJ_EVENT_GFX.GIRL_1, label: 'SunnyGirl',
    body: 'kid', hair: 'bob', outfit: 'pinafore', hat: 'sunHat',
    skin: '#ffe1cb', blush: '#f6989d', blushAlpha: 0.25,
    hairColor: '#b06d38', hairHighlight: '#e2a96e',
    eyeTop: '#102219', eyeMid: '#21543a', eyeBot: '#53a67a',
    eyeShape: 'large', brow: 'bright', mouth: 'happy',
    primary: '#e59a42', secondary: '#f1ece2', accent: '#539e68',
    bottoms: '#e59a42', socks: '#efefef', shoes: '#884e32', sole: '#ebe2d4',
    hatColor: '#e9d69d', hatTrim: '#539e68',
  }),
  [OBJ_EVENT_GFX.GIRL_2]: makeSpec({
    id: OBJ_EVENT_GFX.GIRL_2, label: 'BeretGirl',
    body: 'kid', hair: 'ponytail', outfit: 'chicBlouse', hat: 'beret',
    skin: '#ffe0c8', blush: '#f59aa7', blushAlpha: 0.25,
    hairColor: '#483b5e', hairHighlight: '#7c6aa0',
    eyeTop: '#241224', eyeMid: '#562952', eyeBot: '#b561a3',
    eyeShape: 'large', brow: 'soft', mouth: 'smile',
    primary: '#c96f8f', secondary: '#f1ede7', accent: '#629fc7',
    bottoms: '#45547a', socks: '#ebeef2', shoes: '#69404b', sole: '#e4ddd2',
    hatColor: '#c96f8f', hatTrim: '#f0d884',
  }),
  [OBJ_EVENT_GFX.BOY_3]: makeSpec({
    id: OBJ_EVENT_GFX.BOY_3, label: 'SkyBoy',
    body: 'kid', hair: 'sweptSide', outfit: 'sportJacket', hat: 'none',
    skin: '#f9d8be', blush: '#f09892', blushAlpha: 0.18,
    hairColor: '#374a61', hairHighlight: '#6986ab',
    eyeTop: '#1a1b0f', eyeMid: '#3f4b21', eyeBot: '#8ca046',
    eyeShape: 'round', brow: 'playful', mouth: 'grin',
    primary: '#3c9eb8', secondary: '#e8ecef', accent: '#e07b42',
    bottoms: '#4d5868', socks: '#eaedf0', shoes: '#c95c3c', sole: '#ece7dc',
    hatColor: '#3c9eb8', hatTrim: '#e07b42',
  }),
  [OBJ_EVENT_GFX.LITTLE_BOY]: makeSpec({
    id: OBJ_EVENT_GFX.LITTLE_BOY, label: 'SmallBoy',
    body: 'little', hair: 'spikyBoy', outfit: 'sportJacket', hat: 'sportCap',
    skin: '#ffe1cb', blush: '#f59b96', blushAlpha: 0.25,
    hairColor: '#5c3c28', hairHighlight: '#966848',
    eyeTop: '#0f182c', eyeMid: '#1f4273', eyeBot: '#4d92d9',
    eyeShape: 'large', brow: 'bright', mouth: 'happy',
    primary: '#4f9c58', secondary: '#e8c448', accent: '#f0efe9',
    bottoms: '#3b5882', socks: '#eceef0', shoes: '#d45848', sole: '#ede8de',
    hatColor: '#e8c448', hatTrim: '#4f9c58',
  }),
  [OBJ_EVENT_GFX.LITTLE_GIRL]: makeSpec({
    id: OBJ_EVENT_GFX.LITTLE_GIRL, label: 'SmallGirl',
    body: 'little', hair: 'bob', outfit: 'pinafore', hat: 'flowerClip',
    skin: '#ffe4cf', blush: '#f799a3', blushAlpha: 0.27,
    hairColor: '#9b643b', hairHighlight: '#d49a68',
    eyeTop: '#24140c', eyeMid: '#56341a', eyeBot: '#b87a40',
    eyeShape: 'large', brow: 'bright', mouth: 'happy',
    primary: '#7c9ed4', secondary: '#f2efe9', accent: '#e5a446',
    bottoms: '#7c9ed4', socks: '#f0eff2', shoes: '#c46c44', sole: '#ede7de',
    hatColor: '#f2d96c', hatTrim: '#e57c6c',
  }),
  [OBJ_EVENT_GFX.LITTLE_BOY_3]: makeSpec({
    id: OBJ_EVENT_GFX.LITTLE_BOY_3, label: 'SmallBoyBlue',
    body: 'little', hair: 'shortTidy', outfit: 'travelerCardigan', hat: 'none',
    skin: '#fde2cc', blush: '#f49c98', blushAlpha: 0.24,
    hairColor: '#4c3e32', hairHighlight: '#836f5c',
    eyeTop: '#101829', eyeMid: '#21456e', eyeBot: '#5196d4',
    eyeShape: 'large', brow: 'soft', mouth: 'happy',
    primary: '#4e84c2', secondary: '#f0ede5', accent: '#e07a52',
    bottoms: '#4f5e74', socks: '#ecedef', shoes: '#b04c42', sole: '#ece7de',
    hatColor: '#4e84c2', hatTrim: '#e07a52',
  }),
  [OBJ_EVENT_GFX.RICH_BOY]: makeSpec({
    id: OBJ_EVENT_GFX.RICH_BOY, label: 'FancyBoy',
    body: 'kid', hair: 'sweptSide', outfit: 'gentlemanSuit', hat: 'none',
    skin: '#ffe1cb', blush: '#f29c9d', blushAlpha: 0.19,
    hairColor: '#b5843c', hairHighlight: '#e8c474',
    eyeTop: '#1d142c', eyeMid: '#432d69', eyeBot: '#8b66c4',
    eyeShape: 'almond', brow: 'playful', mouth: 'grin',
    primary: '#524682', secondary: '#eeeae0', accent: '#d8a642',
    bottoms: '#3b3754', socks: '#eceef2', shoes: '#362e34', sole: '#d8d0c4',
    hatColor: '#524682', hatTrim: '#d8a642',
  }),
  [OBJ_EVENT_GFX.WOMAN_1]: makeSpec({
    id: OBJ_EVENT_GFX.WOMAN_1, label: 'CoralWoman',
    body: 'adultF', hair: 'bob', outfit: 'chicBlouse', hat: 'none',
    skin: '#fedfc8', blush: '#f4999d', blushAlpha: 0.22,
    hairColor: '#693c2f', hairHighlight: '#a56752',
    eyeTop: '#26121b', eyeMid: '#59293b', eyeBot: '#ba5e7d',
    eyeShape: 'large', brow: 'soft', mouth: 'smile',
    primary: '#d86d6a', secondary: '#f0ece5', accent: '#4f8c9b',
    bottoms: '#465e78', socks: '#eceef2', shoes: '#6e4532', sole: '#e1d7cc',
    hatColor: '#d86d6a', hatTrim: '#f0ece5',
  }),
  [OBJ_EVENT_GFX.WOMAN_3]: makeSpec({
    id: OBJ_EVENT_GFX.WOMAN_3, label: 'PlumWoman',
    body: 'adultF', hair: 'longWaves', outfit: 'chicBlouse', hat: 'beret',
    skin: '#fbdac0', blush: '#f0979d', blushAlpha: 0.21,
    hairColor: '#3a344c', hairHighlight: '#6e638e',
    eyeTop: '#112226', eyeMid: '#214d57', eyeBot: '#4ba3ad',
    eyeShape: 'almond', brow: 'soft', mouth: 'gentle',
    primary: '#7a5fa8', secondary: '#f0ece4', accent: '#e0a64c',
    bottoms: '#3b4159', socks: '#eaedf0', shoes: '#4e3942', sole: '#dfd7cc',
    hatColor: '#7a5fa8', hatTrim: '#e0a64c',
  }),
  [OBJ_EVENT_GFX.WOMAN_4]: makeSpec({
    id: OBJ_EVENT_GFX.WOMAN_4, label: 'HomemakerWoman',
    body: 'adultF', hair: 'bun', outfit: 'dressApron', hat: 'none',
    skin: '#fedec6', blush: '#f3999b', blushAlpha: 0.21,
    hairColor: '#6d4732', hairHighlight: '#aa7755',
    eyeTop: '#24150c', eyeMid: '#52321b', eyeBot: '#b07a45',
    eyeShape: 'round', brow: 'soft', mouth: 'gentle',
    primary: '#649272', secondary: '#f0ebe2', accent: '#d88255',
    bottoms: '#649272', socks: '#edeae4', shoes: '#6b4232', sole: '#e1d7cc',
    hatColor: '#649272', hatTrim: '#d88255',
  }),
  [OBJ_EVENT_GFX.MAN_1]: makeSpec({
    id: OBJ_EVENT_GFX.MAN_1, label: 'NavyMan',
    body: 'adultM', hair: 'shortTidy', outfit: 'travelerCardigan', hat: 'none',
    skin: '#f6d5bc', blush: '#e79690', blushAlpha: 0.12,
    hairColor: '#3a3430', hairHighlight: '#6e645c',
    eyeTop: '#121c29', eyeMid: '#243f5e', eyeBot: '#5386bd',
    eyeShape: 'almond', brow: 'calm', mouth: 'smile',
    primary: '#3f6e9e', secondary: '#eceae2', accent: '#c97b42',
    bottoms: '#4a4e57', socks: '#dde2e8', shoes: '#4d3a2f', sole: '#d8d0c4',
    hatColor: '#3f6e9e', hatTrim: '#c97b42',
  }),
  [OBJ_EVENT_GFX.MAN_2]: makeSpec({
    id: OBJ_EVENT_GFX.MAN_2, label: 'OliveMan',
    body: 'adultM', hair: 'sweptSide', outfit: 'sportJacket', hat: 'none',
    skin: '#f2ceaf', blush: '#e4928a', blushAlpha: 0.12,
    hairColor: '#523828', hairHighlight: '#886146',
    eyeTop: '#122116', eyeMid: '#254a2c', eyeBot: '#589c60',
    eyeShape: 'almond', brow: 'calm', mouth: 'smile',
    primary: '#587d4b', secondary: '#d99e46', accent: '#eee9df',
    bottoms: '#5c4e3e', socks: '#dfd9ce', shoes: '#4a382c', sole: '#d6ccbc',
    hatColor: '#587d4b', hatTrim: '#d99e46',
  }),
  [OBJ_EVENT_GFX.MAN_3]: makeSpec({
    id: OBJ_EVENT_GFX.MAN_3, label: 'BurgundyMan',
    body: 'adultM', hair: 'shortTidy', outfit: 'travelerCardigan', hat: 'flatCap',
    skin: '#f7d6bc', blush: '#e89690', blushAlpha: 0.12,
    hairColor: '#5a3a2c', hairHighlight: '#92644e',
    eyeTop: '#24150d', eyeMid: '#4f301e', eyeBot: '#a6714b',
    eyeShape: 'almond', brow: 'calm', mouth: 'smile',
    primary: '#91464a', secondary: '#ede8de', accent: '#486e68',
    bottoms: '#3b424c', socks: '#dde2e8', shoes: '#45332a', sole: '#d4ccc0',
    hatColor: '#5c5246', hatTrim: '#c9a66b',
  }),
  [OBJ_EVENT_GFX.MAN_4]: makeSpec({
    id: OBJ_EVENT_GFX.MAN_4, label: 'SlateMan',
    body: 'adultM', hair: 'shortTidy', outfit: 'clerkVest', hat: 'flatCap',
    skin: '#f5d3b8', blush: '#e6948e', blushAlpha: 0.12,
    hairColor: '#363b42', hairHighlight: '#67707d',
    eyeTop: '#121d26', eyeMid: '#243f54', eyeBot: '#5587a6',
    eyeShape: 'almond', brow: 'bushy', mouth: 'mustacheSmile',
    primary: '#4b6b7a', secondary: '#ebe8e0', accent: '#c99346',
    bottoms: '#3e4248', socks: '#dde2e8', shoes: '#362e29', sole: '#ccc6bc',
    hatColor: '#4b6b7a', hatTrim: '#c99346',
  }),
  [OBJ_EVENT_GFX.MAN_5]: makeSpec({
    id: OBJ_EVENT_GFX.MAN_5, label: 'AmberMan',
    body: 'adultM', hair: 'sweptSide', outfit: 'sportJacket', hat: 'visorCap',
    skin: '#f6d5ba', blush: '#e7958e', blushAlpha: 0.13,
    hairColor: '#6d442a', hairHighlight: '#a8704a',
    eyeTop: '#162026', eyeMid: '#2c4854', eyeBot: '#5d98a8',
    eyeShape: 'round', brow: 'playful', mouth: 'grin',
    primary: '#c97c3c', secondary: '#eee9de', accent: '#3c6e85',
    bottoms: '#3e4c5c', socks: '#e4e7ea', shoes: '#543c2c', sole: '#ded6c8',
    hatColor: '#3c6e85', hatTrim: '#e5a44c',
  }),
  [OBJ_EVENT_GFX.POKEFAN_M]: makeSpec({
    id: OBJ_EVENT_GFX.POKEFAN_M, label: 'CheerfulUncle',
    body: 'stout', hair: 'elderSide', outfit: 'stoutVest', hat: 'flatCap',
    skin: '#f5d2b5', blush: '#ea9189', blushAlpha: 0.18,
    hairColor: '#7a5842', hairHighlight: '#b0886b',
    eyeTop: '#1e1510', eyeMid: '#422f22', eyeBot: '#8f694e',
    eyeShape: 'round', brow: 'bushy', mouth: 'happy',
    primary: '#4f7cb0', secondary: '#f1eadc', accent: '#d87a42',
    bottoms: '#736552', socks: '#e2dbce', shoes: '#523b2c', sole: '#d8ceb8',
    hatColor: '#6d7854', hatTrim: '#e0a64c',
  }),
  [OBJ_EVENT_GFX.OLD_MAN]: makeSpec({
    id: OBJ_EVENT_GFX.OLD_MAN, label: 'ElderMan',
    body: 'elderM', hair: 'elderSide', outfit: 'elderCoat', hat: 'none',
    glasses: true, cane: true,
    skin: '#f6d5bc', blush: '#e69b96', blushAlpha: 0.12,
    hairColor: '#cfd4dc', hairHighlight: '#f0f3f7',
    eyeTop: '#1d2026', eyeMid: '#3a4554', eyeBot: '#7488a1',
    eyeShape: 'serene', brow: 'bushy', mouth: 'mustacheSmile',
    primary: '#6e7e5c', secondary: '#eee9df', accent: '#a8653c',
    bottoms: '#524b42', socks: '#dcd7cd', shoes: '#47362b', sole: '#cec4b6',
    hatColor: '#6e7e5c', hatTrim: '#a8653c',
  }),
  [OBJ_EVENT_GFX.OLD_WOMAN]: makeSpec({
    id: OBJ_EVENT_GFX.OLD_WOMAN, label: 'ElderWoman',
    body: 'elderF', hair: 'bun', outfit: 'elderShawl', hat: 'none',
    glasses: true,
    skin: '#f9dbc3', blush: '#ee9f9f', blushAlpha: 0.18,
    hairColor: '#c9ccd4', hairHighlight: '#edf0f5',
    eyeTop: '#241d29', eyeMid: '#483a54', eyeBot: '#8b749e',
    eyeShape: 'serene', brow: 'soft', mouth: 'gentle',
    primary: '#8f6b8a', secondary: '#ede8df', accent: '#d89b52',
    bottoms: '#5f5266', socks: '#e6e3df', shoes: '#593e3c', sole: '#dcd4ca',
    hatColor: '#8f6b8a', hatTrim: '#d89b52',
  }),
  [OBJ_EVENT_GFX.EXPERT_M]: makeSpec({
    id: OBJ_EVENT_GFX.EXPERT_M, label: 'WiseMan',
    body: 'elderM', hair: 'elderSide', outfit: 'elderCoat', hat: 'none',
    skin: '#f4d2b6', blush: '#e59790', blushAlpha: 0.12,
    hairColor: '#bfc5cf', hairHighlight: '#e8ecf2',
    eyeTop: '#161e26', eyeMid: '#2e4457', eyeBot: '#628aa8',
    eyeShape: 'serene', brow: 'bushy', mouth: 'gentle',
    primary: '#3d6370', secondary: '#eee7d8', accent: '#c98a3c',
    bottoms: '#3b3c46', socks: '#d8dce0', shoes: '#3e332c', sole: '#cfc7ba',
    hatColor: '#3d6370', hatTrim: '#c98a3c',
  }),
  [OBJ_EVENT_GFX.EXPERT_F]: makeSpec({
    id: OBJ_EVENT_GFX.EXPERT_F, label: 'WiseWoman',
    body: 'elderF', hair: 'bun', outfit: 'elderShawl', hat: 'flowerClip',
    skin: '#f8dac1', blush: '#ec9c9c', blushAlpha: 0.18,
    hairColor: '#b8bec9', hairHighlight: '#e6eaf0',
    eyeTop: '#24181f', eyeMid: '#4c3240', eyeBot: '#996a84',
    eyeShape: 'serene', brow: 'soft', mouth: 'gentle',
    primary: '#4e7568', secondary: '#f0ebe2', accent: '#d8705e',
    bottoms: '#414f4c', socks: '#e8e6e0', shoes: '#4d3a36', sole: '#ddd5ca',
    hatColor: '#f2e0be', hatTrim: '#d8705e',
  }),
  [OBJ_EVENT_GFX.LASS]: makeSpec({
    id: OBJ_EVENT_GFX.LASS, label: 'CheerfulLass',
    body: 'kid', hair: 'twinTails', outfit: 'chicBlouse', hat: 'headband',
    skin: '#ffe1cb', blush: '#f698a0', blushAlpha: 0.25,
    hairColor: '#9c5a34', hairHighlight: '#d88e5c',
    eyeTop: '#101829', eyeMid: '#21456e', eyeBot: '#5196d4',
    eyeShape: 'large', brow: 'bright', mouth: 'happy',
    primary: '#4fa4c7', secondary: '#f2eee6', accent: '#eb7a58',
    bottoms: '#cf5e64', socks: '#f0f0f2', shoes: '#784434', sole: '#ede7de',
    hatColor: '#eb7a58', hatTrim: '#f2e6cf',
  }),
  [OBJ_EVENT_GFX.BEAUTY]: makeSpec({
    id: OBJ_EVENT_GFX.BEAUTY, label: 'ElegantWoman',
    body: 'adultF', hair: 'longWaves', outfit: 'chicBlouse', hat: 'flowerClip',
    skin: '#ffe2cc', blush: '#f59aa4', blushAlpha: 0.22,
    hairColor: '#9c783c', hairHighlight: '#e2c276',
    eyeTop: '#10222e', eyeMid: '#204e66', eyeBot: '#4da3c4',
    eyeShape: 'large', brow: 'soft', mouth: 'smile',
    primary: '#cf5c78', secondary: '#f2eee8', accent: '#e5c264',
    bottoms: '#2e4a66', socks: '#eceef2', shoes: '#993e52', sole: '#ebe2da',
    hatColor: '#f5e4b8', hatTrim: '#cf5c78',
  }),
};

export function getVillagerSpec(graphicsId: number): VillagerSpec | null {
  return VILLAGER_SPECS[graphicsId] ?? null;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255];
}

function srgbToLinear(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function hexToLinear(hex: string, mul = 1): [number, number, number] {
  const [r, g, b] = parseHexRgb(hex);
  return [
    srgbToLinear(clamp01(r * mul)),
    srgbToLinear(clamp01(g * mul)),
    srgbToLinear(clamp01(b * mul)),
  ];
}

function mixHexToLinear(
  hexA: string,
  hexB: string,
  t: number,
  mul = 1,
): [number, number, number] {
  const [ar, ag, ab] = parseHexRgb(hexA);
  const [br, bg, bb] = parseHexRgb(hexB);
  const k = clamp01(t);
  return [
    srgbToLinear(clamp01(lerp(ar, br, k) * mul)),
    srgbToLinear(clamp01(lerp(ag, bg, k) * mul)),
    srgbToLinear(clamp01(lerp(ab, bb, k) * mul)),
  ];
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor * 255)));
  return `rgb(${toByte(r)}, ${toByte(g)}, ${toByte(b)})`;
}

function normalizeAngleDelta(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

interface MeshAcc {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

function createAcc(): MeshAcc {
  return { pos: [], norm: [], uv: [], col: [], idx: [] };
}

function computeSmoothNormals(pos: readonly number[], idx: readonly number[]): Float32Array {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const i0 = idx[t] * 3;
    const i1 = idx[t + 1] * 3;
    const i2 = idx[t + 2] * 3;
    const ax = pos[i1] - pos[i0];
    const ay = pos[i1 + 1] - pos[i0 + 1];
    const az = pos[i1 + 2] - pos[i0 + 2];
    const bx = pos[i2] - pos[i0];
    const by = pos[i2 + 1] - pos[i0 + 1];
    const bz = pos[i2 + 2] - pos[i0 + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    n[i0] += nx; n[i0 + 1] += ny; n[i0 + 2] += nz;
    n[i1] += nx; n[i1 + 1] += ny; n[i1 + 2] += nz;
    n[i2] += nx; n[i2 + 1] += ny; n[i2 + 2] += nz;
  }
  for (let i = 0; i < n.length; i += 3) {
    const len = Math.hypot(n[i], n[i + 1], n[i + 2]);
    if (len > 1e-6) {
      n[i] /= len; n[i + 1] /= len; n[i + 2] /= len;
    } else {
      n[i] = 0; n[i + 1] = 1; n[i + 2] = 0;
    }
  }
  return n;
}

function finalizeAcc(acc: MeshAcc, smoothNormals = true): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  if (smoothNormals && acc.norm.length !== acc.pos.length) {
    const computed = computeSmoothNormals(acc.pos, acc.idx);
    geo.setAttribute('normal', new THREE.BufferAttribute(computed, 3));
  } else {
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.norm, 3));
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
  geo.setIndex(acc.idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function stitchRingSeam(norm: Float32Array, rows: number, radialSegs: number): void {
  const stride = radialSegs + 1;
  for (let j = 0; j < rows; j++) {
    const a = j * stride * 3;
    const b = (j * stride + radialSegs) * 3;
    let nx = norm[a] + norm[b];
    let ny = norm[a + 1] + norm[b + 1];
    let nz = norm[a + 2] + norm[b + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) {
      nx /= len; ny /= len; nz /= len;
      norm[a] = nx; norm[a + 1] = ny; norm[a + 2] = nz;
      norm[b] = nx; norm[b + 1] = ny; norm[b + 2] = nz;
    }
  }
}

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  ox?: number;
  oz?: number;
  color: [number, number, number];
  tintFn?: (theta: number, base: readonly [number, number, number]) => [number, number, number];
  radiusFn?: (theta: number) => number;
}

/**
 * Closed outward-wound vertical loft using theta=0 at +Z front.
 * Winding verified: (p10 - p00) x (p01 - p00) = T_theta x T_y = (+X) x (+Y) = +Z outward.
 */
function appendLoft(
  acc: MeshAcc,
  rings: readonly LoftRing[],
  radialSegs: number,
  capBottom = true,
  capTop = true,
  uvScaleU = 1,
  uvScaleV = 2,
): void {
  const base = acc.pos.length / 3;
  const localPos: number[] = [];
  const localIdx: number[] = [];
  const stride = radialSegs + 1;
  const yMin = rings[0].y;

  for (let j = 0; j < rings.length; j++) {
    const r = rings[j];
    const ox = r.ox ?? 0;
    const oz = r.oz ?? 0;
    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      const rMod = r.radiusFn ? r.radiusFn(theta) : 1;
      const x = ox + Math.sin(theta) * r.rx * rMod;
      const z = oz + Math.cos(theta) * r.rz * rMod;
      localPos.push(x, r.y, z);
      acc.pos.push(x, r.y, z);
      acc.uv.push(u * uvScaleU, (r.y - yMin) * uvScaleV);
      const col = r.tintFn ? r.tintFn(theta, r.color) : r.color;
      acc.col.push(col[0], col[1], col[2]);
    }
  }

  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const p00 = j * stride + i;
      const p10 = p00 + 1;
      const p01 = p00 + stride;
      const p11 = p01 + 1;
      localIdx.push(p00, p10, p01, p10, p11, p01);
      acc.idx.push(base + p00, base + p10, base + p01, base + p10, base + p11, base + p01);
    }
  }

  if (capBottom) {
    const cLocal = localPos.length / 3;
    const bRing = rings[0];
    localPos.push(bRing.ox ?? 0, bRing.y, bRing.oz ?? 0);
    acc.pos.push(bRing.ox ?? 0, bRing.y, bRing.oz ?? 0);
    acc.uv.push(0.5, 0.5);
    acc.col.push(bRing.color[0] * 0.85, bRing.color[1] * 0.85, bRing.color[2] * 0.85);
    for (let i = 0; i < radialSegs; i++) {
      localIdx.push(cLocal, i + 1, i);
      acc.idx.push(base + cLocal, base + i + 1, base + i);
    }
  }

  if (capTop) {
    const topStart = (rings.length - 1) * stride;
    const tRing = rings[rings.length - 1];
    const cLocal = localPos.length / 3;
    localPos.push(tRing.ox ?? 0, tRing.y, tRing.oz ?? 0);
    acc.pos.push(tRing.ox ?? 0, tRing.y, tRing.oz ?? 0);
    acc.uv.push(0.5, 0.5);
    acc.col.push(tRing.color[0], tRing.color[1], tRing.color[2]);
    for (let i = 0; i < radialSegs; i++) {
      localIdx.push(cLocal, topStart + i, topStart + i + 1);
      acc.idx.push(base + cLocal, base + topStart + i, base + topStart + i + 1);
    }
  }

  const norms = computeSmoothNormals(localPos, localIdx);
  stitchRingSeam(norms, rings.length, radialSegs);
  for (let i = 0; i < norms.length; i++) acc.norm.push(norms[i]);
}

function appendEllipsoid(
  acc: MeshAcc,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  segU: number,
  segV: number,
  colorFn: (lx: number, ly: number, lz: number) => [number, number, number],
): void {
  const rings: LoftRing[] = [];
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    const phi = (v - 0.5) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.max(0.015, Math.cos(phi));
    rings.push({
      y: cy + sinP * ry,
      rx: cosP * rx,
      rz: cosP * rz,
      ox: cx,
      oz: cz,
      color: colorFn(0, sinP * ry, cosP * rz),
      tintFn: (theta) => colorFn(Math.sin(theta) * cosP * rx, sinP * ry, Math.cos(theta) * cosP * rz),
    });
  }
  appendLoft(acc, rings, segU, true, true, 1, 2);
}

/**
 * Parallel-transport closed curved tapered tube for hair locks, ribbons,
 * collars, straps, glasses, and walking cane.
 */
function appendCurvedStrand(
  acc: MeshAcc,
  points: readonly THREE.Vector3[],
  radiiW: readonly number[],
  radiiT: readonly number[],
  crossSegs: number,
  colorRoot: string,
  colorTip: string,
  hintNormal?: THREE.Vector3,
  pinchFront = false,
): void {
  const count = points.length;
  if (count < 2) return;
  const base = acc.pos.length / 3;
  const localPos: number[] = [];
  const localIdx: number[] = [];
  const stride = crossSegs + 1;

  const tangents: THREE.Vector3[] = [];
  for (let j = 0; j < count; j++) {
    const prev = points[Math.max(0, j - 1)];
    const next = points[Math.min(count - 1, j + 1)];
    tangents.push(new THREE.Vector3().subVectors(next, prev).normalize());
  }

  let N = hintNormal ? hintNormal.clone().normalize() : new THREE.Vector3(0, 0, 1);
  if (Math.abs(N.dot(tangents[0])) > 0.92) {
    N = new THREE.Vector3(1, 0, 0);
  }
  N.addScaledVector(tangents[0], -N.dot(tangents[0])).normalize();
  const rotQ = new THREE.Quaternion();

  for (let j = 0; j < count; j++) {
    if (j > 0) {
      rotQ.setFromUnitVectors(tangents[j - 1], tangents[j]);
      N.applyQuaternion(rotQ).normalize();
      N.addScaledVector(tangents[j], -N.dot(tangents[j])).normalize();
    }
    const B = new THREE.Vector3().crossVectors(tangents[j], N).normalize();
    const t = j / (count - 1);
    const rw = Math.max(0.004, radiiW[j]);
    const rt = Math.max(0.004, radiiT[j]);
    const col = mixHexToLinear(colorRoot, colorTip, t, 0.86 + 0.16 * Math.sin(t * Math.PI * 0.85));

    for (let i = 0; i <= crossSegs; i++) {
      const u = i / crossSegs;
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      const shape = pinchFront && ct > 0 ? 0.92 + 0.16 * ct : 1;
      const px = points[j].x + N.x * ct * rt * shape + B.x * st * rw;
      const py = points[j].y + N.y * ct * rt * shape + B.y * st * rw;
      const pz = points[j].z + N.z * ct * rt * shape + B.z * st * rw;
      localPos.push(px, py, pz);
      acc.pos.push(px, py, pz);
      acc.uv.push(u, t);
      const edgeShade = 0.92 + 0.10 * Math.max(0, ct);
      acc.col.push(col[0] * edgeShade, col[1] * edgeShade, col[2] * edgeShade);
    }
  }

  for (let j = 0; j < count - 1; j++) {
    for (let i = 0; i < crossSegs; i++) {
      const p00 = j * stride + i;
      const p10 = p00 + 1;
      const p01 = p00 + stride;
      const p11 = p01 + 1;
      localIdx.push(p00, p10, p01, p10, p11, p01);
      acc.idx.push(base + p00, base + p10, base + p01, base + p10, base + p11, base + p01);
    }
  }

  const sCenter = localPos.length / 3;
  const sCol = hexToLinear(colorRoot, 0.82);
  localPos.push(points[0].x, points[0].y, points[0].z);
  acc.pos.push(points[0].x, points[0].y, points[0].z);
  acc.uv.push(0.5, 0);
  acc.col.push(sCol[0], sCol[1], sCol[2]);
  for (let i = 0; i < crossSegs; i++) {
    localIdx.push(sCenter, i + 1, i);
    acc.idx.push(base + sCenter, base + i + 1, base + i);
  }

  const eStart = (count - 1) * stride;
  const eCenter = localPos.length / 3;
  const eCol = hexToLinear(colorTip, 0.98);
  const pLast = points[count - 1];
  localPos.push(pLast.x, pLast.y, pLast.z);
  acc.pos.push(pLast.x, pLast.y, pLast.z);
  acc.uv.push(0.5, 1);
  acc.col.push(eCol[0], eCol[1], eCol[2]);
  for (let i = 0; i < crossSegs; i++) {
    localIdx.push(eCenter, eStart + i, eStart + i + 1);
    acc.idx.push(base + eCenter, base + eStart + i, base + eStart + i + 1);
  }

  const norms = computeSmoothNormals(localPos, localIdx);
  stitchRingSeam(norms, count, crossSegs);
  for (let i = 0; i < norms.length; i++) acc.norm.push(norms[i]);
}

function appendAcc(dst: MeshAcc, src: MeshAcc): void {
  const offset = dst.pos.length / 3;
  for (let i = 0; i < src.pos.length; i++) dst.pos.push(src.pos[i]);
  for (let i = 0; i < src.norm.length; i++) dst.norm.push(src.norm[i]);
  for (let i = 0; i < src.uv.length; i++) dst.uv.push(src.uv[i]);
  for (let i = 0; i < src.col.length; i++) dst.col.push(src.col[i]);
  for (let i = 0; i < src.idx.length; i++) dst.idx.push(src.idx[i] + offset);
}

function sampleQuadBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  steps: number,
): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const it = 1 - t;
    out.push(
      new THREE.Vector3(
        it * it * p0.x + 2 * it * t * p1.x + t * t * p2.x,
        it * it * p0.y + 2 * it * t * p1.y + t * t * p2.y,
        it * it * p0.z + 2 * it * t * p1.z + t * t * p2.z,
      ),
    );
  }
  return out;
}

/**
 * Shared silky brushed hair texture with soft vertical strands and gentle satin crown sheen.
 */
function createHairTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e5e5e5';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = Math.sin(u * Math.PI * 22) * 0.5 + 0.5;
      const w2 = Math.sin(u * Math.PI * 52 + 1.3) * 0.5 + 0.5;
      const shade = Math.round(210 + w1 * 26 + w2 * 15);
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
      ctx.fillRect(x, 0, 1, size);
    }
    const grad = ctx.createLinearGradient(0, size * 0.16, 0, size * 0.44);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, size * 0.16, size, size * 0.28);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paired high-res anime chibi face albedo + roughness canvas.
 * Key fix: eyes stay crisp and vivid using matte-satin roughness (0.58) so the
 * sky/sun NEVER washes them into milky gray-blue cataracts; bright pure-white
 * painted catchlights give unmistakable sparkling anime eye life at any angle.
 */
function createFaceTexturePair(spec: VillagerSpec, size = 512): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');

  if (ctx && rctx) {
    // Bright clean velvety peach skin (matte 234/255 ≈ 0.92 roughness)
    ctx.fillStyle = spec.skin;
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = 'rgb(234, 234, 234)';
    rctx.fillRect(0, 0, size, size);

    // Very soft luminous center cheek glow
    const faceGlow = ctx.createRadialGradient(size * 0.5, size * 0.52, size * 0.06, size * 0.5, size * 0.52, size * 0.42);
    faceGlow.addColorStop(0, 'rgba(255, 244, 234, 0.14)');
    faceGlow.addColorStop(1, 'rgba(235, 165, 130, 0.04)');
    ctx.fillStyle = faceGlow;
    ctx.fillRect(0, 0, size, size);

    const eyeOffsetX = size * 0.138;
    const eyeY = size * 0.562;
    let eyeRx = size * 0.082;
    let eyeRy = size * 0.094;
    if (spec.eyeShape === 'round') {
      eyeRx = size * 0.080;
      eyeRy = size * 0.088;
    } else if (spec.eyeShape === 'almond') {
      eyeRx = size * 0.082;
      eyeRy = size * 0.072;
    } else if (spec.eyeShape === 'serene') {
      eyeRx = size * 0.076;
      eyeRy = size * 0.058;
    }

    // Subtle warm peach-rose cheek blush
    const [br, bg, bb] = parseHexRgb(spec.blush);
    const blushRgb = `${Math.round(br * 255)}, ${Math.round(bg * 255)}, ${Math.round(bb * 255)}`;
    for (const side of [-1, 1]) {
      const bx = size * 0.5 + side * (eyeOffsetX + eyeRx * 0.48);
      const by = eyeY + eyeRy * 1.18;
      const gBlush = ctx.createRadialGradient(bx, by, 2, bx, by, size * 0.074);
      gBlush.addColorStop(0, `rgba(${blushRgb}, ${spec.blushAlpha})`);
      gBlush.addColorStop(0.55, `rgba(${blushRgb}, ${spec.blushAlpha * 0.36})`);
      gBlush.addColorStop(1, `rgba(${blushRgb}, 0)`);
      ctx.fillStyle = gBlush;
      ctx.beginPath();
      ctx.ellipse(bx, by, size * 0.078, size * 0.038, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp deep mainly-dark anime eyes with crisp pure-white catchlights!
    for (const side of [-1, 1]) {
      const ex = size * 0.5 + side * eyeOffsetX;

      // Controlled satin eye roughness (152/255 ≈ 0.60) prevents gray sky glare!
      rctx.fillStyle = 'rgb(152, 152, 152)';
      rctx.beginPath();
      rctx.ellipse(ex, eyeY, eyeRx * 0.94, eyeRy * 0.94, 0, 0, Math.PI * 2);
      rctx.fill();

      // Delicate warm upper crease shadow
      ctx.strokeStyle = shadeHex(spec.skin, 0.80);
      ctx.lineWidth = size * 0.009;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, eyeY - eyeRy * 0.06, eyeRx * 0.94, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();

      // Clean warm-ivory sclera clipped cleanly
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
      ctx.clip();

      const scleraGrad = ctx.createLinearGradient(ex, eyeY - eyeRy, ex, eyeY + eyeRy);
      scleraGrad.addColorStop(0, '#eef0f5');
      scleraGrad.addColorStop(0.18, '#fffdf9');
      scleraGrad.addColorStop(1, '#ffffff');
      ctx.fillStyle = scleraGrad;
      ctx.fillRect(ex - eyeRx, eyeY - eyeRy, eyeRx * 2, eyeRy * 2);

      // Large deep rich mainly-dark iris with jewel-toned lower crescent
      const irisRx = eyeRx * 0.80;
      const irisRy = eyeRy * 0.88;
      const irisY = eyeY + eyeRy * 0.04;
      const irisGrad = ctx.createLinearGradient(ex, irisY - irisRy, ex, irisY + irisRy);
      irisGrad.addColorStop(0, spec.eyeTop);
      irisGrad.addColorStop(0.56, spec.eyeMid);
      irisGrad.addColorStop(0.84, spec.eyeBot);
      irisGrad.addColorStop(1, spec.eyeMid);
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(ex, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rich deep velvety pupil centered tightly inside iris
      ctx.fillStyle = '#0c0912';
      ctx.beginPath();
      ctx.ellipse(ex, irisY - irisRy * 0.06, irisRx * 0.56, irisRy * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle glowing lower jewel crescent rim
      ctx.fillStyle = spec.eyeBot;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(ex, irisY + irisRy * 0.52, irisRx * 0.58, irisRy * 0.20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1.0;

      // Crisp dark iris perimeter ring
      ctx.strokeStyle = '#120e17';
      ctx.lineWidth = size * 0.008;
      ctx.beginPath();
      ctx.ellipse(ex, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Upper lash shadow band anchoring upper iris
      const topShadow = ctx.createLinearGradient(ex, eyeY - eyeRy, ex, eyeY - eyeRy * 0.14);
      topShadow.addColorStop(0, 'rgba(12, 8, 18, 0.62)');
      topShadow.addColorStop(1, 'rgba(12, 8, 18, 0)');
      ctx.fillStyle = topShadow;
      ctx.fillRect(ex - eyeRx, eyeY - eyeRy, eyeRx * 2, eyeRy);

      // Crisp pure-white primary catchlight (upper-left)
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex - irisRx * 0.34, irisY - irisRy * 0.32, irisRx * 0.28, irisRy * 0.24, -0.32, 0, Math.PI * 2);
      ctx.fill();

      // Crisp pure-white secondary glint dot (lower-right)
      ctx.beginPath();
      ctx.arc(ex + irisRx * 0.32, irisY + irisRy * 0.34, irisRx * 0.14, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Bold expressive dark espresso upper eyelash arch
      ctx.strokeStyle = '#1c1216';
      ctx.lineWidth = size * (spec.eyeShape === 'large' ? 0.023 : 0.020);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + eyeRy * 0.02, eyeRx * 1.02, eyeRy * 1.01, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();

      if (spec.eyeShape === 'large') {
        const fx = ex + side * eyeRx * 0.98;
        const fy = eyeY - eyeRy * 0.20;
        ctx.lineWidth = size * 0.012;
        ctx.beginPath();
        ctx.moveTo(fx, fy + eyeRy * 0.10);
        ctx.quadraticCurveTo(fx + side * eyeRx * 0.14, fy - eyeRy * 0.06, fx + side * eyeRx * 0.18, fy - eyeRy * 0.20);
        ctx.stroke();
      }

      // Soft delicate lower lash line
      ctx.strokeStyle = 'rgba(42, 26, 30, 0.42)';
      ctx.lineWidth = size * 0.007;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + eyeRy * 0.02, eyeRx * 0.92, eyeRy * 0.98, 0, Math.PI * 0.24, Math.PI * 0.76);
      ctx.stroke();

      // Neat expressive eyebrow sitting just below fringe edge
      const browY = eyeY - eyeRy * 1.40;
      ctx.strokeStyle = shadeHex(spec.hairColor, 0.70);
      ctx.lineCap = 'round';
      ctx.lineWidth = size * (spec.brow === 'bushy' ? 0.022 : 0.011);
      ctx.beginPath();
      if (spec.brow === 'playful') {
        ctx.moveTo(ex - side * eyeRx * 0.70, browY + size * 0.008);
        ctx.quadraticCurveTo(ex, browY - size * 0.016, ex + side * eyeRx * 0.70, browY + size * 0.004);
      } else if (spec.brow === 'bright') {
        ctx.moveTo(ex - side * eyeRx * 0.64, browY + size * 0.008);
        ctx.quadraticCurveTo(ex, browY - size * 0.018, ex + side * eyeRx * 0.64, browY + size * 0.006);
      } else if (spec.brow === 'bushy') {
        ctx.moveTo(ex - side * eyeRx * 0.72, browY + size * 0.006);
        ctx.quadraticCurveTo(ex, browY - size * 0.008, ex + side * eyeRx * 0.72, browY + size * 0.008);
      } else {
        ctx.moveTo(ex - side * eyeRx * 0.62, browY + size * 0.004);
        ctx.quadraticCurveTo(ex, browY - size * 0.010, ex + side * eyeRx * 0.62, browY + size * 0.004);
      }
      ctx.stroke();
    }

    // Soft tiny nose hint (pairs with gentle 3D nose button)
    ctx.fillStyle = shadeHex(spec.skin, 0.89);
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.692, size * 0.015, size * 0.008, 0, 0, Math.PI * 2);
    ctx.fill();

    // Charming crisp warm-rose mouth
    const my = size * 0.770;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (spec.mouth === 'happy') {
      ctx.fillStyle = '#cf5a66';
      ctx.strokeStyle = '#7c343d';
      ctx.lineWidth = size * 0.009;
      ctx.beginPath();
      ctx.moveTo(size * 0.448, my - size * 0.008);
      ctx.quadraticCurveTo(size * 0.5, my + size * 0.038, size * 0.552, my - size * 0.008);
      ctx.quadraticCurveTo(size * 0.5, my + size * 0.004, size * 0.448, my - size * 0.008);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f09ba3';
      ctx.beginPath();
      ctx.ellipse(size * 0.5, my + size * 0.012, size * 0.024, size * 0.010, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.mouth === 'grin') {
      ctx.strokeStyle = '#7c3840';
      ctx.lineWidth = size * 0.011;
      ctx.beginPath();
      ctx.moveTo(size * 0.442, my + size * 0.004);
      ctx.quadraticCurveTo(size * 0.506, my + size * 0.028, size * 0.562, my - size * 0.008);
      ctx.stroke();
    } else if (spec.mouth === 'mustacheSmile') {
      ctx.strokeStyle = '#7e3c42';
      ctx.lineWidth = size * 0.010;
      ctx.beginPath();
      ctx.arc(size * 0.5, my + size * 0.008, size * 0.042, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
      ctx.fillStyle = spec.hairColor;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(size * 0.5, my - size * 0.030);
        ctx.quadraticCurveTo(size * 0.5 + side * size * 0.052, my - size * 0.046, size * 0.5 + side * size * 0.090, my - size * 0.012);
        ctx.quadraticCurveTo(size * 0.5 + side * size * 0.048, my - size * 0.004, size * 0.5, my - size * 0.018);
        ctx.closePath();
        ctx.fill();
      }
    } else if (spec.mouth === 'gentle') {
      ctx.strokeStyle = '#8b464a';
      ctx.lineWidth = size * 0.010;
      ctx.beginPath();
      ctx.arc(size * 0.5, my - size * 0.016, size * 0.036, Math.PI * 0.22, Math.PI * 0.78);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#823f46';
      ctx.lineWidth = size * 0.010;
      ctx.beginPath();
      ctx.arc(size * 0.5, my - size * 0.018, size * 0.044, Math.PI * 0.18, Math.PI * 0.82);
      ctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.needsUpdate = true;

  return { map, roughnessMap };
}

/**
 * Custom sculpted chibi head with sphericalized face normals biased toward +Z
 * (classic anime JRPG lighting trick keeping peach faces bright & shadow-clean).
 */
function buildSculptedHead(
  m: BodyMetrics,
  spec: VillagerSpec,
): { faceGeo: THREE.BufferGeometry; bodyHeadAcc: MeshAcc } {
  const { headRx: rx, headRy: ry, headRz: rz } = m;
  const segV = 18;
  const segHalf = 16;

  const evalHeadPoint = (theta: number, phi: number): [number, number, number] => {
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const cheek = Math.exp(-Math.pow((sinP + 0.24) / 0.44, 2)) * 0.075;
    const chinTaper = sinP < -0.35 ? 1 - (Math.abs(sinP + 0.35) / 0.65) * 0.12 : 1;
    // Softly flattened front face plane keeps eyes comfortably seated, never bulging sideways!
    const frontFlat = cosT > 0 ? 1 - 0.16 * cosT * cosP * cosP : 1;
    return [
      sinT * cosP * rx * (1 + cheek) * chinTaper,
      sinP * ry,
      cosT * cosP * rz * frontFlat * (1 + cheek * 0.28),
    ];
  };

  const buildHemisphere = (thetaStart: number, thetaEnd: number, isFront: boolean): MeshAcc => {
    const acc = createAcc();
    const stride = segHalf + 1;
    const localPos: number[] = [];
    const localIdx: number[] = [];

    for (let j = 0; j <= segV; j++) {
      const vFrac = j / segV;
      const phi = (vFrac - 0.5) * Math.PI;
      const sinP = Math.sin(phi);
      for (let i = 0; i <= segHalf; i++) {
        const uFrac = i / segHalf;
        const theta = lerp(thetaStart, thetaEnd, uFrac);
        const [px, py, pz] = evalHeadPoint(theta, phi);
        localPos.push(px, py, pz);
        acc.pos.push(px, py, pz);

        if (isFront) {
          const u = 0.5 + (theta / (Math.PI * 0.5)) * 0.46;
          const v = 0.5 + (py / ry) * 0.46;
          acc.uv.push(u, v);
        } else {
          acc.uv.push(uFrac, vFrac);
        }
        // Bright clean peach shading with only the faintest warm softening under the chin
        const shade = isFront
          ? 0.96 + 0.04 * clamp01(sinP * 0.5 + 0.6)
          : 0.92 + 0.08 * clamp01(sinP * 0.5 + 0.6);
        const col = isFront ? [shade, shade, shade] : hexToLinear(spec.skin, shade);
        acc.col.push(col[0], col[1], col[2]);
      }
    }

    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segHalf; i++) {
        const p00 = j * stride + i;
        const p10 = p00 + 1;
        const p01 = p00 + stride;
        const p11 = p01 + 1;
        localIdx.push(p00, p10, p01, p10, p11, p01);
        acc.idx.push(p00, p10, p01, p10, p11, p01);
      }
    }

    const norms = computeSmoothNormals(localPos, localIdx);
    // Blend front face normals subtly forward (+Z) + upward (+Y) for luminous anime peach lighting.
    if (isFront) {
      for (let i = 0; i < norms.length; i += 3) {
        const isEdge = Math.abs(localPos[i + 2]) < 0.002;
        if (!isEdge) {
          norms[i] = lerp(norms[i], 0, 0.28);
          norms[i + 1] = lerp(norms[i + 1], 0.24, 0.24);
          norms[i + 2] = lerp(norms[i + 2], 0.97, 0.34);
          const l = Math.hypot(norms[i], norms[i + 1], norms[i + 2]) || 1;
          norms[i] /= l; norms[i + 1] /= l; norms[i + 2] /= l;
        }
      }
    }
    // Analytic split-seam normals along ±X erase the hemisphere boundary.
    for (let j = 0; j <= segV; j++) {
      const a = j * stride * 3;
      const b = (j * stride + segHalf) * 3;
      const phi = (j / segV - 0.5) * Math.PI;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      const sign = isFront ? 1 : -1;
      norms[a] = -sign * cp; norms[a + 1] = sp * 0.55; norms[a + 2] = 0;
      const l0 = Math.hypot(norms[a], norms[a + 1]) || 1;
      norms[a] /= l0; norms[a + 1] /= l0;
      norms[b] = sign * cp; norms[b + 1] = sp * 0.55; norms[b + 2] = 0;
      const l1 = Math.hypot(norms[b], norms[b + 1]) || 1;
      norms[b] /= l1; norms[b + 1] /= l1;
    }
    for (let i = 0; i < norms.length; i++) acc.norm.push(norms[i]);
    return acc;
  };

  const faceGeo = finalizeAcc(buildHemisphere(-Math.PI * 0.5, Math.PI * 0.5, true), false);
  const bodyHeadAcc = buildHemisphere(Math.PI * 0.5, Math.PI * 1.5, false);

  // Cute tucked ears + subtle button nose
  for (const side of [-1, 1]) {
    appendEllipsoid(
      bodyHeadAcc,
      side * rx * 0.99,
      -ry * 0.08,
      -rz * 0.04,
      rx * 0.15,
      ry * 0.21,
      rz * 0.13,
      10,
      8,
      (lx, ly, lz) =>
        lx * side > 0 && lz > 0
          ? mixHexToLinear(spec.skin, spec.blush, 0.20, 0.97 + 0.03 * (ly / (ry * 0.21)))
          : hexToLinear(spec.skin, 0.94),
    );
  }
  appendEllipsoid(
    bodyHeadAcc,
    0,
    -ry * 0.29,
    rz * 0.85,
    rx * 0.088,
    ry * 0.072,
    rz * 0.082,
    10,
    8,
    (_lx, ly) => mixHexToLinear(spec.skin, spec.blush, 0.10, 0.98 + 0.02 * (ly / (ry * 0.072))),
  );

  return { faceGeo, bodyHeadAcc };
}

interface BuiltHair {
  mainGeo: THREE.BufferGeometry;
  tailGeos?: { left?: THREE.BufferGeometry; right?: THREE.BufferGeometry; back?: THREE.BufferGeometry };
  ribbonAcc: MeshAcc;
}

/**
 * Builds sculpted hair dome + lush layered bangs + generous face-framing side
 * locks + layered nape tufts so every villager reads beautifully 360 degrees.
 */
function buildSculptedHair(m: BodyMetrics, spec: VillagerSpec): BuiltHair {
  const { headRx: rx, headRy: ry, headRz: rz } = m;
  const main = createAcc();
  const ribbonAcc = createAcc();
  const tailGeos: BuiltHair['tailGeos'] = {};

  // Snug closed cranium hair cap with angle-dependent hairline high above brows in front (+Z).
  const capBaseVert = main.pos.length / 3;
  const capPos: number[] = [];
  const capIdx: number[] = [];
  const capCols = 24;
  const capRows = 12;
  const capStride = capCols + 1;

  for (let j = 0; j <= capRows; j++) {
    const t = j / capRows;
    for (let i = 0; i <= capCols; i++) {
      const u = i / capCols;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const frontT = Math.pow(clamp01(cosT * 0.5 + 0.5), 1.05);
      const phiBot = lerp(-0.38 * Math.PI, 0.21 * Math.PI, frontT);
      const phi = lerp(phiBot, Math.PI * 0.5, t);
      const sinP = Math.sin(phi);
      const cosP = Math.max(0.015, Math.cos(phi));
      const fluff = 1.06 + 0.048 * Math.sin(t * Math.PI) + 0.020 * Math.cos(theta * 5) * (1 - t);
      const px = sinT * cosP * rx * fluff;
      const py = sinP * ry * fluff + ry * 0.03;
      const pz = cosT * cosP * rz * fluff - rz * 0.04 * (1 - t);
      capPos.push(px, py, pz);
      main.pos.push(px, py, pz);
      main.uv.push(u * 2, 1 - t);
      const backDip = cosT < -0.2 ? 0.90 : 1.00;
      const col = mixHexToLinear(spec.hairColor, spec.hairHighlight, clamp01(t * 0.92), (0.85 + 0.17 * t) * backDip);
      main.col.push(col[0], col[1], col[2]);
    }
  }
  for (let j = 0; j < capRows; j++) {
    for (let i = 0; i < capCols; i++) {
      const p00 = j * capStride + i;
      const p10 = p00 + 1;
      const p01 = p00 + capStride;
      const p11 = p01 + 1;
      capIdx.push(p00, p10, p01, p10, p11, p01);
      main.idx.push(capBaseVert + p00, capBaseVert + p10, capBaseVert + p01, capBaseVert + p10, capBaseVert + p11, capBaseVert + p01);
    }
  }
  const botCenter = capPos.length / 3;
  const botCol = hexToLinear(spec.hairColor, 0.72);
  capPos.push(0, ry * 0.10, -rz * 0.08);
  main.pos.push(0, ry * 0.10, -rz * 0.08);
  main.uv.push(0.5, 1.0);
  main.col.push(botCol[0], botCol[1], botCol[2]);
  for (let i = 0; i < capCols; i++) {
    capIdx.push(botCenter, i + 1, i);
    main.idx.push(capBaseVert + botCenter, capBaseVert + i + 1, capBaseVert + i);
  }
  const topStart = capRows * capStride;
  const topCenter = capPos.length / 3;
  const topCol = hexToLinear(spec.hairHighlight, 1.0);
  capPos.push(0, ry * 1.09, 0);
  main.pos.push(0, ry * 1.09, 0);
  main.uv.push(0.5, 0.0);
  main.col.push(topCol[0], topCol[1], topCol[2]);
  for (let i = 0; i < capCols; i++) {
    capIdx.push(topCenter, topStart + i, topStart + i + 1);
    main.idx.push(capBaseVert + topCenter, capBaseVert + topStart + i, capBaseVert + topStart + i + 1);
  }
  const capNorms = computeSmoothNormals(capPos, capIdx);
  stitchRingSeam(capNorms, capRows + 1, capCols);
  for (let i = 0; i < capNorms.length; i++) main.norm.push(capNorms[i]);

  const addFringeLock = (
    xStart: number,
    xMid: number,
    xEnd: number,
    yEnd: number,
    width: number,
    thick: number,
    zBoost = 0,
  ) => {
    const p0 = new THREE.Vector3(xStart * rx, ry * 0.88, rz * (0.46 + zBoost * 0.4));
    const p1 = new THREE.Vector3(xMid * rx, ry * 0.62, rz * (0.86 + zBoost));
    const p2 = new THREE.Vector3(xEnd * rx, yEnd * ry, rz * (0.92 + zBoost * 0.5));
    const pts = sampleQuadBezier(p0, p1, p2, 6);
    const rw = pts.map((_, k) => {
      const f = k / (pts.length - 1);
      return width * rx * (1 - Math.pow(f, 1.8) * 0.88) * (0.88 + 0.24 * Math.sin(f * Math.PI));
    });
    const rt = pts.map((_, k) => {
      const f = k / (pts.length - 1);
      return thick * rz * (1 - f * 0.72);
    });
    appendCurvedStrand(main, pts, rw, rt, 8, spec.hairColor, spec.hairHighlight, new THREE.Vector3(0, 0.25, 1), true);
  };

  if (spec.hair === 'spikyBoy') {
    addFringeLock(-0.20, -0.60, -0.82, 0.16, 0.24, 0.14, 0.02);
    addFringeLock(-0.08, -0.32, -0.44, 0.28, 0.22, 0.15, 0.04);
    addFringeLock(0.02, 0.08, -0.02, 0.26, 0.24, 0.16, 0.06);
    addFringeLock(0.10, 0.38, 0.50, 0.26, 0.22, 0.15, 0.04);
    addFringeLock(0.22, 0.64, 0.84, 0.16, 0.24, 0.14, 0.02);
    if (spec.hat === 'none') {
      for (const [tx, tz, tipX, tipY, tipZ] of [
        [-0.3, 0.1, -0.82, 1.24, 0.28],
        [0.0, 0.2, 0.22, 1.38, 0.58],
        [0.35, -0.1, 0.88, 1.22, -0.15],
        [-0.1, -0.35, -0.25, 1.18, -0.92],
      ]) {
        const pts = sampleQuadBezier(
          new THREE.Vector3(tx * rx, ry * 0.82, tz * rz),
          new THREE.Vector3(lerp(tx, tipX, 0.5) * rx, ry * 1.16, lerp(tz, tipZ, 0.5) * rz),
          new THREE.Vector3(tipX * rx, tipY * ry, tipZ * rz),
          5,
        );
        const rw = pts.map((_, k) => 0.20 * rx * (1 - (k / 5) * 0.84));
        const rt = pts.map((_, k) => 0.16 * rz * (1 - (k / 5) * 0.82));
        appendCurvedStrand(main, pts, rw, rt, 8, spec.hairColor, spec.hairHighlight, new THREE.Vector3(0, 1, 0));
      }
    }
  } else {
    addFringeLock(-0.22, -0.66, -0.86, 0.02, 0.26, 0.15, 0.01);
    addFringeLock(-0.10, -0.40, -0.54, 0.22, 0.25, 0.15, 0.03);
    addFringeLock(0.02, -0.08, -0.18, 0.28, 0.25, 0.15, 0.05);
    addFringeLock(0.08, 0.28, 0.42, 0.25, 0.25, 0.15, 0.04);
    addFringeLock(0.20, 0.64, 0.86, 0.04, 0.26, 0.15, 0.01);
  }

  // Lush layered side cheek-framing locks wrapping cleanly down ±X past jaw/ears!
  const isLongSide = spec.hair === 'bob' || spec.hair === 'longWaves' || spec.hair === 'ponytail' || spec.hair === 'twinTails';
  const sideEndY =
    spec.hair === 'bob' || spec.hair === 'longWaves' ? -0.96
      : spec.hair === 'twinTails' || spec.hair === 'ponytail' ? -0.82
        : -0.48;
  const sideFlare = spec.hair === 'bob' ? 1.18 : isLongSide ? 1.10 : 1.06;
  for (const side of [-1, 1]) {
    // Primary front cheek lock hugging softly beside cheek
    const frontSide = sampleQuadBezier(
      new THREE.Vector3(side * rx * 0.72, ry * 0.62, rz * 0.34),
      new THREE.Vector3(side * rx * 1.12, -ry * 0.08, rz * 0.56),
      new THREE.Vector3(side * rx * (sideFlare - 0.14), sideEndY * ry, rz * 0.50),
      6,
    );
    appendCurvedStrand(
      main,
      frontSide,
      frontSide.map((_, k) => (isLongSide ? 0.26 : 0.20) * rx * (1 - (k / 6) * 0.46)),
      frontSide.map((_, k) => 0.16 * rz * (1 - (k / 6) * 0.42)),
      8,
      spec.hairColor,
      spec.hairHighlight,
      new THREE.Vector3(side, 0, 0.45),
    );
    // Secondary fuller mid-temple lock behind the ear for rich 3/4 & side silhouette!
    const midSide = sampleQuadBezier(
      new THREE.Vector3(side * rx * 0.84, ry * 0.48, -rz * 0.08),
      new THREE.Vector3(side * rx * 1.16, -ry * 0.16, -rz * 0.02),
      new THREE.Vector3(side * rx * sideFlare, (sideEndY + 0.10) * ry, rz * 0.08),
      6,
    );
    appendCurvedStrand(
      main,
      midSide,
      midSide.map((_, k) => (isLongSide ? 0.24 : 0.18) * rx * (1 - (k / 6) * 0.45)),
      midSide.map((_, k) => 0.16 * rz * (1 - (k / 6) * 0.40)),
      8,
      spec.hairColor,
      spec.hairHighlight,
      new THREE.Vector3(side, 0, 0),
    );
  }

  // Sculpted back hair tufts on ALL hairstyles so back views never look like smooth helmets!
  const addNapeTufts = (endY: number, flare: number, width: number) => {
    for (let i = -3; i <= 3; i++) {
      const a = Math.PI + i * 0.34;
      const sx = Math.sin(a);
      const cz = Math.cos(a);
      const pts = sampleQuadBezier(
        new THREE.Vector3(sx * rx * 0.86, ry * 0.46, cz * rz * 0.90),
        new THREE.Vector3(sx * rx * (flare * 0.98), lerp(ry * 0.1, endY * ry, 0.5), cz * rz * 1.08),
        new THREE.Vector3(sx * rx * flare, endY * ry, cz * rz * (1.04 + (i & 1 ? 0.06 : 0))),
        6,
      );
      const rw = pts.map((_, k) => width * rx * (0.9 + 0.18 * Math.sin((k / 6) * Math.PI)) * (1 - (k / 6) * 0.38));
      const rt = pts.map((_, k) => 0.17 * rz * (1 - (k / 6) * 0.38));
      appendCurvedStrand(main, pts, rw, rt, 8, spec.hairColor, spec.hairHighlight, new THREE.Vector3(sx, 0, cz));
    }
  };

  if (spec.hair === 'bob') {
    addNapeTufts(-0.92, 1.24, 0.27);
  } else if (spec.hair === 'longWaves') {
    addNapeTufts(-1.46, 1.12, 0.28);
  } else if (spec.hair === 'twinTails') {
    addNapeTufts(-0.74, 1.06, 0.22);
    for (const side of [-1, 1]) {
      const tailAcc = createAcc();
      const anchor = new THREE.Vector3(side * rx * 0.92, ry * 0.42, -rz * 0.22);
      const pts = sampleQuadBezier(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * rx * 0.74, -ry * 0.18, -rz * 0.22),
        new THREE.Vector3(side * rx * 0.92, -ry * 1.18, -rz * 0.08),
        7,
      );
      const rw = pts.map((_, k) => {
        const f = k / 7;
        return rx * (0.20 + 0.24 * Math.sin(f * Math.PI * 0.82)) * (1 - f * 0.48);
      });
      const rt = pts.map((_, k) => {
        const f = k / 7;
        return rz * (0.20 + 0.20 * Math.sin(f * Math.PI * 0.82)) * (1 - f * 0.48);
      });
      appendCurvedStrand(tailAcc, pts, rw, rt, 10, spec.hairColor, spec.hairHighlight, new THREE.Vector3(0, 0, 1));
      const geo = finalizeAcc(tailAcc, false);
      geo.userData.anchor = anchor;
      if (side < 0) tailGeos.left = geo;
      else tailGeos.right = geo;

      appendEllipsoid(
        ribbonAcc,
        anchor.x + side * rx * 0.06,
        anchor.y + ry * 0.05,
        anchor.z + rz * 0.04,
        rx * 0.18,
        ry * 0.13,
        rz * 0.14,
        10,
        8,
        () => hexToLinear(spec.hatColor, 1.0),
      );
    }
  } else if (spec.hair === 'ponytail') {
    addNapeTufts(-0.78, 1.04, 0.22);
    const tailAcc = createAcc();
    const anchor = new THREE.Vector3(0, ry * 0.56, -rz * 0.92);
    const pts = sampleQuadBezier(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -ry * 0.02, -rz * 0.72),
      new THREE.Vector3(0, -ry * 1.16, -rz * 0.88),
      7,
    );
    const rw = pts.map((_, k) => rx * (0.24 + 0.22 * Math.sin((k / 7) * Math.PI * 0.8)) * (1 - (k / 7) * 0.45));
    const rt = pts.map((_, k) => rz * (0.22 + 0.18 * Math.sin((k / 7) * Math.PI * 0.8)) * (1 - (k / 7) * 0.45));
    appendCurvedStrand(tailAcc, pts, rw, rt, 10, spec.hairColor, spec.hairHighlight, new THREE.Vector3(0, 1, 0));
    const geo = finalizeAcc(tailAcc, false);
    geo.userData.anchor = anchor;
    tailGeos.back = geo;

    appendEllipsoid(
      ribbonAcc,
      anchor.x,
      anchor.y + ry * 0.02,
      anchor.z - rz * 0.04,
      rx * 0.24,
      ry * 0.16,
      rz * 0.16,
      12,
      8,
      () => hexToLinear(spec.accent, 1.0),
    );
  } else if (spec.hair === 'bun') {
    addNapeTufts(-0.72, 1.04, 0.20);
    appendEllipsoid(
      main,
      0,
      ry * 0.46,
      -rz * 1.06,
      rx * 0.46,
      ry * 0.42,
      rz * 0.42,
      14,
      10,
      (_lx, ly) => mixHexToLinear(spec.hairColor, spec.hairHighlight, clamp01(0.45 + ly / (ry * 0.6))),
    );
    appendEllipsoid(
      ribbonAcc,
      0,
      ry * 0.48,
      -rz * 0.84,
      rx * 0.34,
      ry * 0.14,
      rz * 0.14,
      12,
      8,
      () => hexToLinear(spec.accent, 1.0),
    );
  } else if (spec.hair === 'sweptSide') {
    addNapeTufts(-0.72, 1.06, 0.22);
    if (spec.hat === 'none') {
      const pts = sampleQuadBezier(
        new THREE.Vector3(-0.08 * rx, ry * 0.96, 0.10 * rz),
        new THREE.Vector3(0.28 * rx, ry * 1.34, 0.30 * rz),
        new THREE.Vector3(0.54 * rx, ry * 1.12, 0.12 * rz),
        5,
      );
      appendCurvedStrand(main, pts, [0.024, 0.022, 0.018, 0.014, 0.008, 0.004], [0.022, 0.020, 0.016, 0.012, 0.007, 0.004], 6, spec.hairColor, spec.hairHighlight);
    }
  } else if (spec.hair === 'elderSide') {
    addNapeTufts(-0.74, 1.06, 0.21);
    for (const side of [-1, 1]) {
      appendEllipsoid(
        main,
        side * rx * 0.98,
        ry * 0.05,
        -rz * 0.32,
        rx * 0.24,
        ry * 0.30,
        rz * 0.32,
        10,
        8,
        () => mixHexToLinear(spec.hairColor, spec.hairHighlight, 0.55),
      );
    }
  } else {
    // shortTidy & spikyBoy layered nape silhouette
    addNapeTufts(-0.76, 1.06, 0.22);
  }

  return {
    mainGeo: finalizeAcc(main, false),
    tailGeos,
    ribbonAcc,
  };
}

/**
 * Appends snug headwear, hair clips, and centered wireframe glasses into bodyHeadAcc
 * so all non-hair head attachments merge into 1 draw call!
 */
function appendHeadAccessories(dst: MeshAcc, m: BodyMetrics, spec: VillagerSpec): void {
  const { headRx: rx, headRy: ry, headRz: rz } = m;

  if (spec.hat === 'sportCap' || spec.hat === 'visorCap') {
    const isVisor = spec.hat === 'visorCap';
    const crownBaseY = ry * (isVisor ? 0.54 : 0.44);
    const crownTopY = ry * (isVisor ? 0.96 : 1.06);
    const rings: LoftRing[] = [];
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      const phi = t * Math.PI * 0.5;
      // Snug fitted cap crown avoids mushroom overhang!
      const cr = Math.max(0.02, Math.cos(phi)) * 1.08;
      const cy = lerp(crownBaseY, crownTopY, Math.sin(phi));
      rings.push({
        y: cy,
        rx: rx * cr,
        rz: rz * cr,
        oz: -rz * 0.06,
        color: t < 0.14 ? hexToLinear(spec.hatTrim, 1.0) : hexToLinear(spec.hatColor, 0.92 + 0.10 * t),
      });
    }
    appendLoft(dst, rings, 18, true, true, 1, 1);
    const bill = sampleQuadBezier(
      new THREE.Vector3(-rx * 0.70, crownBaseY + ry * 0.02, rz * 0.94),
      new THREE.Vector3(0, crownBaseY + ry * 0.12, rz * 1.48),
      new THREE.Vector3(rx * 0.70, crownBaseY + ry * 0.02, rz * 0.94),
      8,
    );
    appendCurvedStrand(
      dst,
      bill,
      bill.map((_, k) => 0.056 * (0.75 + 0.35 * Math.sin((k / 8) * Math.PI))),
      bill.map(() => 0.015),
      8,
      spec.hatTrim,
      spec.hatColor,
      new THREE.Vector3(0, 1, 0.2),
    );
    appendEllipsoid(dst, 0, crownTopY + 0.008, -rz * 0.06, 0.020, 0.014, 0.020, 8, 6, () => hexToLinear(spec.hatTrim));
  } else if (spec.hat === 'sunHat') {
    const brimY = ry * 0.56;
    appendLoft(dst, [
      { y: brimY - 0.014, rx: rx * 1.56, rz: rz * 1.56, oz: -rz * 0.04, color: hexToLinear(spec.hatColor, 0.88), radiusFn: (a) => 1 + 0.04 * Math.cos(a * 4) },
      { y: brimY + 0.008, rx: rx * 1.60, rz: rz * 1.60, oz: -rz * 0.04, color: hexToLinear(spec.hatColor, 1.02), radiusFn: (a) => 1 + 0.04 * Math.cos(a * 4) },
      { y: brimY + 0.026, rx: rx * 1.12, rz: rz * 1.12, oz: -rz * 0.04, color: hexToLinear(spec.hatTrim, 1.0) },
      { y: brimY + 0.084, rx: rx * 1.09, rz: rz * 1.09, oz: -rz * 0.04, color: hexToLinear(spec.hatTrim, 1.06) },
      { y: brimY + 0.138, rx: rx * 0.96, rz: rz * 0.96, oz: -rz * 0.04, color: hexToLinear(spec.hatColor, 1.04) },
      { y: brimY + 0.174, rx: rx * 0.42, rz: rz * 0.42, oz: -rz * 0.04, color: hexToLinear(spec.hatColor, 1.08) },
    ], 22, true, true, 2, 1);
  } else if (spec.hat === 'bowlerHat') {
    const brimY = ry * 0.60;
    appendLoft(dst, [
      { y: brimY - 0.012, rx: rx * 1.28, rz: rz * 1.32, oz: -rz * 0.05, color: hexToLinear(spec.hatColor, 0.88) },
      { y: brimY + 0.010, rx: rx * 1.30, rz: rz * 1.34, oz: -rz * 0.05, color: hexToLinear(spec.hatColor, 0.96) },
      { y: brimY + 0.024, rx: rx * 1.00, rz: rz * 1.04, oz: -rz * 0.05, color: hexToLinear(spec.hatTrim, 0.98) },
      { y: brimY + 0.068, rx: rx * 0.98, rz: rz * 1.02, oz: -rz * 0.05, color: hexToLinear(spec.hatTrim, 1.05) },
      { y: brimY + 0.136, rx: rx * 0.88, rz: rz * 0.92, oz: -rz * 0.05, color: hexToLinear(spec.hatColor, 0.98) },
      { y: brimY + 0.185, rx: rx * 0.50, rz: rz * 0.52, oz: -rz * 0.05, color: hexToLinear(spec.hatColor, 1.06) },
    ], 20, true, true, 1, 1);
  } else if (spec.hat === 'flatCap') {
    const y0 = ry * 0.56;
    appendLoft(dst, [
      { y: y0, rx: rx * 1.12, rz: rz * 1.14, oz: 0, color: hexToLinear(spec.hatTrim, 0.94) },
      { y: y0 + 0.045, rx: rx * 1.18, rz: rz * 1.26, oz: rz * 0.12, color: hexToLinear(spec.hatColor, 0.96) },
      { y: y0 + 0.102, rx: rx * 1.04, rz: rz * 1.14, oz: rz * 0.06, color: hexToLinear(spec.hatColor, 1.06) },
      { y: y0 + 0.122, rx: rx * 0.42, rz: rz * 0.46, oz: rz * 0.03, color: hexToLinear(spec.hatColor, 1.08) },
    ], 18, true, true, 1, 1);
  } else if (spec.hat === 'beret') {
    const y0 = ry * 0.62;
    appendLoft(dst, [
      { y: y0, rx: rx * 1.04, rz: rz * 1.04, ox: rx * 0.12, oz: -rz * 0.08, color: hexToLinear(spec.hatTrim, 0.95) },
      { y: y0 + 0.052, rx: rx * 1.30, rz: rz * 1.24, ox: rx * 0.20, oz: -rz * 0.08, color: hexToLinear(spec.hatColor, 1.0) },
      { y: y0 + 0.120, rx: rx * 1.08, rz: rz * 1.02, ox: rx * 0.16, oz: -rz * 0.08, color: hexToLinear(spec.hatColor, 1.08) },
      { y: y0 + 0.144, rx: rx * 0.26, rz: rz * 0.24, ox: rx * 0.14, oz: -rz * 0.08, color: hexToLinear(spec.hatColor, 1.05) },
    ], 18, true, true, 1, 1);
    appendEllipsoid(dst, rx * 0.14, y0 + 0.164, -rz * 0.08, 0.014, 0.022, 0.014, 6, 5, () => hexToLinear(spec.hatTrim));
  } else if (spec.hat === 'headband') {
    const band = sampleQuadBezier(
      new THREE.Vector3(-rx * 1.08, ry * 0.08, -rz * 0.18),
      new THREE.Vector3(0, ry * 1.08, rz * 0.30),
      new THREE.Vector3(rx * 1.08, ry * 0.08, -rz * 0.18),
      14,
    );
    appendCurvedStrand(dst, band, band.map(() => 0.028), band.map(() => 0.014), 8, spec.hatColor, spec.hatColor, new THREE.Vector3(0, 1, 0.4));
    for (const s of [-1, 1]) {
      appendEllipsoid(dst, rx * 0.40 + s * 0.028, ry * 0.90, rz * 0.48, 0.032, 0.022, 0.018, 8, 6, () => hexToLinear(spec.hatTrim, 1.05));
    }
  } else if (spec.hat === 'flowerClip') {
    const fx = -rx * 0.68;
    const fy = ry * 0.58;
    const fz = rz * 0.66;
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      appendEllipsoid(dst, fx + Math.cos(a) * 0.024, fy + Math.sin(a) * 0.024, fz + 0.008, 0.020, 0.020, 0.013, 8, 6, () => hexToLinear(spec.hatColor, 1.05));
    }
    appendEllipsoid(dst, fx, fy, fz + 0.018, 0.015, 0.015, 0.012, 8, 6, () => hexToLinear(spec.hatTrim, 1.05));
  }

  if (spec.glasses) {
    const eyeX = rx * 0.455;
    const eyeY = -ry * 0.135;
    const rimZ = rz * 0.92;
    const rimR = rx * 0.27;
    const segs = 16;
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(side * eyeX + Math.cos(a) * rimR, eyeY + Math.sin(a) * rimR * 0.90, rimZ));
      }
      appendCurvedStrand(dst, pts, pts.map(() => 0.0085), pts.map(() => 0.0075), 6, '#d9b566', '#e8cd88');
    }
    appendCurvedStrand(
      dst,
      [new THREE.Vector3(-eyeX + rimR * 0.92, eyeY, rimZ), new THREE.Vector3(0, eyeY + 0.008, rimZ + 0.010), new THREE.Vector3(eyeX - rimR * 0.92, eyeY, rimZ)],
      [0.007, 0.007, 0.007],
      [0.007, 0.007, 0.007],
      6,
      '#d9b566',
      '#e8cd88',
    );
    for (const side of [-1, 1]) {
      appendCurvedStrand(
        dst,
        [new THREE.Vector3(side * (eyeX + rimR * 0.95), eyeY, rimZ), new THREE.Vector3(side * rx * 1.05, eyeY, -rz * 0.04)],
        [0.006, 0.005],
        [0.006, 0.005],
        5,
        '#d9b566',
        '#c7a256',
      );
    }
  }
}

function evalTorsoProfile(m: BodyMetrics, t: number): { rx: number; rz: number; oz: number } {
  const wProfile =
    t < 0.25 ? lerp(1.0, m.waistScale, t / 0.25)
      : t < 0.80 ? lerp(m.waistScale, 1.02, (t - 0.25) / 0.55)
        : lerp(1.02, 0.72, (t - 0.80) / 0.20);
  const belly = Math.sin(t * Math.PI) * m.bellyBulge;
  return {
    rx: m.torsoRx * wProfile * (1 + belly * 0.45),
    rz: m.torsoRz * wProfile * (1 + belly),
    oz: belly * m.torsoRz * 0.28,
  };
}

/**
 * Single merged torso mesh containing torso + short neck + snug collar +
 * skirt/apron hem + exact-fit belt + buttons + bows/ties + back straps + satchel.
 */
function buildTorsoGeometry(m: BodyMetrics, spec: VillagerSpec): THREE.BufferGeometry {
  const acc = createAcc();
  const { torsoH, torsoRx, torsoRz, waistScale } = m;

  const isSkirted =
    spec.outfit === 'dressApron' ||
    spec.outfit === 'pinafore' ||
    spec.outfit === 'chicBlouse' ||
    spec.outfit === 'elderShawl';

  const rings: LoftRing[] = [];
  const tRows = 8;
  for (let j = 0; j <= tRows; j++) {
    const t = j / tRows;
    const { rx, rz, oz } = evalTorsoProfile(m, t);
    rings.push({
      y: t * torsoH,
      rx,
      rz,
      oz,
      color: hexToLinear(spec.primary, 0.86 + 0.14 * t),
      tintFn: (theta, base) => {
        const front = Math.cos(theta);
        const sideAbs = Math.abs(Math.sin(theta));
        if (spec.outfit === 'clerkVest' || spec.outfit === 'travelerCardigan' || spec.outfit === 'gentlemanSuit' || spec.outfit === 'stoutVest') {
          if (t > 0.78 && front > 0.30) return hexToLinear(spec.secondary, 0.98);
          if (spec.outfit === 'gentlemanSuit' && front > 0.58 && t > 0.18 && t <= 0.80) return hexToLinear(spec.secondary, 0.95 + 0.05 * t);
          if ((spec.outfit === 'clerkVest' || spec.outfit === 'travelerCardigan') && front > 0.68 && t > 0.56) return hexToLinear(spec.secondary, 0.98);
          if (spec.outfit === 'stoutVest' && front > 0.62 && t > 0.16 && t <= 0.80) return hexToLinear(spec.secondary, 0.94);
        }
        if (spec.outfit === 'sportJacket' && front > 0.62 && t > 0.12 && t < 0.84) return hexToLinear(spec.secondary, 0.96);
        if (spec.outfit === 'dressApron' && front > 0.36 && t > 0.06 && t < 0.78 && sideAbs < 0.58) return hexToLinear(spec.secondary, 0.98);
        if (spec.outfit === 'pinafore' && t > 0.70) return hexToLinear(spec.secondary, 0.98);
        return base as [number, number, number];
      },
    });
  }
  appendLoft(acc, rings, 18, true, true, 2, 2);

  // Short sturdy cozy neck tucked solidly inside collar and head base (zero detached gap!)
  appendLoft(
    acc,
    [
      { y: torsoH - 0.03, rx: m.neckR * 1.18, rz: m.neckR * 1.12, color: hexToLinear(spec.skin, 0.92) },
      { y: torsoH + m.neckH + 0.055, rx: m.neckR * 1.00, rz: m.neckR * 0.98, color: hexToLinear(spec.skin, 0.99) },
    ],
    12,
    true,
    true,
    1,
    1,
  );

  // Snug collar ring hugging directly around neck base right below chin!
  const collarY = torsoH * 0.97;
  const collarColor = spec.outfit === 'elderShawl' ? spec.accent : spec.secondary;
  const collarR = m.neckR * (spec.outfit === 'elderShawl' ? 2.15 : 1.48);
  const collarPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    collarPts.push(new THREE.Vector3(Math.sin(a) * collarR, collarY - (Math.cos(a) > 0 ? 0.008 : 0.0), Math.cos(a) * collarR * 0.94));
  }
  appendCurvedStrand(
    acc,
    collarPts,
    collarPts.map(() => (spec.outfit === 'elderShawl' ? 0.050 : 0.025)),
    collarPts.map(() => (spec.outfit === 'elderShawl' ? 0.030 : 0.017)),
    8,
    collarColor,
    collarColor,
    new THREE.Vector3(0, 1, 0),
  );

  // Flared scalloped bell skirt / coat hem / apron skirt wrapping hips cleanly
  if (isSkirted) {
    const skirtBot = spec.outfit === 'elderShawl' ? -m.legLen * 0.68 : spec.outfit === 'pinafore' ? -m.legLen * 0.38 : -m.legLen * 0.52;
    const skirtTop = torsoH * 0.24;
    const sColor = spec.outfit === 'chicBlouse' ? spec.bottoms : spec.primary;
    const sFlare = spec.outfit === 'elderShawl' ? 1.24 : 1.38;
    appendLoft(acc, [
      {
        y: skirtBot, rx: torsoRx * sFlare, rz: torsoRz * sFlare * 1.06, color: hexToLinear(sColor, 0.88),
        radiusFn: (a) => 1 + 0.045 * Math.cos(a * 10),
        tintFn: (theta, base) =>
          spec.outfit === 'dressApron' && Math.cos(theta) > 0.45 && Math.abs(Math.sin(theta)) < 0.52
            ? hexToLinear(spec.secondary, 0.96)
            : base as [number, number, number],
      },
      {
        y: lerp(skirtBot, skirtTop, 0.52), rx: torsoRx * (1 + (sFlare - 1) * 0.55), rz: torsoRz * (1 + (sFlare - 1) * 0.55), color: hexToLinear(sColor, 0.96),
        radiusFn: (a) => 1 + 0.025 * Math.cos(a * 10),
        tintFn: (theta, base) =>
          spec.outfit === 'dressApron' && Math.cos(theta) > 0.45 && Math.abs(Math.sin(theta)) < 0.52
            ? hexToLinear(spec.secondary, 0.99)
            : base as [number, number, number],
      },
      { y: skirtTop, rx: torsoRx * waistScale * 1.06, rz: torsoRz * waistScale * 1.06, color: hexToLinear(sColor, 0.94) },
    ], 20, true, true, 2, 1.5);
  } else if (spec.outfit === 'gentlemanSuit' || spec.outfit === 'elderCoat' || spec.outfit === 'clerkVest') {
    const flapBot = -m.legLen * (spec.outfit === 'clerkVest' ? 0.38 : 0.46);
    const flapColor = spec.outfit === 'clerkVest' ? spec.accent : spec.primary;
    appendLoft(acc, [
      { y: flapBot, rx: torsoRx * 1.12, rz: torsoRz * 1.12, color: hexToLinear(flapColor, 0.88) },
      { y: torsoH * 0.16, rx: torsoRx * 1.03, rz: torsoRz * 1.05, color: hexToLinear(flapColor, 0.96) },
    ], 18, true, true, 2, 1);
  }

  // Exact-contour waist belt + buckle (zero hula-hoop clipping on stout or slim torsos!)
  if (spec.outfit === 'stoutVest' || spec.outfit === 'chicBlouse' || spec.outfit === 'travelerCardigan' || spec.outfit === 'clerkVest') {
    const bt = 0.14;
    const prof = evalTorsoProfile(m, bt);
    const by = bt * torsoH;
    const beltColor = spec.outfit === 'clerkVest' ? spec.accent : spec.shoes;
    const beltPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      beltPts.push(new THREE.Vector3(Math.sin(a) * (prof.rx + 0.008), by, prof.oz + Math.cos(a) * (prof.rz + 0.008)));
    }
    appendCurvedStrand(acc, beltPts, beltPts.map(() => 0.017), beltPts.map(() => 0.011), 6, beltColor, beltColor, new THREE.Vector3(0, 1, 0));
    appendEllipsoid(acc, 0, by, prof.oz + prof.rz + 0.014, 0.022, 0.018, 0.011, 8, 6, () => hexToLinear(spec.outfit === 'clerkVest' ? spec.secondary : '#e2be5c', 1.06));
  }

  // Front bow/tie details
  if (spec.outfit === 'pinafore' || spec.outfit === 'dressApron' || spec.outfit === 'gentlemanSuit') {
    const prof = evalTorsoProfile(m, 0.72);
    const bowY = torsoH * 0.72;
    const bowZ = prof.oz + prof.rz + 0.018;
    for (const side of [-1, 1]) {
      appendEllipsoid(acc, side * 0.030, bowY, bowZ, 0.026, 0.017, 0.015, 8, 6, () => hexToLinear(spec.accent, 1.0));
    }
    appendEllipsoid(acc, 0, bowY, bowZ + 0.008, 0.015, 0.015, 0.015, 8, 6, () => hexToLinear(spec.accent, 1.08));
  }

  // Back apron bow / waist tie / vest tab for rich back-view silhouettes!
  if (spec.outfit === 'dressApron' || spec.outfit === 'clerkVest') {
    const prof = evalTorsoProfile(m, 0.22);
    const by = torsoH * 0.22;
    const bz = prof.oz - prof.rz - 0.010;
    const bowCol = spec.outfit === 'dressApron' ? spec.secondary : spec.accent;
    for (const side of [-1, 1]) {
      appendEllipsoid(acc, side * 0.042, by, bz - 0.012, 0.040, 0.025, 0.020, 8, 6, () => hexToLinear(bowCol, 1.0));
    }
    appendEllipsoid(acc, 0, by, bz - 0.018, 0.018, 0.018, 0.018, 8, 6, () => hexToLinear(bowCol, 1.06));
  }
  if (spec.outfit === 'stoutVest' || spec.outfit === 'elderCoat' || spec.outfit === 'travelerCardigan') {
    for (const f of [0.30, 0.50, 0.70]) {
      const prof = evalTorsoProfile(m, f);
      appendEllipsoid(acc, 0, torsoH * f, prof.oz + prof.rz + 0.008, 0.013, 0.013, 0.008, 8, 6, () => hexToLinear(spec.accent, 1.08));
    }
    // Crisp vest back waist tab + twin side pockets on stout outdoor vest
    if (spec.outfit === 'stoutVest') {
      const bp = evalTorsoProfile(m, 0.34);
      appendEllipsoid(acc, 0, torsoH * 0.34, bp.oz - bp.rz - 0.006, torsoRx * 0.52, 0.020, 0.016, 10, 6, () => hexToLinear(spec.accent, 0.96));
      for (const side of [-1, 1]) {
        appendEllipsoid(acc, side * bp.rx * 0.60, torsoH * 0.32, bp.oz + bp.rz * 0.72, 0.042, 0.036, 0.018, 8, 6, () => hexToLinear(spec.primary, 0.88));
      }
    }
  }

  // Sport jacket subtle back hood/yoke seam for lively rear silhouette
  if (spec.outfit === 'sportJacket') {
    const yp = evalTorsoProfile(m, 0.80);
    appendEllipsoid(acc, 0, torsoH * 0.84, yp.oz - yp.rz * 0.82, torsoRx * 0.66, 0.045, 0.042, 12, 8, () => hexToLinear(spec.accent, 0.98));
  }

  if (spec.satchel) {
    const bagColor = spec.bagColor ?? '#8c5332';
    const mp = evalTorsoProfile(m, 0.48);
    const strap = sampleQuadBezier(
      new THREE.Vector3(-torsoRx * 0.62, torsoH * 0.90, 0),
      new THREE.Vector3(0.02, torsoH * 0.46, mp.oz + mp.rz + 0.018),
      new THREE.Vector3(torsoRx * 1.08, torsoH * 0.12, 0.01),
      8,
    );
    appendCurvedStrand(acc, strap, strap.map(() => 0.018), strap.map(() => 0.009), 6, bagColor, bagColor, new THREE.Vector3(0, 0, 1));
    appendEllipsoid(acc, torsoRx * 1.14, torsoH * 0.08, 0.0, 0.052, 0.060, 0.070, 10, 8, (_lx, ly) => hexToLinear(bagColor, 0.88 + 0.14 * (ly / 0.060)));
  }

  return finalizeAcc(acc, false);
}

/**
 * Single merged articulated arm (shoulder cap + sleeve + cuff + forearm + mitten hand).
 */
function buildArmGeometry(m: BodyMetrics, spec: VillagerSpec, side: -1 | 1): THREE.BufferGeometry {
  const acc = createAcc();
  const { armLen, armR, handR } = m;
  const isShortSleeve = spec.outfit === 'dressApron' || spec.outfit === 'pinafore';
  const sleeveColor = spec.outfit === 'pinafore' || spec.outfit === 'clerkVest' || spec.outfit === 'stoutVest'
    ? spec.secondary
    : spec.primary;

  // Rounded crisp shoulder cap guarantees distinct arm silhouettes from all angles!
  const capScale = isShortSleeve || spec.outfit === 'chicBlouse' ? 1.32 : 1.18;
  appendEllipsoid(
    acc,
    side * armR * 0.14,
    -armR * 0.12,
    0,
    armR * capScale,
    armR * (capScale * 0.94),
    armR * capScale,
    12,
    8,
    () => hexToLinear(sleeveColor, 1.0),
  );

  const sleeveEnd = -armLen * (isShortSleeve ? 0.42 : 0.78);
  appendLoft(acc, [
    { y: sleeveEnd, rx: armR * 0.92, rz: armR * 0.92, ox: side * 0.012, color: hexToLinear(sleeveColor, 0.88) },
    { y: -armLen * 0.25, rx: armR * 1.04, rz: armR * 1.02, ox: side * 0.008, color: hexToLinear(sleeveColor, 0.96) },
    { y: 0.01, rx: armR * 0.94, rz: armR * 0.94, ox: 0, color: hexToLinear(sleeveColor, 1.0) },
  ], 12, true, true, 1, 2);

  // Subtle sleeve cuff accent band
  if (!isShortSleeve) {
    appendLoft(acc, [
      { y: sleeveEnd - 0.012, rx: armR * 0.96, rz: armR * 0.96, ox: side * 0.012, color: hexToLinear(spec.accent, 0.96) },
      { y: sleeveEnd + 0.014, rx: armR * 0.96, rz: armR * 0.96, ox: side * 0.012, color: hexToLinear(spec.accent, 1.0) },
    ], 12, true, true, 1, 1);
  } else {
    appendLoft(acc, [
      { y: -armLen * 0.80, rx: armR * 0.72, rz: armR * 0.72, ox: side * 0.014, color: hexToLinear(spec.skin, 0.96) },
      { y: sleeveEnd + 0.015, rx: armR * 0.80, rz: armR * 0.80, ox: side * 0.012, color: hexToLinear(spec.skin, 1.0) },
    ], 10, true, true, 1, 1);
  }

  // Cute mitten hand with tiny thumb bump
  const hy = -armLen * 0.88;
  appendEllipsoid(acc, side * 0.015, hy, 0.005, handR * 0.92, handR * 1.04, handR * 0.88, 10, 8, () => hexToLinear(spec.skin, 1.0));
  appendEllipsoid(acc, side * 0.006, hy + handR * 0.14, handR * 0.74, handR * 0.42, handR * 0.44, handR * 0.40, 8, 6, () => hexToLinear(spec.skin, 0.98));

  // Optional walking cane merged directly into right arm (0 extra draw calls!)
  if (spec.cane && side === -1) {
    const yGrip = -m.armLen * 0.88;
    const pts = [
      new THREE.Vector3(0.015, -m.hipY - m.torsoH * 0.80, 0.04),
      new THREE.Vector3(0.015, yGrip - 0.02, 0.04),
      new THREE.Vector3(0.015, yGrip + 0.05, 0.04),
      new THREE.Vector3(0.015, yGrip + 0.068, 0.008),
      new THREE.Vector3(0.015, yGrip + 0.042, -0.024),
    ];
    appendCurvedStrand(acc, pts, [0.012, 0.013, 0.014, 0.014, 0.012], [0.012, 0.013, 0.014, 0.014, 0.012], 8, '#4f2f1e', '#d9b566');
  }

  return finalizeAcc(acc, false);
}

/**
 * Single merged articulated leg + chunky flat-soled shoe pivoted at hip (0, 0, 0).
 * Sole bottom sits EXACTLY at local y = -m.hipY so in neutral stance world y = 0.000!
 */
function buildLegAndShoeGeometry(m: BodyMetrics, spec: VillagerSpec): THREE.BufferGeometry {
  const acc = createAcc();
  const { hipY, legLen, legRTop, legRBot, shoeLen, shoeW, shoeH } = m;
  const usesSocks =
    spec.outfit === 'dressApron' ||
    spec.outfit === 'pinafore' ||
    spec.outfit === 'chicBlouse' ||
    spec.body === 'little' ||
    spec.body === 'kid';
  const sockSplitY = -legLen * 0.56;

  if (usesSocks && (spec.outfit === 'dressApron' || spec.outfit === 'pinafore' || spec.outfit === 'chicBlouse' || spec.outfit === 'sportJacket')) {
    const legTopColor = spec.outfit === 'sportJacket' ? spec.bottoms : spec.skin;
    appendLoft(acc, [
      { y: -legLen, rx: legRBot, rz: legRBot, color: hexToLinear(spec.socks, 0.94) },
      { y: sockSplitY, rx: lerp(legRBot, legRTop, 0.45), rz: lerp(legRBot, legRTop, 0.45), color: hexToLinear(spec.socks, 0.99) },
      { y: sockSplitY + 0.006, rx: lerp(legRBot, legRTop, 0.45), rz: lerp(legRBot, legRTop, 0.45), color: hexToLinear(legTopColor, 0.96) },
      { y: 0.015, rx: legRTop, rz: legRTop, color: hexToLinear(legTopColor, 1.0) },
    ], 12, true, true, 1, 2);
  } else {
    appendLoft(acc, [
      { y: -legLen, rx: legRBot, rz: legRBot, color: hexToLinear(spec.bottoms, 0.88) },
      { y: -legLen * 0.5, rx: lerp(legRBot, legRTop, 0.5), rz: lerp(legRBot, legRTop, 0.5), color: hexToLinear(spec.bottoms, 0.96) },
      { y: 0.015, rx: legRTop, rz: legRTop, color: hexToLinear(spec.bottoms, 0.98) },
    ], 12, true, true, 1, 2);
  }

  const soleBot = -hipY;
  const soleTop = soleBot + shoeH * 0.34;
  const upperTop = soleBot + shoeH;
  const toeOffsetZ = shoeLen * 0.22;
  appendLoft(acc, [
    { y: soleBot, rx: shoeW * 0.92, rz: shoeLen * 0.52, oz: toeOffsetZ, color: hexToLinear(spec.sole, 0.96) },
    { y: soleTop, rx: shoeW * 0.98, rz: shoeLen * 0.55, oz: toeOffsetZ, color: hexToLinear(spec.sole, 1.02) },
    { y: soleTop + 0.004, rx: shoeW * 0.96, rz: shoeLen * 0.53, oz: toeOffsetZ, color: hexToLinear(spec.shoes, 0.94) },
    { y: lerp(soleTop, upperTop, 0.58), rx: shoeW * 0.86, rz: shoeLen * 0.45, oz: toeOffsetZ * 0.65, color: hexToLinear(spec.shoes, 1.0) },
    { y: upperTop, rx: legRBot * 1.16, rz: legRBot * 1.24, oz: 0, color: hexToLinear(spec.shoes, 0.92) },
  ], 14, true, true, 1, 1);

  return finalizeAcc(acc, false);
}

export interface VillagerAssetTemplate {
  spec: VillagerSpec;
  metrics: BodyMetrics;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  faceGeo: THREE.BufferGeometry;
  headBodyGeo: THREE.BufferGeometry;
  hairMainGeo: THREE.BufferGeometry;
  hairTails?: { left?: THREE.BufferGeometry; right?: THREE.BufferGeometry; back?: THREE.BufferGeometry };
  torsoGeo: THREE.BufferGeometry;
  leftArmGeo: THREE.BufferGeometry;
  rightArmGeo: THREE.BufferGeometry;
  legShoeGeo: THREE.BufferGeometry;
  shadowGeo: THREE.BufferGeometry;
  faceMat: THREE.MeshStandardMaterial;
  // Shared materials borrowed from library (not disposed per template)
  bodyMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  shadowMat: THREE.MeshBasicMaterial;
}

export interface VillagerInstance {
  key: string;
  graphicsId: number;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  hairTailL?: THREE.Mesh;
  hairTailR?: THREE.Mesh;
  hairTailB?: THREE.Mesh;
  wx: number;
  wz: number;
  yaw: number;
  targetYaw: number;
  walkPhase: number;
  walkBlend: number;
  speedSmooth: number;
  idleSeed: number;
  initialized: boolean;
}

function buildVillagerTemplate(
  spec: VillagerSpec,
  bodyMat: THREE.MeshStandardMaterial,
  hairMat: THREE.MeshStandardMaterial,
  shadowMat: THREE.MeshBasicMaterial,
): VillagerAssetTemplate {
  const m = BODY_METRICS[spec.body];
  const { map: faceMap, roughnessMap: faceRough } = createFaceTexturePair(spec, 512);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [faceMap, faceRough];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Only faceMat is unique per archetype; body/hair/shadow materials are shared across ALL villagers!
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceMap,
    roughnessMap: faceRough,
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  materials.push(faceMat);

  const head = buildSculptedHead(m, spec);
  const hair = buildSculptedHair(m, spec);
  // Merge back-head + ears + nose + hair ribbons + hat + glasses into ONE headBodyGeo!
  appendAcc(head.bodyHeadAcc, hair.ribbonAcc);
  appendHeadAccessories(head.bodyHeadAcc, m, spec);

  const faceGeo = trackGeo(head.faceGeo);
  const headBodyGeo = trackGeo(finalizeAcc(head.bodyHeadAcc, false));
  const hairMainGeo = trackGeo(hair.mainGeo);
  const hairTails: VillagerAssetTemplate['hairTails'] = {};
  if (hair.tailGeos?.left) hairTails.left = trackGeo(hair.tailGeos.left);
  if (hair.tailGeos?.right) hairTails.right = trackGeo(hair.tailGeos.right);
  if (hair.tailGeos?.back) hairTails.back = trackGeo(hair.tailGeos.back);

  const torsoGeo = trackGeo(buildTorsoGeometry(m, spec));
  const leftArmGeo = trackGeo(buildArmGeometry(m, spec, 1));
  const rightArmGeo = trackGeo(buildArmGeometry(m, spec, -1));
  const legShoeGeo = trackGeo(buildLegAndShoeGeometry(m, spec));

  const shadowGeo = trackGeo(new THREE.PlaneGeometry(m.shadowRx * 2, m.shadowRz * 2));
  shadowGeo.rotateX(-Math.PI * 0.5);

  return {
    spec,
    metrics: m,
    geometries,
    materials,
    textures,
    faceGeo,
    headBodyGeo,
    hairMainGeo,
    hairTails,
    torsoGeo,
    leftArmGeo,
    rightArmGeo,
    legShoeGeo,
    shadowGeo,
    faceMat,
    bodyMat,
    hairMat,
    shadowMat,
  };
}

function makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true, receive = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function instantiateRig(key: string, tpl: VillagerAssetTemplate): VillagerInstance {
  const m = tpl.metrics;
  const root = new THREE.Group();
  root.name = `villager_${tpl.spec.label}_${key}`;

  // 1: contact shadow (no shadow pass)
  const shadowMesh = makeMesh(tpl.shadowGeo, tpl.shadowMat, false, false);
  shadowMesh.position.y = 0.015;
  root.add(shadowMesh);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // 2: merged torso + neck + collar + skirt/apron + belt + buttons + satchel
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = m.hipY;
  bodyPivot.add(torsoGroup);
  torsoGroup.add(makeMesh(tpl.torsoGeo, tpl.bodyMat));

  // Cozy chibi head seated warmly right onto the collar/neck base!
  const headPivot = new THREE.Group();
  headPivot.position.y = m.torsoH + m.neckH + m.headRy * 0.80;
  torsoGroup.add(headPivot);

  // 3, 4, 5: face, merged back-head/ears/nose/hat/glasses/ribbon, hair dome/locks
  headPivot.add(makeMesh(tpl.faceGeo, tpl.faceMat));
  headPivot.add(makeMesh(tpl.headBodyGeo, tpl.bodyMat));
  headPivot.add(makeMesh(tpl.hairMainGeo, tpl.hairMat));

  let hairTailL: THREE.Mesh | undefined;
  let hairTailR: THREE.Mesh | undefined;
  let hairTailB: THREE.Mesh | undefined;
  if (tpl.hairTails?.left) {
    hairTailL = makeMesh(tpl.hairTails.left, tpl.hairMat);
    hairTailL.position.copy(tpl.hairTails.left.userData.anchor as THREE.Vector3);
    headPivot.add(hairTailL);
  }
  if (tpl.hairTails?.right) {
    hairTailR = makeMesh(tpl.hairTails.right, tpl.hairMat);
    hairTailR.position.copy(tpl.hairTails.right.userData.anchor as THREE.Vector3);
    headPivot.add(hairTailR);
  }
  if (tpl.hairTails?.back) {
    hairTailB = makeMesh(tpl.hairTails.back, tpl.hairMat);
    hairTailB.position.copy(tpl.hairTails.back.userData.anchor as THREE.Vector3);
    headPivot.add(hairTailB);
  }

  // 6, 7: merged articulated arms (left & right, cane included on right arm)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(m.shoulderX, m.torsoH * 0.80, 0);
  leftArmPivot.rotation.z = m.armRestZ;
  leftArmPivot.add(makeMesh(tpl.leftArmGeo, tpl.bodyMat));
  torsoGroup.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(-m.shoulderX, m.torsoH * 0.80, 0);
  rightArmPivot.rotation.z = -m.armRestZ;
  rightArmPivot.add(makeMesh(tpl.rightArmGeo, tpl.bodyMat));
  torsoGroup.add(rightArmPivot);

  // 8, 9: merged articulated legs + grounded flat-soled shoes (shared legShoeGeo!)
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(m.hipX, m.hipY, 0);
  leftLegPivot.add(makeMesh(tpl.legShoeGeo, tpl.bodyMat));
  bodyPivot.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(-m.hipX, m.hipY, 0);
  rightLegPivot.add(makeMesh(tpl.legShoeGeo, tpl.bodyMat));
  bodyPivot.add(rightLegPivot);

  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 2654435761);
  const idleSeed = ((hash >>> 0) % 1000) / 1000 * Math.PI * 2;

  return {
    key,
    graphicsId: tpl.spec.id,
    root,
    bodyPivot,
    torsoGroup,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    hairTailL,
    hairTailR,
    hairTailB,
    wx: 0,
    wz: 0,
    yaw: 0,
    targetYaw: 0,
    walkPhase: 0,
    walkBlend: 0,
    speedSmooth: 0,
    idleSeed,
    initialized: false,
  };
}

const MAX_POOLED_PER_TYPE = 3;

export class StylizedVillagerLibrary {
  private readonly parentGroup: THREE.Group;
  private readonly sharedHairTex: THREE.CanvasTexture;
  private readonly sharedBodyMat: THREE.MeshStandardMaterial;
  private readonly sharedHairMat: THREE.MeshStandardMaterial;
  private readonly sharedShadowMat: THREE.MeshBasicMaterial;
  private readonly templates = new Map<number, VillagerAssetTemplate>();
  private readonly active = new Map<string, VillagerInstance>();
  private readonly pool = new Map<number, VillagerInstance[]>();
  private disposed = false;

  constructor(parentGroup: THREE.Group, sharedShadowTex: THREE.Texture) {
    this.parentGroup = parentGroup;
    this.sharedHairTex = createHairTexture(128);
    this.sharedBodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.02,
      vertexColors: true,
      side: THREE.FrontSide,
    });
    this.sharedHairMat = new THREE.MeshStandardMaterial({
      map: this.sharedHairTex,
      roughness: 0.66,
      metalness: 0.0,
      vertexColors: true,
      side: THREE.FrontSide,
    });
    this.sharedShadowMat = new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.60,
    });
  }

  private getOrCreateTemplate(graphicsId: number): VillagerAssetTemplate | null {
    const existing = this.templates.get(graphicsId);
    if (existing) return existing;
    const spec = getVillagerSpec(graphicsId);
    if (!spec) return null;
    const built = buildVillagerTemplate(
      spec,
      this.sharedBodyMat,
      this.sharedHairMat,
      this.sharedShadowMat,
    );
    this.templates.set(graphicsId, built);
    return built;
  }

  private acquireInstance(key: string, graphicsId: number): VillagerInstance | null {
    const current = this.active.get(key);
    if (current && current.graphicsId === graphicsId) {
      return current;
    }
    if (current) {
      this.parkInstance(current);
      this.active.delete(key);
    }

    const bucket = this.pool.get(graphicsId);
    if (bucket && bucket.length > 0) {
      const reused = bucket.pop()!;
      reused.key = key;
      reused.initialized = false;
      reused.walkBlend = 0;
      reused.speedSmooth = 0;
      reused.root.visible = true;
      this.parentGroup.add(reused.root);
      this.active.set(key, reused);
      return reused;
    }

    const tpl = this.getOrCreateTemplate(graphicsId);
    if (!tpl) return null;
    const created = instantiateRig(key, tpl);
    this.parentGroup.add(created.root);
    this.active.set(key, created);
    return created;
  }

  private parkInstance(inst: VillagerInstance): void {
    this.parentGroup.remove(inst.root);
    inst.root.visible = false;
    let bucket = this.pool.get(inst.graphicsId);
    if (!bucket) {
      bucket = [];
      this.pool.set(inst.graphicsId, bucket);
    }
    if (bucket.length < MAX_POOLED_PER_TYPE) {
      bucket.push(inst);
    }
  }

  syncAndAnimate(
    sp: SpriteAtlasEntry,
    groundY: number,
    timeSec: number,
    dt: number,
    seenKeys: Set<string>,
    dynamicCounts: Map<string, number>,
  ): boolean {
    if (this.disposed || sp.isPlayer || !isGenericVillagerGraphicsId(sp.graphicsId)) {
      return false;
    }

    const baseKey = sp.localId > 0 ? `L${sp.localId}:G${sp.graphicsId}` : `D:G${sp.graphicsId}`;
    const n = dynamicCounts.get(baseKey) ?? 0;
    dynamicCounts.set(baseKey, n + 1);
    const key = sp.localId > 0 && n === 0 ? baseKey : `${baseKey}#${n}`;
    seenKeys.add(key);

    const inst = this.acquireInstance(key, sp.graphicsId);
    if (!inst) return false;
    const tpl = this.templates.get(sp.graphicsId)!;
    const m = tpl.metrics;

    const mappedYaw = facingDirToYaw(sp.facingDir);
    const safeDt = Math.max(0, Math.min(0.1, dt));
    const dx = sp.wx - inst.wx;
    const dz = sp.wz - inst.wz;
    const moveDist = Math.hypot(dx, dz);
    const teleported = !inst.initialized || moveDist > 2.0;

    if (teleported) {
      inst.wx = sp.wx;
      inst.wz = sp.wz;
      inst.targetYaw = mappedYaw ?? 0;
      inst.yaw = inst.targetYaw;
      inst.walkPhase = 0;
      inst.walkBlend = 0;
      inst.speedSmooth = 0;
      inst.initialized = true;
    } else {
      inst.wx = sp.wx;
      inst.wz = sp.wz;
      if (mappedYaw !== null) {
        inst.targetYaw = mappedYaw;
      }
      if (safeDt > 0) {
        const yawDiff = normalizeAngleDelta(inst.targetYaw, inst.yaw);
        const turnRate = 1 - Math.exp(-safeDt * 14);
        inst.yaw = Math.abs(yawDiff) < 0.005 ? inst.targetYaw : inst.yaw + yawDiff * turnRate;

        const instSpeed = moveDist / Math.max(safeDt, 1 / 120);
        inst.speedSmooth += (instSpeed - inst.speedSmooth) * (1 - Math.exp(-safeDt * 10));
        const targetBlend = clamp01(inst.speedSmooth / 0.72);
        inst.walkBlend += (targetBlend - inst.walkBlend) * (1 - Math.exp(-safeDt * 12));
        if (inst.walkBlend > 0.02) {
          const cadence = Math.max(5.5, Math.min(11.5, 4.5 + inst.speedSmooth * 2.4));
          inst.walkPhase += safeDt * cadence;
        }
      }
    }

    inst.root.position.set(inst.wx, groundY, inst.wz);
    inst.root.rotation.y = inst.yaw;

    const wb = inst.walkBlend;
    const swing = Math.sin(inst.walkPhase);
    const idleWave = Math.sin(timeSec * 2.0 + inst.idleSeed);
    const headWave = Math.sin(timeSec * 0.9 + inst.idleSeed * 1.7);

    const legAngle = swing * m.strideSwing * wb;
    inst.leftLegPivot.rotation.x = legAngle;
    inst.rightLegPivot.rotation.x = -legAngle;

    const armGain = tpl.spec.cane ? 0.55 : 0.86;
    inst.leftArmPivot.rotation.x = -swing * m.strideSwing * 0.86 * wb + idleWave * 0.020 * (1 - wb);
    inst.rightArmPivot.rotation.x = swing * m.strideSwing * armGain * wb - idleWave * 0.020 * (1 - wb);
    inst.leftArmPivot.rotation.z = m.armRestZ + wb * 0.035;
    inst.rightArmPivot.rotation.z = -m.armRestZ - wb * 0.035;

    inst.bodyPivot.position.y = Math.abs(swing) * m.strideBounce * wb;
    inst.torsoGroup.rotation.y = swing * 0.08 * wb;
    inst.torsoGroup.rotation.x = 0.055 * wb;
    inst.torsoGroup.scale.y = 1 + idleWave * 0.010 * (1 - wb * 0.5);

    inst.headPivot.rotation.z = swing * 0.028 * wb + headWave * 0.015 * (1 - wb);
    inst.headPivot.rotation.x = -0.020 * wb + Math.sin(timeSec * 1.3 + inst.idleSeed) * 0.014 * (1 - wb);

    const tailSway = Math.sin(inst.walkPhase - 0.65) * 0.14 * wb + idleWave * 0.030 * (1 - wb);
    if (inst.hairTailL) inst.hairTailL.rotation.x = tailSway;
    if (inst.hairTailR) inst.hairTailR.rotation.x = tailSway;
    if (inst.hairTailB) inst.hairTailB.rotation.x = Math.abs(tailSway) * 0.85;

    return true;
  }

  endFrame(seenKeys: ReadonlySet<string>): void {
    for (const [key, inst] of Array.from(this.active.entries())) {
      if (!seenKeys.has(key)) {
        this.parkInstance(inst);
        this.active.delete(key);
      }
    }
  }

  clearInstances(): void {
    for (const inst of this.active.values()) {
      this.parkInstance(inst);
    }
    this.active.clear();
  }

  getActiveCount(): number {
    return this.active.size;
  }

  getTemplateCount(): number {
    return this.templates.size;
  }

  getTemplate(graphicsId: number): VillagerAssetTemplate | undefined {
    return this.templates.get(graphicsId);
  }

  getActiveInstances(): VillagerInstance[] {
    return Array.from(this.active.values());
  }

  dispose(disposeGpuResources = true): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const inst of this.active.values()) {
      this.parentGroup.remove(inst.root);
    }
    this.active.clear();
    this.pool.clear();

    if (disposeGpuResources) {
      for (const tpl of this.templates.values()) {
        for (const geo of tpl.geometries) geo.dispose();
        for (const mat of tpl.materials) mat.dispose();
        for (const tex of tpl.textures) tex.dispose();
      }
      this.sharedBodyMat.dispose();
      this.sharedHairMat.dispose();
      this.sharedShadowMat.dispose();
      this.sharedHairTex.dispose();
    }
    this.templates.clear();
  }
}
