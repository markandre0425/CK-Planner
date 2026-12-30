import type { BoothFaceArId } from './fxTypes.js';

export type FaceArStatus = 'idle' | 'loading' | 'ready' | 'error';

interface Landmark {
  x: number;
  y: number;
  z: number;
}

interface LandmarkerLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): { faceLandmarks?: Landmark[][] };
  close?: () => void;
}

// Persistent module-level singleton to prevent iOS WebKit WASM/WebGL OOM leaks
let sharedLandmarker: LandmarkerLike | null = null;
let sharedLoadPromise: Promise<LandmarkerLike | null> | null = null;
let sharedStatus: FaceArStatus = 'idle';
let sharedError: string | null = null;

export function getFaceArStatus(): { status: FaceArStatus; error: string | null } {
  return { status: sharedStatus, error: sharedError };
}

export async function ensureFaceArLoaded(
  onStatusChange?: (status: FaceArStatus, error?: string | null) => void
): Promise<boolean> {
  if (sharedLandmarker) {
    sharedStatus = 'ready';
    onStatusChange?.('ready', null);
    return true;
  }
  if (sharedLoadPromise) {
    onStatusChange?.(sharedStatus, sharedError);
    const res = await sharedLoadPromise;
    onStatusChange?.(sharedStatus, sharedError);
    return Boolean(res);
  }

  sharedStatus = 'loading';
  sharedError = null;
  onStatusChange?.('loading', null);

  sharedLoadPromise = (async () => {
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks('/mediapipe/wasm');
      const baseOptions = {
        modelAssetPath: '/mediapipe/face_landmarker.task',
      };

      try {
        sharedLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { ...baseOptions, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 2,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
      } catch {
        // Auto-fallback to CPU XNNPACK delegate on older/low-end mobile GPUs
        sharedLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { ...baseOptions, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numFaces: 2,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
      }

      sharedStatus = 'ready';
      sharedError = null;
      onStatusChange?.('ready', null);
      return sharedLandmarker;
    } catch (err) {
      sharedStatus = 'error';
      sharedError =
        err instanceof Error
          ? 'Face AR unavailable on this device — other lenses still work!'
          : 'Could not load Face AR.';
      onStatusChange?.('error', sharedError);
      sharedLoadPromise = null;
      return null;
    }
  })();

  const result = await sharedLoadPromise;
  return Boolean(result);
}

export class FaceArRunner {
  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private cachedFaces: Landmark[][] = [];

  public detect(video: HTMLVideoElement): Landmark[][] {
    if (!sharedLandmarker || video.readyState < 2) return this.cachedFaces;
    if (video.currentTime === this.lastVideoTime) return this.cachedFaces;

    this.lastVideoTime = video.currentTime;
    const now = performance.now();
    const ts = now <= this.lastTimestampMs ? this.lastTimestampMs + 1 : now;
    this.lastTimestampMs = ts;

    try {
      const res = sharedLandmarker.detectForVideo(video, ts);
      this.cachedFaces = res.faceLandmarks || [];
    } catch {
      // Keep last known landmarks on transient frame errors
    }
    return this.cachedFaces;
  }

  public getCachedFaces(): Landmark[][] {
    return this.cachedFaces;
  }

  public clearCache() {
    this.cachedFaces = [];
  }

  public drawProps(
    ctx: CanvasRenderingContext2D,
    propId: BoothFaceArId,
    videoW: number,
    videoH: number,
    targetW: number,
    targetH: number,
    mirror: boolean,
    timeSec: number
  ) {
    if (propId === 'none' || this.cachedFaces.length === 0 || videoW <= 0 || videoH <= 0) {
      return;
    }

    // Exact cover-crop coordinate mapper (1:1 parity between live preview and full-res capture)
    const scale = Math.max(targetW / videoW, targetH / videoH);
    const drawW = videoW * scale;
    const drawH = videoH * scale;
    const offsetX = (targetW - drawW) * 0.5;
    const offsetY = (targetH - drawH) * 0.5;

    const pt = (lm: Landmark) => {
      const rawX = lm.x * drawW + offsetX;
      const px = mirror ? targetW - rawX : rawX;
      const py = lm.y * drawH + offsetY;
      return { x: px, y: py };
    };

    for (const face of this.cachedFaces) {
      if (face.length < 468) continue;

      const leftOuter = pt(face[33]);
      const rightOuter = pt(face[263]);
      const leftInner = pt(face[133]);
      const rightInner = pt(face[362]);
      const forehead = pt(face[10]);
      const chin = pt(face[152]);
      const noseTip = pt(face[4]);
      const noseBridge = pt(face[168]);
      const leftCheek = pt(face[205]);
      const rightCheek = pt(face[425]);
      const leftTemple = pt(face[103]);
      const rightTemple = pt(face[332]);
      const upperLip = pt(face[13]);
      const lowerLip = pt(face[14]);

      // Normalize eye vector so angle is always left-to-right on screen
      const eyeA = leftOuter.x < rightOuter.x ? leftOuter : rightOuter;
      const eyeB = leftOuter.x < rightOuter.x ? rightOuter : leftOuter;
      const angle = Math.atan2(eyeB.y - eyeA.y, eyeB.x - eyeA.x);
      const eyeDist = Math.hypot(eyeB.x - eyeA.x, eyeB.y - eyeA.y);
      const faceH = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);
      const faceW = Math.max(eyeDist * 1.48, Math.hypot(rightTemple.x - leftTemple.x, rightTemple.y - leftTemple.y) * 1.25);

      // Head-up unit vector perpendicular to eye line
      const upX = Math.sin(angle);
      const upY = -Math.cos(angle);

      if (propId === 'sunglasses') {
        const cx = (eyeA.x + eyeB.x) * 0.5;
        const cy = (eyeA.y + eyeB.y) * 0.5 + faceH * 0.015;
        const gw = eyeDist * 1.45;
        const gh = gw * 0.36;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);

        const lensW = gw * 0.41;
        const lensH = gh * 0.88;
        const gap = gw * 0.08;

        // Gold bridge & outer rim
        ctx.strokeStyle = '#C89B54';
        ctx.lineWidth = Math.max(2, gw * 0.025);
        ctx.beginPath();
        ctx.moveTo(-gap * 0.5, -lensH * 0.12);
        ctx.quadraticCurveTo(0, -lensH * 0.32, gap * 0.5, -lensH * 0.12);
        ctx.stroke();

        for (const side of [-1, 1]) {
          const lx = side < 0 ? -gap * 0.5 - lensW : gap * 0.5;
          const ly = -lensH * 0.46;
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(lx, ly, lensW, lensH, [lensH * 0.22, lensH * 0.22, lensH * 0.48, lensH * 0.48]);
          const grad = ctx.createLinearGradient(lx, ly, lx, ly + lensH);
          grad.addColorStop(0, 'rgba(18, 24, 28, 0.94)');
          grad.addColorStop(1, 'rgba(30, 77, 59, 0.82)');
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.lineWidth = Math.max(2, gw * 0.022);
          ctx.strokeStyle = '#D9B16C';
          ctx.stroke();

          // Diagonal lens gleam
          ctx.clip();
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.beginPath();
          ctx.moveTo(lx + lensW * 0.15, ly);
          ctx.lineTo(lx + lensW * 0.42, ly);
          ctx.lineTo(lx + lensW * 0.12, ly + lensH);
          ctx.lineTo(lx - lensW * 0.08, ly + lensH);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      } else if (propId === 'dog-ears') {
        const earBaseA = leftTemple.x < rightTemple.x ? leftTemple : rightTemple;
        const earBaseB = leftTemple.x < rightTemple.x ? rightTemple : leftTemple;
        const earW = faceW * 0.34;
        const earH = faceH * 0.42;

        // Floppy puppy ears
        for (const [base, side] of [
          [earBaseA, -1],
          [earBaseB, 1],
        ] as const) {
          ctx.save();
          ctx.translate(base.x + upX * faceH * 0.22, base.y + upY * faceH * 0.22);
          ctx.rotate(angle + side * 0.32);
          ctx.fillStyle = '#92400E';
          ctx.beginPath();
          ctx.ellipse(side * earW * 0.22, earH * 0.15, earW * 0.44, earH * 0.56, side * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FDE68A';
          ctx.beginPath();
          ctx.ellipse(side * earW * 0.2, earH * 0.2, earW * 0.26, earH * 0.36, side * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Glossy puppy nose
        const nw = faceW * 0.22;
        const nh = nw * 0.68;
        ctx.save();
        ctx.translate(noseTip.x, noseTip.y);
        ctx.rotate(angle);
        ctx.fillStyle = '#292524';
        ctx.beginPath();
        ctx.ellipse(0, 0, nw * 0.5, nh * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.ellipse(-nw * 0.15, -nh * 0.16, nw * 0.14, nh * 0.12, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Cute pink tongue when mouth opens
        const mouthOpen = Math.hypot(lowerLip.x - upperLip.x, lowerLip.y - upperLip.y) / Math.max(1, faceH);
        if (mouthOpen > 0.055) {
          const mx = (upperLip.x + lowerLip.x) * 0.5;
          const my = lowerLip.y + faceH * 0.03;
          const tw = faceW * 0.22;
          const th = faceH * 0.24;
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(angle);
          ctx.fillStyle = '#FB7185';
          ctx.beginPath();
          ctx.roundRect(-tw * 0.5, -th * 0.1, tw, th, [tw * 0.2, tw * 0.2, tw * 0.5, tw * 0.5]);
          ctx.fill();
          ctx.strokeStyle = '#E11D48';
          ctx.lineWidth = Math.max(1.5, tw * 0.07);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, th * 0.65);
          ctx.stroke();
          ctx.restore();
        }
      } else if (propId === 'pine-crown') {
        const cx = forehead.x + upX * faceH * 0.14;
        const cy = forehead.y + upY * faceH * 0.14;
        const cw = faceW * 1.18;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);

        // Woven Baguio pine arch
        ctx.strokeStyle = '#1E4D3B';
        ctx.lineWidth = Math.max(4, cw * 0.042);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, cw * 0.34, cw * 0.56, Math.PI * 1.18, Math.PI * 1.82);
        ctx.stroke();

        // Pine leaves + Baguio strawberry blossoms along the arch
        const count = 9;
        for (let i = 0; i < count; i++) {
          const frac = i / (count - 1);
          const angle = Math.PI * (1.18 + frac * 0.64);
          const px = Math.cos(angle) * cw * 0.56;
          const py = cw * 0.34 + Math.sin(angle) * cw * 0.56;

          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(angle + Math.PI * 0.5);
          ctx.fillStyle = i % 2 === 0 ? '#2D6A4F' : '#1E4D3B';
          ctx.beginPath();
          ctx.ellipse(-cw * 0.03, 0, cw * 0.055, cw * 0.022, -0.4, 0, Math.PI * 2);
          ctx.ellipse(cw * 0.03, 0, cw * 0.055, cw * 0.022, 0.4, 0, Math.PI * 2);
          ctx.fill();

          if (i % 2 === 1) {
            // Tiny white blossom with gold center
            const rad = cw * 0.032;
            ctx.fillStyle = '#FAF6EE';
            for (let p = 0; p < 5; p++) {
              const pa = (p * Math.PI * 2) / 5;
              ctx.beginPath();
              ctx.arc(Math.cos(pa) * rad * 0.75, Math.sin(pa) * rad * 0.75, rad * 0.55, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = '#C89B54';
            ctx.beginPath();
            ctx.arc(0, 0, rad * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else if (i === 2 || i === 4 || i === 6) {
            // Baguio strawberry berry accent
            const rad = cw * 0.036;
            ctx.fillStyle = '#E11D48';
            ctx.beginPath();
            ctx.arc(0, 0, rad, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        ctx.restore();
      } else if (propId === 'blush-freckles') {
        const blushR = faceW * 0.16;
        for (const cheek of [leftCheek, rightCheek]) {
          const blushGrad = ctx.createRadialGradient(cheek.x, cheek.y, 1, cheek.x, cheek.y, blushR);
          blushGrad.addColorStop(0, 'rgba(251, 113, 133, 0.52)');
          blushGrad.addColorStop(0.6, 'rgba(251, 113, 133, 0.22)');
          blushGrad.addColorStop(1, 'rgba(251, 113, 133, 0)');
          ctx.fillStyle = blushGrad;
          ctx.beginPath();
          ctx.arc(cheek.x, cheek.y, blushR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Cute warm freckles across cheeks & nose bridge
        ctx.save();
        ctx.fillStyle = 'rgba(146, 64, 14, 0.52)';
        const dotR = Math.max(1.2, faceW * 0.0085);
        const freckleCenters = [leftCheek, noseBridge, rightCheek];
        for (const fc of freckleCenters) {
          for (const [dx, dy] of [
            [-0.04, -0.01],
            [0.01, -0.02],
            [0.05, 0.01],
            [-0.02, 0.02],
            [0.03, 0.025],
          ]) {
            ctx.beginPath();
            ctx.arc(fc.x + dx * faceW, fc.y + dy * faceW, dotR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      } else if (propId === 'heart-eyes') {
        const lEye = face[468]
          ? pt(face[468])
          : { x: (leftOuter.x + leftInner.x) * 0.5, y: (leftOuter.y + leftInner.y) * 0.5 };
        const rEye = face[473]
          ? pt(face[473])
          : { x: (rightOuter.x + rightInner.x) * 0.5, y: (rightOuter.y + rightInner.y) * 0.5 };
        const pulse = 1 + 0.09 * Math.sin(timeSec * 6);
        const hr = Math.max(8, eyeDist * 0.24 * pulse);

        for (const eye of [lEye, rEye]) {
          ctx.save();
          ctx.translate(eye.x, eye.y);
          ctx.rotate(angle);
          ctx.fillStyle = '#F43F5E';
          ctx.shadowColor = 'rgba(244, 63, 94, 0.65)';
          ctx.shadowBlur = hr * 0.6;
          ctx.beginPath();
          ctx.moveTo(0, hr * 0.85);
          ctx.bezierCurveTo(-hr * 1.35, hr * 0.05, -hr * 1.05, -hr * 1.0, 0, -hr * 0.25);
          ctx.bezierCurveTo(hr * 1.05, -hr * 1.0, hr * 1.35, hr * 0.05, 0, hr * 0.85);
          ctx.fill();
          ctx.restore();
        }
      } else if (propId === 'party-hat') {
        const bx = forehead.x + upX * faceH * 0.16;
        const by = forehead.y + upY * faceH * 0.16;
        const hw = faceW * 0.64;
        const hh = faceH * 0.62;

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(angle - 0.08);

        // Cone body
        ctx.beginPath();
        ctx.moveTo(-hw * 0.5, 0);
        ctx.lineTo(0, -hh);
        ctx.lineTo(hw * 0.5, 0);
        ctx.closePath();
        const grad = ctx.createLinearGradient(-hw * 0.5, 0, hw * 0.5, -hh);
        grad.addColorStop(0, '#1E4D3B');
        grad.addColorStop(0.5, '#C89B54');
        grad.addColorStop(1, '#1E4D3B');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = '#FAF6EE';
        ctx.lineWidth = Math.max(2, hw * 0.028);
        ctx.stroke();

        // Pom-pom
        ctx.fillStyle = '#FAF6EE';
        ctx.beginPath();
        ctx.arc(0, -hh, hw * 0.13, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
}
