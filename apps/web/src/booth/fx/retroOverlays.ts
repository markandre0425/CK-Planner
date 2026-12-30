import type { BoothRetroId } from './fxTypes.js';

interface SparkleSpot {
  x: number; // 0..1
  y: number; // 0..1
  phase: number;
  strength: number;
}

export class RetroOverlays {
  private probeCanvas: HTMLCanvasElement | null = null;
  private grainTile: HTMLCanvasElement | null = null;
  private lightLeakSprite: HTMLCanvasElement | null = null;
  private cachedSparkles: SparkleSpot[] = [];
  private probeTick = 0;

  private ensureGrainTile(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.grainTile) {
      const tileCanvas = document.createElement('canvas');
      tileCanvas.width = 160;
      tileCanvas.height = 160;
      const ctx = tileCanvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(160, 160);
        for (let i = 0; i < img.data.length; i += 4) {
          const lum = Math.floor(Math.random() * 255);
          img.data[i] = lum;
          img.data[i + 1] = lum;
          img.data[i + 2] = lum;
          img.data[i + 3] = 28;
        }
        ctx.putImageData(img, 0, 0);
      }
      this.grainTile = tileCanvas;
    }
    return this.grainTile;
  }

  private ensureLightLeakSprite(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.lightLeakSprite) {
      const leakCanvas = document.createElement('canvas');
      leakCanvas.width = 320;
      leakCanvas.height = 240;
      const ctx = leakCanvas.getContext('2d');
      if (ctx) {
        const g1 = ctx.createRadialGradient(28, 36, 8, 28, 36, 220);
        g1.addColorStop(0, 'rgba(255, 118, 46, 0.72)');
        g1.addColorStop(0.45, 'rgba(255, 58, 92, 0.36)');
        g1.addColorStop(1, 'rgba(255, 58, 92, 0)');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, 320, 240);

        const g2 = ctx.createRadialGradient(302, 212, 10, 302, 212, 185);
        g2.addColorStop(0, 'rgba(255, 182, 72, 0.55)');
        g2.addColorStop(0.5, 'rgba(232, 68, 146, 0.22)');
        g2.addColorStop(1, 'rgba(232, 68, 146, 0)');
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, 320, 240);
      }
      this.lightLeakSprite = leakCanvas;
    }
    return this.lightLeakSprite;
  }

  private updateKirakiraProbe(sourceCanvas: HTMLCanvasElement) {
    if (typeof document === 'undefined') return;
    if (!this.probeCanvas) {
      this.probeCanvas = document.createElement('canvas');
      this.probeCanvas.width = 48;
      this.probeCanvas.height = 36;
    }
    const pctx = this.probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!pctx) return;
    pctx.drawImage(sourceCanvas, 0, 0, 48, 36);
    const { data } = pctx.getImageData(0, 0, 48, 36);

    const candidates: Array<{ x: number; y: number; luma: number }> = [];
    for (let y = 2; y < 34; y += 2) {
      for (let x = 2; x < 46; x += 2) {
        const idx = (y * 48 + x) * 4;
        const luma = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
        if (luma > 0.84) {
          candidates.push({ x: x / 48, y: y / 36, luma });
        }
      }
    }

    candidates.sort((a, b) => b.luma - a.luma);
    const picked: SparkleSpot[] = [];
    for (const c of candidates) {
      if (picked.length >= 9) break;
      const tooClose = picked.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < 0.12);
      if (!tooClose) {
        picked.push({
          x: c.x,
          y: c.y,
          phase: (c.x * 19 + c.y * 23) % (Math.PI * 2),
          strength: Math.min(1, (c.luma - 0.8) * 4.5),
        });
      }
    }
    this.cachedSparkles = picked;
  }

  private drawFourPointStar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    rot: number,
    alpha: number
  ) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = alpha;

    const starGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.9);
    starGrad.addColorStop(0, 'rgba(255,255,245,0.95)');
    starGrad.addColorStop(0.45, 'rgba(255,244,196,0.45)');
    starGrad.addColorStop(1, 'rgba(255,244,196,0)');
    ctx.fillStyle = starGrad;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFDF5';
    ctx.beginPath();
    const inner = radius * 0.14;
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? radius : inner;
      const angle = (i * Math.PI) / 4;
      const px = Math.cos(angle) * rad;
      const py = Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    retroId: BoothRetroId,
    w: number,
    h: number,
    timeSec: number,
    isCapture: boolean
  ) {
    if (retroId === 'none') return;
    const scale = Math.min(w, h) / 480;

    if (retroId === 'y2k-vhs') {
      ctx.save();
      const pad = Math.round(18 * scale);
      const blinkOn = isCapture || Math.floor(timeSec * 2) % 2 === 0;

      // Top-left ● REC badge
      ctx.font = `700 ${Math.round(15 * scale)}px "Space Mono", ui-monospace, monospace`;
      ctx.textBaseline = 'top';
      if (blinkOn) {
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(pad + 6 * scale, pad + 8 * scale, 5.5 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText('REC  SP', pad + 18 * scale, pad);

      // Top-right battery icon
      const bw = 26 * scale;
      const bh = 13 * scale;
      const bx = w - pad - bw - 3 * scale;
      const by = pad + 2 * scale;
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = Math.max(1.5, 1.8 * scale);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#4ADE80';
      ctx.fillRect(bx + 2.5 * scale, by + 2.5 * scale, bw * 0.72, bh - 5 * scale);
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(bx + bw, by + bh * 0.28, 3 * scale, bh * 0.44);

      // Bottom-left live Baguio timestamp
      const now = new Date();
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}  ${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      ctx.textBaseline = 'bottom';
      ctx.font = `700 ${Math.round(13 * scale)}px "Space Mono", ui-monospace, monospace`;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(stamp, pad + 1, h - pad + 1);
      ctx.fillStyle = '#FDE047';
      ctx.fillText(stamp, pad, h - pad);

      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText('BAGUIO · 4-224', w - pad, h - pad);
      ctx.restore();
      return;
    }

    if (retroId === 'kirakira') {
      if (!isCapture) {
        this.probeTick++;
        if (this.probeTick % 3 === 1 || this.cachedSparkles.length === 0) {
          this.updateKirakiraProbe(ctx.canvas);
        }
      }
      for (const s of this.cachedSparkles) {
        const pulse = 0.6 + 0.4 * Math.sin(timeSec * 5.2 + s.phase);
        const radius = (14 + 12 * s.strength * pulse) * scale;
        this.drawFourPointStar(ctx, s.x * w, s.y * h, radius, timeSec * 0.7 + s.phase, 0.9 * pulse);
      }
      return;
    }

    if (retroId === 'light-leak') {
      const leak = this.ensureLightLeakSprite();
      const grain = this.ensureGrainTile();
      ctx.save();
      if (leak) {
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.82;
        ctx.drawImage(leak, 0, 0, w, h);
      }
      if (grain) {
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = 0.35;
        const pat = ctx.createPattern(grain, 'repeat');
        if (pat) {
          ctx.fillStyle = pat;
          ctx.fillRect(0, 0, w, h);
        }
      }
      ctx.restore();
      return;
    }

    if (retroId === 'night-vision') {
      ctx.save();
      const cx = w / 2;
      const cy = h / 2;
      const reticleR = 18 * scale;
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.65)';
      ctx.lineWidth = Math.max(1.2, 1.5 * scale);
      ctx.beginPath();
      ctx.moveTo(cx - reticleR, cy);
      ctx.lineTo(cx - reticleR * 0.35, cy);
      ctx.moveTo(cx + reticleR * 0.35, cy);
      ctx.lineTo(cx + reticleR, cy);
      ctx.moveTo(cx, cy - reticleR);
      ctx.lineTo(cx, cy - reticleR * 0.35);
      ctx.moveTo(cx, cy + reticleR * 0.35);
      ctx.lineTo(cx, cy + reticleR);
      ctx.stroke();

      ctx.font = `700 ${Math.round(12 * scale)}px "Space Mono", ui-monospace, monospace`;
      ctx.fillStyle = 'rgba(74, 222, 128, 0.88)';
      ctx.textBaseline = 'top';
      ctx.fillText('NVG // ELEV 1540M', Math.round(16 * scale), Math.round(14 * scale));
      ctx.restore();
    }
  }
}
