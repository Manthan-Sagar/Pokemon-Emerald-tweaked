import { expect, it, vi } from 'vitest';
import { contactMap, FieldLighting } from './fieldLighting';

const room = {
  width: 5, height: 1, isOutdoor: false, isCave: false, isUnderwater: false,
  minimap: new Uint8Array([1,0,5,0,4]),
};

it('softens shadows away from walls and buildings without blocking doorways', () => {
  const mask = contactMap(room);
  const row = mask.image.data!;
  expect(row[6]).toBeGreaterThan(row[8]);
  expect(row[6]).toBe(row[23]);
  expect(row[15]).toBe(0);
  mask.dispose();
});

it('releases each contact texture once, even on repeated disposal', () => {
  const lighting = new FieldLighting({} as ConstructorParameters<typeof FieldLighting>[0]);
  lighting.update(room);
  const first = vi.spyOn(lighting['mask'].value!, 'dispose');
  lighting.update(room);
  const second = vi.spyOn(lighting['mask'].value!, 'dispose');
  lighting.dispose();
  lighting.dispose();
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
});

it('turns off underwater illumination on the next surface, cave or indoor scene', () => {
  const lighting = new FieldLighting({} as ConstructorParameters<typeof FieldLighting>[0]);
  lighting.update({ ...room, isUnderwater: true, isCave: true });
  expect(lighting['field'].value.z).toBe(-1);
  for (const next of [{ ...room, isOutdoor: true }, { ...room, isCave: true }, room]) {
    lighting.update(next);
    expect(lighting['field'].value.z).toBeGreaterThanOrEqual(0);
  }
  lighting.dispose();
});
