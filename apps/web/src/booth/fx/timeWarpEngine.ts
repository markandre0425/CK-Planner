export type TimeWarpStatus = 'idle' | 'scanning' | 'done';

export class TimeWarpEngine {
  private freezeCanvas: HTMLCanvasElement | null = null;
  private progress = 0; // 0..1 top-to-bottom
  private status: TimeWarpStatus = 'idle';
  private lastRowY = 0;

  public getStatus(): TimeWarpStatus {
    return this.status;
  }

  public start() {
    this.progress = 0;
    this.lastRowY = 0;
    this.status = 'scanning';
    if (this.freezeCanvas) {
      const fctx = this.freezeCanvas.getContext('2d');
      fctx?.clearRect(0, 0, this.freezeCanvas.width, this.freezeCanvas.height);
    }
  }

  public reset() {
    this.progress = 0;
    this.lastRowY = 0;
    this.status = 'idle';
  }

  public apply(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dtSec: number,
    isCapture: boolean
  ) {
    if (typeof document === 'undefined') return;
    if (!this.freezeCanvas) {
      this.freezeCanvas = document.createElement('canvas');
    }

    if (this.status === 'idle') {
      return;
    }

    if (this.status === 'scanning' && !isCapture) {
      if (this.freezeCanvas.width !== w || this.freezeCanvas.height !== h) {
        this.freezeCanvas.width = w;
        this.freezeCanvas.height = h;
        this.lastRowY = 0;
      }
      const speed = 0.24; // ~4.1s full sweep
      this.progress = Math.min(1, this.progress + Math.max(0.008, dtSec) * speed);
      const nextRowY = Math.min(h, Math.round(this.progress * h));
      const stripH = Math.max(1, nextRowY - this.lastRowY);

      const fctx = this.freezeCanvas.getContext('2d');
      if (fctx && nextRowY > this.lastRowY) {
        fctx.drawImage(
          ctx.canvas,
          0,
          this.lastRowY,
          w,
          stripH,
          0,
          this.lastRowY,
          w,
          stripH
        );
      }
      this.lastRowY = nextRowY;
      if (this.progress >= 1) {
        this.status = 'done';
      }
    }

    if (this.freezeCanvas.width > 0 && this.freezeCanvas.height > 0) {
      const frozenH = Math.round(this.progress * h);
      if (frozenH > 0) {
        ctx.drawImage(
          this.freezeCanvas,
          0,
          0,
          this.freezeCanvas.width,
          Math.round(this.progress * this.freezeCanvas.height),
          0,
          0,
          w,
          frozenH
        );
      }

      if (this.status === 'scanning' && !isCapture) {
        ctx.save();
        ctx.shadowColor = '#38BDF8';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(0, Math.max(0, frozenH - 2), w, 4);
        ctx.restore();
      }
    }
  }

  public dispose() {
    if (this.freezeCanvas) {
      this.freezeCanvas.width = 1;
      this.freezeCanvas.height = 1;
    }
    this.freezeCanvas = null;
    this.reset();
  }
}
