import {
  BOOTH_STRIP_COLORS,
  type BoothBeautySettings,
  type BoothFilterId,
  type BoothStripColorId,
} from './boothCanvas.js';

export interface BuildBoomerangGifInput {
  frames: Array<HTMLImageElement | HTMLCanvasElement>;
  filterId: BoothFilterId;
  beauty: BoothBeautySettings;
  stripColorId: BoothStripColorId;
  caption: string;
  stayDatesLabel: string;
}

interface ColorBox {
  rMin: number;
  rMax: number;
  gMin: number;
  gMax: number;
  bMin: number;
  bMax: number;
  pixels: Uint8Array; // flat [r,g,b, r,g,b, ...]
  count: number;
}

function makeColorBox(pixels: Uint8Array, count: number): ColorBox {
  let rMin = 255;
  let rMax = 0;
  let gMin = 255;
  let gMax = 0;
  let bMin = 255;
  let bMax = 0;
  for (let i = 0; i < count; i++) {
    const off = i * 3;
    const red = pixels[off];
    const green = pixels[off + 1];
    const blue = pixels[off + 2];
    if (red < rMin) rMin = red;
    if (red > rMax) rMax = red;
    if (green < gMin) gMin = green;
    if (green > gMax) gMax = green;
    if (blue < bMin) bMin = blue;
    if (blue > bMax) bMax = blue;
  }
  return { rMin, rMax, gMin, gMax, bMin, bMax, pixels, count };
}

function buildMedianCutPalette(frames: ImageData[]): Uint8Array {
  // Subsample up to ~18,000 pixels across all frames for fast, accurate portrait quantization
  const totalPixels = frames.reduce((sum, f) => sum + f.width * f.height, 0);
  const stride = Math.max(1, Math.floor(totalPixels / 18000));
  const samples: number[] = [];

  for (const frame of frames) {
    const rgba = frame.data;
    const len = rgba.length;
    for (let i = 0; i < len; i += 4 * stride) {
      samples.push(rgba[i], rgba[i + 1], rgba[i + 2]);
    }
  }

  const count = Math.floor(samples.length / 3);
  const boxes: ColorBox[] = [makeColorBox(new Uint8Array(samples), count)];

  while (boxes.length < 256) {
    let bestIdx = -1;
    let bestRange = -1;
    for (let i = 0; i < boxes.length; i++) {
      const curBox = boxes[i];
      if (curBox.count < 2) continue;
      const range = Math.max(curBox.rMax - curBox.rMin, curBox.gMax - curBox.gMin, curBox.bMax - curBox.bMin);
      if (range > bestRange) {
        bestRange = range;
        bestIdx = i;
      }
    }
    if (bestIdx === -1 || bestRange <= 1) break;

    const box = boxes.splice(bestIdx, 1)[0];
    const rRange = box.rMax - box.rMin;
    const gRange = box.gMax - box.gMin;
    const bRange = box.bMax - box.bMin;
    const ch = rRange >= gRange && rRange >= bRange ? 0 : gRange >= bRange ? 1 : 2;
    const mid =
      ch === 0
        ? (box.rMin + box.rMax) >> 1
        : ch === 1
          ? (box.gMin + box.gMax) >> 1
          : (box.bMin + box.bMax) >> 1;

    const left: number[] = [];
    const right: number[] = [];
    for (let i = 0; i < box.count; i++) {
      const off = i * 3;
      if (box.pixels[off + ch] <= mid) {
        left.push(box.pixels[off], box.pixels[off + 1], box.pixels[off + 2]);
      } else {
        right.push(box.pixels[off], box.pixels[off + 1], box.pixels[off + 2]);
      }
    }
    if (left.length === 0 || right.length === 0) {
      // Fallback: split in half
      const half = Math.floor(box.count / 2) * 3;
      boxes.push(makeColorBox(box.pixels.slice(0, half), half / 3));
      boxes.push(makeColorBox(box.pixels.slice(half), (box.pixels.length - half) / 3));
    } else {
      boxes.push(makeColorBox(new Uint8Array(left), left.length / 3));
      boxes.push(makeColorBox(new Uint8Array(right), right.length / 3));
    }
  }

  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < boxes.length && i < 256; i++) {
    const curBox = boxes[i];
    if (curBox.count === 0) continue;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (let j = 0; j < curBox.count; j++) {
      const off = j * 3;
      rSum += curBox.pixels[off];
      gSum += curBox.pixels[off + 1];
      bSum += curBox.pixels[off + 2];
    }
    palette[i * 3] = Math.round(rSum / curBox.count);
    palette[i * 3 + 1] = Math.round(gSum / curBox.count);
    palette[i * 3 + 2] = Math.round(bSum / curBox.count);
  }
  return palette;
}

function quantizeFrameWithLut(
  frame: ImageData,
  palette: Uint8Array,
  lut: Int16Array
): Uint8Array {
  const src = frame.data;
  const pixelCount = frame.width * frame.height;
  const indexed = new Uint8Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const off = i * 4;
    const red = src[off];
    const green = src[off + 1];
    const blue = src[off + 2];
    const key = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
    let idx = lut[key];
    if (idx === -1) {
      let best = 0;
      let bestDist = 1e9;
      for (let p = 0; p < 256; p++) {
        const po = p * 3;
        const dr = red - palette[po];
        const dg = green - palette[po + 1];
        const db = blue - palette[po + 2];
        const dist = dr * dr * 2 + dg * dg * 4 + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          best = p;
          if (dist === 0) break;
        }
      }
      idx = best;
      lut[key] = idx;
    }
    indexed[i] = idx;
  }
  return indexed;
}

function lzwEncode(indexed: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let nextCode = eoiCode + 1;
  let codeSize = minCodeSize + 1;

  const out: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emitCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  // Flat hash table for (prefix << 8) | suffix -> code
  const dict = new Int32Array(4096 * 256);
  dict.fill(-1);
  const resetDict = () => {
    dict.fill(-1);
    nextCode = eoiCode + 1;
    codeSize = minCodeSize + 1;
  };

  emitCode(clearCode);
  if (indexed.length > 0) {
    let prefix = indexed[0];
    for (let i = 1; i < indexed.length; i++) {
      const k = indexed[i];
      const key = (prefix << 8) | k;
      const hit = dict[key];
      if (hit !== -1) {
        prefix = hit;
      } else {
        emitCode(prefix);
        if (nextCode < 4096) {
          dict[key] = nextCode++;
          if (nextCode > (1 << codeSize) && codeSize < 12) {
            codeSize++;
          }
        } else {
          emitCode(clearCode);
          resetDict();
        }
        prefix = k;
      }
    }
    emitCode(prefix);
  }
  emitCode(eoiCode);
  if (bitCount > 0) {
    out.push(bitBuf & 0xff);
  }
  return new Uint8Array(out);
}

/**
 * Zero-dependency GIF89a animated GIF encoder (256-color median-cut + LZW).
 * Works across iOS Safari, Android Chrome, and Desktop without WebM/MediaRecorder quirks.
 */
export function encodeAnimatedGif(frames: ImageData[], delayCs = 42): Uint8Array {
  if (frames.length === 0) {
    throw new Error('At least one frame is required to encode a GIF.');
  }
  const width = frames[0].width;
  const height = frames[0].height;
  const palette = buildMedianCutPalette(frames);
  const lut = new Int16Array(32 * 32 * 32);
  lut.fill(-1);

  const chunks: Uint8Array[] = [];
  const pushBytes = (arr: number[]) => chunks.push(new Uint8Array(arr));

  // GIF89a Header + Logical Screen Descriptor (Global Color Table = 256 colors)
  pushBytes([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    width & 0xff, (width >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
    0xf7, // GCT flag=1, color res=7, sort=0, size=7 (256 entries)
    0x00, // bg color index
    0x00, // pixel aspect ratio
  ]);
  chunks.push(palette);

  // NETSCAPE2.0 Application Extension for infinite looping
  pushBytes([
    0x21, 0xff, 0x0b,
    0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    0x03, 0x01, 0x00, 0x00, 0x00,
  ]);

  const minCodeSize = 8;
  for (const frame of frames) {
    const indexed = quantizeFrameWithLut(frame, palette, lut);
    const lzw = lzwEncode(indexed, minCodeSize);

    // Graphic Control Extension
    pushBytes([
      0x21, 0xf9, 0x04,
      0x04, // disposal=1 (do not dispose)
      delayCs & 0xff, (delayCs >> 8) & 0xff,
      0x00, 0x00,
    ]);

    // Image Descriptor
    pushBytes([
      0x2c,
      0x00, 0x00, 0x00, 0x00,
      width & 0xff, (width >> 8) & 0xff,
      height & 0xff, (height >> 8) & 0xff,
      0x00, // no local color table
      minCodeSize,
    ]);

    // Sub-blocks (max 255 bytes each)
    for (let pos = 0; pos < lzw.length; pos += 255) {
      const len = Math.min(255, lzw.length - pos);
      pushBytes([len]);
      chunks.push(lzw.subarray(pos, pos + len));
    }
    pushBytes([0x00]); // block terminator
  }

  // GIF Trailer
  pushBytes([0x3b]);

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function getCanvasFilterString(filterId: BoothFilterId, beauty: BoothBeautySettings): string {
  const parts: string[] = [];
  if (filterId === 'warm') parts.push('sepia(0.18) saturate(1.12) brightness(1.03)');
  else if (filterId === 'mist') parts.push('contrast(0.90) saturate(0.86) brightness(1.07)');
  else if (filterId === 'mono') parts.push('grayscale(1) contrast(1.16) brightness(1.03)');
  else if (filterId === 'ccd') parts.push('contrast(1.08) saturate(1.12) hue-rotate(-3deg)');

  if (beauty.brightness !== 0) {
    parts.push(`brightness(${(1 + beauty.brightness / 100).toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function buildBoomerangGifBlob(input: BuildBoomerangGifInput): Blob {
  const { frames, filterId, beauty, stripColorId, caption, stayDatesLabel } = input;
  if (frames.length < 2) {
    throw new Error('Capture at least 2 photos to create a Boomerang GIF.');
  }

  const frameW = 480;
  const frameH = 600;
  const pad = 26;
  const photoW = frameW - pad * 2;
  const photoH = 446;
  const photoY = 56;

  const stripMeta = BOOTH_STRIP_COLORS.find((c) => c.id === stripColorId);
  const bg = stripMeta && stripMeta.id !== 'theme' ? stripMeta.swatch : '#FAF6EE';
  const isDarkBg = stripColorId === 'black' || stripColorId === 'wine';
  const textColor = isDarkBg ? '#FAF6EE' : '#161A18';
  const mutedColor = isDarkBg ? 'rgba(250,246,238,0.72)' : 'rgba(22,26,24,0.62)';
  const accentColor = '#C89B54';

  // Boomerang order: 0, 1, 2, 3, 2, 1 (or 0, 1 if 2 frames)
  const sequence: number[] = [];
  for (let i = 0; i < frames.length; i++) sequence.push(i);
  if (frames.length >= 3) {
    for (let i = frames.length - 2; i >= 1; i--) sequence.push(i);
  }

  const canvas = document.createElement('canvas');
  canvas.width = frameW;
  canvas.height = frameH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  const filterCss = getCanvasFilterString(filterId, beauty);
  const renderedFrames: ImageData[] = [];

  for (const frameIdx of sequence) {
    const img = frames[frameIdx];
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, frameW, frameH);

    // Subtle top header
    ctx.fillStyle = mutedColor;
    ctx.font = '700 12px "Space Mono", ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CK TRANSIENT INN · BAGUIO', pad, 30);

    // Frame indicator dots
    const dotGap = 11;
    const startX = frameW - pad - (frames.length - 1) * dotGap;
    for (let d = 0; d < frames.length; d++) {
      ctx.beginPath();
      ctx.arc(startX + d * dotGap, 30, d === frameIdx ? 4 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = d === frameIdx ? accentColor : mutedColor;
      ctx.fill();
    }

    // Cover-cropped photo
    const sw = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
    const sh = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
    const scale = Math.max(photoW / sw, photoH / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = pad + (photoW - dw) * 0.5;
    const dy = photoY + (photoH - dh) * 0.5;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad, photoY, photoW, photoH, 10);
    ctx.clip();
    ctx.filter = filterCss;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.filter = 'none';

    if (beauty.softGlow > 0) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = (beauty.softGlow / 100) * 0.2;
      ctx.fillStyle = '#FFF4EE';
      ctx.fillRect(pad, photoY, photoW, photoH);
    }
    ctx.restore();

    // Subtle frame border
    ctx.strokeStyle = isDarkBg ? 'rgba(200,155,84,0.35)' : 'rgba(22,26,24,0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pad, photoY, photoW, photoH, 10);
    ctx.stroke();

    // Footer caption + stay dates
    const cleanCaption = (caption || 'Good Times').trim().slice(0, 34);
    ctx.fillStyle = textColor;
    ctx.font = '700 24px "Playfair Display", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanCaption, frameW / 2, photoY + photoH + 38);

    ctx.fillStyle = mutedColor;
    ctx.font = '600 11px "Space Mono", ui-monospace, monospace';
    ctx.fillText(
      stayDatesLabel ? `UNIT 4-224 · ${stayDatesLabel}` : 'UNIT 4-224 · THE COURTYARDS, BAGUIO',
      frameW / 2,
      photoY + photoH + 68
    );

    renderedFrames.push(ctx.getImageData(0, 0, frameW, frameH));
  }

  const gifBytes = encodeAnimatedGif(renderedFrames, 42);
  return new Blob([gifBytes.buffer as ArrayBuffer], { type: 'image/gif' });
}
