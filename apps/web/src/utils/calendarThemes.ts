import type { CSSProperties } from 'react';

export type CalendarThemeId =
  | 'obsidian'
  | 'botanical'
  | 'academia'
  | 'pastel'
  | 'mocha'
  | 'cottagecore'
  | 'sakura'
  | 'lavender'
  | 'celestial'
  | 'retro'
  | 'new-year'
  | 'panagbenga'
  | 'valentines'
  | 'summer'
  | 'coastal'
  | 'independence'
  | 'baguio-pine'
  | 'autumn'
  | 'halloween'
  | 'winter'
  | 'christmas';

export type CalendarThemeSelection = 'auto' | CalendarThemeId;
export type CalendarThemeGroup = 'auto' | 'aesthetic' | 'seasonal';
export type CalendarArtMode = 'watermark' | 'full';

export interface UnitThemePalette {
  pageBg: string;
  pageFg: string;
  mutedFg: string;
  cardBg: string;
  surfaceMuted: string;
  cardBorder: string;
  cellVacant: string;
  cellOccupied: string;
  cellBlank: string;
  cellBorder: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  artBg: string;
}

export interface UnitThemeConfig {
  id: CalendarThemeId;
  group: Exclude<CalendarThemeGroup, 'auto'>;
  label: string;
  tag: string;
  isLight: boolean;
  fontClass: string;
  paperClass: string;
  swatches: [string, string, string];
  focusRing: string;
  inOutBadge: string;
  motifColor: string;
  palette: UnitThemePalette;
  cssVars: CSSProperties;
}

export interface CalendarThemeOption {
  value: CalendarThemeSelection;
  label: string;
  group: CalendarThemeGroup;
  swatches: [string, string, string];
}

export interface PhCalendarEvent {
  label: string;
  isHoliday: boolean;
}

function vars(map: Record<`--${string}`, string>): CSSProperties {
  return map as unknown as CSSProperties;
}

function hexToRgb(hex: string): string {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '0 0 0';
  const red = parseInt(clean.slice(0, 2), 16);
  const green = parseInt(clean.slice(2, 4), 16);
  const blue = parseInt(clean.slice(4, 6), 16);
  return `${red} ${green} ${blue}`;
}

export function hexToRgba(hexColor: string, alpha: number): string {
  const cleanHex = hexColor.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleanHex)) return hexColor;
  const red = parseInt(cleanHex.slice(0, 2), 16);
  const green = parseInt(cleanHex.slice(2, 4), 16);
  const blue = parseInt(cleanHex.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

interface PaletteInput {
  id: CalendarThemeId;
  group: Exclude<CalendarThemeGroup, 'auto'>;
  label: string;
  tag: string;
  isLight: boolean;
  fontClass: string;
  paperClass?: string;
  swatches: [string, string, string];
  pageBg: string;
  pageFg: string;
  mutedFg: string;
  cardBg: string;
  surfaceMuted: string;
  cardBorder: string;
  cellVacant: string;
  cellOccupied: string;
  cellBlank: string;
  cellBorder: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  scrim: string;
  artBg: string;
  focusRing: string;
  motifColor: string;
}

function defineTheme(p: PaletteInput): UnitThemeConfig {
  return {
    id: p.id,
    group: p.group,
    label: p.label,
    tag: p.tag,
    isLight: p.isLight,
    fontClass: p.fontClass,
    paperClass: p.paperClass || '',
    swatches: p.swatches,
    focusRing: p.focusRing,
    inOutBadge: p.isLight ? 'bg-black/10 text-current' : 'bg-black/30 text-current',
    motifColor: p.motifColor,
    palette: {
      pageBg: p.pageBg,
      pageFg: p.pageFg,
      mutedFg: p.mutedFg,
      cardBg: p.cardBg,
      surfaceMuted: p.surfaceMuted,
      cardBorder: p.cardBorder,
      cellVacant: p.cellVacant,
      cellOccupied: p.cellOccupied,
      cellBlank: p.cellBlank,
      cellBorder: p.cellBorder,
      accent: p.accent,
      accentText: p.accentText,
      accentSoft: p.accentSoft,
      artBg: p.artBg,
    },
    cssVars: vars({
      '--unit-bg': p.pageBg,
      '--unit-fg': p.pageFg,
      '--unit-muted': p.mutedFg,
      '--unit-surface': p.cardBg,
      '--unit-surface-muted': p.surfaceMuted,
      '--unit-border': p.cardBorder,
      '--unit-cell-vacant': p.cellVacant,
      '--unit-cell-vacant-rgb': hexToRgb(p.cellVacant),
      '--unit-cell-occupied': p.cellOccupied,
      '--unit-cell-occupied-rgb': hexToRgb(p.cellOccupied),
      '--unit-cell-blank': p.cellBlank,
      '--unit-cell-blank-rgb': hexToRgb(p.cellBlank),
      '--unit-cell-border': p.cellBorder,
      '--unit-accent': p.accent,
      '--unit-accent-text': p.accentText,
      '--unit-accent-soft': p.accentSoft,
      '--unit-scrim': p.scrim,
      '--unit-art-bg': p.artBg,
      '--accent': p.accent,
    }),
  };
}

const THEMES: Record<CalendarThemeId, UnitThemeConfig> = {
  obsidian: defineTheme({
    id: 'obsidian',
    group: 'aesthetic',
    label: 'Obsidian · Unit Photo',
    tag: 'Unit 4-224',
    isLight: false,
    fontClass: 'ff-clean',
    swatches: ['#09090b', '#18181b', '#10b981'],
    pageBg: '#09090b',
    pageFg: '#fafafa',
    mutedFg: '#a1a1aa',
    cardBg: '#111113',
    surfaceMuted: '#18181b',
    cardBorder: '#27272a',
    cellVacant: '#0b0b0e',
    cellOccupied: '#18181c',
    cellBlank: '#09090c',
    cellBorder: '#27272a',
    accent: '#10b981',
    accentText: '#34d399',
    accentSoft: 'rgba(16, 185, 129, 0.14)',
    scrim: 'rgba(9, 9, 11, 0.56)',
    artBg: '#111113',
    focusRing: 'focus-visible:ring-emerald-500 focus-visible:border-emerald-500',
    motifColor: 'text-emerald-400',
  }),
  botanical: defineTheme({
    id: 'botanical',
    group: 'aesthetic',
    label: 'Cozy Botanical',
    tag: 'Cozy Botanical',
    isLight: true,
    fontClass: 'ff-cormorant',
    paperClass: 'paper-dots-light',
    swatches: ['#f6f2e9', '#4a6b53', '#b86b4b'],
    pageBg: '#f6f2e9',
    pageFg: '#272924',
    mutedFg: '#5e6357',
    cardBg: '#fcfaf5',
    surfaceMuted: '#f0eadc',
    cardBorder: '#dfd7c8',
    cellVacant: '#faf7f0',
    cellOccupied: '#eef3ea',
    cellBlank: '#f3eee4',
    cellBorder: '#e2dacb',
    accent: '#4a6b53',
    accentText: '#395741',
    accentSoft: 'rgba(74, 107, 83, 0.14)',
    scrim: 'rgba(246, 242, 233, 0.42)',
    artBg: '#f6f2e9',
    focusRing: 'focus-visible:ring-emerald-700 focus-visible:border-emerald-700',
    motifColor: 'text-emerald-800',
  }),
  academia: defineTheme({
    id: 'academia',
    group: 'aesthetic',
    label: 'Dark Academia',
    tag: 'Dark Academia',
    isLight: false,
    fontClass: 'ff-cormorant',
    paperClass: 'paper-graph-dark',
    swatches: ['#181410', '#2b221a', '#d4a853'],
    pageBg: '#181410',
    pageFg: '#f4ede1',
    mutedFg: '#c0b29b',
    cardBg: '#201a14',
    surfaceMuted: '#2b221a',
    cardBorder: '#3d3124',
    cellVacant: '#1b1611',
    cellOccupied: '#292119',
    cellBlank: '#15110d',
    cellBorder: '#3b2f23',
    accent: '#d4a853',
    accentText: '#e6c278',
    accentSoft: 'rgba(212, 168, 83, 0.16)',
    scrim: 'rgba(34, 24, 18, 0.48)',
    artBg: '#2e2219',
    focusRing: 'focus-visible:ring-amber-400 focus-visible:border-amber-400',
    motifColor: 'text-amber-300',
  }),
  pastel: defineTheme({
    id: 'pastel',
    group: 'aesthetic',
    label: 'Soft Pastel',
    tag: 'Soft Pastel',
    isLight: true,
    fontClass: 'ff-playfair',
    paperClass: 'paper-linen-light',
    swatches: ['#fdf7fa', '#e8c5d8', '#8b5cf6'],
    pageBg: '#fdf7fa',
    pageFg: '#2e2230',
    mutedFg: '#6b586e',
    cardBg: '#ffffff',
    surfaceMuted: '#f7ecf2',
    cardBorder: '#ecdbe4',
    cellVacant: '#fefbfc',
    cellOccupied: '#f8eff6',
    cellBlank: '#faf2f6',
    cellBorder: '#eedde7',
    accent: '#9333ea',
    accentText: '#7e22ce',
    accentSoft: 'rgba(147, 51, 234, 0.12)',
    scrim: 'rgba(253, 247, 250, 0.42)',
    artBg: '#fbf3f6',
    focusRing: 'focus-visible:ring-purple-600 focus-visible:border-purple-600',
    motifColor: 'text-purple-700',
  }),
  mocha: defineTheme({
    id: 'mocha',
    group: 'aesthetic',
    label: 'Minimal Mocha',
    tag: 'Minimal Mocha',
    isLight: true,
    fontClass: 'ff-clean',
    paperClass: 'paper-dots-light',
    swatches: ['#f3ece3', '#a08672', '#5d4b3e'],
    pageBg: '#f3ece3',
    pageFg: '#2f2620',
    mutedFg: '#67594b',
    cardBg: '#faf6f0',
    surfaceMuted: '#eee4d6',
    cardBorder: '#dfd3c4',
    cellVacant: '#fbf8f3',
    cellOccupied: '#efe5d8',
    cellBlank: '#f0e8dd',
    cellBorder: '#e1d6c6',
    accent: '#8a6a52',
    accentText: '#6b4f3a',
    accentSoft: 'rgba(138, 106, 82, 0.14)',
    scrim: 'rgba(248, 244, 236, 0.40)',
    artBg: '#f8f4ec',
    focusRing: 'focus-visible:ring-amber-800 focus-visible:border-amber-800',
    motifColor: 'text-amber-900',
  }),
  cottagecore: defineTheme({
    id: 'cottagecore',
    group: 'aesthetic',
    label: 'Cottagecore Meadow',
    tag: 'Cottagecore',
    isLight: true,
    fontClass: 'ff-caveat',
    paperClass: 'paper-linen-light',
    swatches: ['#f7f4e6', '#8aa26b', '#e8b93a'],
    pageBg: '#f7f4e6',
    pageFg: '#2b3023',
    mutedFg: '#5d664f',
    cardBg: '#fdfbf0',
    surfaceMuted: '#f0edd8',
    cardBorder: '#dfdcc0',
    cellVacant: '#fefdf5',
    cellOccupied: '#eef2de',
    cellBlank: '#f3f0dc',
    cellBorder: '#e3dfc3',
    accent: '#6f8f4c',
    accentText: '#4c6530',
    accentSoft: 'rgba(111, 143, 76, 0.15)',
    scrim: 'rgba(248, 246, 235, 0.40)',
    artBg: '#f8f6eb',
    focusRing: 'focus-visible:ring-lime-700 focus-visible:border-lime-700',
    motifColor: 'text-lime-800',
  }),
  sakura: defineTheme({
    id: 'sakura',
    group: 'aesthetic',
    label: 'Sakura Spring',
    tag: 'Sakura Spring',
    isLight: true,
    fontClass: 'ff-playfair',
    paperClass: 'paper-dots-light',
    swatches: ['#fff5f7', '#f4a6c0', '#7aa874'],
    pageBg: '#fff5f7',
    pageFg: '#35222a',
    mutedFg: '#70535e',
    cardBg: '#fffafb',
    surfaceMuted: '#fbeaf0',
    cardBorder: '#f5d9e2',
    cellVacant: '#fffcfd',
    cellOccupied: '#fdeef3',
    cellBlank: '#fbeef2',
    cellBorder: '#f6dce5',
    accent: '#d9648f',
    accentText: '#b43d6a',
    accentSoft: 'rgba(217, 100, 143, 0.13)',
    scrim: 'rgba(255, 250, 251, 0.42)',
    artBg: '#fbe6ee',
    focusRing: 'focus-visible:ring-pink-600 focus-visible:border-pink-600',
    motifColor: 'text-pink-600',
  }),
  lavender: defineTheme({
    id: 'lavender',
    group: 'aesthetic',
    label: 'Lavender Dream',
    tag: 'Lavender Dream',
    isLight: true,
    fontClass: 'ff-playfair',
    paperClass: 'paper-linen-light',
    swatches: ['#f6f2fb', '#a58be0', '#5f4b8b'],
    pageBg: '#f6f2fb',
    pageFg: '#2a2238',
    mutedFg: '#605579',
    cardBg: '#fcfaff',
    surfaceMuted: '#efe8fa',
    cardBorder: '#e1d8f0',
    cellVacant: '#fdfcff',
    cellOccupied: '#efe9fa',
    cellBlank: '#f1ecf8',
    cellBorder: '#e3dbf1',
    accent: '#7c5cc4',
    accentText: '#5f3fa6',
    accentSoft: 'rgba(124, 92, 196, 0.13)',
    scrim: 'rgba(252, 250, 255, 0.42)',
    artBg: '#ebe3f7',
    focusRing: 'focus-visible:ring-violet-600 focus-visible:border-violet-600',
    motifColor: 'text-violet-700',
  }),
  celestial: defineTheme({
    id: 'celestial',
    group: 'aesthetic',
    label: 'Celestial Night',
    tag: 'Celestial Night',
    isLight: true,
    fontClass: 'ff-cormorant',
    paperClass: 'paper-linen-light',
    swatches: ['#f3f5f8', '#1e2c54', '#c99a32'],
    pageBg: '#f1f3f8',
    pageFg: '#19213a',
    mutedFg: '#4c5778',
    cardBg: '#fafbfd',
    surfaceMuted: '#e9edf6',
    cardBorder: '#d6dce9',
    cellVacant: '#f8f9fc',
    cellOccupied: '#e6ebf7',
    cellBlank: '#eceff5',
    cellBorder: '#d9dfeb',
    accent: '#1e3a8a',
    accentText: '#1e3a8a',
    accentSoft: 'rgba(30, 58, 138, 0.12)',
    scrim: 'rgba(243, 245, 248, 0.45)',
    artBg: '#f3f5f8',
    focusRing: 'focus-visible:ring-blue-800 focus-visible:border-blue-800',
    motifColor: 'text-blue-900',
  }),
  retro: defineTheme({
    id: 'retro',
    group: 'aesthetic',
    label: 'Retro Checker',
    tag: 'Retro Checker',
    isLight: true,
    fontClass: 'ff-fraunces',
    paperClass: 'paper-checker',
    swatches: ['#fff8e6', '#ff8fb1', '#7ad7c1'],
    pageBg: '#fff8e6',
    pageFg: '#2d2438',
    mutedFg: '#63566e',
    cardBg: '#fffdf4',
    surfaceMuted: '#faeed4',
    cardBorder: '#e8d2b2',
    cellVacant: '#fffef9',
    cellOccupied: '#ffeef3',
    cellBlank: '#fbf1dd',
    cellBorder: '#edd9bc',
    accent: '#e8508a',
    accentText: '#c02a68',
    accentSoft: 'rgba(232, 80, 138, 0.13)',
    scrim: 'rgba(255, 253, 244, 0.42)',
    artBg: '#ffe9cf',
    focusRing: 'focus-visible:ring-pink-600 focus-visible:border-pink-600',
    motifColor: 'text-pink-600',
  }),
  'new-year': defineTheme({
    id: 'new-year',
    group: 'seasonal',
    label: 'New Year',
    tag: 'New Year',
    isLight: false,
    fontClass: 'ff-cormorant',
    swatches: ['#0c1220', '#162038', '#f5b942'],
    pageBg: '#0c1220',
    pageFg: '#f8fafc',
    mutedFg: '#a8bad6',
    cardBg: '#11192c',
    surfaceMuted: '#182440',
    cardBorder: '#263659',
    cellVacant: '#0e1526',
    cellOccupied: '#182440',
    cellBlank: '#0a0f1c',
    cellBorder: '#243354',
    accent: '#f5b942',
    accentText: '#fcd36d',
    accentSoft: 'rgba(245, 185, 66, 0.16)',
    scrim: 'rgba(13, 28, 52, 0.45)',
    artBg: '#0e2240',
    focusRing: 'focus-visible:ring-amber-400 focus-visible:border-amber-400',
    motifColor: 'text-amber-300',
  }),
  panagbenga: defineTheme({
    id: 'panagbenga',
    group: 'seasonal',
    label: 'Panagbenga (Baguio)',
    tag: 'Panagbenga · Baguio',
    isLight: true,
    fontClass: 'ff-dmserif',
    paperClass: 'paper-linen-light',
    swatches: ['#fdf8f5', '#f28482', '#84a59d'],
    pageBg: '#fdf8f5',
    pageFg: '#2d2326',
    mutedFg: '#69565c',
    cardBg: '#ffffff',
    surfaceMuted: '#f7ece9',
    cardBorder: '#eadad7',
    cellVacant: '#fffcfb',
    cellOccupied: '#fbeef0',
    cellBlank: '#f8efec',
    cellBorder: '#eedcd9',
    accent: '#e05777',
    accentText: '#be2d53',
    accentSoft: 'rgba(224, 87, 119, 0.12)',
    scrim: 'rgba(253, 248, 245, 0.42)',
    artBg: '#fcf9ee',
    focusRing: 'focus-visible:ring-rose-600 focus-visible:border-rose-600',
    motifColor: 'text-rose-600',
  }),
  valentines: defineTheme({
    id: 'valentines',
    group: 'seasonal',
    label: "Valentine's",
    tag: "Valentine's",
    isLight: true,
    fontClass: 'ff-playfair',
    paperClass: 'paper-dots-light',
    swatches: ['#fef6f7', '#e11d48', '#fda4af'],
    pageBg: '#fef6f7',
    pageFg: '#311a20',
    mutedFg: '#714f59',
    cardBg: '#ffffff',
    surfaceMuted: '#fbe9ec',
    cardBorder: '#f3d6dc',
    cellVacant: '#fffafb',
    cellOccupied: '#fcecef',
    cellBlank: '#faf0f2',
    cellBorder: '#f3d8de',
    accent: '#e11d48',
    accentText: '#be123c',
    accentSoft: 'rgba(225, 29, 72, 0.12)',
    scrim: 'rgba(254, 246, 247, 0.42)',
    artBg: '#fdf5f6',
    focusRing: 'focus-visible:ring-rose-600 focus-visible:border-rose-600',
    motifColor: 'text-rose-600',
  }),
  summer: defineTheme({
    id: 'summer',
    group: 'seasonal',
    label: 'PH Summer',
    tag: 'PH Summer',
    isLight: true,
    fontClass: 'ff-dmserif',
    paperClass: 'paper-linen-light',
    swatches: ['#fcf9f1', '#0ea5a4', '#f59e0b'],
    pageBg: '#fcf9f1',
    pageFg: '#242929',
    mutedFg: '#566363',
    cardBg: '#ffffff',
    surfaceMuted: '#f3ecdc',
    cardBorder: '#e6decb',
    cellVacant: '#fefcf7',
    cellOccupied: '#ebf7f6',
    cellBlank: '#f6f1e5',
    cellBorder: '#e8e0cd',
    accent: '#0d9488',
    accentText: '#0f766e',
    accentSoft: 'rgba(13, 148, 136, 0.14)',
    scrim: 'rgba(252, 249, 241, 0.40)',
    artBg: '#fbf7ec',
    focusRing: 'focus-visible:ring-teal-700 focus-visible:border-teal-700',
    motifColor: 'text-teal-700',
  }),
  coastal: defineTheme({
    id: 'coastal',
    group: 'seasonal',
    label: 'Coastal Breeze',
    tag: 'Coastal Breeze',
    isLight: true,
    fontClass: 'ff-dmserif',
    paperClass: 'paper-linen-light',
    swatches: ['#f1f8f6', '#6bbfb5', '#f08a6c'],
    pageBg: '#f1f8f6',
    pageFg: '#1f2f2e',
    mutedFg: '#526966',
    cardBg: '#fafefd',
    surfaceMuted: '#e5f2ef',
    cardBorder: '#d3e6e2',
    cellVacant: '#fbfefd',
    cellOccupied: '#e3f3f0',
    cellBlank: '#ecf5f3',
    cellBorder: '#d6e8e4',
    accent: '#2a9d8f',
    accentText: '#1d7a6f',
    accentSoft: 'rgba(42, 157, 143, 0.14)',
    scrim: 'rgba(244, 247, 242, 0.40)',
    artBg: '#f4f7f2',
    focusRing: 'focus-visible:ring-teal-700 focus-visible:border-teal-700',
    motifColor: 'text-teal-700',
  }),
  independence: defineTheme({
    id: 'independence',
    group: 'seasonal',
    label: 'Independence Day (PH)',
    tag: 'Araw ng Kalayaan',
    isLight: true,
    fontClass: 'ff-cormorant',
    paperClass: 'paper-linen-light',
    swatches: ['#f8f4ea', '#1d4ed8', '#d97706'],
    pageBg: '#f8f4ea',
    pageFg: '#1b253b',
    mutedFg: '#4c5a75',
    cardBg: '#fdfbf5',
    surfaceMuted: '#efe8d8',
    cardBorder: '#e2dac6',
    cellVacant: '#fcfaf3',
    cellOccupied: '#edf2fb',
    cellBlank: '#f4efe2',
    cellBorder: '#e4dcc9',
    accent: '#1d4ed8',
    accentText: '#1e40af',
    accentSoft: 'rgba(29, 78, 216, 0.12)',
    scrim: 'rgba(248, 244, 234, 0.46)',
    artBg: '#f8f4ea',
    focusRing: 'focus-visible:ring-blue-700 focus-visible:border-blue-700',
    motifColor: 'text-amber-600',
  }),
  'baguio-pine': defineTheme({
    id: 'baguio-pine',
    group: 'seasonal',
    label: 'Baguio Pine & Mist',
    tag: 'Baguio Pine',
    isLight: true,
    fontClass: 'ff-fraunces',
    paperClass: 'paper-dots-light',
    swatches: ['#eef4f2', '#1f5e53', '#64837d'],
    pageBg: '#edf2f0',
    pageFg: '#182b27',
    mutedFg: '#45615b',
    cardBg: '#f8fbfa',
    surfaceMuted: '#e2ece9',
    cardBorder: '#cfe0dc',
    cellVacant: '#f4f9f7',
    cellOccupied: '#e0eeea',
    cellBlank: '#e8efed',
    cellBorder: '#d3e2de',
    accent: '#0f766e',
    accentText: '#115e59',
    accentSoft: 'rgba(15, 118, 110, 0.13)',
    scrim: 'rgba(238, 244, 242, 0.46)',
    artBg: '#eef4f2',
    focusRing: 'focus-visible:ring-teal-700 focus-visible:border-teal-700',
    motifColor: 'text-teal-800',
  }),
  autumn: defineTheme({
    id: 'autumn',
    group: 'seasonal',
    label: 'Autumn Harvest',
    tag: 'Autumn Harvest',
    isLight: true,
    fontClass: 'ff-fraunces',
    paperClass: 'paper-dots-light',
    swatches: ['#fbf3e8', '#c8643a', '#d9a02b'],
    pageBg: '#fbf3e8',
    pageFg: '#35241a',
    mutedFg: '#705848',
    cardBg: '#fffaf2',
    surfaceMuted: '#f7e9d6',
    cardBorder: '#ecd8c2',
    cellVacant: '#fffbf5',
    cellOccupied: '#fbebd8',
    cellBlank: '#f6ead9',
    cellBorder: '#eddac4',
    accent: '#c0562b',
    accentText: '#9a3f1a',
    accentSoft: 'rgba(192, 86, 43, 0.13)',
    scrim: 'rgba(255, 250, 242, 0.42)',
    artBg: '#f6e4cd',
    focusRing: 'focus-visible:ring-orange-700 focus-visible:border-orange-700',
    motifColor: 'text-orange-700',
  }),
  halloween: defineTheme({
    id: 'halloween',
    group: 'seasonal',
    label: 'Halloween / Undas',
    tag: 'Halloween & Undas',
    isLight: false,
    fontClass: 'ff-fraunces',
    paperClass: 'paper-graph-dark',
    swatches: ['#151013', '#241a1e', '#f97316'],
    pageBg: '#151013',
    pageFg: '#fdf4ed',
    mutedFg: '#ccb4a8',
    cardBg: '#1c1518',
    surfaceMuted: '#271e22',
    cardBorder: '#3c2b27',
    cellVacant: '#171114',
    cellOccupied: '#261c1c',
    cellBlank: '#120d0f',
    cellBorder: '#382824',
    accent: '#f97316',
    accentText: '#fb923c',
    accentSoft: 'rgba(249, 115, 22, 0.18)',
    scrim: 'rgba(28, 21, 24, 0.44)',
    artBg: '#1c1518',
    focusRing: 'focus-visible:ring-orange-400 focus-visible:border-orange-400',
    motifColor: 'text-orange-300',
  }),
  winter: defineTheme({
    id: 'winter',
    group: 'seasonal',
    label: 'Winter Frost',
    tag: 'Winter Frost',
    isLight: false,
    fontClass: 'ff-cormorant',
    swatches: ['#0b1624', '#1a2e47', '#9ed4f5'],
    pageBg: '#0b1624',
    pageFg: '#eef6fc',
    mutedFg: '#a8bfd4',
    cardBg: '#101f33',
    surfaceMuted: '#172c47',
    cardBorder: '#243e5c',
    cellVacant: '#0d1a2b',
    cellOccupied: '#172b44',
    cellBlank: '#09121f',
    cellBorder: '#223a56',
    accent: '#7cc4ef',
    accentText: '#a6dafa',
    accentSoft: 'rgba(124, 196, 239, 0.15)',
    scrim: 'rgba(11, 22, 36, 0.45)',
    artBg: '#12233a',
    focusRing: 'focus-visible:ring-sky-400 focus-visible:border-sky-400',
    motifColor: 'text-sky-300',
  }),
  christmas: defineTheme({
    id: 'christmas',
    group: 'seasonal',
    label: 'Pasko / Christmas',
    tag: 'Pasko',
    isLight: true,
    fontClass: 'ff-cormorant',
    paperClass: 'paper-linen-light',
    swatches: ['#faf5e8', '#1f5e3b', '#b91c1c'],
    pageBg: '#faf5e8',
    pageFg: '#1d2d22',
    mutedFg: '#4c6051',
    cardBg: '#fffdf7',
    surfaceMuted: '#f1ead7',
    cardBorder: '#e5dac1',
    cellVacant: '#fdfaf1',
    cellOccupied: '#eaf3ec',
    cellBlank: '#f4eee0',
    cellBorder: '#e7ddc6',
    accent: '#15803d',
    accentText: '#166534',
    accentSoft: 'rgba(21, 128, 61, 0.13)',
    scrim: 'rgba(250, 245, 232, 0.44)',
    artBg: '#faf5e8',
    focusRing: 'focus-visible:ring-emerald-700 focus-visible:border-emerald-700',
    motifColor: 'text-emerald-800',
  }),
};

export const CALENDAR_THEME_OPTIONS: CalendarThemeOption[] = [
  {
    value: 'auto',
    label: 'Auto (By Month)',
    group: 'auto',
    swatches: ['#10b981', '#f97316', '#f43f5e'],
  },
  ...(
    [
      'obsidian',
      'botanical',
      'academia',
      'pastel',
      'mocha',
      'cottagecore',
      'sakura',
      'lavender',
      'celestial',
      'retro',
      'new-year',
      'panagbenga',
      'valentines',
      'summer',
      'coastal',
      'independence',
      'baguio-pine',
      'autumn',
      'halloween',
      'winter',
      'christmas',
    ] as CalendarThemeId[]
  ).map((id) => ({
    value: id,
    label: THEMES[id].label,
    group: THEMES[id].group,
    swatches: THEMES[id].swatches,
  })),
];

// Auto-discovered *.webp theme banners (dropping sakura/lavender/autumn/winter/retro.webp in assets/themes/ activates them automatically)
const BANNER_LOADERS = import.meta.glob<string>('../assets/themes/*.webp', {
  import: 'default',
});
const bannerCache = new Map<CalendarThemeId, string | null>();

export async function loadThemeBannerUrl(
  themeId: CalendarThemeId
): Promise<string | null> {
  if (bannerCache.has(themeId)) {
    return bannerCache.get(themeId) ?? null;
  }
  const loader = BANNER_LOADERS[`../assets/themes/${themeId}.webp`];
  if (!loader) {
    bannerCache.set(themeId, null);
    return null;
  }
  try {
    const url = await loader();
    bannerCache.set(themeId, url);
    return url;
  } catch {
    bannerCache.set(themeId, null);
    return null;
  }
}

// Explicit special proclamations or overrides by exact YYYY-MM-DD date
const PH_SPECIAL_OVERRIDES: Record<string, PhCalendarEvent> = {
  '2026-01-02': { label: 'Special Holiday', isHoliday: true },
};

// Chinese New Year dates (Gregorian) from 2024 through 2040
const CHINESE_NEW_YEAR_BY_YEAR: Record<number, string> = {
  2024: '2024-02-10',
  2025: '2025-01-29',
  2026: '2026-02-17',
  2027: '2027-02-06',
  2028: '2028-01-26',
  2029: '2029-02-13',
  2030: '2030-02-03',
  2031: '2031-01-23',
  2032: '2032-02-11',
  2033: '2033-01-31',
  2034: '2034-02-19',
  2035: '2035-02-08',
  2036: '2036-01-28',
  2037: '2037-02-15',
  2038: '2038-02-04',
  2039: '2039-01-24',
  2040: '2040-02-12',
};

function formatUtcIso(date: Date): string {
  const yearStr = date.getUTCFullYear();
  const monthStr = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dayStr = String(date.getUTCDate()).padStart(2, '0');
  return `${yearStr}-${monthStr}-${dayStr}`;
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

// Anonymous Gregorian algorithm (Meeus/Jones/Butcher) for Easter Sunday
function computeEasterSundayUtc(year: number): Date {
  const goldenYear = year % 19;
  const century = Math.floor(year / 100);
  const yearOfCentury = year % 100;
  const leapCentury = Math.floor(century / 4);
  const centuryRem = century % 4;
  const lunarCorrection = Math.floor((century + 8) / 25);
  const adjustedCentury = Math.floor((century - lunarCorrection + 1) / 3);
  const epact = (19 * goldenYear + century - leapCentury - adjustedCentury + 15) % 30;
  const leapYearOfCentury = Math.floor(yearOfCentury / 4);
  const yearRem = yearOfCentury % 4;
  const weekdayOffset =
    (32 + 2 * centuryRem + 2 * leapYearOfCentury - epact - yearRem) % 7;
  const correctionFactor = Math.floor(
    (goldenYear + 11 * epact + 22 * weekdayOffset) / 451
  );
  const month = Math.floor(
    (epact + weekdayOffset - 7 * correctionFactor + 114) / 31
  );
  const day = ((epact + weekdayOffset - 7 * correctionFactor + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const movableEventsByYearCache = new Map<number, Record<string, PhCalendarEvent>>();

function getMovableEventsForYear(year: number): Record<string, PhCalendarEvent> {
  const cached = movableEventsByYearCache.get(year);
  if (cached) return cached;

  const events: Record<string, PhCalendarEvent> = {};

  const cnyIso = CHINESE_NEW_YEAR_BY_YEAR[year];
  if (cnyIso) {
    events[cnyIso] = { label: 'Chinese New Year', isHoliday: true };
  }

  // Panagbenga Grand Street Dancing (last Saturday of February) & Float Parade (following Sunday)
  const febLast = new Date(Date.UTC(year, 2, 0));
  const offsetToSat = (febLast.getUTCDay() - 6 + 7) % 7;
  const panagbengaSat = addUtcDays(febLast, -offsetToSat);
  const panagbengaSun = addUtcDays(panagbengaSat, 1);
  events[formatUtcIso(panagbengaSat)] = { label: 'Panagbenga', isHoliday: false };
  events[formatUtcIso(panagbengaSun)] = { label: 'Panagbenga Float', isHoliday: false };

  // Holy Week (Maundy Thursday, Good Friday, Black Saturday)
  const easter = computeEasterSundayUtc(year);
  events[formatUtcIso(addUtcDays(easter, -3))] = { label: 'Maundy Thu', isHoliday: true };
  events[formatUtcIso(addUtcDays(easter, -2))] = { label: 'Good Friday', isHoliday: true };
  events[formatUtcIso(addUtcDays(easter, -1))] = { label: 'Black Saturday', isHoliday: true };

  // National Heroes' Day (last Monday of August)
  const augLast = new Date(Date.UTC(year, 7, 31));
  const offsetToMon = (augLast.getUTCDay() - 1 + 7) % 7;
  const heroesDay = addUtcDays(augLast, -offsetToMon);
  events[formatUtcIso(heroesDay)] = { label: "Nat'l Heroes", isHoliday: true };

  movableEventsByYearCache.set(year, events);
  return events;
}

const PH_FIXED_EVENTS: Record<string, PhCalendarEvent> = {
  '01-01': { label: 'New Year', isHoliday: true },
  '02-14': { label: "Valentine's", isHoliday: false },
  '04-09': { label: 'Kagitingan', isHoliday: true },
  '05-01': { label: 'Labor Day', isHoliday: true },
  '06-12': { label: 'Independence Day', isHoliday: true },
  '08-21': { label: 'Ninoy Aquino Day', isHoliday: true },
  '09-01': { label: 'Baguio Day', isHoliday: true },
  '10-31': { label: 'Halloween', isHoliday: false },
  '11-01': { label: 'Undas', isHoliday: true },
  '11-02': { label: "All Souls'", isHoliday: true },
  '11-30': { label: 'Bonifacio Day', isHoliday: true },
  '12-08': { label: 'Immaculate Conc.', isHoliday: true },
  '12-24': { label: 'Christmas Eve', isHoliday: true },
  '12-25': { label: 'Christmas Day', isHoliday: true },
  '12-30': { label: 'Rizal Day', isHoliday: true },
  '12-31': { label: "New Year's Eve", isHoliday: true },
};

export function getPhCalendarEvent(dayIso: string): PhCalendarEvent | null {
  if (PH_SPECIAL_OVERRIDES[dayIso]) {
    return PH_SPECIAL_OVERRIDES[dayIso];
  }
  const year = Number(dayIso.slice(0, 4));
  if (Number.isInteger(year) && year >= 2000 && year <= 2100) {
    const movable = getMovableEventsForYear(year)[dayIso];
    if (movable) return movable;
  }
  return PH_FIXED_EVENTS[dayIso.slice(5)] || null;
}

const STORAGE_KEY = 'ck_unit_calendar_theme';
const ART_MODE_STORAGE_KEY = 'ck_unit_calendar_art_mode';

const LEGACY_THEME_MAP: Record<string, CalendarThemeSelection> = {
  default: 'obsidian',
  'paper-light': 'botanical',
  'rainy-baguio': 'baguio-pine',
};

export function resolveCalendarTheme(
  selection: CalendarThemeSelection,
  displayMonth: Date
): UnitThemeConfig {
  if (selection === 'auto') {
    const month = displayMonth.getMonth();
    if (month === 0) return THEMES['new-year'];
    if (month === 1) return THEMES.panagbenga;
    if (month >= 2 && month <= 4) return THEMES.summer;
    if (month === 5) return THEMES.independence;
    if (month >= 6 && month <= 8) return THEMES['baguio-pine'];
    if (month === 9) return THEMES.halloween;
    if (month === 10) return THEMES.academia;
    return THEMES.christmas;
  }
  return THEMES[selection] || THEMES.obsidian;
}

export function loadSavedCalendarTheme(): CalendarThemeSelection {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return 'obsidian';
    const normalized = LEGACY_THEME_MAP[raw] || raw;
    if (CALENDAR_THEME_OPTIONS.some((opt) => opt.value === normalized)) {
      return normalized as CalendarThemeSelection;
    }
  } catch {
    // Ignore storage errors (private mode / SSR)
  }
  return 'obsidian';
}

export function saveCalendarTheme(value: CalendarThemeSelection): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedCalendarArtMode(): CalendarArtMode {
  try {
    return window.localStorage.getItem(ART_MODE_STORAGE_KEY) === 'full'
      ? 'full'
      : 'watermark';
  } catch {
    return 'watermark';
  }
}

export function saveCalendarArtMode(mode: CalendarArtMode): void {
  try {
    window.localStorage.setItem(ART_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}
