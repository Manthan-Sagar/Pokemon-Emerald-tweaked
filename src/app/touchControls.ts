import { BUTTON_KEYS, type InputManager } from '../core/input';
import type { ButtonKey } from '../types';

const BUTTON_SET = new Set<string>(BUTTON_KEYS);

export interface TouchControlsOptions {
  /** Taps the button when activated via keyboard (Space/Enter) on a focused control. */
  keyboardActivation?: boolean;
}

type TouchRoot = EventTarget & ParentNode;

export function isNonPointerClick(event: MouseEvent): boolean {
  return event.detail === 0 && !(event as PointerEvent).pointerType;
}

/** Handles native button activation from the keyboard or assistive technology. */
export function attachTouchControlActivation(
  tapButton: (button: string) => void,
  root: TouchRoot,
): () => void {
  const onClick = (event: Event): void => {
    if (!isNonPointerClick(event as MouseEvent) || !(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button[data-gba-button]');
    if (!button || button.disabled || !root.contains(button)) return;
    const name = button.dataset.gbaButton;
    if (name) tapButton(name);
  };

  root.addEventListener('click', onClick, true);
  return () => root.removeEventListener('click', onClick, true);
}

/**
 * Wires on-screen GBA buttons (`[data-gba-button]`) to an InputManager.
 *
 * Supports multi-touch (walk + press A at the same time), pointer capture so a
 * finger sliding off a button still releases it, and keyboard activation for
 * accessibility. Returns a cleanup function that releases every held button.
 */
export function attachTouchControls(
  input: InputManager,
  root: TouchRoot | null | undefined = typeof document !== 'undefined' ? document : null,
  options: TouchControlsOptions = {},
): () => void {
  if (!root) return () => {};

  const elements = Array.from(
    root.querySelectorAll<HTMLElement>('[data-gba-button]'),
  );
  if (elements.length === 0) return () => {};

  const keyboardActivation = options.keyboardActivation ?? true;
  const pointersByButton = new Map<ButtonKey, Set<number>>();
  const cleanups: Array<() => void> = [];
  const pressedClass = 'is-pressed';

  if (keyboardActivation) {
    cleanups.push(attachTouchControlActivation((name) => {
      if (!BUTTON_SET.has(name)) return;
      const button = name as ButtonKey;
      if (!pointersByButton.has(button)) input.tapButton(button);
    }, root));
  }

  const press = (button: ButtonKey, element: HTMLElement, pointerId: number): void => {
    let pointers = pointersByButton.get(button);
    if (!pointers) {
      pointers = new Set<number>();
      pointersByButton.set(button, pointers);
    }
    pointers.add(pointerId);
    element.classList.add(pressedClass);
    input.pressButton(button);
  };

  const release = (pointerId: number): void => {
    for (const [button, pointers] of pointersByButton) {
      if (!pointers.delete(pointerId)) continue;
      if (pointers.size === 0) {
        pointersByButton.delete(button);
        input.releaseButton(button);
        for (const element of elements) {
          if (element.dataset.gbaButton === button) {
            element.classList.remove(pressedClass);
          }
        }
      }
    }
  };

  const releaseAll = (): void => {
    for (const button of pointersByButton.keys()) {
      input.releaseButton(button);
    }
    pointersByButton.clear();
    for (const element of elements) {
      element.classList.remove(pressedClass);
    }
  };

  const onPointerUp = (event: Event): void => {
    release((event as PointerEvent).pointerId);
  };

  for (const element of elements) {
    const raw = element.dataset.gbaButton;
    if (!raw || !BUTTON_SET.has(raw)) continue;
    const button = raw as ButtonKey;

    const onPointerDown = (event: Event): void => {
      const pointer = event as PointerEvent;
      if (pointer.pointerType === 'mouse' && pointer.button !== 0) return;
      if (typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      const pointerId = pointer.pointerId;
      if (typeof pointerId !== 'number') return;
      press(button, element, pointerId);
      try {
        element.setPointerCapture?.(pointerId);
      } catch {
        // Pointer capture is best-effort (not available in every environment).
      }
    };

    const onContextMenu = (event: Event): void => {
      event.preventDefault();
    };

    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('contextmenu', onContextMenu);
    cleanups.push(() => {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('contextmenu', onContextMenu);
    });
  }

  root.addEventListener('pointerup', onPointerUp);
  root.addEventListener('pointercancel', onPointerUp);
  cleanups.push(() => {
    root.removeEventListener('pointerup', onPointerUp);
    root.removeEventListener('pointercancel', onPointerUp);
  });

  return () => {
    for (const cleanup of cleanups) cleanup();
    releaseAll();
  };
}
