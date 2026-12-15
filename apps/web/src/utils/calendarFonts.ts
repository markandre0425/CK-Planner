import type { UnitThemeConfig } from './calendarThemes.js';

export type CalendarFontId =
  | 'cormorant'
  | 'playfair'
  | 'fraunces'
  | 'dmserif'
  | 'clean'
  | 'outfit'
  | 'jakarta'
  | 'caveat'
  | 'dancing'
  | 'patrick'
  | 'fredoka'
  | 'spacemono';

export type CalendarFontSelection = 'auto' | CalendarFontId;
export type CalendarFontGroup = 'auto' | 'serif' | 'sans' | 'handwritten' | 'mono';

export interface CalendarFontConfig {
  id: CalendarFontId;
  label: string;
  group: Exclude<CalendarFontGroup, 'auto'>;
  cssClass: string;
  canvasFamily: string;
  canvasWeight: number;
  canvasScale: number;
}

const SANS_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export const CALENDAR_FONTS: Record<CalendarFontId, CalendarFontConfig> = {
  cormorant: {
    id: 'cormorant',
    label: 'Cormorant Garamond',
    group: 'serif',
    cssClass: 'ff-cormorant',
    canvasFamily: '"Cormorant Garamond", Georgia, serif',
    canvasWeight: 600,
    canvasScale: 1.06,
  },
  playfair: {
    id: 'playfair',
    label: 'Playfair Display',
    group: 'serif',
    cssClass: 'ff-playfair',
    canvasFamily: '"Playfair Display", Georgia, serif',
    canvasWeight: 600,
    canvasScale: 1,
  },
  fraunces: {
    id: 'fraunces',
    label: 'Fraunces',
    group: 'serif',
    cssClass: 'ff-fraunces',
    canvasFamily: '"Fraunces", Georgia, serif',
    canvasWeight: 600,
    canvasScale: 1,
  },
  dmserif: {
    id: 'dmserif',
    label: 'DM Serif Display',
    group: 'serif',
    cssClass: 'ff-dmserif',
    canvasFamily: '"DM Serif Display", Georgia, serif',
    canvasWeight: 400,
    canvasScale: 1.02,
  },
  clean: {
    id: 'clean',
    label: 'System Clean Sans',
    group: 'sans',
    cssClass: 'ff-clean',
    canvasFamily: SANS_FONT_STACK,
    canvasWeight: 600,
    canvasScale: 0.96,
  },
  outfit: {
    id: 'outfit',
    label: 'Outfit',
    group: 'sans',
    cssClass: 'ff-outfit',
    canvasFamily: '"Outfit", sans-serif',
    canvasWeight: 600,
    canvasScale: 0.98,
  },
  jakarta: {
    id: 'jakarta',
    label: 'Plus Jakarta Sans',
    group: 'sans',
    cssClass: 'ff-jakarta',
    canvasFamily: '"Plus Jakarta Sans", sans-serif',
    canvasWeight: 700,
    canvasScale: 0.94,
  },
  caveat: {
    id: 'caveat',
    label: 'Caveat',
    group: 'handwritten',
    cssClass: 'ff-caveat',
    canvasFamily: '"Caveat", cursive',
    canvasWeight: 600,
    canvasScale: 1.14,
  },
  dancing: {
    id: 'dancing',
    label: 'Dancing Script',
    group: 'handwritten',
    cssClass: 'ff-dancing',
    canvasFamily: '"Dancing Script", cursive',
    canvasWeight: 700,
    canvasScale: 1.14,
  },
  patrick: {
    id: 'patrick',
    label: 'Patrick Hand',
    group: 'handwritten',
    cssClass: 'ff-patrick',
    canvasFamily: '"Patrick Hand", cursive',
    canvasWeight: 400,
    canvasScale: 1.08,
  },
  fredoka: {
    id: 'fredoka',
    label: 'Fredoka',
    group: 'handwritten',
    cssClass: 'ff-fredoka',
    canvasFamily: '"Fredoka", sans-serif',
    canvasWeight: 600,
    canvasScale: 0.98,
  },
  spacemono: {
    id: 'spacemono',
    label: 'Space Mono',
    group: 'mono',
    cssClass: 'ff-spacemono',
    canvasFamily: '"Space Mono", monospace',
    canvasWeight: 700,
    canvasScale: 0.86,
  },
};

export const CALENDAR_FONT_LIST: CalendarFontConfig[] = [
  CALENDAR_FONTS.cormorant,
  CALENDAR_FONTS.playfair,
  CALENDAR_FONTS.fraunces,
  CALENDAR_FONTS.dmserif,
  CALENDAR_FONTS.clean,
  CALENDAR_FONTS.outfit,
  CALENDAR_FONTS.jakarta,
  CALENDAR_FONTS.caveat,
  CALENDAR_FONTS.dancing,
  CALENDAR_FONTS.patrick,
  CALENDAR_FONTS.fredoka,
  CALENDAR_FONTS.spacemono,
];

const FONT_BY_CSS_CLASS: Record<string, CalendarFontConfig> = Object.fromEntries(
  CALENDAR_FONT_LIST.map((font) => [font.cssClass, font])
);

export function getCalendarFontByClass(cssClass: string): CalendarFontConfig {
  return FONT_BY_CSS_CLASS[cssClass] || CALENDAR_FONTS.clean;
}

export function resolveCalendarFont(
  selection: CalendarFontSelection,
  activeTheme: UnitThemeConfig
): CalendarFontConfig {
  if (selection === 'auto') {
    return getCalendarFontByClass(activeTheme.fontClass);
  }
  return CALENDAR_FONTS[selection] || getCalendarFontByClass(activeTheme.fontClass);
}

const FONT_STORAGE_KEY = 'ck_unit_calendar_font';

export function loadSavedCalendarFont(): CalendarFontSelection {
  try {
    const raw = window.localStorage.getItem(FONT_STORAGE_KEY);
    if (!raw || raw === 'auto') return 'auto';
    if (raw in CALENDAR_FONTS) {
      return raw as CalendarFontId;
    }
  } catch {
    // Ignore storage errors (private mode / SSR)
  }
  return 'auto';
}

export function saveCalendarFont(value: CalendarFontSelection): void {
  try {
    window.localStorage.setItem(FONT_STORAGE_KEY, value);
  } catch {
    // Ignore storage errors
  }
}
