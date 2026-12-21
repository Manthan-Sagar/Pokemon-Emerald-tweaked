import { describe, expect, it } from 'vitest';
import { createInputManager } from '../core';
import { attachTouchControlActivation, attachTouchControls } from './touchControls';

function pointerEvent(
  type: string,
  pointerId: number,
  pointerType = 'touch',
  button = 0,
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    pointerType: { value: pointerType },
    button: { value: button },
  });
  return event;
}

function setup() {
  document.body.innerHTML = `
    <div id="controls">
      <button data-gba-button="up" aria-label="up"></button>
      <button data-gba-button="a" aria-label="a"></button>
    </div>
  `;
  const root = document.getElementById('controls') as HTMLElement;
  const up = root.querySelector('[data-gba-button="up"]') as HTMLButtonElement;
  const a = root.querySelector('[data-gba-button="a"]') as HTMLButtonElement;
  const input = createInputManager();
  const detach = attachTouchControls(input, root);
  return { root, up, a, input, detach };
}

describe('touch controls', () => {
  it('presses on pointerdown and releases on pointerup', () => {
    const { up, input, detach } = setup();

    up.dispatchEvent(pointerEvent('pointerdown', 1));
    expect(input.snapshot().held.up).toBe(true);
    expect(up.classList.contains('is-pressed')).toBe(true);

    up.dispatchEvent(pointerEvent('pointerup', 1));
    expect(input.snapshot().held.up).toBe(false);
    expect(up.classList.contains('is-pressed')).toBe(false);

    detach();
  });

  it('supports walking and pressing A at the same time', () => {
    const { up, a, input, detach } = setup();

    up.dispatchEvent(pointerEvent('pointerdown', 1));
    a.dispatchEvent(pointerEvent('pointerdown', 2));
    let held = input.snapshot().held;
    expect(held.up).toBe(true);
    expect(held.a).toBe(true);

    up.dispatchEvent(pointerEvent('pointerup', 1));
    held = input.snapshot().held;
    expect(held.up).toBe(false);
    expect(held.a).toBe(true);

    a.dispatchEvent(pointerEvent('pointerup', 2));
    expect(input.snapshot().held.a).toBe(false);

    detach();
  });

  it('keeps a button held until every finger on it is released', () => {
    const { a, input, detach } = setup();

    a.dispatchEvent(pointerEvent('pointerdown', 1));
    a.dispatchEvent(pointerEvent('pointerdown', 2));
    a.dispatchEvent(pointerEvent('pointerup', 1));
    expect(input.snapshot().held.a).toBe(true);

    a.dispatchEvent(pointerEvent('pointerup', 2));
    expect(input.snapshot().held.a).toBe(false);

    detach();
  });

  it('ignores secondary mouse buttons', () => {
    const { a, input, detach } = setup();

    a.dispatchEvent(pointerEvent('pointerdown', 1, 'mouse', 2));
    expect(input.snapshot().held.a).toBe(false);

    detach();
  });

  it('taps the button when activated from the keyboard', () => {
    const { a, input, detach } = setup();

    a.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    const snapshot = input.snapshot();
    expect(snapshot.justPressed.a).toBe(true);
    expect(snapshot.held.a).toBe(false);

    detach();
  });

  it('does not tap twice when a pointer press also generates a click', () => {
    const { a, input, detach } = setup();
    a.dispatchEvent(pointerEvent('pointerdown', 1));
    expect(input.snapshot().justPressed.a).toBe(true);
    a.dispatchEvent(pointerEvent('pointerup', 1));
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(input.snapshot().justPressed.a).toBe(false);

    detach();
  });

  it('routes native keyboard activation for the WASM shoulder buttons and removes the listener on cleanup', () => {
    const { root, detach } = setup();
    detach();
    root.innerHTML = '<button data-gba-button="l"><span>L</span></button>';
    const label = root.querySelector('span')!;
    const activated: string[] = [];
    const detachActivation = attachTouchControlActivation((button) => activated.push(button), root);

    const pointerClick = new MouseEvent('click', { bubbles: true, detail: 0 });
    Object.defineProperty(pointerClick, 'pointerType', { value: 'touch' });
    label.dispatchEvent(pointerClick);
    expect(activated).toEqual([]);

    label.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(activated).toEqual(['l']);

    detachActivation();
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(activated).toEqual(['l']);
  });

  it('releases held buttons and stops listening after detach', () => {
    const { up, input, detach } = setup();

    up.dispatchEvent(pointerEvent('pointerdown', 1));
    expect(input.snapshot().held.up).toBe(true);

    detach();
    expect(input.snapshot().held.up).toBe(false);
    expect(up.classList.contains('is-pressed')).toBe(false);

    up.dispatchEvent(pointerEvent('pointerdown', 2));
    expect(input.snapshot().held.up).toBe(false);
  });
});
