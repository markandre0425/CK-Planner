import type { BoothParticleId } from './fxTypes.js';

interface Particle {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  vx: number;
  vy: number;
  size: number;
  phase: number;
  spin: number;
  alpha: number;
  colorIdx: number;
}

const CONFETTI_COLORS = ['#C89B54', '#1E4D3B', '#F43F5E', '#38BDF8', '#FACC15', '#A855F7'];

export class ParticleEngine {
  private activeId: BoothParticleId = 'none';
  private particles: Particle[] = [];
  private sprites: Partial<Record<string, HTMLCanvasElement>> = {};

  private getSprite(key: string, drawFn: (ctx: CanvasRenderingContext2D, s: number) => void, size = 40): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.sprites[key]) {
      const spriteCanvas = document.createElement('canvas');
      spriteCanvas.width = size;
      spriteCanvas.height = size;
      const ctx = spriteCanvas.getContext('2d');
      if (ctx) drawFn(ctx, size);
      this.sprites[key] = spriteCanvas;
    }
    return this.sprites[key] || null;
  }

  private ensurePool(id: BoothParticleId) {
    if (this.activeId === id && this.particles.length > 0) return;
    this.activeId = id;
    if (id === 'none') {
      this.particles = [];
      return;
    }
    const count =
      id === 'confetti' ? 54 : id === 'baguio-mist' ? 36 : id === 'sakura' ? 30 : id === 'hearts' ? 24 : 20;

    this.particles = Array.from({ length: count }, (_, idx) => {
      const isUpward = id === 'hearts' || id === 'golden-bokeh';
      return {
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * (id === 'sakura' ? 0.12 : 0.06),
        vy: isUpward
          ? -(0.06 + Math.random() * 0.11)
          : id === 'confetti'
            ? 0.16 + Math.random() * 0.22
            : 0.05 + Math.random() * 0.09,
        size: id === 'golden-bokeh' ? 26 + Math.random() * 44 : 10 + Math.random() * 18,
        phase: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 4,
        alpha: 0.45 + Math.random() * 0.5,
        colorIdx: idx % CONFETTI_COLORS.length,
      };
    });
  }

  public triggerBurst() {
    if (this.activeId !== 'confetti') return;
    for (const p of this.particles) {
      p.x = 0.5 + (Math.random() - 0.5) * 0.25;
      p.y = 0.32 + (Math.random() - 0.5) * 0.18;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.22 + Math.random() * 0.42;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 0.22;
    }
  }

  public updateAndDraw(
    ctx: CanvasRenderingContext2D,
    id: BoothParticleId,
    dtSec: number,
    w: number,
    h: number,
    timeSec: number
  ) {
    if (id === 'none') return;
    this.ensurePool(id);
    const scaleFactor = Math.min(w, h) / 480;

    // Update positions only when live (dtSec > 0); dtSec === 0 freezes particles for 1:1 capture!
    if (dtSec > 0) {
      const clampedDt = Math.min(dtSec, 0.05);
      for (const p of this.particles) {
        p.x += (p.vx + Math.sin(timeSec * 1.8 + p.phase) * 0.03) * clampedDt;
        p.y += p.vy * clampedDt;
        if (id === 'confetti') {
          p.vy = Math.min(0.45, p.vy + 0.38 * clampedDt);
          p.vx *= 0.99;
        }
        p.phase += p.spin * clampedDt;

        // Wrap around edges
        if (p.y > 1.08) {
          p.y = -0.06;
          p.x = Math.random();
          if (id === 'confetti') p.vy = 0.16 + Math.random() * 0.2;
        } else if (p.y < -0.08) {
          p.y = 1.06;
          p.x = Math.random();
        }
        if (p.x > 1.08) p.x = -0.05;
        if (p.x < -0.08) p.x = 1.05;
      }
    }

    ctx.save();

    if (id === 'baguio-mist') {
      // Soft drifting mountain fog band at bottom + frosty bokeh specks
      const fogY = h * 0.72 + Math.sin(timeSec * 0.6) * h * 0.03;
      const fogGrad = ctx.createLinearGradient(0, fogY - h * 0.22, 0, h);
      fogGrad.addColorStop(0, 'rgba(216, 232, 228, 0)');
      fogGrad.addColorStop(0.6, 'rgba(216, 232, 228, 0.14)');
      fogGrad.addColorStop(1, 'rgba(232, 244, 241, 0.28)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, fogY - h * 0.22, w, h - (fogY - h * 0.22));

      const snowSprite = this.getSprite('snow', (sctx, s) => {
        const grad = sctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
        grad.addColorStop(0, 'rgba(255,255,255,0.95)');
        grad.addColorStop(0.5, 'rgba(226,242,248,0.45)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        sctx.fillStyle = grad;
        sctx.fillRect(0, 0, s, s);
      }, 32);

      if (snowSprite) {
        for (const p of this.particles) {
          const sz = p.size * scaleFactor;
          ctx.globalAlpha = p.alpha * 0.8;
          ctx.drawImage(snowSprite, p.x * w - sz / 2, p.y * h - sz / 2, sz, sz);
        }
      }
    } else if (id === 'hearts') {
      const heartSprite = this.getSprite('heart', (sctx, s) => {
        sctx.fillStyle = '#FB7185';
        sctx.beginPath();
        const cx = s / 2;
        const cy = s * 0.44;
        const rad = s * 0.22;
        sctx.moveTo(cx, cy + rad * 1.45);
        sctx.bezierCurveTo(cx - rad * 1.8, cy + rad * 0.2, cx - rad * 1.4, cy - rad * 1.25, cx, cy - rad * 0.35);
        sctx.bezierCurveTo(cx + rad * 1.4, cy - rad * 1.25, cx + rad * 1.8, cy + rad * 0.2, cx, cy + rad * 1.45);
        sctx.fill();
      }, 44);
      if (heartSprite) {
        for (const p of this.particles) {
          const sz = p.size * 1.3 * scaleFactor;
          ctx.save();
          ctx.globalAlpha = p.alpha * 0.85;
          ctx.translate(p.x * w, p.y * h);
          ctx.rotate(Math.sin(p.phase) * 0.25);
          ctx.drawImage(heartSprite, -sz / 2, -sz / 2, sz, sz);
          ctx.restore();
        }
      }
    } else if (id === 'confetti') {
      for (const p of this.particles) {
        const sz = p.size * 0.65 * scaleFactor;
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.translate(p.x * w, p.y * h);
        ctx.rotate(p.phase);
        ctx.scale(Math.cos(p.phase * 1.7), 1);
        ctx.fillStyle = CONFETTI_COLORS[p.colorIdx];
        ctx.fillRect(-sz / 2, -sz * 0.35, sz, sz * 0.7);
        ctx.restore();
      }
    } else if (id === 'sakura') {
      const petalSprite = this.getSprite('sakura', (sctx, s) => {
        const grad = sctx.createRadialGradient(s * 0.45, s * 0.4, 2, s / 2, s / 2, s * 0.48);
        grad.addColorStop(0, '#FFF1F2');
        grad.addColorStop(0.65, '#F9A8D4');
        grad.addColorStop(1, '#F472B6');
        sctx.fillStyle = grad;
        sctx.beginPath();
        sctx.moveTo(s * 0.5, s * 0.12);
        sctx.quadraticCurveTo(s * 0.88, s * 0.48, s * 0.5, s * 0.9);
        sctx.quadraticCurveTo(s * 0.12, s * 0.48, s * 0.5, s * 0.12);
        sctx.fill();
      }, 36);
      if (petalSprite) {
        for (const p of this.particles) {
          const sz = p.size * 1.15 * scaleFactor;
          ctx.save();
          ctx.globalAlpha = p.alpha * 0.88;
          ctx.translate(p.x * w, p.y * h);
          ctx.rotate(p.phase);
          ctx.drawImage(petalSprite, -sz / 2, -sz / 2, sz, sz);
          ctx.restore();
        }
      }
    } else if (id === 'golden-bokeh') {
      const orbSprite = this.getSprite('bokeh', (sctx, s) => {
        const grad = sctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
        grad.addColorStop(0, 'rgba(255, 245, 196, 0.75)');
        grad.addColorStop(0.55, 'rgba(255, 209, 102, 0.25)');
        grad.addColorStop(1, 'rgba(255, 209, 102, 0)');
        sctx.fillStyle = grad;
        sctx.fillRect(0, 0, s, s);
      }, 64);
      if (orbSprite) {
        ctx.globalCompositeOperation = 'screen';
        for (const p of this.particles) {
          const sz = p.size * scaleFactor;
          ctx.globalAlpha = (0.3 + 0.25 * Math.sin(timeSec * 1.5 + p.phase)) * p.alpha;
          ctx.drawImage(orbSprite, p.x * w - sz / 2, p.y * h - sz / 2, sz, sz);
        }
      }
    }

    ctx.restore();
  }
}
