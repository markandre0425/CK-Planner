import {
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  startOfMonth,
} from 'date-fns';
import { BookingRecord } from '../types.js';
import {
  CalendarArtMode,
  getPhCalendarEvent,
  hexToRgba,
  UnitThemeConfig,
} from './calendarThemes.js';
import { getCalendarFontByClass } from './calendarFonts.js';

export type CalendarExportFormat = 'story' | 'card';

export type ExportDeliveryOutcome =
  | 'downloaded'
  | 'shared'
  | 'cancelled'
  | 'ios-preview';

export interface ExportCalendarResult {
  filename: string;
  outcome: ExportDeliveryOutcome;
  previewUrl?: string;
  pngFile?: File;
  pngBlob?: Blob;
  shareTitle?: string;
}

export interface ExportCalendarOptions {
  displayMonth: Date;
  bookings: BookingRecord[];
  activeTheme: UnitThemeConfig;
  fontClass?: string;
  artMode: CalendarArtMode;
  bannerUrl: string | null;
  footerLockupUrl: string;
  formatType: CalendarExportFormat;
  promoText?: string;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SANS_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function loadHtmlImage(sourceUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolveImage) => {
    const imageEl = new Image();
    if (!sourceUrl.startsWith('data:')) {
      imageEl.crossOrigin = 'anonymous';
    }
    imageEl.onload = () => resolveImage(imageEl);
    imageEl.onerror = () => resolveImage(null);
    imageEl.src = sourceUrl;
  });
}

function getDisplayFont(fontClass: string, pixelSize: number): string {
  const fontConfig = getCalendarFontByClass(fontClass);
  const scaledSize = Math.round(pixelSize * fontConfig.canvasScale);
  return `${fontConfig.canvasWeight} ${scaledSize}px ${fontConfig.canvasFamily}`;
}

function getUiFont(fontWeight: number, pixelSize: number): string {
  return `${fontWeight} ${pixelSize}px ${SANS_FONT_STACK}`;
}

function traceRoundedRect(
  canvasContext: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  boxWidth: number,
  boxHeight: number,
  cornerRadius: number
): void {
  const safeRadius = Math.max(
    0,
    Math.min(cornerRadius, boxWidth / 2, boxHeight / 2)
  );
  canvasContext.beginPath();
  canvasContext.moveTo(originX + safeRadius, originY);
  canvasContext.lineTo(originX + boxWidth - safeRadius, originY);
  canvasContext.arcTo(
    originX + boxWidth,
    originY,
    originX + boxWidth,
    originY + safeRadius,
    safeRadius
  );
  canvasContext.lineTo(originX + boxWidth, originY + boxHeight - safeRadius);
  canvasContext.arcTo(
    originX + boxWidth,
    originY + boxHeight,
    originX + boxWidth - safeRadius,
    originY + boxHeight,
    safeRadius
  );
  canvasContext.lineTo(originX + safeRadius, originY + boxHeight);
  canvasContext.arcTo(
    originX,
    originY + boxHeight,
    originX,
    originY + boxHeight - safeRadius,
    safeRadius
  );
  canvasContext.lineTo(originX, originY + safeRadius);
  canvasContext.arcTo(originX, originY, originX + safeRadius, originY, safeRadius);
  canvasContext.closePath();
}

function truncateTextToWidth(
  canvasContext: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number
): string {
  if (canvasContext.measureText(rawText).width <= maxWidth) {
    return rawText;
  }
  const ellipsis = '…';
  let candidate = rawText;
  while (
    candidate.length > 1 &&
    canvasContext.measureText(`${candidate}${ellipsis}`).width > maxWidth
  ) {
    candidate = candidate.slice(0, -1);
  }
  return `${candidate}${ellipsis}`;
}

function drawPaperTexture(
  canvasContext: CanvasRenderingContext2D,
  paperClass: string,
  canvasWidth: number,
  canvasHeight: number
): void {
  if (!paperClass) return;
  canvasContext.save();
  if (paperClass === 'paper-dots-light') {
    canvasContext.fillStyle = 'rgba(100, 92, 78, 0.14)';
    const spacing = 24;
    for (let dotY = 12; dotY < canvasHeight; dotY += spacing) {
      for (let dotX = 12; dotX < canvasWidth; dotX += spacing) {
        canvasContext.beginPath();
        canvasContext.arc(dotX, dotY, 1.1, 0, Math.PI * 2);
        canvasContext.fill();
      }
    }
  } else if (paperClass === 'paper-graph-dark') {
    canvasContext.strokeStyle = 'rgba(212, 175, 55, 0.06)';
    canvasContext.lineWidth = 1;
    const gridStep = 28;
    for (let lineX = 0; lineX < canvasWidth; lineX += gridStep) {
      canvasContext.beginPath();
      canvasContext.moveTo(lineX, 0);
      canvasContext.lineTo(lineX, canvasHeight);
      canvasContext.stroke();
    }
    for (let lineY = 0; lineY < canvasHeight; lineY += gridStep) {
      canvasContext.beginPath();
      canvasContext.moveTo(0, lineY);
      canvasContext.lineTo(canvasWidth, lineY);
      canvasContext.stroke();
    }
  } else if (paperClass === 'paper-linen-light') {
    canvasContext.strokeStyle = 'rgba(120, 100, 95, 0.035)';
    canvasContext.lineWidth = 1;
    const lineStep = 10;
    for (let lineX = 0; lineX < canvasWidth; lineX += lineStep) {
      canvasContext.beginPath();
      canvasContext.moveTo(lineX, 0);
      canvasContext.lineTo(lineX, canvasHeight);
      canvasContext.stroke();
    }
    for (let lineY = 0; lineY < canvasHeight; lineY += lineStep) {
      canvasContext.beginPath();
      canvasContext.moveTo(0, lineY);
      canvasContext.lineTo(canvasWidth, lineY);
      canvasContext.stroke();
    }
  } else if (paperClass === 'paper-checker') {
    const squareSize = 28;
    for (let rowIndex = 0; rowIndex * squareSize < canvasHeight; rowIndex += 1) {
      for (let colIndex = 0; colIndex * squareSize < canvasWidth; colIndex += 1) {
        const isEvenSquare = (rowIndex + colIndex) % 2 === 0;
        canvasContext.fillStyle = isEvenSquare
          ? 'rgba(255, 143, 177, 0.08)'
          : 'rgba(122, 215, 193, 0.08)';
        canvasContext.fillRect(
          colIndex * squareSize,
          rowIndex * squareSize,
          squareSize,
          squareSize
        );
      }
    }
  }
  canvasContext.restore();
}

function drawCoverImage(
  canvasContext: CanvasRenderingContext2D,
  sourceImage: HTMLImageElement,
  targetX: number,
  targetY: number,
  targetWidth: number,
  targetHeight: number,
  alignMode: 'center' | 'right',
  opacity: number
): void {
  const naturalWidth = sourceImage.naturalWidth || 1;
  const naturalHeight = sourceImage.naturalHeight || 1;
  const scaleFactor = Math.max(
    targetWidth / naturalWidth,
    targetHeight / naturalHeight
  );
  const scaledWidth = naturalWidth * scaleFactor;
  const scaledHeight = naturalHeight * scaleFactor;
  const drawX =
    alignMode === 'right'
      ? targetX + targetWidth - scaledWidth
      : targetX + (targetWidth - scaledWidth) / 2;
  const drawY = targetY + (targetHeight - scaledHeight) / 2;

  canvasContext.save();
  canvasContext.beginPath();
  canvasContext.rect(targetX, targetY, targetWidth, targetHeight);
  canvasContext.clip();
  canvasContext.globalAlpha = opacity;
  canvasContext.drawImage(sourceImage, drawX, drawY, scaledWidth, scaledHeight);
  canvasContext.restore();
}

function drawStatusPill(
  canvasContext: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  pillWidth: number,
  pillHeight: number,
  pillText: string,
  isBooked: boolean,
  isLight: boolean,
  fontSize: number
): void {
  const fillColor = isBooked
    ? isLight
      ? '#fee2e2'
      : 'rgba(244, 63, 94, 0.22)'
    : isLight
    ? '#dcfce7'
    : 'rgba(16, 185, 129, 0.18)';
  const strokeColor = isBooked
    ? isLight
      ? '#fca5a5'
      : 'rgba(251, 113, 133, 0.45)'
    : isLight
    ? '#86efac'
    : 'rgba(52, 211, 153, 0.35)';
  const textColor = isBooked
    ? isLight
      ? '#991b1b'
      : '#fda4af'
    : isLight
    ? '#166534'
    : '#6ee7b7';

  canvasContext.save();
  traceRoundedRect(canvasContext, originX, originY, pillWidth, pillHeight, 8);
  canvasContext.fillStyle = fillColor;
  canvasContext.fill();
  canvasContext.lineWidth = 1;
  canvasContext.strokeStyle = strokeColor;
  canvasContext.stroke();

  canvasContext.font = getUiFont(600, fontSize);
  canvasContext.fillStyle = textColor;
  canvasContext.textBaseline = 'middle';
  canvasContext.textAlign = 'center';
  canvasContext.fillText(
    pillText,
    originX + pillWidth / 2,
    originY + pillHeight / 2 + 0.5
  );
  canvasContext.restore();
}

function drawHeaderBanner(
  canvasContext: CanvasRenderingContext2D,
  bannerX: number,
  bannerY: number,
  bannerWidth: number,
  bannerHeight: number,
  activeTheme: UnitThemeConfig,
  fontClass: string,
  bannerImage: HTMLImageElement | null,
  monthLabel: string,
  availabilitySummary: string,
  titleFontSize: number
): void {
  const themePalette = activeTheme.palette;
  canvasContext.save();
  canvasContext.beginPath();
  canvasContext.rect(bannerX, bannerY, bannerWidth, bannerHeight);
  canvasContext.clip();

  canvasContext.fillStyle = themePalette.artBg;
  canvasContext.fillRect(bannerX, bannerY, bannerWidth, bannerHeight);

  if (bannerImage) {
    const aspectRatio =
      (bannerImage.naturalWidth || 1) / (bannerImage.naturalHeight || 1);
    const drawHeight = bannerHeight;
    const drawWidth = Math.min(bannerWidth, Math.round(drawHeight * aspectRatio));
    const featherCanvas = document.createElement('canvas');
    featherCanvas.width = Math.max(1, drawWidth);
    featherCanvas.height = Math.max(1, drawHeight);
    const featherContext = featherCanvas.getContext('2d');
    if (featherContext) {
      featherContext.drawImage(bannerImage, 0, 0, drawWidth, drawHeight);
      featherContext.globalCompositeOperation = 'destination-in';
      const featherMask = featherContext.createLinearGradient(0, 0, drawWidth, 0);
      featherMask.addColorStop(0, 'rgba(0, 0, 0, 0)');
      featherMask.addColorStop(0.36, 'rgba(0, 0, 0, 1)');
      featherMask.addColorStop(1, 'rgba(0, 0, 0, 1)');
      featherContext.fillStyle = featherMask;
      featherContext.fillRect(0, 0, drawWidth, drawHeight);
      canvasContext.drawImage(
        featherCanvas,
        bannerX + bannerWidth - drawWidth,
        bannerY
      );
    }

    const veilGradient = canvasContext.createLinearGradient(
      bannerX,
      0,
      bannerX + bannerWidth,
      0
    );
    veilGradient.addColorStop(0, themePalette.artBg);
    veilGradient.addColorStop(
      activeTheme.isLight ? 0.28 : 0.38,
      themePalette.artBg
    );
    veilGradient.addColorStop(
      activeTheme.isLight ? 0.56 : 0.7,
      hexToRgba(themePalette.artBg, 0)
    );
    canvasContext.fillStyle = veilGradient;
    canvasContext.fillRect(bannerX, bannerY, bannerWidth, bannerHeight);
  }

  const contentLeft = bannerX + 36;
  const titleY = bannerY + bannerHeight - 102;
  canvasContext.font = getDisplayFont(fontClass, titleFontSize);
  canvasContext.fillStyle = themePalette.pageFg;
  canvasContext.textBaseline = 'top';
  canvasContext.textAlign = 'left';
  canvasContext.fillText(monthLabel, contentLeft, titleY);

  const monthTitleWidth = canvasContext.measureText(monthLabel).width;
  canvasContext.font = getUiFont(600, 20);
  canvasContext.fillStyle = themePalette.accentText;
  const maxTagWidth = Math.max(80, bannerWidth - 72 - monthTitleWidth - 14);
  const fittedTag = truncateTextToWidth(
    canvasContext,
    `· ${activeTheme.tag}`,
    maxTagWidth
  );
  canvasContext.fillText(
    fittedTag,
    contentLeft + monthTitleWidth + 14,
    titleY + 26
  );

  canvasContext.font = getUiFont(500, 21);
  canvasContext.fillStyle = themePalette.mutedFg;
  canvasContext.fillText(
    availabilitySummary,
    contentLeft,
    bannerY + bannerHeight - 38
  );

  canvasContext.restore();
}

function drawLegendStrip(
  canvasContext: CanvasRenderingContext2D,
  stripX: number,
  stripY: number,
  stripWidth: number,
  stripHeight: number,
  themePalette: UnitThemeConfig['palette'],
  isLight: boolean,
  scheduleText: string
): void {
  canvasContext.save();
  canvasContext.fillStyle = themePalette.cardBg;
  canvasContext.fillRect(stripX, stripY, stripWidth, stripHeight);

  canvasContext.strokeStyle = themePalette.cardBorder;
  canvasContext.lineWidth = 1.5;
  canvasContext.beginPath();
  canvasContext.moveTo(stripX, stripY);
  canvasContext.lineTo(stripX + stripWidth, stripY);
  canvasContext.moveTo(stripX, stripY + stripHeight);
  canvasContext.lineTo(stripX + stripWidth, stripY + stripHeight);
  canvasContext.stroke();

  const pillHeight = 32;
  const pillY = stripY + (stripHeight - pillHeight) / 2;
  drawStatusPill(
    canvasContext,
    stripX + 36,
    pillY,
    118,
    pillHeight,
    'Available',
    false,
    isLight,
    16
  );
  drawStatusPill(
    canvasContext,
    stripX + 168,
    pillY,
    102,
    pillHeight,
    'Booked',
    true,
    isLight,
    16
  );

  canvasContext.font = getUiFont(500, 16);
  canvasContext.fillStyle = themePalette.mutedFg;
  canvasContext.textBaseline = 'middle';
  canvasContext.textAlign = 'right';
  canvasContext.fillText(scheduleText, stripX + stripWidth - 36, stripY + stripHeight / 2);

  canvasContext.restore();
}

interface GridGeometry {
  gridX: number;
  gridY: number;
  gridWidth: number;
  gridHeight: number;
  gridPadding: number;
  cellHeight: number;
  rowGap: number;
  colGap: number;
  cellFontSize: number;
  eventFontSize: number;
  pillHeight: number;
  pillFontSize: number;
}

function drawCalendarGrid(
  canvasContext: CanvasRenderingContext2D,
  geometry: GridGeometry,
  calendarDays: Date[],
  leadingBlanks: number,
  trailingBlanks: number,
  todayIso: string,
  occupiedNightIsos: Set<string>,
  activeTheme: UnitThemeConfig,
  artMode: CalendarArtMode,
  bannerImage: HTMLImageElement | null
): void {
  const themePalette = activeTheme.palette;
  canvasContext.save();
  canvasContext.beginPath();
  canvasContext.rect(
    geometry.gridX,
    geometry.gridY,
    geometry.gridWidth,
    geometry.gridHeight
  );
  canvasContext.clip();

  if (bannerImage) {
    drawCoverImage(
      canvasContext,
      bannerImage,
      geometry.gridX,
      geometry.gridY,
      geometry.gridWidth,
      geometry.gridHeight,
      artMode === 'full' ? 'center' : 'right',
      artMode === 'full' ? 0.42 : 0.14
    );
  }

  const innerX = geometry.gridX + geometry.gridPadding;
  const innerWidth = geometry.gridWidth - geometry.gridPadding * 2;
  const colWidth = (innerWidth - geometry.colGap * 6) / 7;
  const weekdayY = geometry.gridY + geometry.gridPadding;

  canvasContext.font = getUiFont(600, geometry.cellFontSize - 1);
  canvasContext.fillStyle = themePalette.mutedFg;
  canvasContext.textBaseline = 'top';
  canvasContext.textAlign = 'center';
  for (let colIndex = 0; colIndex < WEEKDAY_NAMES.length; colIndex += 1) {
    const headerX = innerX + colIndex * (colWidth + geometry.colGap) + colWidth / 2;
    canvasContext.fillText(WEEKDAY_NAMES[colIndex], headerX, weekdayY);
  }

  const cellsStartY = weekdayY + 38;
  const totalSlots = leadingBlanks + calendarDays.length + trailingBlanks;
  const cellAlpha = bannerImage ? (artMode === 'full' ? 0.68 : 0.82) : 1;
  const resolveCellBg = (hexColor: string) =>
    cellAlpha < 1 ? hexToRgba(hexColor, cellAlpha) : hexColor;

  for (let slotIndex = 0; slotIndex < totalSlots; slotIndex += 1) {
    const rowIndex = Math.floor(slotIndex / 7);
    const colIndex = slotIndex % 7;
    const cellX = innerX + colIndex * (colWidth + geometry.colGap);
    const cellY = cellsStartY + rowIndex * (geometry.cellHeight + geometry.rowGap);

    const dayIndex = slotIndex - leadingBlanks;
    if (dayIndex < 0 || dayIndex >= calendarDays.length) {
      traceRoundedRect(
        canvasContext,
        cellX,
        cellY,
        colWidth,
        geometry.cellHeight,
        12
      );
      canvasContext.fillStyle = resolveCellBg(themePalette.cellBlank);
      canvasContext.fill();
      canvasContext.lineWidth = 1.5;
      canvasContext.strokeStyle = themePalette.cellBorder;
      canvasContext.stroke();
      continue;
    }

    const dayDate = calendarDays[dayIndex];
    const dayIso = format(dayDate, 'yyyy-MM-dd');
    const isTodayDate = dayIso === todayIso;
    const isNightBooked = occupiedNightIsos.has(dayIso);
    const phEvent = getPhCalendarEvent(dayIso);

    traceRoundedRect(
      canvasContext,
      cellX,
      cellY,
      colWidth,
      geometry.cellHeight,
      12
    );
    canvasContext.fillStyle = resolveCellBg(
      isNightBooked ? themePalette.cellOccupied : themePalette.cellVacant
    );
    canvasContext.fill();
    canvasContext.lineWidth = isTodayDate ? 2.5 : 1.5;
    canvasContext.strokeStyle = isTodayDate
      ? themePalette.accent
      : themePalette.cellBorder;
    canvasContext.stroke();

    const textInset = 12;
    canvasContext.font = getUiFont(isTodayDate ? 700 : 600, geometry.cellFontSize);
    canvasContext.fillStyle = isTodayDate
      ? themePalette.accentText
      : themePalette.pageFg;
    canvasContext.textBaseline = 'top';
    canvasContext.textAlign = 'left';
    canvasContext.fillText(
      format(dayDate, 'd'),
      cellX + textInset,
      cellY + textInset
    );

    if (isTodayDate) {
      const badgeWidth = 54;
      const badgeHeight = 20;
      const badgeX = cellX + colWidth - textInset - badgeWidth;
      const badgeY = cellY + textInset - 1;
      traceRoundedRect(canvasContext, badgeX, badgeY, badgeWidth, badgeHeight, 6);
      canvasContext.fillStyle = themePalette.accentSoft;
      canvasContext.fill();
      canvasContext.font = getUiFont(600, 12);
      canvasContext.fillStyle = themePalette.accentText;
      canvasContext.textBaseline = 'middle';
      canvasContext.textAlign = 'center';
      canvasContext.fillText('Today', badgeX + badgeWidth / 2, badgeY + badgeHeight / 2);
    }

    if (phEvent) {
      canvasContext.font = getUiFont(500, geometry.eventFontSize);
      canvasContext.fillStyle = themePalette.accentText;
      canvasContext.textBaseline = 'top';
      canvasContext.textAlign = 'left';
      const fittedLabel = truncateTextToWidth(
        canvasContext,
        phEvent.label,
        colWidth - textInset * 2
      );
      canvasContext.fillText(fittedLabel, cellX + textInset, cellY + textInset + 25);
    }

    drawStatusPill(
      canvasContext,
      cellX + textInset,
      cellY + geometry.cellHeight - textInset - geometry.pillHeight,
      colWidth - textInset * 2,
      geometry.pillHeight,
      isNightBooked ? 'Booked' : 'Open',
      isNightBooked,
      activeTheme.isLight,
      geometry.pillFontSize
    );
  }

  canvasContext.restore();
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const userAgent = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(userAgent)) {
    return true;
  }
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export function downloadCalendarBlob(pngBlob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(pngBlob);
  const anchorEl = document.createElement('a');
  anchorEl.href = objectUrl;
  anchorEl.download = filename;
  document.body.appendChild(anchorEl);
  anchorEl.click();
  document.body.removeChild(anchorEl);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function exportUnitCalendarPng(
  options: ExportCalendarOptions
): Promise<ExportCalendarResult> {
  const {
    displayMonth,
    bookings,
    activeTheme,
    fontClass,
    artMode,
    bannerUrl,
    footerLockupUrl,
    formatType,
    promoText,
  } = options;
  const resolvedFontClass = fontClass || activeTheme.fontClass;
  const trimmedPromoText = promoText?.trim() || '';

  const monthStart = startOfMonth(displayMonth);
  const monthEnd = endOfMonth(displayMonth);
  const calendarDays = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const leadingBlanks = getDay(monthStart);
  const trailingBlanks = (7 - ((leadingBlanks + calendarDays.length) % 7)) % 7;
  const totalRows = Math.ceil(
    (leadingBlanks + calendarDays.length + trailingBlanks) / 7
  );
  const todayIso = format(new Date(), 'yyyy-MM-dd');

  // Privacy: compute ONLY overnight occupancy flags; never read guest names, sources, or amounts.
  const activeStays = bookings.filter((bookingEntry) => bookingEntry.status !== 'cancelled');
  const occupiedNightIsos = new Set<string>();
  for (let dayIndex = 0; dayIndex < calendarDays.length; dayIndex += 1) {
    const dayIso = format(calendarDays[dayIndex], 'yyyy-MM-dd');
    const isBooked = activeStays.some(
      (bookingEntry) =>
        dayIso >= bookingEntry.when && dayIso < bookingEntry.untilWhen
    );
    if (isBooked) {
      occupiedNightIsos.add(dayIso);
    }
  }
  const openNightsCount = calendarDays.length - occupiedNightIsos.size;
  const monthLabel = format(displayMonth, 'MMMM yyyy');
  const availabilitySummary =
    openNightsCount > 0
      ? `${openNightsCount} of ${calendarDays.length} nights available`
      : `Fully booked for ${format(displayMonth, 'MMMM')}`;

  await Promise.all([
    document.fonts?.ready ?? Promise.resolve(),
    document.fonts
      ?.load(getDisplayFont(resolvedFontClass, 56), monthLabel)
      .catch(() => []),
  ]);

  const [bannerImage, footerLockupImage] = await Promise.all([
    bannerUrl ? loadHtmlImage(bannerUrl) : Promise.resolve(null),
    loadHtmlImage(footerLockupUrl),
  ]);

  const themePalette = activeTheme.palette;
  const exportCanvas = document.createElement('canvas');

  if (formatType === 'story') {
    const canvasWidth = 1080;
    const canvasHeight = 1920;
    exportCanvas.width = canvasWidth;
    exportCanvas.height = canvasHeight;
    const canvasContext = exportCanvas.getContext('2d');
    if (!canvasContext) {
      throw new Error('Could not initialize export canvas.');
    }

    canvasContext.fillStyle = themePalette.pageBg;
    canvasContext.fillRect(0, 0, canvasWidth, canvasHeight);
    drawPaperTexture(
      canvasContext,
      activeTheme.paperClass,
      canvasWidth,
      canvasHeight
    );

    // Top eyebrow above card (respects Facebook / Messenger Story top chrome)
    canvasContext.font = getUiFont(600, 20);
    canvasContext.fillStyle = themePalette.mutedFg;
    canvasContext.textBaseline = 'middle';
    canvasContext.textAlign = 'center';
    canvasContext.fillText(
      'UNIT 4-224  ·  THE COURTYARDS CONDOMINIUM  ·  BAGUIO CITY',
      canvasWidth / 2,
      136
    );

    const cardX = 46;
    const cardY = 188;
    const cardWidth = 988;
    const cardHeight = 1422;
    const cardRadius = 28;
    const bannerHeight = 296;
    const legendHeight = 66;
    const gridHeight = cardHeight - bannerHeight - legendHeight;

    canvasContext.save();
    traceRoundedRect(canvasContext, cardX, cardY, cardWidth, cardHeight, cardRadius);
    canvasContext.fillStyle = themePalette.cardBg;
    canvasContext.fill();
    canvasContext.clip();

    drawHeaderBanner(
      canvasContext,
      cardX,
      cardY,
      cardWidth,
      bannerHeight,
      activeTheme,
      resolvedFontClass,
      bannerImage,
      monthLabel,
      availabilitySummary,
      60
    );

    drawLegendStrip(
      canvasContext,
      cardX,
      cardY + bannerHeight,
      cardWidth,
      legendHeight,
      themePalette,
      activeTheme.isLight,
      '2 PM in · 11 AM out'
    );

    const gridPadding = 24;
    const rowGap = 10;
    const availableRowsHeight = gridHeight - gridPadding - 38 - gridPadding;
    const storyCellHeight = Math.floor(
      (availableRowsHeight - rowGap * (totalRows - 1)) / totalRows
    );

    drawCalendarGrid(
      canvasContext,
      {
        gridX: cardX,
        gridY: cardY + bannerHeight + legendHeight,
        gridWidth: cardWidth,
        gridHeight,
        gridPadding,
        cellHeight: storyCellHeight,
        rowGap,
        colGap: 10,
        cellFontSize: 19,
        eventFontSize: 13,
        pillHeight: 28,
        pillFontSize: 14,
      },
      calendarDays,
      leadingBlanks,
      trailingBlanks,
      todayIso,
      occupiedNightIsos,
      activeTheme,
      artMode,
      bannerImage
    );

    canvasContext.restore();
    traceRoundedRect(canvasContext, cardX, cardY, cardWidth, cardHeight, cardRadius);
    canvasContext.strokeStyle = themePalette.cardBorder;
    canvasContext.lineWidth = 2;
    canvasContext.stroke();

    // Story footer with horizontal brand lockup safely above FB Story bottom UI
    if (footerLockupImage) {
      const lockupHeight = trimmedPromoText ? 76 : 88;
      const lockupY = trimmedPromoText ? 1624 : 1638;
      const lockupAspect =
        (footerLockupImage.naturalWidth || 858) /
        (footerLockupImage.naturalHeight || 256);
      const lockupWidth = Math.round(lockupHeight * lockupAspect);
      canvasContext.drawImage(
        footerLockupImage,
        Math.round((canvasWidth - lockupWidth) / 2),
        lockupY,
        lockupWidth,
        lockupHeight
      );
    }

    if (trimmedPromoText) {
      canvasContext.save();
      canvasContext.font = getUiFont(600, 20);
      const fittedPromo = truncateTextToWidth(
        canvasContext,
        trimmedPromoText,
        canvasWidth - 160
      );
      const textWidth = canvasContext.measureText(fittedPromo).width;
      const pillWidth = Math.min(canvasWidth - 96, Math.round(textWidth + 44));
      const pillHeight = 42;
      const pillX = Math.round((canvasWidth - pillWidth) / 2);
      const pillY = 1712;
      traceRoundedRect(canvasContext, pillX, pillY, pillWidth, pillHeight, 21);
      canvasContext.fillStyle = themePalette.accentSoft;
      canvasContext.fill();
      canvasContext.lineWidth = 1.5;
      canvasContext.strokeStyle = hexToRgba(themePalette.accent, 0.4);
      canvasContext.stroke();
      canvasContext.fillStyle = themePalette.accentText;
      canvasContext.textBaseline = 'middle';
      canvasContext.textAlign = 'center';
      canvasContext.fillText(fittedPromo, canvasWidth / 2, pillY + pillHeight / 2 + 0.5);
      canvasContext.restore();
    }

    canvasContext.font = getUiFont(500, 21);
    canvasContext.fillStyle = themePalette.mutedFg;
    canvasContext.textBaseline = 'middle';
    canvasContext.textAlign = 'center';
    canvasContext.fillText(
      'Message us to check rates & reserve  ·  Public Availability Calendar',
      canvasWidth / 2,
      trimmedPromoText ? 1784 : 1758
    );
  } else {
    const canvasWidth = 1600;
    const outerMargin = 40;
    const cardWidth = canvasWidth - outerMargin * 2;
    const cardRadius = 24;
    const bannerHeight = 232;
    const legendHeight = 62;
    const gridPadding = 28;
    const cardCellHeight = 110;
    const rowGap = 12;
    const gridHeight =
      gridPadding +
      38 +
      totalRows * cardCellHeight +
      (totalRows - 1) * rowGap +
      gridPadding;
    const footerHeight = 88;
    const cardHeight = bannerHeight + legendHeight + gridHeight + footerHeight;
    const canvasHeight = cardHeight + outerMargin * 2;

    exportCanvas.width = canvasWidth;
    exportCanvas.height = canvasHeight;
    const canvasContext = exportCanvas.getContext('2d');
    if (!canvasContext) {
      throw new Error('Could not initialize export canvas.');
    }

    canvasContext.fillStyle = themePalette.pageBg;
    canvasContext.fillRect(0, 0, canvasWidth, canvasHeight);
    drawPaperTexture(
      canvasContext,
      activeTheme.paperClass,
      canvasWidth,
      canvasHeight
    );

    const cardX = outerMargin;
    const cardY = outerMargin;

    canvasContext.save();
    traceRoundedRect(canvasContext, cardX, cardY, cardWidth, cardHeight, cardRadius);
    canvasContext.fillStyle = themePalette.cardBg;
    canvasContext.fill();
    canvasContext.clip();

    drawHeaderBanner(
      canvasContext,
      cardX,
      cardY,
      cardWidth,
      bannerHeight,
      activeTheme,
      resolvedFontClass,
      bannerImage,
      monthLabel,
      availabilitySummary,
      56
    );

    drawLegendStrip(
      canvasContext,
      cardX,
      cardY + bannerHeight,
      cardWidth,
      legendHeight,
      themePalette,
      activeTheme.isLight,
      '2:00 PM check-in · 11:00 AM check-out'
    );

    drawCalendarGrid(
      canvasContext,
      {
        gridX: cardX,
        gridY: cardY + bannerHeight + legendHeight,
        gridWidth: cardWidth,
        gridHeight,
        gridPadding,
        cellHeight: cardCellHeight,
        rowGap,
        colGap: 12,
        cellFontSize: 19,
        eventFontSize: 14,
        pillHeight: 28,
        pillFontSize: 14,
      },
      calendarDays,
      leadingBlanks,
      trailingBlanks,
      todayIso,
      occupiedNightIsos,
      activeTheme,
      artMode,
      bannerImage
    );

    const footerY = cardY + bannerHeight + legendHeight + gridHeight;
    canvasContext.fillStyle = themePalette.cardBg;
    canvasContext.fillRect(cardX, footerY, cardWidth, footerHeight);
    canvasContext.strokeStyle = themePalette.cardBorder;
    canvasContext.lineWidth = 1.5;
    canvasContext.beginPath();
    canvasContext.moveTo(cardX, footerY);
    canvasContext.lineTo(cardX + cardWidth, footerY);
    canvasContext.stroke();

    if (footerLockupImage) {
      const lockupHeight = 62;
      const lockupAspect =
        (footerLockupImage.naturalWidth || 858) /
        (footerLockupImage.naturalHeight || 256);
      const lockupWidth = Math.round(lockupHeight * lockupAspect);
      canvasContext.drawImage(
        footerLockupImage,
        cardX + 26,
        footerY + Math.round((footerHeight - lockupHeight) / 2),
        lockupWidth,
        lockupHeight
      );
    }

    if (trimmedPromoText) {
      canvasContext.save();
      canvasContext.font = getUiFont(600, 16);
      const maxPillTextWidth = 560;
      const fittedPromo = truncateTextToWidth(
        canvasContext,
        trimmedPromoText,
        maxPillTextWidth
      );
      const textWidth = canvasContext.measureText(fittedPromo).width;
      const pillWidth = Math.round(textWidth + 36);
      const pillHeight = 36;
      const pillX = Math.round(cardX + (cardWidth - pillWidth) / 2);
      const pillY = footerY + Math.round((footerHeight - pillHeight) / 2);
      traceRoundedRect(canvasContext, pillX, pillY, pillWidth, pillHeight, 18);
      canvasContext.fillStyle = themePalette.accentSoft;
      canvasContext.fill();
      canvasContext.lineWidth = 1.5;
      canvasContext.strokeStyle = hexToRgba(themePalette.accent, 0.4);
      canvasContext.stroke();
      canvasContext.fillStyle = themePalette.accentText;
      canvasContext.textBaseline = 'middle';
      canvasContext.textAlign = 'center';
      canvasContext.fillText(fittedPromo, pillX + pillWidth / 2, pillY + pillHeight / 2 + 0.5);
      canvasContext.restore();
    }

    canvasContext.font = getUiFont(600, 16);
    canvasContext.fillStyle = themePalette.pageFg;
    canvasContext.textBaseline = 'top';
    canvasContext.textAlign = 'right';
    canvasContext.fillText(
      'Unit 4-224 · The Courtyards Condominium',
      cardX + cardWidth - 36,
      footerY + 22
    );

    canvasContext.font = getUiFont(500, 15);
    canvasContext.fillStyle = themePalette.mutedFg;
    canvasContext.fillText(
      'Message us to reserve · Public Availability Calendar',
      cardX + cardWidth - 36,
      footerY + 46
    );

    canvasContext.restore();
    traceRoundedRect(canvasContext, cardX, cardY, cardWidth, cardHeight, cardRadius);
    canvasContext.strokeStyle = themePalette.cardBorder;
    canvasContext.lineWidth = 2;
    canvasContext.stroke();
  }

  const pngBlob = await new Promise<Blob>((resolveBlob, rejectBlob) => {
    exportCanvas.toBlob((blobResult) => {
      if (blobResult) {
        resolveBlob(blobResult);
      } else {
        rejectBlob(new Error('Failed to render PNG image.'));
      }
    }, 'image/png');
  });

  const filename = `unit-4224-${format(displayMonth, 'yyyy-MM')}-${formatType}.png`;
  const shareTitle = `Unit 4-224 Availability · ${monthLabel}`;

  // Android & Desktop: download straight into Downloads (indexed automatically by Android Gallery / Photos).
  if (!isIosDevice()) {
    downloadCalendarBlob(pngBlob, filename);
    return { filename, outcome: 'downloaded' };
  }

  // iOS / iPadOS: route into Apple Photos via Web Share, falling back to an interactive preview modal if the async gesture expired.
  const pngFile = new File([pngBlob], filename, { type: 'image/png' });
  if (
    typeof navigator.share === 'function' &&
    navigator.canShare?.({ files: [pngFile] })
  ) {
    try {
      await navigator.share({
        files: [pngFile],
        title: shareTitle,
      });
      return { filename, outcome: 'shared' };
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === 'AbortError') {
        return { filename, outcome: 'cancelled' };
      }
      // Fall through to fresh-gesture Save to Photos preview modal
    }
  }

  return {
    filename,
    outcome: 'ios-preview',
    previewUrl: URL.createObjectURL(pngBlob),
    pngFile,
    pngBlob,
    shareTitle,
  };
}
