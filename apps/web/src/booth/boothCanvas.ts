import type { BoothLayout } from '../types.js';
import { generateQrMatrix } from '../utils/qrCode.js';

export type BoothFrameCategory = 'trending' | 'cute' | 'editorial' | 'classic';

export type BoothFrameId =
  | 'minimal-white'
  | 'y2k-chrome'
  | 'coquette-bow'
  | 'k-checkered'
  | 'newspaper'
  | 'receipt'
  | 'editorial-mag'
  | 'digicam-hud'
  | 'neon-disco'
  | 'scrapbook-tape'
  | 'film-35mm'
  | 'pine-brass';

export type BoothFilterId = 'warm' | 'clean' | 'mist' | 'mono' | 'ccd';

export type BoothStripColorId =
  | 'theme'
  | 'black'
  | 'white'
  | 'cream'
  | 'pink'
  | 'sky'
  | 'matcha'
  | 'butter'
  | 'wine';

export type BoothStickerPackId = 'none' | 'y2k' | 'hearts' | 'party' | 'kawaii' | 'notes';

export type BoothCustomStickerGlyph =
  | 'sparkle'
  | 'heart'
  | 'bow'
  | 'smiley'
  | 'daisy'
  | 'crown'
  | 'xoxo'
  | '2026';

export interface BoothPlacedSticker {
  id: string;
  glyph: BoothCustomStickerGlyph;
  x: number;
  y: number;
  scale?: number;
  rotation?: number;
}

export interface BoothDoodleStroke {
  id: string;
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

export interface BoothBeautySettings {
  brightness: number;
  softGlow: number;
}

export const DEFAULT_BEAUTY_SETTINGS: BoothBeautySettings = {
  brightness: 0,
  softGlow: 0,
};

export interface BoothStripColorOption {
  id: BoothStripColorId;
  label: string;
  swatch: string;
  ring: string;
}

export interface BoothStampFlags {
  temp: boolean;
  elev: boolean;
  seal: boolean;
  dates: boolean;
  qr?: boolean;
}

export interface BoothFrameOption {
  id: BoothFrameId;
  label: string;
  category: BoothFrameCategory;
  swatch: string;
  borderSwatch: string;
}

export const BOOTH_FRAME_OPTIONS: BoothFrameOption[] = [
  { id: 'minimal-white', label: 'Minimalist White', category: 'classic', swatch: '#FFFFFF', borderSwatch: '#18181B' },
  { id: 'y2k-chrome', label: 'Y2K Chrome Stars', category: 'trending', swatch: 'linear-gradient(135deg,#dfe8ff,#f6d7f2)', borderSwatch: '#6b7db3' },
  { id: 'coquette-bow', label: 'Coquette Ribbon', category: 'cute', swatch: '#FFF0F5', borderSwatch: '#D96B8A' },
  { id: 'k-checkered', label: 'K-Booth Checkered', category: 'cute', swatch: '#E2EEFF', borderSwatch: '#6E9CE8' },
  { id: 'newspaper', label: 'Vintage Newspaper', category: 'editorial', swatch: '#F2EDE0', borderSwatch: '#1F1D1A' },
  { id: 'receipt', label: 'Thermal Receipt', category: 'trending', swatch: '#F8F7F2', borderSwatch: '#27272A' },
  { id: 'editorial-mag', label: 'Magazine Cover', category: 'editorial', swatch: '#111113', borderSwatch: '#E4E4E7' },
  { id: 'digicam-hud', label: '90s Digicam HUD', category: 'trending', swatch: '#0D1210', borderSwatch: '#EF4444' },
  { id: 'neon-disco', label: 'Neon Night Out', category: 'trending', swatch: '#120A24', borderSwatch: '#FF3EA5' },
  { id: 'scrapbook-tape', label: 'Scrapbook Washi', category: 'cute', swatch: '#FBF7EE', borderSwatch: '#D88FA0' },
  { id: 'film-35mm', label: '35mm Darkroom Film', category: 'classic', swatch: '#161A18', borderSwatch: '#C89B54' },
  { id: 'pine-brass', label: 'CK Pine & Brass', category: 'classic', swatch: '#1E4D3B', borderSwatch: '#C89B54' },
];

export const BOOTH_FILTER_OPTIONS: Array<{ id: BoothFilterId; label: string }> = [
  { id: 'clean', label: 'Natural Clean' },
  { id: 'warm', label: 'Warm Film' },
  { id: 'mist', label: 'Soft Fade' },
  { id: 'mono', label: 'Glam B&W' },
  { id: 'ccd', label: '90s CCD Date' },
];

export const BOOTH_STRIP_COLORS: BoothStripColorOption[] = [
  { id: 'theme', label: 'Theme Default', swatch: 'conic-gradient(#f472b6,#60a5fa,#34d399,#fbbf24,#f472b6)', ring: '#C89B54' },
  { id: 'black', label: 'Jet Black', swatch: '#121214', ring: '#52525B' },
  { id: 'white', label: 'Studio White', swatch: '#FFFFFF', ring: '#D4D4D8' },
  { id: 'cream', label: 'Warm Cream', swatch: '#F7F0E4', ring: '#D6C4A8' },
  { id: 'pink', label: 'Baby Pink', swatch: '#FFD9E6', ring: '#E88FB0' },
  { id: 'sky', label: 'Sky Blue', swatch: '#D8EBFF', ring: '#7CB3F0' },
  { id: 'matcha', label: 'Matcha', swatch: '#DCEAD6', ring: '#8EB582' },
  { id: 'butter', label: 'Butter Yellow', swatch: '#FFF3B8', ring: '#DFC352' },
  { id: 'wine', label: 'Wine Red', swatch: '#5E1729', ring: '#9E3852' },
];

export const BOOTH_STICKER_PACKS: Array<{ id: BoothStickerPackId; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'y2k', label: 'Y2K Stars' },
  { id: 'hearts', label: 'Coquette Hearts' },
  { id: 'party', label: 'Party Confetti' },
  { id: 'kawaii', label: 'K-Booth Doodles' },
  { id: 'notes', label: '2026 & XOXO' },
];

export const BOOTH_CUSTOM_STICKERS: Array<{ id: BoothCustomStickerGlyph; label: string; icon: string }> = [
  { id: 'heart', label: 'Heart', icon: '♥' },
  { id: 'sparkle', label: 'Star', icon: '✦' },
  { id: 'bow', label: 'Bow', icon: '🎀' },
  { id: 'smiley', label: 'Smile', icon: '☺' },
  { id: 'daisy', label: 'Daisy', icon: '✿' },
  { id: 'crown', label: 'Crown', icon: '♛' },
  { id: 'xoxo', label: 'XOXO', icon: 'XOXO' },
  { id: '2026', label: '2026', icon: '2026' },
];

export const BOOTH_DOODLE_COLORS: Array<{ color: string; label: string }> = [
  { color: '#FFFFFF', label: 'White' },
  { color: '#18181B', label: 'Ink Black' },
  { color: '#FF5C8A', label: 'Hot Pink' },
  { color: '#FFD166', label: 'Butter Yellow' },
  { color: '#38BDF8', label: 'Sky Blue' },
  { color: '#4ADE80', label: 'Mint Green' },
  { color: '#C89B54', label: 'CK Brass' },
];

export const BOOTH_LAYOUT_OPTIONS: Array<{
  id: BoothLayout;
  label: string;
  sublabel: string;
  slots: number;
}> = [
  { id: 'strip', label: '3-Shot Strip', sublabel: '2x6 Stories', slots: 3 },
  { id: 'grid', label: '2x2 Postcard', sublabel: '4R Feed', slots: 4 },
  { id: 'polaroid', label: 'Polaroid', sublabel: '1 Hero Shot', slots: 1 },
];

export function getSlotCountForLayout(layout: BoothLayout): number {
  return layout === 'grid' ? 4 : layout === 'polaroid' ? 1 : 3;
}

const CK_GABLE_PATH = 'M 128 24 L 202 98 H 168 L 128 58 L 88 98 H 54 Z';
const CK_C_PATH =
  'M 128.2 129.8 A 54 54 0 1 0 128.2 206.2 L 111.2 189.2 A 30 30 0 1 1 111.2 146.8 Z';
const CK_K_PATH =
  'M 144 116 H 168 V 136 L 188 116 H 220 L 168 168 L 220 220 H 188 L 168 200 V 220 H 144 Z';

interface FramePalette {
  bg: string;
  border: string;
  innerBorder: string;
  text: string;
  muted: string;
  accent: string;
  gable: string;
  ck: string;
  isDark: boolean;
  slotRadius: number;
}

function getFramePalette(id: BoothFrameId): FramePalette {
  switch (id) {
    case 'minimal-white':
      return {
        bg: '#FFFFFF',
        border: '#E4E4E7',
        innerBorder: '#E4E4E7',
        text: '#18181B',
        muted: '#71717A',
        accent: '#18181B',
        gable: '#18181B',
        ck: '#18181B',
        isDark: false,
        slotRadius: 0,
      };
    case 'y2k-chrome':
      return {
        bg: '#E3ECFF',
        border: '#7C8EC4',
        innerBorder: '#FFFFFF',
        text: '#22284A',
        muted: '#525E8A',
        accent: '#7C5CFF',
        gable: '#7C5CFF',
        ck: '#22284A',
        isDark: false,
        slotRadius: 10,
      };
    case 'coquette-bow':
      return {
        bg: '#FFF1F6',
        border: '#E8A5BC',
        innerBorder: '#F2C1D1',
        text: '#6E2A42',
        muted: '#A05B72',
        accent: '#D96B8A',
        gable: '#D96B8A',
        ck: '#6E2A42',
        isDark: false,
        slotRadius: 12,
      };
    case 'k-checkered':
      return {
        bg: '#F4F8FF',
        border: '#7AA6EB',
        innerBorder: '#FFFFFF',
        text: '#24406E',
        muted: '#5373A8',
        accent: '#FF7EA8',
        gable: '#FF7EA8',
        ck: '#24406E',
        isDark: false,
        slotRadius: 18,
      };
    case 'newspaper':
      return {
        bg: '#F2EDE0',
        border: '#23201C',
        innerBorder: '#23201C',
        text: '#1C1915',
        muted: '#575148',
        accent: '#1C1915',
        gable: '#1C1915',
        ck: '#1C1915',
        isDark: false,
        slotRadius: 0,
      };
    case 'receipt':
      return {
        bg: '#F8F7F2',
        border: '#D4D0C5',
        innerBorder: '#27272A',
        text: '#18181B',
        muted: '#52525B',
        accent: '#18181B',
        gable: '#18181B',
        ck: '#18181B',
        isDark: false,
        slotRadius: 0,
      };
    case 'editorial-mag':
      return {
        bg: '#111113',
        border: '#27272A',
        innerBorder: '#FAFAFA',
        text: '#FAFAFA',
        muted: '#A1A1AA',
        accent: '#E4E4E7',
        gable: '#FAFAFA',
        ck: '#FAFAFA',
        isDark: true,
        slotRadius: 0,
      };
    case 'digicam-hud':
      return {
        bg: '#0D1110',
        border: '#26302C',
        innerBorder: 'rgba(255,255,255,0.22)',
        text: '#F4F4F5',
        muted: '#9CA3AF',
        accent: '#EF4444',
        gable: '#EF4444',
        ck: '#F4F4F5',
        isDark: true,
        slotRadius: 2,
      };
    case 'neon-disco':
      return {
        bg: '#100821',
        border: '#FF3EA5',
        innerBorder: '#38F2FF',
        text: '#FFFFFF',
        muted: '#C4B5FD',
        accent: '#FF3EA5',
        gable: '#38F2FF',
        ck: '#FFFFFF',
        isDark: true,
        slotRadius: 8,
      };
    case 'scrapbook-tape':
      return {
        bg: '#FBF7EE',
        border: '#E5DCCB',
        innerBorder: '#FFFFFF',
        text: '#3F352C',
        muted: '#7B6D5F',
        accent: '#D88FA0',
        gable: '#D88FA0',
        ck: '#3F352C',
        isDark: false,
        slotRadius: 2,
      };
    case 'film-35mm':
      return {
        bg: '#161A18',
        border: '#2E3531',
        innerBorder: '#C89B54',
        text: '#FAF6EE',
        muted: '#A3B2AA',
        accent: '#C89B54',
        gable: '#C89B54',
        ck: '#FAF6EE',
        isDark: true,
        slotRadius: 2,
      };
    default:
      return {
        bg: '#1E4D3B',
        border: '#C89B54',
        innerBorder: '#C89B54',
        text: '#FAF6EE',
        muted: '#B8CFC5',
        accent: '#C89B54',
        gable: '#C89B54',
        ck: '#FAF6EE',
        isDark: true,
        slotRadius: 0,
      };
  }
}

function applyStripColorOverride(
  base: FramePalette,
  stripColorId?: BoothStripColorId
): FramePalette {
  if (!stripColorId || stripColorId === 'theme') return base;
  const presets: Record<Exclude<BoothStripColorId, 'theme'>, Omit<FramePalette, 'slotRadius'>> = {
    black: {
      bg: '#121214',
      border: '#2E2E34',
      innerBorder: '#3F3F46',
      text: '#FAFAFA',
      muted: '#A1A1AA',
      accent: '#E4E4E7',
      gable: '#C89B54',
      ck: '#FAFAFA',
      isDark: true,
    },
    white: {
      bg: '#FFFFFF',
      border: '#E4E4E7',
      innerBorder: '#D4D4D8',
      text: '#18181B',
      muted: '#71717A',
      accent: '#18181B',
      gable: '#18181B',
      ck: '#18181B',
      isDark: false,
    },
    cream: {
      bg: '#F7F0E4',
      border: '#DFD1BC',
      innerBorder: '#D4C2A6',
      text: '#2B231C',
      muted: '#7A6B5C',
      accent: '#9C7A54',
      gable: '#9C7A54',
      ck: '#2B231C',
      isDark: false,
    },
    pink: {
      bg: '#FFD9E6',
      border: '#F2A8C2',
      innerBorder: '#FFFFFF',
      text: '#5C2136',
      muted: '#944B65',
      accent: '#D94E7A',
      gable: '#D94E7A',
      ck: '#5C2136',
      isDark: false,
    },
    sky: {
      bg: '#D8EBFF',
      border: '#9EC7F5',
      innerBorder: '#FFFFFF',
      text: '#193659',
      muted: '#4B6E99',
      accent: '#2D73D2',
      gable: '#2D73D2',
      ck: '#193659',
      isDark: false,
    },
    matcha: {
      bg: '#DCEAD6',
      border: '#B3CEAA',
      innerBorder: '#FFFFFF',
      text: '#1E3A25',
      muted: '#4F6F57',
      accent: '#2E6B3E',
      gable: '#2E6B3E',
      ck: '#1E3A25',
      isDark: false,
    },
    butter: {
      bg: '#FFF3B8',
      border: '#EBD475',
      innerBorder: '#FFFFFF',
      text: '#4A3910',
      muted: '#856E30',
      accent: '#B8860B',
      gable: '#B8860B',
      ck: '#4A3910',
      isDark: false,
    },
    wine: {
      bg: '#5E1729',
      border: '#8C2D45',
      innerBorder: '#C76D82',
      text: '#FFF3F6',
      muted: '#E4B4C0',
      accent: '#F5C2CE',
      gable: '#F5C2CE',
      ck: '#FFF3F6',
      isDark: true,
    },
  };
  return { ...presets[stripColorId], slotRadius: base.slotRadius };
}

function drawCkMark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  gableColor: string,
  ckColor: string
) {
  if (typeof Path2D === 'undefined') return;
  ctx.save();
  const scale = size / 210;
  ctx.translate(cx - 137 * scale, cy - 123 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = gableColor;
  ctx.fill(new Path2D(CK_GABLE_PATH));
  ctx.fillStyle = ckColor;
  ctx.fill(new Path2D(CK_C_PATH));
  ctx.fill(new Path2D(CK_K_PATH));
  ctx.restore();
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  color: string,
  strokeColor?: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  const innerR = outerR * 0.24;
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawHeart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 20, size / 20);
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.bezierCurveTo(-12, -4, -12, -14, -4, -14);
  ctx.bezierCurveTo(0, -14, 0, -9, 0, -9);
  ctx.bezierCurveTo(0, -9, 0, -14, 4, -14);
  ctx.bezierCurveTo(12, -14, 12, -4, 0, 6);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawRibbonBow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  highlight: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  const scale = size / 32;
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.strokeStyle = highlight;
  ctx.lineWidth = 2;

  // Left & right ribbon tails
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.quadraticCurveTo(-14, 16, -18, 26);
  ctx.lineTo(-9, 22);
  ctx.quadraticCurveTo(-5, 14, -1, 6);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(4, 4);
  ctx.quadraticCurveTo(14, 16, 18, 26);
  ctx.lineTo(9, 22);
  ctx.quadraticCurveTo(5, 14, 1, 6);
  ctx.closePath();
  ctx.fill();

  // Left loop
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.bezierCurveTo(-24, -18, -32, 12, -2, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right loop
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.bezierCurveTo(24, -18, 32, 12, 2, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center knot
  ctx.beginPath();
  ctx.arc(0, 2, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBarcode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  const pattern = [2, 1, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2, 1, 1, 2, 3, 1, 1, 2, 1, 3, 1, 2, 1, 2];
  const totalUnits = pattern.reduce((a, b) => a + b, 0);
  const unitW = w / totalUnits;
  let cursor = x;
  for (let i = 0; i < pattern.length; i++) {
    const barW = pattern[i] * unitW;
    if (i % 2 === 0) {
      ctx.fillRect(cursor, y, Math.max(1.5, barW - 0.5), h);
    }
    cursor += barW;
  }
  ctx.restore();
}

function drawWashiTape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angleRad: number,
  color: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);
  ctx.fillStyle = color;
  ctx.fillRect(-48, -14, 96, 28);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-48, -14, 96, 28);
  ctx.restore();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  srcW: number,
  srcH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  if (srcW <= 0 || srcH <= 0) return;
  const srcRatio = srcW / srcH;
  const dstRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function applyBeautyPass(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  beauty?: BoothBeautySettings
) {
  if (!beauty) return;
  const brightness = Math.max(-20, Math.min(30, beauty.brightness || 0));
  const softGlow = Math.max(0, Math.min(100, beauty.softGlow || 0));

  if (brightness !== 0) {
    const factor = 1 + brightness / 100;
    const imgData = ctx.getImageData(0, 0, w, h);
    const pixels = imgData.data;
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = Math.min(255, Math.max(0, Math.round(pixels[i] * factor)));
      pixels[i + 1] = Math.min(255, Math.max(0, Math.round(pixels[i + 1] * factor)));
      pixels[i + 2] = Math.min(255, Math.max(0, Math.round(pixels[i + 2] * factor)));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  if (softGlow > 0) {
    const strength = softGlow / 100;
    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = w;
    blurCanvas.height = h;
    const bctx = blurCanvas.getContext('2d');
    if (bctx) {
      bctx.save();
      if (typeof bctx.filter === 'string') {
        bctx.filter = `blur(${Math.round(5 + strength * 6)}px) brightness(1.06)`;
      }
      bctx.drawImage(ctx.canvas, 0, 0);
      bctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = strength * 0.3;
      ctx.drawImage(blurCanvas, 0, 0);
      ctx.restore();
    }

    // Subtle warm studio skin-softening veil (works even when ctx.filter is unsupported)
    ctx.save();
    ctx.fillStyle = `rgba(255, 242, 238, ${(strength * 0.1).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function applySlotFilter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  filter: BoothFilterId,
  ccdDateText: string
) {
  if (filter === 'warm') {
    ctx.fillStyle = 'rgba(242, 178, 99, 0.15)';
    ctx.fillRect(0, 0, w, h);
  } else if (filter === 'mist') {
    ctx.fillStyle = 'rgba(232, 238, 240, 0.22)';
    ctx.fillRect(0, 0, w, h);
  } else if (filter === 'mono') {
    const imgData = ctx.getImageData(0, 0, w, h);
    const pixels = imgData.data;
    for (let i = 0; i < pixels.length; i += 4) {
      const lum = Math.round(pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114);
      // Slight studio contrast curve for Glam B&W
      const contrasted = Math.max(0, Math.min(255, Math.round((lum - 128) * 1.12 + 132)));
      pixels[i] = pixels[i + 1] = pixels[i + 2] = contrasted;
    }
    ctx.putImageData(imgData, 0, 0);
  } else if (filter === 'ccd') {
    ctx.fillStyle = 'rgba(18, 30, 56, 0.11)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 168, 52, 0.94)';
    ctx.font = `700 ${Math.max(18, Math.round(w * 0.044))}px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(ccdDateText, w - Math.round(w * 0.045), h - Math.round(h * 0.055));
  }
}

function drawEmptySlotPlaceholder(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  slotIndex: number,
  isDark: boolean
) {
  ctx.fillStyle = isDark ? 'rgba(250, 246, 238, 0.07)' : 'rgba(24, 24, 27, 0.05)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = isDark ? 'rgba(250, 246, 238, 0.45)' : 'rgba(24, 24, 27, 0.42)';
  ctx.font = '600 24px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Photo ${slotIndex + 1}`, w / 2, h / 2 - 6);
  ctx.font = '500 18px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Shoot or upload from phone', w / 2, h / 2 + 24);
}

function drawSmiley(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  ink: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(-r * 0.32, -r * 0.16, r * 0.11, 0, Math.PI * 2);
  ctx.arc(r * 0.32, -r * 0.16, r * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, r * 0.04, r * 0.48, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();
  ctx.restore();
}

function drawDaisy(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  petalColor: string,
  centerColor: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = petalColor;
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * r * 0.55, Math.sin(angle) * r * 0.55, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = centerColor;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStickerTag(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  angleRad: number,
  bg: string,
  fg: string,
  border: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);
  ctx.font = '800 18px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  const tw = ctx.measureText(text).width + 26;
  const th = 34;
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = bg;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(-tw / 2, -th / 2, tw, th, 17);
  } else {
    ctx.rect(-tw / 2, -th / 2, tw, th);
  }
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = border;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

function drawStickerPack(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  rects: Array<{ x: number; y: number; w: number; h: number }>,
  packId: BoothStickerPackId | undefined,
  pal: FramePalette
) {
  if (!packId || packId === 'none') return;

  if (packId === 'y2k') {
    const fill = pal.isDark ? '#F8FAFC' : '#FFFFFF';
    const stroke = pal.isDark ? '#38F2FF' : '#7C5CFF';
    rects.forEach((r, idx) => {
      const leftCorner = idx % 2 === 0;
      const sx = leftCorner ? r.x + 14 : r.x + r.w - 14;
      const sy = r.y + 14;
      drawSparkle(ctx, sx, sy, 22, fill, stroke);
      drawSparkle(ctx, sx + (leftCorner ? 26 : -26), sy + 18, 11, stroke);
      const bx = leftCorner ? r.x + r.w - 16 : r.x + 16;
      const by = r.y + r.h - 14;
      drawSparkle(ctx, bx, by, 17, fill, stroke);
    });
    drawSparkle(ctx, 44, H - 118, 18, fill, stroke);
    drawSparkle(ctx, W - 44, H - 118, 18, fill, stroke);
  } else if (packId === 'hearts') {
    rects.forEach((r, idx) => {
      const leftCorner = idx % 2 === 0;
      drawRibbonBow(
        ctx,
        leftCorner ? r.x + 22 : r.x + r.w - 22,
        r.y + 12,
        24,
        '#F06C9B',
        '#FFF0F5'
      );
      drawHeart(
        ctx,
        leftCorner ? r.x + r.w - 18 : r.x + 18,
        r.y + r.h - 14,
        18,
        '#FF6B9D'
      );
      drawHeart(
        ctx,
        leftCorner ? r.x + r.w - 40 : r.x + 40,
        r.y + r.h - 26,
        11,
        '#FFA8C5'
      );
    });
    drawHeart(ctx, 48, H - 96, 16, '#FF6B9D');
    drawHeart(ctx, W - 48, H - 96, 16, '#FF6B9D');
  } else if (packId === 'party') {
    const colors = ['#FF5C8A', '#FFD166', '#38BDF8', '#4ADE80', '#A78BFA'];
    const spots: Array<[number, number, number]> = [
      [34, 96, -0.4],
      [W - 36, 102, 0.5],
      [28, H * 0.36, 0.65],
      [W - 28, H * 0.42, -0.5],
      [30, H * 0.68, -0.35],
      [W - 30, H * 0.72, 0.45],
      [54, H - 88, 0.3],
      [W - 54, H - 88, -0.3],
    ];
    rects.forEach((r, idx) => {
      spots.push([r.x + 10, r.y + 8, idx % 2 === 0 ? -0.5 : 0.45]);
      spots.push([r.x + r.w - 10, r.y + r.h - 8, idx % 2 === 0 ? 0.55 : -0.4]);
    });
    spots.forEach(([x, y, rot], idx) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = colors[idx % colors.length];
      ctx.fillRect(-10, -4, 20, 8);
      ctx.beginPath();
      ctx.arc(16, 10, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = colors[(idx + 2) % colors.length];
      ctx.fill();
      ctx.restore();
    });
  } else if (packId === 'kawaii') {
    rects.forEach((r, idx) => {
      if (idx % 2 === 0) {
        drawSmiley(ctx, r.x + 18, r.y + 16, 19, '#FFE066', '#2B2118');
        drawDaisy(ctx, r.x + r.w - 18, r.y + r.h - 14, 17, '#FFFFFF', '#FFB703');
      } else {
        drawDaisy(ctx, r.x + r.w - 18, r.y + 16, 17, '#FFE3F1', '#FF7EA8');
        drawSmiley(ctx, r.x + 18, r.y + r.h - 14, 19, '#A7F3D0', '#1E3A25');
      }
    });
    drawHeart(ctx, 44, H - 106, 15, '#FF7EA8');
    drawDaisy(ctx, W - 46, H - 102, 16, '#FFFFFF', '#FFD166');
  } else if (packId === 'notes') {
    const tags = ['2026', 'XOXO', 'SO GOOD', '♥ 4-224'];
    const tagBg = pal.isDark ? '#FAF6EE' : '#18181B';
    const tagFg = pal.isDark ? '#18181B' : '#FAF6EE';
    const tagBorder = pal.isDark ? '#C89B54' : '#FFFFFF';
    rects.forEach((r, idx) => {
      const text = tags[idx % tags.length];
      const leftSide = idx % 2 === 0;
      const cx = leftSide ? r.x + 56 : r.x + r.w - 56;
      const cy = r.y + 10;
      drawStickerTag(ctx, cx, cy, text, leftSide ? -0.14 : 0.14, tagBg, tagFg, tagBorder);
    });
    if (rects.length === 1) {
      const rect = rects[0];
      drawStickerTag(ctx, rect.x + rect.w - 64, rect.y + rect.h - 10, 'XOXO', 0.12, '#FF5C8A', '#FFFFFF', '#FFFFFF');
    }
  }
}

function drawCrown(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  stroke: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  const scale = size / 36;
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(-22, 14);
  ctx.lineTo(-26, -12);
  ctx.lineTo(-10, 0);
  ctx.lineTo(0, -18);
  ctx.lineTo(10, 0);
  ctx.lineTo(26, -12);
  ctx.lineTo(22, 14);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

export function drawCustomOverlays(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  strokes?: BoothDoodleStroke[],
  placedStickers?: BoothPlacedSticker[]
) {
  if (strokes && strokes.length > 0) {
    for (const stroke of strokes) {
      if (stroke.points.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = Math.max(3, stroke.width);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (stroke.points.length === 1) {
        const pt = stroke.points[0];
        ctx.beginPath();
        ctx.arc(pt.x * W, pt.y * H, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x * W, stroke.points[0].y * H);
        for (let i = 1; i < stroke.points.length - 1; i++) {
          const curr = stroke.points[i];
          const next = stroke.points[i + 1];
          const mx = ((curr.x + next.x) / 2) * W;
          const my = ((curr.y + next.y) / 2) * H;
          ctx.quadraticCurveTo(curr.x * W, curr.y * H, mx, my);
        }
        const last = stroke.points[stroke.points.length - 1];
        ctx.lineTo(last.x * W, last.y * H);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (placedStickers && placedStickers.length > 0) {
    for (const st of placedStickers) {
      const cx = st.x * W;
      const cy = st.y * H;
      const sc = st.scale ?? 1;
      ctx.save();
      ctx.translate(cx, cy);
      if (st.rotation) ctx.rotate(st.rotation);
      ctx.scale(sc, sc);
      switch (st.glyph) {
        case 'heart':
          drawHeart(ctx, 0, 0, 32, '#FF5C8A');
          break;
        case 'sparkle':
          drawSparkle(ctx, 0, 0, 28, '#FFFFFF', '#7C5CFF');
          break;
        case 'bow':
          drawRibbonBow(ctx, 0, 0, 36, '#F06C9B', '#FFF0F5');
          break;
        case 'smiley':
          drawSmiley(ctx, 0, 0, 25, '#FFE066', '#2B2118');
          break;
        case 'daisy':
          drawDaisy(ctx, 0, 0, 25, '#FFFFFF', '#FFB703');
          break;
        case 'crown':
          drawCrown(ctx, 0, 0, 34, '#FFD166', '#7C4D00');
          break;
        case 'xoxo':
          drawStickerTag(ctx, 0, 0, 'XOXO', 0, '#FF5C8A', '#FFFFFF', '#FFFFFF');
          break;
        case '2026':
          drawStickerTag(ctx, 0, 0, '2026', 0, '#18181B', '#FAF6EE', '#C89B54');
          break;
      }
      ctx.restore();
    }
  }
}

export interface ComposeBoothStripInput {
  layout: BoothLayout;
  frameId: BoothFrameId;
  filterId: BoothFilterId;
  beauty?: BoothBeautySettings;
  stripColorId?: BoothStripColorId;
  stickerPackId?: BoothStickerPackId;
  doodleStrokes?: BoothDoodleStroke[];
  placedStickers?: BoothPlacedSticker[];
  stamps: BoothStampFlags;
  qrUrl?: string;
  caption: string;
  guestName: string;
  stayDatesLabel: string;
  slots: Array<HTMLImageElement | HTMLCanvasElement | null>;
}

export function composeBoothBaseCanvas(
  canvas: HTMLCanvasElement,
  input: ComposeBoothStripInput
): void {
  const hasColorOverride = Boolean(input.stripColorId && input.stripColorId !== 'theme');
  const pal = applyStripColorOverride(getFramePalette(input.frameId), input.stripColorId);
  let canvasW: number;
  let canvasH: number;
  let rects: Array<{ x: number; y: number; w: number; h: number }>;

  if (input.layout === 'strip') {
    canvasW = 720;
    canvasH = 1640;
    rects = [
      { x: 52, y: 136, w: 616, h: 382 },
      { x: 52, y: 550, w: 616, h: 382 },
      { x: 52, y: 964, w: 616, h: 382 },
    ];
  } else if (input.layout === 'grid') {
    canvasW = 960;
    canvasH = 1240;
    rects = [
      { x: 52, y: 142, w: 412, h: 386 },
      { x: 496, y: 142, w: 412, h: 386 },
      { x: 52, y: 560, w: 412, h: 386 },
      { x: 496, y: 560, w: 412, h: 386 },
    ];
  } else {
    canvasW = 880;
    canvasH = 1096;
    rects = [{ x: 56, y: 132, w: 768, h: 668 }];
  }

  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Background fill & theme textures
  if (hasColorOverride && input.frameId !== 'receipt') {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, canvasW, canvasH);
  } else if (input.frameId === 'y2k-chrome') {
    const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
    grad.addColorStop(0, '#dfe8ff');
    grad.addColorStop(0.5, '#eef2ff');
    grad.addColorStop(1, '#f8daf2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Subtle metallic diagonal sheen bands
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.moveTo(0, canvasH * 0.15);
    ctx.lineTo(canvasW, canvasH * 0.02);
    ctx.lineTo(canvasW, canvasH * 0.12);
    ctx.lineTo(0, canvasH * 0.25);
    ctx.closePath();
    ctx.fill();
  } else if (input.frameId === 'k-checkered') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);
    const tile = 44;
    ctx.fillStyle = '#DCEAFF';
    for (let y = 0; y < canvasH; y += tile) {
      for (let x = 0; x < canvasW; x += tile) {
        if (((x / tile) + (y / tile)) % 2 === 0) {
          ctx.fillRect(x, y, tile, tile);
        }
      }
    }
    // Soft inner white card mat for crisp text legibility
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillRect(30, 30, canvasW - 60, canvasH - 60);
  } else if (input.frameId === 'neon-disco') {
    const grad = ctx.createLinearGradient(0, 0, 0, canvasH);
    grad.addColorStop(0, '#16092b');
    grad.addColorStop(0.5, '#0e0720');
    grad.addColorStop(1, '#1d0b33');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Subtle neon synth grid lines in background
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.08)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= canvasW; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasH);
      ctx.stroke();
    }
    for (let y = 0; y <= canvasH; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvasW, y);
      ctx.stroke();
    }
  } else if (input.frameId === 'scrapbook-tape') {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, canvasW, canvasH);
    // Dot-grid notebook pattern
    ctx.fillStyle = 'rgba(139, 121, 102, 0.25)';
    for (let y = 28; y < canvasH; y += 28) {
      for (let x = 28; x < canvasW; x += 28) {
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (input.frameId === 'receipt') {
    ctx.fillStyle = '#E5E2D9';
    ctx.fillRect(0, 0, canvasW, canvasH);
    // Serrated thermal paper body
    const toothW = 24;
    const toothH = 14;
    ctx.beginPath();
    ctx.moveTo(18, toothH);
    for (let x = 18; x < canvasW - 18; x += toothW) {
      ctx.lineTo(Math.min(canvasW - 18, x + toothW / 2), 2);
      ctx.lineTo(Math.min(canvasW - 18, x + toothW), toothH);
    }
    ctx.lineTo(canvasW - 18, canvasH - toothH);
    for (let x = canvasW - 18; x > 18; x -= toothW) {
      ctx.lineTo(Math.max(18, x - toothW / 2), canvasH - 2);
      ctx.lineTo(Math.max(18, x - toothW), canvasH - toothH);
    }
    ctx.closePath();
    ctx.fillStyle = pal.bg;
    ctx.fill();
  } else {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  // 2. Frame-specific perimeter borders & motifs
  if (input.frameId === 'film-35mm') {
    ctx.fillStyle = 'rgba(250, 246, 238, 0.22)';
    for (let y = 44; y < canvasH - 44; y += 66) {
      ctx.fillRect(12, y, 20, 32);
      ctx.fillRect(canvasW - 32, y, 20, 32);
    }
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 4;
    ctx.strokeRect(40, 18, canvasW - 80, canvasH - 36);
  } else if (input.frameId === 'coquette-bow') {
    // Scalloped lace dots around perimeter
    ctx.fillStyle = '#F2C1D1';
    for (let x = 26; x <= canvasW - 26; x += 26) {
      ctx.beginPath();
      ctx.arc(x, 22, 6, 0, Math.PI * 2);
      ctx.arc(x, canvasH - 22, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let y = 26; y <= canvasH - 26; y += 26) {
      ctx.beginPath();
      ctx.arc(22, y, 6, 0, Math.PI * 2);
      ctx.arc(canvasW - 22, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(30, 30, canvasW - 60, canvasH - 60);
    drawRibbonBow(ctx, 74, 72, 34, '#E07A98', '#FFF1F6');
    drawRibbonBow(ctx, canvasW - 74, 72, 34, '#E07A98', '#FFF1F6');
    drawHeart(ctx, 72, canvasH - 68, 16, '#E07A98');
    drawHeart(ctx, canvasW - 72, canvasH - 68, 16, '#E07A98');
  } else if (input.frameId === 'y2k-chrome') {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, canvasW - 36, canvasH - 36);
    ctx.strokeStyle = '#7C8EC4';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, canvasW - 48, canvasH - 48);
    drawSparkle(ctx, 64, 68, 22, '#FFFFFF', '#7C5CFF');
    drawSparkle(ctx, canvasW - 64, 68, 22, '#FFFFFF', '#7C5CFF');
    drawSparkle(ctx, canvasW - 96, 102, 12, '#7C5CFF');
    drawSparkle(ctx, 68, canvasH - 72, 18, '#FFFFFF', '#7C5CFF');
    drawSparkle(ctx, canvasW - 68, canvasH - 72, 22, '#FFFFFF', '#7C5CFF');
  } else if (input.frameId === 'neon-disco') {
    ctx.save();
    ctx.shadowColor = '#FF3EA5';
    ctx.shadowBlur = 18;
    ctx.strokeStyle = '#FF3EA5';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, canvasW - 40, canvasH - 40);
    ctx.shadowColor = '#38F2FF';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#38F2FF';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, canvasW - 60, canvasH - 60);
    ctx.restore();
    drawSparkle(ctx, 64, 68, 18, '#38F2FF');
    drawSparkle(ctx, canvasW - 64, 68, 18, '#FF3EA5');
    drawSparkle(ctx, 64, canvasH - 72, 16, '#FF3EA5');
    drawSparkle(ctx, canvasW - 64, canvasH - 72, 18, '#38F2FF');
  } else if (input.frameId === 'newspaper') {
    ctx.strokeStyle = '#1C1915';
    ctx.lineWidth = 4;
    ctx.strokeRect(22, 22, canvasW - 44, canvasH - 44);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(30, 30, canvasW - 60, canvasH - 60);
  } else if (input.frameId === 'pine-brass') {
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 6;
    ctx.strokeRect(16, 16, canvasW - 32, canvasH - 32);
    ctx.strokeStyle = 'rgba(200, 155, 84, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, canvasW - 56, canvasH - 56);
  } else if (input.frameId === 'k-checkered') {
    drawSparkle(ctx, 62, 66, 16, '#FFD166', '#E09F3E');
    drawHeart(ctx, canvasW - 62, 68, 18, '#FF7EA8');
    drawHeart(ctx, 62, canvasH - 68, 16, '#FF7EA8');
    drawSparkle(ctx, canvasW - 62, canvasH - 68, 18, '#FFD166', '#E09F3E');
  } else if (input.frameId !== 'receipt') {
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, canvasW - 36, canvasH - 36);
  }

  // 3. Theme-specific header
  if (input.frameId === 'newspaper') {
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.font = '900 40px "Playfair Display", Georgia, "Times New Roman", serif';
    ctx.fillText('THE DAILY SNAP', canvasW / 2, 78);
    ctx.fillStyle = pal.muted;
    ctx.font = '700 16px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`SPECIAL EDITION  ·  UNIT 4-224  ·  ${input.stayDatesLabel || 'EST. 2026'}`, canvasW / 2, 106);
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(48, 118);
    ctx.lineTo(canvasW - 48, 118);
    ctx.stroke();
  } else if (input.frameId === 'receipt') {
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.font = '700 26px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('*** PHOTO BOOTH RECEIPT ***', canvasW / 2, 66);
    ctx.fillStyle = pal.muted;
    ctx.font = '600 18px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('CK TRANSIENT INN · UNIT 4-224', canvasW / 2, 96);
    ctx.fillText('------------------------------------------', canvasW / 2, 120);
  } else if (input.frameId === 'editorial-mag') {
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.font = '700 46px "Playfair Display", Georgia, "Times New Roman", serif';
    ctx.fillText('ATELIER', canvasW / 2, 82);
    ctx.fillStyle = pal.muted;
    ctx.font = '600 16px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ISSUE NO. 4-224   ·   LIMITED PRINT EDITION', canvasW / 2, 110);
  } else if (input.frameId === 'digicam-hud') {
    // Red REC indicator + timestamp + battery icon
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(68, 72, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.font = '700 24px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('REC', 88, 80);
    ctx.fillStyle = '#9CA3AF';
    ctx.font = '600 20px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('SP  00:04:22', 156, 80);

    // Battery icon on top-right
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 3;
    ctx.strokeRect(canvasW - 118, 56, 52, 26);
    ctx.fillStyle = '#34D399';
    ctx.fillRect(canvasW - 64, 63, 6, 12);
    ctx.fillRect(canvasW - 112, 61, 11, 16);
    ctx.fillRect(canvasW - 97, 61, 11, 16);
    ctx.fillRect(canvasW - 82, 61, 11, 16);
  } else if (input.frameId === 'coquette-bow') {
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.font = 'italic 700 32px "Playfair Display", Georgia, "Times New Roman", serif';
    ctx.fillText('sweet memories', canvasW / 2, 76);
    ctx.fillStyle = pal.muted;
    ctx.font = '600 17px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('CK STAY BOOTH  ♡  UNIT 4-224', canvasW / 2, 104);
  } else if (input.frameId === 'y2k-chrome') {
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.font = '900 28px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('★  CYBER SNAP 2000  ★', canvasW / 2, 74);
    ctx.fillStyle = pal.muted;
    ctx.font = '700 17px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('CK STUDIO · UNIT 4-224', canvasW / 2, 104);
  } else if (input.frameId === 'k-checkered') {
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.font = '800 28px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('LIFE CUTS · 4-224', canvasW / 2, 76);
    ctx.fillStyle = pal.muted;
    ctx.font = '600 17px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('CK SELF PHOTO STUDIO', canvasW / 2, 104);
  } else if (input.frameId === 'neon-disco') {
    ctx.save();
    ctx.shadowColor = '#FF3EA5';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = '800 28px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('AFTER HOURS BOOTH', canvasW / 2, 76);
    ctx.restore();
    ctx.fillStyle = '#38F2FF';
    ctx.textAlign = 'center';
    ctx.font = '700 17px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('CK TRANSIENT INN · UNIT 4-224', canvasW / 2, 104);
  } else if (input.frameId === 'minimal-white') {
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.font = '700 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('CK  ·  UNIT 4-224', canvasW / 2, 84);
  } else if (input.frameId === 'scrapbook-tape') {
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.font = 'italic 700 30px "Playfair Display", Georgia, "Times New Roman", serif';
    ctx.fillText('Our Little Journal', canvasW / 2, 76);
    ctx.fillStyle = pal.muted;
    ctx.font = '600 17px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('CK UNIT 4-224 · STAY ARCHIVE', canvasW / 2, 104);
  } else {
    // Classic CK Pine & Brass and 35mm Film header
    drawCkMark(ctx, 92, 74, 58, pal.gable, pal.ck);
    ctx.fillStyle = pal.text;
    ctx.font = '800 26px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CK TRANSIENT INN', 136, 70);
    ctx.fillStyle = pal.muted;
    ctx.font = '600 21px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(
      input.frameId === 'film-35mm' ? 'KODAK 400 · UNIT 4-224' : 'UNIT 4-224 · BAGUIO CITY',
      136,
      102
    );
  }

  const now = new Date();
  const ccdDateText = `'${String(now.getFullYear()).slice(-2)} ${String(now.getMonth() + 1).padStart(2, '0')} ${String(now.getDate()).padStart(2, '0')}`;

  // 4. Draw photo slots
  for (let i = 0; i < rects.length; i++) {
    const slotRect = rects[i];
    const source = input.slots[i] ?? null;
    const slotCanvas = document.createElement('canvas');
    slotCanvas.width = slotRect.w;
    slotCanvas.height = slotRect.h;
    const tctx = slotCanvas.getContext('2d');
    if (tctx) {
      if (source) {
        const sw = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
        const sh = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
        drawCoverImage(tctx, source, sw, sh, 0, 0, slotRect.w, slotRect.h);
        applyBeautyPass(tctx, slotRect.w, slotRect.h, input.beauty);
        applySlotFilter(tctx, slotRect.w, slotRect.h, input.filterId, ccdDateText);
      } else {
        drawEmptySlotPlaceholder(tctx, slotRect.w, slotRect.h, i, pal.isDark);
      }

      ctx.save();
      if (pal.slotRadius > 0 && typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(slotRect.x, slotRect.y, slotRect.w, slotRect.h, pal.slotRadius);
        ctx.clip();
      }
      ctx.drawImage(slotCanvas, slotRect.x, slotRect.y);
      ctx.restore();
    }

    // Slot border / overlay accents
    if (input.frameId === 'digicam-hud') {
      // Viewfinder corner brackets
      const br = 22;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(slotRect.x + 12, slotRect.y + 12 + br);
      ctx.lineTo(slotRect.x + 12, slotRect.y + 12);
      ctx.lineTo(slotRect.x + 12 + br, slotRect.y + 12);

      ctx.moveTo(slotRect.x + slotRect.w - 12 - br, slotRect.y + 12);
      ctx.lineTo(slotRect.x + slotRect.w - 12, slotRect.y + 12);
      ctx.lineTo(slotRect.x + slotRect.w - 12, slotRect.y + 12 + br);

      ctx.moveTo(slotRect.x + 12, slotRect.y + slotRect.h - 12 - br);
      ctx.lineTo(slotRect.x + 12, slotRect.y + slotRect.h - 12);
      ctx.lineTo(slotRect.x + 12 + br, slotRect.y + slotRect.h - 12);

      ctx.moveTo(slotRect.x + slotRect.w - 12 - br, slotRect.y + slotRect.h - 12);
      ctx.lineTo(slotRect.x + slotRect.w - 12, slotRect.y + slotRect.h - 12);
      ctx.lineTo(slotRect.x + slotRect.w - 12, slotRect.y + slotRect.h - 12 - br);
      ctx.stroke();
    } else if (input.frameId === 'scrapbook-tape') {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 10;
      ctx.strokeRect(slotRect.x, slotRect.y, slotRect.w, slotRect.h);
      const tapeColor = i % 2 === 0 ? 'rgba(240, 165, 185, 0.72)' : 'rgba(154, 206, 184, 0.72)';
      drawWashiTape(ctx, slotRect.x + 28, slotRect.y + 6, -0.45, tapeColor);
      drawWashiTape(ctx, slotRect.x + slotRect.w - 28, slotRect.y + 6, 0.45, tapeColor);
    } else if (pal.slotRadius > 0 && typeof ctx.roundRect === 'function') {
      ctx.strokeStyle = pal.innerBorder;
      ctx.lineWidth = input.frameId === 'k-checkered' ? 6 : 3;
      ctx.beginPath();
      ctx.roundRect(slotRect.x, slotRect.y, slotRect.w, slotRect.h, pal.slotRadius);
      ctx.stroke();
    } else {
      ctx.strokeStyle = pal.innerBorder;
      ctx.lineWidth = input.frameId === 'minimal-white' ? 1.5 : 3;
      ctx.strokeRect(slotRect.x, slotRect.y, slotRect.w, slotRect.h);
    }
  }

  // 5. Footer
  const lastRect = rects[rects.length - 1];
  const capY = lastRect.y + lastRect.h + 66;
  const captionText = (input.caption.trim() || 'Good Times').slice(0, 36);

  ctx.fillStyle = pal.text;
  ctx.textAlign = 'center';
  if (input.frameId === 'newspaper' || input.frameId === 'editorial-mag') {
    ctx.font = '700 34px Georgia, "Times New Roman", serif';
  } else if (input.frameId === 'coquette-bow' || input.frameId === 'scrapbook-tape') {
    ctx.font = 'italic 700 36px Georgia, "Times New Roman", serif';
  } else if (input.frameId === 'receipt' || input.frameId === 'digicam-hud') {
    ctx.font = '700 28px ui-monospace, SFMono-Regular, Menlo, monospace';
  } else {
    ctx.font = '700 34px -apple-system, BlinkMacSystemFont, sans-serif';
  }
  ctx.fillText(captionText, canvasW / 2, capY);

  const subParts: string[] = [];
  if (input.guestName.trim()) subParts.push(input.guestName.trim());
  if (input.stamps.dates && input.stayDatesLabel) subParts.push(input.stayDatesLabel);
  ctx.fillStyle = pal.muted;
  ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(subParts.join(' · ') || 'CK TRANSIENT INN · UNIT 4-224', canvasW / 2, capY + 38);

  // Receipt / Magazine barcode accent
  if (input.frameId === 'receipt') {
    drawBarcode(ctx, canvasW / 2 - 140, capY + 58, 280, 44, pal.text);
    ctx.fillStyle = pal.muted;
    ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`QTY ${rects.length}   ·   TOTAL: PRICELESS   ·   THANK YOU`, canvasW / 2, capY + 124);
  } else if (input.frameId === 'editorial-mag') {
    drawBarcode(ctx, 56, canvasH - 96, 128, 42, pal.text);
  }

  // Optional stamp pill (skip overlap on receipt barcode)
  const pills: string[] = [];
  if (input.stamps.temp) pills.push('16°C SWEATER WEATHER');
  if (input.stamps.elev) pills.push('ELEV. 1,540M');
  if (pills.length > 0 && input.frameId !== 'receipt') {
    ctx.font = '700 20px -apple-system, BlinkMacSystemFont, sans-serif';
    const pillText = pills.join('  ·  ');
    const tw = ctx.measureText(pillText).width + 44;
    const px = (canvasW - tw) / 2;
    const py = capY + 64;
    ctx.fillStyle = pal.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(24, 24, 27, 0.06)';
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(px, py, tw, 46, 23);
    } else {
      ctx.rect(px, py, tw, 46);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'center';
    ctx.fillText(pillText, canvasW / 2, py + 30);
  }

  // Optional Album QR stamp (bottom-left margin, shifted clear of editorial-mag barcode)
  if (input.stamps.qr) {
    const rawUrl = (input.qrUrl || 'https://cktransientinn.tech/booth').trim().slice(0, 100);
    try {
      const matrix = generateQrMatrix(rawUrl);
      const matrixSize = matrix.length;
      const qrSize = 74;
      const pad = 6;
      const cardW = qrSize + pad * 2;
      const cardH = qrSize + pad * 2 + 14;
      const qx =
        input.frameId === 'editorial-mag'
          ? input.stamps.seal
            ? 198
            : canvasW - cardW - 44
          : 44;
      const qy = canvasH - cardH - 26;

      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(qx, qy, cardW, cardH, 8);
      } else {
        ctx.rect(qx, qy, cardW, cardH);
      }
      ctx.fill();
      ctx.strokeStyle = 'rgba(24, 24, 27, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const cell = qrSize / matrixSize;
      ctx.fillStyle = '#111113';
      for (let r = 0; r < matrixSize; r++) {
        for (let c = 0; c < matrixSize; c++) {
          if (matrix[r][c]) {
            ctx.fillRect(qx + pad + c * cell, qy + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      }
      ctx.fillStyle = '#27272A';
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SCAN ALBUM', qx + cardW / 2, qy + cardH - 4);
      ctx.restore();
    } catch {
      // Ignore QR overflow if a custom URL exceeds ECC-M v6 capacity
    }
  }

  // Optional Unit 4-224 stamp seal
  if (input.stamps.seal) {
    ctx.save();
    ctx.translate(canvasW - 88, canvasH - 84);
    ctx.rotate(-0.14);
    const sealColor =
      input.frameId === 'pine-brass' || input.frameId === 'film-35mm'
        ? '#C89B54'
        : pal.accent;
    ctx.strokeStyle = sealColor;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = sealColor;
    ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('4-224', 0, 7);
    ctx.restore();
  }

  // 6. Optional Sticker / Stamp Pack overlay
  drawStickerPack(ctx, canvasW, canvasH, rects, input.stickerPackId, pal);
}

export function composeBoothCanvas(
  canvas: HTMLCanvasElement,
  input: ComposeBoothStripInput
): void {
  composeBoothBaseCanvas(canvas, input);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  drawCustomOverlays(ctx, canvas.width, canvas.height, input.doodleStrokes, input.placedStickers);
}

export type BoothExportFormat = 'standard' | 'story-9x16' | 'print-4r' | 'phone-case';

export const BOOTH_EXPORT_FORMATS: Array<{ id: BoothExportFormat; label: string; hint: string }> = [
  { id: 'standard', label: 'Original', hint: 'Exact strip/frame' },
  { id: 'story-9x16', label: 'IG Story 9:16', hint: '1080×1920' },
  { id: 'print-4r', label: '4R Print Sheet', hint: '2x strips / 4×6' },
  { id: 'phone-case', label: 'Phone Case', hint: '2x mini cut-outs' },
];

export function buildExportCanvas(
  source: HTMLCanvasElement,
  format: BoothExportFormat,
  layout: BoothLayout
): HTMLCanvasElement {
  if (format === 'standard') return source;

  const out = document.createElement('canvas');
  if (format === 'story-9x16') {
    out.width = 1080;
    out.height = 1920;
    const ctx = out.getContext('2d');
    if (!ctx) return source;

    const grad = ctx.createLinearGradient(0, 0, out.width, out.height);
    grad.addColorStop(0, '#161A18');
    grad.addColorStop(0.5, '#1E332B');
    grad.addColorStop(1, '#121514');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, out.width, out.height);

    const maxW = 900;
    const maxH = 1600;
    const scale = Math.min(maxW / source.width, maxH / source.height);
    const dw = Math.round(source.width * scale);
    const dh = Math.round(source.height * scale);
    const dx = Math.round((out.width - dw) / 2);
    const dy = Math.round((out.height - dh) / 2) - 24;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.48)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 18;
    ctx.drawImage(source, dx, dy, dw, dh);
    ctx.restore();

    ctx.fillStyle = 'rgba(250, 246, 238, 0.65)';
    ctx.font = '700 22px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CK TRANSIENT INN · UNIT 4-224 · BAGUIO', out.width / 2, out.height - 64);
    return out;
  }

  if (format === 'phone-case') {
    out.width = 1200;
    out.height = 1800;
    const ctx = out.getContext('2d');
    if (!ctx) return source;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);

    const targetW = 410;
    const targetH = 1040;
    const scale = Math.min(targetW / source.width, targetH / source.height);
    const dw = Math.round(source.width * scale);
    const dh = Math.round(source.height * scale);
    const gap = 96;
    const totalW = dw * 2 + gap;
    const startX = Math.round((out.width - totalW) / 2);
    const startY = Math.round((out.height - dh) / 2) - 24;

    const positions = [startX, startX + dw + gap];
    for (const x of positions) {
      ctx.drawImage(source, x, startY, dw, dh);
      ctx.save();
      ctx.strokeStyle = 'rgba(24, 24, 27, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.strokeRect(x - 10, startY - 10, dw + 20, dh + 20);
      ctx.restore();
    }

    ctx.fillStyle = '#71717A';
    ctx.font = '700 20px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('✂ CUT ALONG DASHED LINES FOR CLEAR PHONE CASE · 4R SHEET', out.width / 2, out.height - 76);
    return out;
  }

  out.width = 1200;
  out.height = 1800;
  const ctx = out.getContext('2d');
  if (!ctx) return source;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);

  if (layout === 'strip') {
    const padX = 28;
    const padY = 40;
    const halfW = out.width / 2;
    const availW = halfW - padX * 2;
    const availH = out.height - padY * 2;
    const scale = Math.min(availW / source.width, availH / source.height);
    const dw = Math.round(source.width * scale);
    const dh = Math.round(source.height * scale);
    const dy = Math.round((out.height - dh) / 2);
    const leftX = Math.round((halfW - dw) / 2);
    const rightX = Math.round(halfW + (halfW - dw) / 2);

    ctx.drawImage(source, leftX, dy, dw, dh);
    ctx.drawImage(source, rightX, dy, dw, dh);

    ctx.save();
    ctx.strokeStyle = 'rgba(24, 24, 27, 0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(halfW, 24);
    ctx.lineTo(halfW, out.height - 24);
    ctx.stroke();
    ctx.restore();
  } else {
    const pad = 48;
    const scale = Math.min((out.width - pad * 2) / source.width, (out.height - pad * 2) / source.height);
    const dw = Math.round(source.width * scale);
    const dh = Math.round(source.height * scale);
    ctx.drawImage(source, Math.round((out.width - dw) / 2), Math.round((out.height - dh) / 2), dw, dh);
  }
  return out;
}

export function loadImageFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode selected photo.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Could not read selected photo.'));
    reader.readAsDataURL(file);
  });
}

export function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Failed to export image.'));
        else resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}
