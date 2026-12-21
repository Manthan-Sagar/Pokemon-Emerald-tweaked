import { isNonPointerClick } from './app/touchControls';
import { EmeraldWasmHost, formatWasmSpeed } from './wasm/EmeraldWasmHost';
import { GBA_FLASH_SIZE } from './wasm/types';

function downloadBytes(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function mountEmeraldWasmApp(): EmeraldWasmHost | null {
  const canvas = document.getElementById('game-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) return null;
  const canvas3dEl = document.getElementById('game-canvas-3d');
  const canvas3d = canvas3dEl instanceof HTMLCanvasElement ? canvas3dEl : null;

  const statusEl = document.getElementById('wasm-status');
  const errorEl = document.getElementById('wasm-error');
  const speedValueEl = document.getElementById('speed-value');
  const speedButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-speed]'),
  );
  const shellEl = document.querySelector<HTMLElement>('.gba-shell');
  const fullscreenBtn = document.getElementById('fullscreen');
  const soundBtn = document.getElementById('toggle-sound');
  const viewBtn = document.getElementById('toggle-view');
  const downloadBtn = document.getElementById('download-save');
  const uploadInput = document.getElementById('upload-save');
  const resetBtn = document.getElementById('reset-save');

  shellEl?.querySelector<HTMLElement>('.utility-bar')?.addEventListener('click', (event) => {
    if (isNonPointerClick(event) || !(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button');
    if (button && button === document.activeElement) button.blur();
  });

  const setStatus = (text: string): void => {
    if (statusEl) statusEl.textContent = text;
  };

  const setError = (text: string): void => {
    if (errorEl) {
      errorEl.textContent = text;
      errorEl.hidden = text.length === 0;
      errorEl.classList.toggle('is-error', text.length > 0);
    } else if (statusEl) {
      statusEl.textContent = text;
      statusEl.classList.toggle('is-error', text.length > 0);
    }
  };

  if (shellEl) {
    const enableTouchUi = (): void => {
      shellEl.classList.add('has-touch');
    };
    const hasTouchHardware =
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
      (typeof window !== 'undefined' && 'ontouchstart' in window) ||
      (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(any-pointer: coarse)').matches);
    if (hasTouchHardware) {
      enableTouchUi();
    }
    const onTouchPointer = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') {
        enableTouchUi();
      }
    };
    document.addEventListener('pointerdown', onTouchPointer, { passive: true });
  }

  const host = new EmeraldWasmHost({
    canvas,
    canvas3d,
    wasmUrl: './pokeemerald.wasm',
    onStatus: setStatus,
    onError: setError,
    onSpeedChange: (speed, label) => {
      if (speedValueEl) speedValueEl.textContent = label;
      for (const btn of speedButtons) {
        const isOne = btn.dataset.speed === '1' && speed === 1;
        const isUnlim = btn.dataset.speed === 'unlimited' && speed === Infinity;
        const isMatched =
          btn.dataset.speed !== 'unlimited' && Number(btn.dataset.speed) === speed;
        btn.classList.toggle('is-active', isOne || isUnlim || isMatched);
      }
    },
    onViewModeChange: (mode) => {
      if (!viewBtn) return;
      const isFp = mode === 'fp';
      viewBtn.textContent = isFp ? 'View: 3D' : 'View: 2D';
      viewBtn.setAttribute('aria-pressed', isFp ? 'true' : 'false');
      viewBtn.classList.toggle('is-active', isFp);
    },
  });

  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get('view');
  if (viewParam === '3d' || viewParam === 'fp') {
    host.setViewMode('fp', false);
  } else if (viewParam === '2d') {
    host.setViewMode('2d', false);
  }
  const speedParam = params.get('speed');
  if (speedParam === '0' || speedParam === 'unlimited') {
    host.setSpeed(Infinity);
  } else if (speedParam) {
    const parsed = Number(speedParam);
    if (Number.isFinite(parsed) && parsed > 0) {
      host.setSpeed(parsed);
    }
  }
  if (speedValueEl) {
    speedValueEl.textContent = formatWasmSpeed(host.getSpeed());
  }

  for (const btn of speedButtons) {
    btn.addEventListener('click', () => {
      const raw = btn.dataset.speed;
      if (raw === 'unlimited') {
        host.toggleUnlimitedSpeed();
      } else {
        const val = Number(raw);
        if (Number.isFinite(val) && val > 0) {
          host.setSpeed(val);
        }
      }
    });
  }

  if (fullscreenBtn && shellEl) {
    const updateFsLabel = (): void => {
      const active = document.fullscreenElement === shellEl;
      fullscreenBtn.textContent = active ? 'Exit Fullscreen' : 'Fullscreen';
      fullscreenBtn.classList.toggle('is-active', active);
    };
    fullscreenBtn.addEventListener('click', () => {
      try {
        const action = document.fullscreenElement
          ? document.exitFullscreen?.()
          : shellEl.requestFullscreen?.();
        Promise.resolve(action).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          setError(`Fullscreen unavailable: ${msg}`);
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(`Fullscreen unavailable: ${msg}`);
      }
    });
    document.addEventListener('fullscreenchange', updateFsLabel);
    updateFsLabel();
  }

  if (soundBtn) {
    const updateSoundLabel = (): void => {
      const muted = host.isMuted();
      soundBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
      soundBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      soundBtn.classList.toggle('is-active', !muted);
    };
    soundBtn.addEventListener('click', () => {
      host.toggleMute();
      updateSoundLabel();
    });
    updateSoundLabel();
  }

  if (viewBtn) {
    const updateViewLabel = (): void => {
      const isFp = host.getViewMode() === 'fp';
      viewBtn.textContent = isFp ? 'View: 3D' : 'View: 2D';
      viewBtn.setAttribute('aria-pressed', isFp ? 'true' : 'false');
      viewBtn.classList.toggle('is-active', isFp);
    };
    viewBtn.addEventListener('click', () => {
      host.toggleViewMode();
      updateViewLabel();
    });
    updateViewLabel();
  }

  downloadBtn?.addEventListener('click', () => {
    downloadBytes(host.getFlashBytes(), 'pokeemerald.sav');
  });

  if (uploadInput instanceof HTMLInputElement) {
    uploadInput.addEventListener('change', () => {
      const file = uploadInput.files?.[0];
      if (!file) return;
      void file
        .arrayBuffer()
        .then((buf) => host.uploadSave(new Uint8Array(buf)))
        .then((result) => {
          if (!result.ok && result.error) {
            setError(result.error);
          } else if (result.ok) {
            setError('');
          }
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          uploadInput.value = '';
        });
    });
  }

  resetBtn?.addEventListener('click', () => {
    setError('');
    void host.resetSave().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
    });
  });

  void host
    .start()
    .then(() => {
      setError('');
    })
    .catch((err: unknown) => {
      const msg =
        err instanceof Error ? err.message : `Failed to start Emerald WASM: ${String(err)}`;
      setStatus(msg);
      setError(msg);
      console.error(err);
    });

  return host;
}

if (typeof document !== 'undefined') {
  // Keep reference to GBA_FLASH_SIZE so bundler/TS keeps save validation aligned.
  void GBA_FLASH_SIZE;
  mountEmeraldWasmApp();
}
