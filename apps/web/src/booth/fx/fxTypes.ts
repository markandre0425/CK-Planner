export type BoothWarpId =
  | 'none'
  | 'fisheye'
  | 'bulge'
  | 'mirror-lr'
  | 'kaleidoscope'
  | 'time-warp';

export type BoothRetroId =
  | 'none'
  | 'y2k-vhs'
  | 'kirakira'
  | 'light-leak'
  | 'comic'
  | 'thermal'
  | 'night-vision'
  | 'portrait-blur'
  | 'pro-mist';

export type BoothParticleId =
  | 'none'
  | 'baguio-mist'
  | 'hearts'
  | 'confetti'
  | 'sakura'
  | 'golden-bokeh';

export type BoothFaceArId =
  | 'none'
  | 'sunglasses'
  | 'dog-ears'
  | 'pine-crown'
  | 'blush-freckles'
  | 'heart-eyes'
  | 'party-hat';

export type BoothLensCategory = 'all' | 'face-ar' | 'warps' | 'retro' | 'vibes';

export interface BoothFxState {
  warpId: BoothWarpId;
  retroId: BoothRetroId;
  particleId: BoothParticleId;
  faceArId: BoothFaceArId;
}

export const DEFAULT_BOOTH_FX_STATE: BoothFxState = {
  warpId: 'none',
  retroId: 'none',
  particleId: 'none',
  faceArId: 'none',
};

export interface BoothLensItem {
  id: string;
  label: string;
  badge: string;
  category: Exclude<BoothLensCategory, 'all'>;
  kind: 'warp' | 'retro' | 'particle' | 'face-ar';
  value: string;
  swatch: string;
}

export const BOOTH_LENS_CATALOG: BoothLensItem[] = [
  // Face AR (Phase 2 — lazy-loaded MediaPipe)
  {
    id: 'ar-sunglasses',
    label: 'Shades',
    badge: '🕶️',
    category: 'face-ar',
    kind: 'face-ar',
    value: 'sunglasses',
    swatch: 'linear-gradient(135deg,#1e293b,#c89b54)',
  },
  {
    id: 'ar-dog-ears',
    label: 'Puppy',
    badge: '🐶',
    category: 'face-ar',
    kind: 'face-ar',
    value: 'dog-ears',
    swatch: 'linear-gradient(135deg,#d97706,#fef3c7)',
  },
  {
    id: 'ar-pine-crown',
    label: 'Pine Crown',
    badge: '🌲',
    category: 'face-ar',
    kind: 'face-ar',
    value: 'pine-crown',
    swatch: 'linear-gradient(135deg,#1e4d3b,#e11d48)',
  },
  {
    id: 'ar-blush-freckles',
    label: 'Blush',
    badge: '🌸',
    category: 'face-ar',
    kind: 'face-ar',
    value: 'blush-freckles',
    swatch: 'linear-gradient(135deg,#fda4af,#fff1f2)',
  },
  {
    id: 'ar-heart-eyes',
    label: 'Heart Eyes',
    badge: '😍',
    category: 'face-ar',
    kind: 'face-ar',
    value: 'heart-eyes',
    swatch: 'linear-gradient(135deg,#ec4899,#fb7185)',
  },
  {
    id: 'ar-party-hat',
    label: 'Party Hat',
    badge: '🥳',
    category: 'face-ar',
    kind: 'face-ar',
    value: 'party-hat',
    swatch: 'linear-gradient(135deg,#c89b54,#1e4d3b)',
  },

  // Viral Warps & Time-Warp Scan
  {
    id: 'warp-fisheye',
    label: '0.5x Wide',
    badge: '🐟',
    category: 'warps',
    kind: 'warp',
    value: 'fisheye',
    swatch: 'linear-gradient(135deg,#0284c7,#38bdf8)',
  },
  {
    id: 'warp-bulge',
    label: 'Big Head',
    badge: '🎈',
    category: 'warps',
    kind: 'warp',
    value: 'bulge',
    swatch: 'linear-gradient(135deg,#f97316,#facc15)',
  },
  {
    id: 'warp-mirror',
    label: 'Mirror',
    badge: '🪞',
    category: 'warps',
    kind: 'warp',
    value: 'mirror-lr',
    swatch: 'linear-gradient(135deg,#6366f1,#a855f7)',
  },
  {
    id: 'warp-kaleidoscope',
    label: '4x Prism',
    badge: '🔮',
    category: 'warps',
    kind: 'warp',
    value: 'kaleidoscope',
    swatch: 'linear-gradient(135deg,#8b5cf6,#ec4899)',
  },
  {
    id: 'warp-time-warp',
    label: 'Time Warp',
    badge: '⚡',
    category: 'warps',
    kind: 'warp',
    value: 'time-warp',
    swatch: 'linear-gradient(135deg,#06b6d4,#0ea5e9)',
  },

  // Retro & Viral Aesthetic FX
  {
    id: 'retro-y2k-vhs',
    label: 'Y2K VHS',
    badge: '📼',
    category: 'retro',
    kind: 'retro',
    value: 'y2k-vhs',
    swatch: 'linear-gradient(135deg,#18181b,#ef4444)',
  },
  {
    id: 'retro-kirakira',
    label: 'Kirakira',
    badge: '✨',
    category: 'retro',
    kind: 'retro',
    value: 'kirakira',
    swatch: 'linear-gradient(135deg,#f59e0b,#fef08a)',
  },
  {
    id: 'retro-light-leak',
    label: 'Light Leak',
    badge: '🎞️',
    category: 'retro',
    kind: 'retro',
    value: 'light-leak',
    swatch: 'linear-gradient(135deg,#ff6b35,#ff2a6d)',
  },
  {
    id: 'retro-comic',
    label: 'Comic Pop',
    badge: '💥',
    category: 'retro',
    kind: 'retro',
    value: 'comic',
    swatch: 'linear-gradient(135deg,#facc15,#ef4444)',
  },
  {
    id: 'retro-thermal',
    label: 'Thermal',
    badge: '🌡️',
    category: 'retro',
    kind: 'retro',
    value: 'thermal',
    swatch: 'linear-gradient(135deg,#3b0764,#ef4444,#fde047)',
  },
  {
    id: 'retro-night-vision',
    label: 'Night Cam',
    badge: '🌙',
    category: 'retro',
    kind: 'retro',
    value: 'night-vision',
    swatch: 'linear-gradient(135deg,#052e16,#22c55e)',
  },

  // Live Atmosphere / Particle Vibes
  {
    id: 'vibe-baguio-mist',
    label: 'Baguio Fog',
    badge: '❄️',
    category: 'vibes',
    kind: 'particle',
    value: 'baguio-mist',
    swatch: 'linear-gradient(135deg,#1e4d3b,#cbd5e1)',
  },
  {
    id: 'vibe-hearts',
    label: 'Hearts',
    badge: '💖',
    category: 'vibes',
    kind: 'particle',
    value: 'hearts',
    swatch: 'linear-gradient(135deg,#f43f5e,#fbcfe8)',
  },
  {
    id: 'vibe-confetti',
    label: 'Confetti',
    badge: '🎉',
    category: 'vibes',
    kind: 'particle',
    value: 'confetti',
    swatch: 'linear-gradient(135deg,#f59e0b,#10b981,#6366f1)',
  },
  {
    id: 'vibe-sakura',
    label: 'Sakura',
    badge: '🌺',
    category: 'vibes',
    kind: 'particle',
    value: 'sakura',
    swatch: 'linear-gradient(135deg,#f9a8d4,#ffe4e6)',
  },
  {
    id: 'vibe-golden-bokeh',
    label: 'Bokeh Glow',
    badge: '🌟',
    category: 'vibes',
    kind: 'particle',
    value: 'golden-bokeh',
    swatch: 'linear-gradient(135deg,#78350f,#fde68a)',
  },
  {
    id: 'opt-portrait-blur',
    label: 'Portrait Blur',
    badge: '📷',
    category: 'vibes',
    kind: 'retro',
    value: 'portrait-blur',
    swatch: 'linear-gradient(135deg,#0f172a,#64748b)',
  },
  {
    id: 'opt-pro-mist',
    label: 'Dream Mist',
    badge: '🌫️',
    category: 'vibes',
    kind: 'retro',
    value: 'pro-mist',
    swatch: 'linear-gradient(135deg,#f5d0fe,#fef3c7)',
  },
];

export function hasActiveFx(state: BoothFxState): boolean {
  return (
    state.warpId !== 'none' ||
    state.retroId !== 'none' ||
    state.particleId !== 'none' ||
    state.faceArId !== 'none'
  );
}
