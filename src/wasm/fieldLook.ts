// The field simulation still owns the four movement and interaction directions.
// A drag only offsets the rendered view, then eases back to the current heading.
export class FieldLook {
  yaw = 0;
  pitch = 0;
  private drag: { canvas: HTMLCanvasElement; id: number; x: number; y: number } | null = null;

  reset(): void {
    this.release();
    this.yaw = this.pitch = 0;
  }

  private release(): void {
    const drag = this.drag;
    this.drag = null;
    if (drag?.canvas.hasPointerCapture?.(drag.id)) drag.canvas.releasePointerCapture(drag.id);
  }

  tick(frames: number): void {
    if (this.drag) return;
    const blend = 0.78 ** frames;
    this.yaw *= blend;
    this.pitch *= blend;
    if (Math.abs(this.yaw) < 0.0001) this.yaw = 0;
    if (Math.abs(this.pitch) < 0.0001) this.pitch = 0;
  }

  attach(canvas: HTMLCanvasElement, active: () => boolean): () => void {
    const down = (e: PointerEvent) => {
      if (this.drag || e.button !== 0 || !active()) return;
      canvas.setPointerCapture(e.pointerId);
      this.drag = { canvas, id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      const drag = this.drag;
      if (!drag || drag.id !== e.pointerId) return;
      const speed = Math.PI / Math.max(1,canvas.clientWidth);
      this.yaw = Math.max(-Math.PI,Math.min(Math.PI,this.yaw + (e.clientX-drag.x)*speed));
      this.pitch = Math.max(-0.78,Math.min(0.96,this.pitch + (drag.y-e.clientY)*speed));
      drag.x = e.clientX;
      drag.y = e.clientY;
    };
    const end = (e: PointerEvent) => {
      if (this.drag?.id === e.pointerId) this.release();
    };
    canvas.addEventListener('pointerdown',down);
    canvas.addEventListener('pointermove',move);
    const ends = ['pointerup','pointercancel','lostpointercapture'] as const;
    for (const name of ends) canvas.addEventListener(name,end);
    return () => {
      this.reset();
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointermove',move);
      for (const name of ends) canvas.removeEventListener(name,end);
    };
  }
}
