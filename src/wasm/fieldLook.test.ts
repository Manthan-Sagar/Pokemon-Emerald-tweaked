import { expect, it, vi } from 'vitest';
import { FieldLook } from './fieldLook';

function fixture() {
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientWidth', { value: 500 });
  canvas.setPointerCapture = vi.fn();
  canvas.hasPointerCapture = () => true;
  canvas.releasePointerCapture = vi.fn();
  const look = new FieldLook();
  const dispatch = (type: string, id: number, x = 0, y = 0) =>
    canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX:x, clientY:y }), { pointerId:id }));
  return {canvas, look, dispatch};
}

it('tracks only the captured pointer and recenters independently of render rate', () => {
  const {canvas,look,dispatch} = fixture();
  const cleanup = look.attach(canvas, () => true);
  dispatch('pointerdown',1);
  dispatch('pointermove',2,250,100);
  expect(look.yaw).toBe(0);
  dispatch('pointermove',1,250,-100);
  dispatch('pointerup',2);
  look.tick(30);
  expect(look.yaw).toBeCloseTo(Math.PI/2);
  expect(look.pitch).toBeCloseTo(Math.PI/5);
  dispatch('pointerup',1);
  look.tick(10);
  expect(look.yaw).toBeCloseTo(Math.PI/2 * 0.78**10);
  look.tick(60);
  expect(look.pitch).toBe(0);
  cleanup();
});

it('ignores inactive views, limits pitch and releases capture on reset or teardown', () => {
  const {canvas,look,dispatch} = fixture();
  let active = false;
  const cleanup = look.attach(canvas, () => active);
  dispatch('pointerdown',1);
  expect(canvas.setPointerCapture).not.toHaveBeenCalled();
  active = true;
  dispatch('pointerdown',3);
  dispatch('pointermove',3,-900,900);
  expect(look.pitch).toBe(-0.78);
  expect(look.yaw).toBe(-Math.PI);
  look.reset();
  expect(canvas.releasePointerCapture).toHaveBeenCalledWith(3);
  expect(look.yaw).toBe(0);
  dispatch('pointerdown',4);
  cleanup();
  expect(canvas.releasePointerCapture).toHaveBeenCalledWith(4);
  dispatch('pointerdown',5);
  expect(canvas.setPointerCapture).toHaveBeenCalledTimes(2);
});
