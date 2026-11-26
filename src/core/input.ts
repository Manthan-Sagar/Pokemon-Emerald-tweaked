import type { ButtonKey, InputState } from '../types';

export const BUTTON_KEYS: readonly ButtonKey[] = [
  'up',
  'down',
  'left',
  'right',
  'a',
  'b',
  'start',
  'select',
];

const CODE_TO_BUTTON: Record<string, ButtonKey> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  KeyZ: 'a',
  Enter: 'a',
  Space: 'a',
  KeyX: 'b',
  Backspace: 'b',
  Escape: 'b',
  KeyM: 'start',
  ShiftLeft: 'select',
  ShiftRight: 'select',
};

const KEY_TO_BUTTON: Record<string, ButtonKey> = {
  ArrowUp: 'up',
  w: 'up',
  W: 'up',
  ArrowDown: 'down',
  s: 'down',
  S: 'down',
  ArrowLeft: 'left',
  a: 'left',
  A: 'left',
  ArrowRight: 'right',
  d: 'right',
  D: 'right',
  z: 'a',
  Z: 'a',
  Enter: 'a',
  ' ': 'a',
  x: 'b',
  X: 'b',
  Backspace: 'b',
  Escape: 'b',
  m: 'start',
  M: 'start',
  Shift: 'select',
};

function createEmptyButtonMap(): Record<ButtonKey, boolean> {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    start: false,
    select: false,
  };
}

/** Maps a browser KeyboardEvent to its corresponding virtual GBA button. */
export function mapKeyEventToButton(
  event: Pick<KeyboardEvent, 'code' | 'key'>,
): ButtonKey | null {
  if (event.code && event.code in CODE_TO_BUTTON) {
    return CODE_TO_BUTTON[event.code];
  }
  if (event.key && event.key in KEY_TO_BUTTON) {
    return KEY_TO_BUTTON[event.key];
  }
  return null;
}

/**
 * Manages keyboard input and programmatic button injection for GBA controls.
 * Latches edge transitions so quick taps between animation frames are never dropped.
 */
export class InputManager {
  private held = createEmptyButtonMap();
  private pendingPress = createEmptyButtonMap();
  private pendingRelease = createEmptyButtonMap();
  private detachFn: (() => void) | null = null;

  /** Attaches keydown/keyup/blur listeners to the provided target (defaults to window). */
  attach(target?: EventTarget): () => void {
    this.detach();
    const eventTarget = target ?? (typeof window !== 'undefined' ? window : undefined);
    if (!eventTarget) {
      return () => {};
    }

    const onKeyDown = (rawEvent: Event): void => {
      const e = rawEvent as KeyboardEvent;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const button = mapKeyEventToButton(e);
      if (!button) return;
      if (typeof e.preventDefault === 'function') {
        e.preventDefault();
      }
      if (!e.repeat) {
        this.pressButton(button);
      }
    };

    const onKeyUp = (rawEvent: Event): void => {
      const e = rawEvent as KeyboardEvent;
      const button = mapKeyEventToButton(e);
      if (!button) return;
      this.releaseButton(button);
    };

    const onBlur = (): void => {
      this.clear();
    };

    eventTarget.addEventListener('keydown', onKeyDown);
    eventTarget.addEventListener('keyup', onKeyUp);
    eventTarget.addEventListener('blur', onBlur);

    const cleanup = (): void => {
      eventTarget.removeEventListener('keydown', onKeyDown);
      eventTarget.removeEventListener('keyup', onKeyUp);
      eventTarget.removeEventListener('blur', onBlur);
      if (this.detachFn === cleanup) {
        this.detachFn = null;
      }
    };

    this.detachFn = cleanup;
    return cleanup;
  }

  /** Removes attached keyboard listeners. */
  detach(): void {
    if (this.detachFn) {
      this.detachFn();
      this.detachFn = null;
    }
  }

  /** Programmatically presses a virtual GBA button (useful for touch UI and tests). */
  pressButton(button: ButtonKey): void {
    if (!this.held[button]) {
      this.pendingPress[button] = true;
    }
    this.held[button] = true;
  }

  /** Programmatically releases a virtual GBA button. */
  releaseButton(button: ButtonKey): void {
    if (this.held[button]) {
      this.pendingRelease[button] = true;
    }
    this.held[button] = false;
  }

  /** Sets a button pressed/released explicitly. */
  setButtonState(button: ButtonKey, pressed: boolean): void {
    if (pressed) {
      this.pressButton(button);
    } else {
      this.releaseButton(button);
    }
  }

  /** Injects a single-frame tap (press + release) guaranteed to appear in the next snapshot. */
  tapButton(button: ButtonKey): void {
    this.pressButton(button);
    this.releaseButton(button);
  }

  /** Clears all held and pending button states. */
  clear(): void {
    this.held = createEmptyButtonMap();
    this.pendingPress = createEmptyButtonMap();
    this.pendingRelease = createEmptyButtonMap();
  }

  /**
   * Produces the current frame's InputState snapshot and consumes edge-trigger latches.
   * Call once per simulation/render tick.
   */
  snapshot(): InputState {
    const held = { ...this.held };
    const justPressed = { ...this.pendingPress };
    const justReleased = { ...this.pendingRelease };
    this.pendingPress = createEmptyButtonMap();
    this.pendingRelease = createEmptyButtonMap();
    return { held, justPressed, justReleased };
  }
}

export function createInputManager(): InputManager {
  return new InputManager();
}
