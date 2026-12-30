import type { BoothBeautySettings, BoothFilterId } from '../boothCanvas.js';
import { FaceArRunner } from './faceArEngine.js';
import type { BoothFxState } from './fxTypes.js';
import { GlWarpPass } from './glWarpPass.js';
import { ParticleEngine } from './particleEngine.js';
import { RetroOverlays } from './retroOverlays.js';
import { TimeWarpEngine, type TimeWarpStatus } from './timeWarpEngine.js';

export interface RenderFxOptions {
  fx: BoothFxState;
  filterId: BoothFilterId;
  beauty: BoothBeautySettings;
  mirror: boolean;
  dtSec: number;
  timeSec: number;
  isCapture: boolean;
}

export class FxPipeline {
  private glPass: GlWarpPass;
  private particles: ParticleEngine;
  private retro: RetroOverlays;
  private timeWarp: TimeWarpEngine;
  private faceAr: FaceArRunner;

  constructor() {
    this.glPass = new GlWarpPass();
    this.particles = new ParticleEngine();
    this.retro = new RetroOverlays();
    this.timeWarp = new TimeWarpEngine();
    this.faceAr = new FaceArRunner();
  }

  public startTimeWarp() {
    this.timeWarp.start();
  }

  public resetTimeWarp() {
    this.timeWarp.reset();
  }

  public getTimeWarpStatus(): TimeWarpStatus {
    return this.timeWarp.getStatus();
  }

  public triggerConfettiBurst() {
    this.particles.triggerBurst();
  }

  public clearFaceCache() {
    this.faceAr.clearCache();
  }

  private drawVideoCoverFallback(
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    targetW: number,
    targetH: number,
    mirror: boolean
  ) {
    const vw = video.videoWidth || targetW;
    const vh = video.videoHeight || targetH;
    const scale = Math.max(targetW / vw, targetH / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (targetW - dw) * 0.5;
    const dy = (targetH - dh) * 0.5;

    ctx.save();
    if (mirror) {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, dx, dy, dw, dh);
    ctx.restore();
  }

  public renderFrame(
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    targetW: number,
    targetH: number,
    opts: RenderFxOptions
  ) {
    if (video.readyState < 2 || targetW <= 0 || targetH <= 0) return;

    // 1. Run MediaPipe FaceLandmarker on unmirrored video during live preview
    if (opts.fx.faceArId !== 'none' && !opts.isCapture) {
      this.faceAr.detect(video);
    }

    // 2. Render camera frame + WebGL2 warp + pixel retro FX + filter/beauty in 1 GPU pass
    const glWarp = opts.fx.warpId === 'time-warp' ? 'none' : opts.fx.warpId;
    const renderedGl = this.glPass.renderToContext(ctx, video, targetW, targetH, {
      mirror: opts.mirror,
      warpId: glWarp,
      retroId: opts.fx.retroId,
      filterId: opts.filterId,
      beauty: opts.beauty,
      timeSec: opts.timeSec,
    });

    if (!renderedGl) {
      this.drawVideoCoverFallback(ctx, video, targetW, targetH, opts.mirror);
    }

    // 3. Soft Glow screen wash (universal across iOS Safari & Android Chrome)
    if (opts.beauty.softGlow > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = (opts.beauty.softGlow / 100) * 0.22;
      const glowGrad = ctx.createRadialGradient(
        targetW * 0.5,
        targetH * 0.48,
        targetW * 0.05,
        targetW * 0.5,
        targetH * 0.48,
        targetW * 0.72
      );
      glowGrad.addColorStop(0, 'rgba(255, 244, 240, 0.9)');
      glowGrad.addColorStop(1, 'rgba(255, 230, 224, 0)');
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.restore();
    }

    // 4. Face AR Props (aligned with cover-crop & mirror state)
    if (opts.fx.faceArId !== 'none') {
      this.faceAr.drawProps(
        ctx,
        opts.fx.faceArId,
        video.videoWidth || targetW,
        video.videoHeight || targetH,
        targetW,
        targetH,
        opts.mirror,
        opts.timeSec
      );
    }

    // 5. Time-Warp Scan accumulation pass
    if (opts.fx.warpId === 'time-warp') {
      this.timeWarp.apply(ctx, targetW, targetH, opts.dtSec, opts.isCapture);
    }

    // 6. Retro overlays (Kirakira stars, Light Leak + Grain, VHS HUD, NVG reticle)
    if (opts.fx.retroId !== 'none') {
      this.retro.draw(ctx, opts.fx.retroId, targetW, targetH, opts.timeSec, opts.isCapture);
    }

    // 7. Animated Atmosphere / Particle lenses (dtSec = 0 on capture freezes exact frame)
    if (opts.fx.particleId !== 'none') {
      this.particles.updateAndDraw(
        ctx,
        opts.fx.particleId,
        opts.isCapture ? 0 : opts.dtSec,
        targetW,
        targetH,
        opts.timeSec
      );
    }
  }

  public captureFrame(
    video: HTMLVideoElement,
    opts: Omit<RenderFxOptions, 'dtSec' | 'isCapture'>
  ): HTMLCanvasElement | null {
    if (video.readyState < 2) return null;
    const vw = video.videoWidth || 960;
    // Match 4:3 viewfinder framing cleanly, capped at 960x720 for fast strip compositing
    const targetW = Math.min(960, Math.max(640, vw));
    const targetH = Math.round((targetW * 3) / 4);

    const out = document.createElement('canvas');
    out.width = targetW;
    out.height = targetH;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    this.renderFrame(ctx, video, targetW, targetH, {
      ...opts,
      dtSec: 0,
      isCapture: true,
    });
    return out;
  }

  public dispose() {
    this.glPass.dispose();
    this.timeWarp.dispose();
    this.faceAr.clearCache();
  }
}
