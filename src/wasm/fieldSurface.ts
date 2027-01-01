// Shared by the field mesh and eye-height calculation. A current moves the
// swimmer, but it has the same waterline as the still pool on either side.
export function isSurfaceWater(behavior: number) {
  return (behavior >= 0x10 && behavior <= 0x17) ||
    (behavior >= 0x50 && behavior <= 0x53) || behavior === 0x6d;
}

export function canDiveThrough(behavior: number) {
  return behavior === 0x11 || behavior === 0x12 || behavior === 0x14;
}

// The last vertex lane has no wind displacement on water. Its low three
// bits select still water, E/W/N/S current, deep water, foam or shallows.
// Remaining bits mark dry neighbors N/S/W/E for a thin breaking wave.
export function waterTag(behavior: number, banks: number) {
  const type = behavior >= 0x50 && behavior <= 0x53 ? behavior - 0x50 + 1
    : canDiveThrough(behavior) ? 5 : behavior === 0x16 || behavior === 0x17 ? 7 : 0;
  return type + 8 * banks;
}

export const BOULDER_FOAM = 6;
