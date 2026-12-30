import React, { useEffect, useRef, useState } from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  addMonths,
  subMonths,
  differenceInCalendarDays,
  parseISO,
} from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Share2,
  Smartphone,
  Image as ImageIcon,
  Plus,
  ArrowLeftRight,
  FileText,
  Check,
  X,
  AlertTriangle,
  Pencil,
  Copy,
  CalendarRange,
  Camera,
  ExternalLink,
} from 'lucide-react';
import { BookingRecord, BookingPlatform } from '../types.js';
import { updateBookingStatus, UnauthorizedError } from '../api.js';
import { getPlatformVisualConfig } from '../utils/platformColors.js';
import { formatMonthlyOpenDatesReply, GuestSummaryInput } from '../utils/bookingSummary.js';
import {
  CalendarArtMode,
  getPhCalendarEvent,
  loadSavedCalendarArtMode,
  loadThemeBannerUrl,
  saveCalendarArtMode,
  UnitThemeConfig,
} from '../utils/calendarThemes.js';
import {
  CalendarExportFormat,
  downloadCalendarBlob,
  exportUnitCalendarPng,
} from '../utils/exportCalendarImage.js';
import logoHorizontalColor from '../assets/icons/ck-horizontal-color.svg';
import logoHorizontalDark from '../assets/icons/ck-horizontal-on-dark.svg';
import { CalendarThemeMotif } from './CalendarThemeMotif.js';
import { PlatformIcon } from './PlatformIcon.js';
import { CheckInCopyPromptModal } from './CheckInCopyPromptModal.js';

interface PlannerTimelineProps {
  bookings: BookingRecord[];
  displayMonth: Date;
  activeTheme: UnitThemeConfig;
  activeFontClass?: string;
  artMode?: CalendarArtMode;
  onArtModeChange?: (mode: CalendarArtMode) => void;
  exportPromoText?: string;
  onExportPromoTextChange?: (text: string) => void;
  weekdayRate?: number;
  weekendRate?: number;
  wifiPassword?: string;
  lockboxPin?: string;
  onChangeDisplayMonth: (month: Date) => void;
  onSelectBookingDate?: (selectedIsoDate: string, selectedCheckOutIso?: string) => void;
  onEditBooking?: (booking: BookingRecord) => void;
  onBookingsChanged?: () => void;
  onOpenGenerator?: (booking: BookingRecord) => void;
  onExportNotice?: (message: string, level?: 'success' | 'error') => void;
  onUnauthorized?: () => void;
  isLoading?: boolean;
}

const PLATFORMS_LIST: BookingPlatform[] = [
  'Airbnb',
  'Facebook',
  'Agoda',
  'Booking.com',
  'Walk-in',
  'Direct',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const ART_MODE_OPTIONS: Array<{ id: CalendarArtMode; label: string }> = [
  { id: 'watermark', label: 'Grid watermark' },
  { id: 'full', label: 'Full grid art' },
];

const PROMO_PRESETS = [
  'Weekday ₱1,800 · Weekend ₱2,200',
  'PM for rates & promos',
];

export const PlannerTimeline: React.FC<PlannerTimelineProps> = ({
  bookings,
  displayMonth,
  activeTheme,
  activeFontClass,
  artMode: controlledArtMode,
  onArtModeChange,
  exportPromoText: controlledPromoText,
  onExportPromoTextChange,
  weekdayRate = 1500,
  weekendRate = 1800,
  wifiPassword,
  lockboxPin,
  onChangeDisplayMonth,
  onSelectBookingDate,
  onEditBooking,
  onBookingsChanged,
  onOpenGenerator,
  onExportNotice,
  onUnauthorized,
  isLoading = false,
}) => {
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [bannerLoadFailed, setBannerLoadFailed] = useState(false);
  const [localArtMode, setLocalArtMode] = useState<CalendarArtMode>(() => loadSavedCalendarArtMode());
  const [localPromoText, setLocalPromoText] = useState<string>('');
  const artMode = controlledArtMode ?? localArtMode;
  const promoText = controlledPromoText ?? localPromoText;
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [copiedOpenDates, setCopiedOpenDates] = useState(false);
  const [isRangeMode, setIsRangeMode] = useState(false);
  const [rangeStartIso, setRangeStartIso] = useState<string | null>(null);
  const [dragRange, setDragRange] = useState<{ start: string; current: string } | null>(null);
  const dragRangeRef = useRef<{ start: string; current: string } | null>(null);
  const suppressNextClickRef = useRef(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [iosSavePreview, setIosSavePreview] = useState<{
    previewUrl: string;
    filename: string;
    pngFile: File;
    pngBlob: Blob;
    shareTitle: string;
    formatLabel: string;
  } | null>(null);
  const iosPreviewUrlRef = useRef<string | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<BookingRecord | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [quickPeekCopySummary, setQuickPeekCopySummary] = useState<GuestSummaryInput | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const handleArtModeChange = (next: CalendarArtMode) => {
    if (onArtModeChange) {
      onArtModeChange(next);
    } else {
      setLocalArtMode(next);
      saveCalendarArtMode(next);
    }
  };

  const handlePromoTextChange = (next: string) => {
    const trimmedLen = next.slice(0, 140);
    if (onExportPromoTextChange) {
      onExportPromoTextChange(trimmedLen);
    } else {
      setLocalPromoText(trimmedLen);
    }
  };

  const closeIosSavePreview = () => {
    const urlToRevoke = iosSavePreview?.previewUrl ?? iosPreviewUrlRef.current;
    if (urlToRevoke) {
      URL.revokeObjectURL(urlToRevoke);
    }
    iosPreviewUrlRef.current = null;
    setIosSavePreview(null);
  };

  useEffect(() => {
    iosPreviewUrlRef.current = iosSavePreview?.previewUrl ?? null;
  }, [iosSavePreview]);

  useEffect(() => {
    return () => {
      if (iosPreviewUrlRef.current) {
        URL.revokeObjectURL(iosPreviewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!iosSavePreview) return;
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        closeIosSavePreview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [iosSavePreview]);

  useEffect(() => {
    if (!isExportMenuOpen) return;
    const onPointerDown = (pointerEvent: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(pointerEvent.target as Node)
      ) {
        setIsExportMenuOpen(false);
      }
    };
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isExportMenuOpen]);

  const handleExportPng = async (formatType: CalendarExportFormat) => {
    if (isExporting) return;
    try {
      setIsExporting(true);
      setIsExportMenuOpen(false);
      const exportOutcome = await exportUnitCalendarPng({
        displayMonth,
        bookings,
        activeTheme,
        fontClass: activeFontClass || activeTheme.fontClass,
        artMode,
        bannerUrl: bannerLoadFailed ? null : bannerUrl,
        footerLockupUrl: activeTheme.isLight
          ? logoHorizontalColor
          : logoHorizontalDark,
        formatType,
        promoText,
      });
      const formatLabel =
        formatType === 'story' ? 'Story (9:16)' : 'Calendar Card';
      const monthText = format(displayMonth, 'MMMM yyyy');

      if (exportOutcome.outcome === 'downloaded') {
        onExportNotice?.(
          `Downloaded ${monthText} ${formatLabel} PNG.`,
          'success'
        );
      } else if (exportOutcome.outcome === 'shared') {
        onExportNotice?.(`Saved ${monthText} ${formatLabel} PNG.`, 'success');
      } else if (
        exportOutcome.outcome === 'ios-preview' &&
        exportOutcome.pngFile &&
        exportOutcome.pngBlob
      ) {
        if (iosPreviewUrlRef.current) {
          URL.revokeObjectURL(iosPreviewUrlRef.current);
        }
        const nextPreviewUrl = URL.createObjectURL(exportOutcome.pngBlob);
        iosPreviewUrlRef.current = nextPreviewUrl;
        setIosSavePreview({
          previewUrl: nextPreviewUrl,
          filename: exportOutcome.filename,
          pngFile: exportOutcome.pngFile,
          pngBlob: exportOutcome.pngBlob,
          shareTitle:
            exportOutcome.shareTitle ||
            `Unit 4-224 Availability · ${monthText}`,
          formatLabel,
        });
      }
    } catch (exportError) {
      onExportNotice?.(
        exportError instanceof Error
          ? exportError.message
          : 'Failed to export calendar PNG.',
        'error'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleIosNativeShare = () => {
    if (!iosSavePreview) return;
    const activePreview = iosSavePreview;
    if (typeof navigator.share !== 'function') {
      downloadCalendarBlob(activePreview.pngBlob, activePreview.filename);
      closeIosSavePreview();
      onExportNotice?.(
        `Downloaded ${format(displayMonth, 'MMMM yyyy')} ${activePreview.formatLabel} PNG.`,
        'success'
      );
      return;
    }

    // Call navigator.share synchronously inside the tap handler to preserve iOS user gesture.
    navigator
      .share({
        files: [activePreview.pngFile],
        title: activePreview.shareTitle,
      })
      .then(() => {
        closeIosSavePreview();
        onExportNotice?.(
          `Saved ${format(displayMonth, 'MMMM yyyy')} ${activePreview.formatLabel} PNG.`,
          'success'
        );
      })
      .catch((shareError) => {
        if (shareError instanceof DOMException && shareError.name === 'AbortError') {
          return;
        }
        downloadCalendarBlob(activePreview.pngBlob, activePreview.filename);
        closeIosSavePreview();
        onExportNotice?.(
          `Downloaded ${format(displayMonth, 'MMMM yyyy')} ${activePreview.formatLabel} PNG.`,
          'success'
        );
      });
  };

  useEffect(() => {
    let cancelled = false;
    setBannerLoadFailed(false);
    loadThemeBannerUrl(activeTheme.id).then((url) => {
      if (!cancelled) setBannerUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTheme.id]);

  const activeSelectedBooking = selectedBooking
    ? bookings.find((b) => b.id === selectedBooking.id) || null
    : null;

  useEffect(() => {
    if (!selectedBooking) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedBooking(null);
        setConfirmError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedBooking]);

  const closeQuickPeek = () => {
    setSelectedBooking(null);
    setConfirmError(null);
  };

  const handleCopyOpenDates = () => {
    const replyText = formatMonthlyOpenDatesReply({
      displayMonth,
      bookings,
      weekdayRate,
      weekendRate,
    });
    void navigator.clipboard?.writeText(replyText);
    setCopiedOpenDates(true);
    window.setTimeout(() => setCopiedOpenDates(false), 2000);
    onExportNotice?.(
      `Copied ${format(displayMonth, 'MMMM yyyy')} open dates to clipboard.`,
      'success'
    );
  };

  useEffect(() => {
    if (!dragRange) return;
    const handleWindowMouseUp = () => {
      const activeDrag = dragRangeRef.current;
      dragRangeRef.current = null;
      setDragRange(null);
      if (!activeDrag) return;
      const [rangeStart, rangeEnd] =
        activeDrag.start <= activeDrag.current
          ? [activeDrag.start, activeDrag.current]
          : [activeDrag.current, activeDrag.start];
      if (rangeStart !== rangeEnd) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
        onSelectBookingDate?.(rangeStart, rangeEnd);
      }
    };
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        dragRangeRef.current = null;
        setDragRange(null);
      }
    };
    window.addEventListener('mouseup', handleWindowMouseUp);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mouseup', handleWindowMouseUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [dragRange, onSelectBookingDate]);

  useEffect(() => {
    if (!isRangeMode) return;
    const handleEscape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        setIsRangeMode(false);
        setRangeStartIso(null);
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isRangeMode]);

  const handleDayClick = (dayIso: string) => {
    if (suppressNextClickRef.current) return;
    if (!isRangeMode) {
      onSelectBookingDate?.(dayIso);
      return;
    }
    if (!rangeStartIso) {
      setRangeStartIso(dayIso);
      return;
    }
    if (dayIso === rangeStartIso) {
      setRangeStartIso(null);
      return;
    }
    const [selStart, selEnd] =
      rangeStartIso <= dayIso ? [rangeStartIso, dayIso] : [dayIso, rangeStartIso];
    setIsRangeMode(false);
    setRangeStartIso(null);
    onSelectBookingDate?.(selStart, selEnd);
  };

  const startDateDrag = (dayIso: string) => {
    if (isRangeMode) return;
    const next = { start: dayIso, current: dayIso };
    dragRangeRef.current = next;
    setDragRange(next);
  };

  const updateDateDrag = (dayIso: string) => {
    if (!dragRangeRef.current || dragRangeRef.current.current === dayIso) return;
    const next = { start: dragRangeRef.current.start, current: dayIso };
    dragRangeRef.current = next;
    setDragRange(next);
  };

  const handleConfirmSelected = async (bookingId: string) => {
    try {
      setConfirmError(null);
      setIsConfirming(true);
      await updateBookingStatus(bookingId, 'confirmed');
      onBookingsChanged?.();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        closeQuickPeek();
        onUnauthorized?.();
        return;
      }
      setConfirmError(
        err instanceof Error ? err.message : 'Failed to confirm reservation.'
      );
    } finally {
      setIsConfirming(false);
    }
  };

  const monthStart = startOfMonth(displayMonth);
  const monthEnd = endOfMonth(displayMonth);
  const calendarDays = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const leadingBlanks = getDay(monthStart);
  const trailingBlanks = (7 - ((leadingBlanks + calendarDays.length) % 7)) % 7;
  const todayIso = format(new Date(), 'yyyy-MM-dd');

  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');

  const getBookingsForDay = (dayIso: string): BookingRecord[] =>
    activeBookings.filter((b) => dayIso >= b.when && dayIso <= b.untilWhen);

  const hasOvernightStay = (dayIso: string): boolean =>
    activeBookings.some((b) => dayIso >= b.when && dayIso < b.untilWhen);

  const isTurnoverDay = (dayIso: string): boolean =>
    activeBookings.some((b) => b.untilWhen === dayIso) &&
    activeBookings.some((b) => b.when === dayIso);

  const bookedNightsCount = calendarDays.filter((d) =>
    hasOvernightStay(format(d, 'yyyy-MM-dd'))
  ).length;
  const turnoverCount = calendarDays.filter((d) =>
    isTurnoverDay(format(d, 'yyyy-MM-dd'))
  ).length;

  const hasBannerImg = Boolean(bannerUrl && !bannerLoadFailed);
  const isLight = activeTheme.isLight;

  return (
    <>
      <div className="relative border rounded-2xl border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] transition-colors duration-200">
        {/* Photo / Illustrated Header Banner (full uncropped artwork on right) */}
        <div
          className="relative overflow-hidden rounded-t-2xl px-4 sm:px-6 pt-5 pb-4 border-b border-[var(--unit-border)] min-h-[185px] sm:h-[215px] flex items-end"
          style={{ backgroundColor: 'var(--unit-art-bg)' }}
        >
          <div className="absolute inset-0 pointer-events-none select-none overflow-hidden flex justify-end">
            {hasBannerImg ? (
              <img
                src={bannerUrl!}
                alt=""
                aria-hidden="true"
                loading="lazy"
                onError={() => setBannerLoadFailed(true)}
                className="h-full w-auto max-w-full ml-auto object-contain object-right banner-feather"
              />
            ) : (
              <CalendarThemeMotif
                themeId={activeTheme.id}
                className={activeTheme.motifColor}
              />
            )}
          </div>
          <div
            aria-hidden="true"
            className={`absolute inset-0 pointer-events-none ${
              hasBannerImg
                ? isLight
                  ? 'banner-veil-light'
                  : 'banner-veil-dark'
                : ''
            }`}
            style={hasBannerImg ? undefined : { backgroundColor: 'var(--unit-scrim)' }}
          />

          <div className="relative z-10 w-full max-w-xl">
            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2
                  className={`text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--unit-fg)] ${activeFontClass || activeTheme.fontClass}`}
                >
                  {format(displayMonth, 'MMMM yyyy')}
                </h2>
                <span className="text-xs font-medium text-[var(--unit-accent-text)]">
                  · {activeTheme.tag}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onChangeDisplayMonth(startOfMonth(new Date()))}
                  className={`px-2.5 py-1.5 text-xs font-medium border rounded-lg border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
                >
                  Today
                </button>
                <div className="flex items-center p-0.5 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-surface)]">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => onChangeDisplayMonth(subMonths(displayMonth, 1))}
                    className={`p-1.5 rounded-md text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => onChangeDisplayMonth(addMonths(displayMonth, 1))}
                    className={`p-1.5 rounded-md text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <span className="text-xs font-medium tabular-nums text-[var(--unit-muted)] ml-1">
                  {bookedNightsCount}/{calendarDays.length} nights booked
                  {turnoverCount > 0 && (
                    <span>
                      {' '}
                      · {turnoverCount} {turnoverCount === 1 ? 'turnover' : 'turnovers'}
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Platform Legend Strip (below banner so right-side illustration stays uncovered) */}
        <div className="px-3 sm:px-5 lg:px-6 py-2.5 border-b border-[var(--unit-border)] bg-[var(--unit-surface)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {PLATFORMS_LIST.map((platformName) => {
              const config = getPlatformVisualConfig(platformName, isLight);
              return (
                <span
                  key={platformName}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-medium ${config.badgeBg} ${config.badgeText} border ${config.borderAccent}`}
                >
                  <PlatformIcon
                    platform={platformName}
                    className={`w-3.5 h-3.5 shrink-0 ${config.iconColor}`}
                  />
                  <span>{platformName}</span>
                </span>
              );
            })}
          </div>

          <div className="relative flex flex-wrap items-center justify-between sm:justify-start lg:justify-end gap-2 w-full lg:w-auto">
            <div
              role="group"
              aria-label="Calendar grid artwork style"
              className="inline-flex items-center p-0.5 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-bg)] font-medium"
            >
              {ART_MODE_OPTIONS.map((opt) => {
                const isActive = artMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleArtModeChange(opt.id)}
                    className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs whitespace-nowrap rounded-md transition-colors focus-visible:ring-2 ${activeTheme.focusRing} ${
                      isActive
                        ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                        : 'text-[var(--unit-muted)] hover:text-[var(--unit-fg)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-pressed={isRangeMode}
              onClick={() => {
                const next = !isRangeMode;
                setIsRangeMode(next);
                if (!next) setRangeStartIso(null);
              }}
              className={`inline-flex lg:hidden items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs whitespace-nowrap shrink-0 font-medium transition-colors focus-visible:ring-2 ${activeTheme.focusRing} ${
                isRangeMode
                  ? 'border-[var(--unit-accent)] bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                  : 'border-[var(--unit-border)] bg-[var(--unit-bg)] text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)]'
              }`}
              title="Tap check-in then check-out to book a multi-night range (mobile-friendly)"
            >
              <CalendarRange className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{isRangeMode ? 'Selecting Range' : 'Select Range'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyOpenDates}
              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-bg)] text-[11px] sm:text-xs whitespace-nowrap shrink-0 font-medium text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
              title={`Copy ${format(displayMonth, 'MMMM yyyy')} open dates reply for Messenger/Facebook`}
            >
              {copiedOpenDates ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-400">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Copy Open Dates</span>
                </>
              )}
            </button>

            <div className="sm:relative" ref={exportMenuRef}>
              <button
                type="button"
                disabled={isExporting}
                aria-haspopup="menu"
                aria-expanded={isExportMenuOpen}
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-bg)] text-[11px] sm:text-xs whitespace-nowrap shrink-0 font-medium text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors disabled:opacity-50 focus-visible:ring-2 ${activeTheme.focusRing}`}
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{isExporting ? 'Exporting...' : 'Export PNG'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform ${
                    isExportMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isExportMenuOpen && (
                <div
                  role="menu"
                  aria-label="Export calendar as PNG"
                  className="absolute inset-x-0 top-full mt-1.5 sm:inset-x-auto sm:left-0 lg:left-auto lg:right-0 sm:w-72 md:w-80 rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] shadow-2xl p-2 z-30 space-y-1.5"
                >
                  <div className="px-1.5 pt-1 pb-2 border-b border-[var(--unit-border)] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="export-promo-callout"
                        className="text-[11px] font-medium text-[var(--unit-muted)]"
                      >
                        Footer promo / rate callout (optional)
                      </label>
                      {promoText && (
                        <button
                          type="button"
                          onClick={() => handlePromoTextChange('')}
                          className="text-[10px] font-medium text-[var(--unit-muted)] hover:text-[var(--unit-fg)]"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      id="export-promo-callout"
                      type="text"
                      maxLength={140}
                      placeholder="e.g., Weekday ₱1,800 · Weekend ₱2,200"
                      value={promoText}
                      onChange={(e) => handlePromoTextChange(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-xs text-[var(--unit-fg)] placeholder-[var(--unit-muted)] focus:outline-none focus:border-[var(--unit-accent)]"
                    />
                    <div className="flex flex-wrap gap-1">
                      {PROMO_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handlePromoTextChange(preset)}
                          className="px-2 py-0.5 rounded-md border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] text-[10px] text-[var(--unit-muted)] hover:text-[var(--unit-fg)] transition-colors truncate max-w-full"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExportPng('story')}
                    className={`w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--unit-surface-muted)] transition-colors flex items-start gap-2.5 focus-visible:ring-2 ${activeTheme.focusRing}`}
                  >
                    <Smartphone
                      className="w-4 h-4 mt-0.5 shrink-0 text-[var(--unit-accent-text)]"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-[var(--unit-fg)]">
                        FB My Day / Story (9:16)
                      </span>
                      <span className="block text-[11px] text-[var(--unit-muted)]">
                        1080×1920 · Public availability
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExportPng('card')}
                    className={`w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--unit-surface-muted)] transition-colors flex items-start gap-2.5 focus-visible:ring-2 ${activeTheme.focusRing}`}
                  >
                    <ImageIcon
                      className="w-4 h-4 mt-0.5 shrink-0 text-[var(--unit-accent-text)]"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-[var(--unit-fg)]">
                        Full Calendar Card
                      </span>
                      <span className="block text-[11px] text-[var(--unit-muted)]">
                        Unclipped landscape · Public availability
                      </span>
                    </span>
                  </button>

                  <div className="px-2.5 pt-1.5 pb-1 border-t border-[var(--unit-border)] text-[10px] text-[var(--unit-muted)]">
                    Hides guest names, profit &amp; admin controls
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Calendar Grid Body (watermark / full art layer behind frosted cells, horizontally swipeable on narrow screens) */}
        <div
          className={`relative overflow-hidden rounded-b-2xl ${
            hasBannerImg
              ? artMode === 'full'
                ? 'unit-grid-full'
                : 'unit-grid-watermark'
              : ''
          }`}
        >
          {hasBannerImg && (
            <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
              <img
                src={bannerUrl!}
                alt=""
                aria-hidden="true"
                className={
                  artMode === 'full'
                    ? 'w-full h-full object-cover object-center opacity-[0.42]'
                    : 'w-full h-full object-cover object-right opacity-[0.14]'
                }
              />
            </div>
          )}

          <div className="relative z-10 p-3 sm:p-5 overflow-x-auto">
          <div className="min-w-[720px] space-y-1.5">
            {/* Day of Week Headers */}
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium pb-1 text-[var(--unit-muted)]">
              {WEEKDAYS.map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>

            {/* Calendar Cells */}
            {isRangeMode && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-[var(--unit-accent)] bg-[var(--unit-accent-soft)] text-xs font-medium text-[var(--unit-accent-text)]">
                <span>
                  {rangeStartIso
                    ? `Check-in: ${format(parseISO(rangeStartIso), 'MMM d, yyyy')} — tap check-out date`
                    : 'Tap check-in date, then tap check-out date'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsRangeMode(false);
                    setRangeStartIso(null);
                  }}
                  className="text-[11px] font-semibold underline hover:opacity-80 shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}

            {dragRange && dragRange.start !== dragRange.current && (() => {
              const [selStart, selEnd] = dragRange.start <= dragRange.current
                ? [dragRange.start, dragRange.current]
                : [dragRange.current, dragRange.start];
              const dragNights = Math.max(1, differenceInCalendarDays(parseISO(selEnd), parseISO(selStart)));
              return (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-lg border border-[var(--unit-accent)] bg-[var(--unit-accent-soft)] text-xs font-medium text-[var(--unit-accent-text)]">
                  <span>
                    Selected stay: {format(parseISO(selStart), 'MMM d')} → {format(parseISO(selEnd), 'MMM d')} ({dragNights} {dragNights === 1 ? 'night' : 'nights'})
                  </span>
                  <span className="text-[11px] opacity-80">Release to open booking modal</span>
                </div>
              );
            })()}

            <div className={`grid grid-cols-7 gap-1.5 ${dragRange ? 'select-none' : ''}`}>
              {Array.from({ length: leadingBlanks }).map((_, idx) => (
                <div
                  key={`lead-${idx}`}
                  className="min-h-[86px] md:min-h-[100px] rounded-lg border border-[var(--unit-cell-border)] unit-cell-blank bg-[var(--unit-cell-blank)]"
                  aria-hidden="true"
                />
              ))}

              {calendarDays.map((dayItem) => {
                const dayIso = format(dayItem, 'yyyy-MM-dd');
                const dayEvent = getPhCalendarEvent(dayIso);
                const bookingsOnThisDay = getBookingsForDay(dayIso);
                const isOccupiedNight = hasOvernightStay(dayIso);
                const isTurnover = isTurnoverDay(dayIso);
                const isTodayDate = dayIso === todayIso;
                const dragMin = dragRange
                  ? dragRange.start <= dragRange.current
                    ? dragRange.start
                    : dragRange.current
                  : null;
                const dragMax = dragRange
                  ? dragRange.start <= dragRange.current
                    ? dragRange.current
                    : dragRange.start
                  : null;
                const isTapRangeStart = isRangeMode && rangeStartIso === dayIso;
                const isInDragRange = Boolean(
                  isTapRangeStart ||
                    (dragMin && dragMax && dayIso >= dragMin && dayIso <= dragMax)
                );

                return (
                  <div
                    key={dayIso}
                    onMouseEnter={() => updateDateDrag(dayIso)}
                    className={`relative group text-left min-h-[86px] md:min-h-[100px] p-2 rounded-lg border transition-colors flex flex-col justify-between ${
                      isInDragRange
                        ? 'bg-[var(--unit-accent-soft)] ring-2 ring-inset ring-[var(--unit-accent)]'
                        : isOccupiedNight
                        ? 'unit-cell-occupied bg-[var(--unit-cell-occupied)]'
                        : 'unit-cell-vacant bg-[var(--unit-cell-vacant)] hover:bg-[var(--unit-cell-occupied)]'
                    }`}
                    style={{
                      borderColor: isInDragRange || isTodayDate
                        ? 'var(--unit-accent)'
                        : 'var(--unit-cell-border)',
                      boxShadow: !isInDragRange && isTodayDate
                        ? 'inset 0 0 0 1px var(--unit-accent)'
                        : undefined,
                    }}
                  >
                    <button
                      type="button"
                      onMouseDown={(mouseEvent) => {
                        if (mouseEvent.button !== 0) return;
                        startDateDrag(dayIso);
                      }}
                      onClick={() => handleDayClick(dayIso)}
                      aria-label={`Add reservation starting ${format(dayItem, 'MMMM d, yyyy')}${
                        dayEvent ? ` (${dayEvent.label})` : ''
                      }`}
                      className={`absolute inset-0 rounded-lg focus-visible:ring-2 ${activeTheme.focusRing}`}
                    />

                    <div className="relative z-10 w-full pointer-events-none">
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs tabular-nums ${
                            isTodayDate
                              ? 'text-[var(--unit-accent-text)] font-semibold'
                              : 'text-[var(--unit-fg)] font-medium'
                          }`}
                        >
                          {format(dayItem, 'd')}
                        </span>

                        <div className="flex items-center gap-1">
                          {isTurnover && (
                            <span
                              title="Same-day turnover: 11 AM out, 2 PM in"
                              className={`inline-flex items-center gap-0.5 text-[10px] font-medium px-1 py-0.5 rounded ${
                                isLight
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              <ArrowLeftRight className="w-2.5 h-2.5" aria-hidden="true" />
                            </span>
                          )}
                          {isTodayDate && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]">
                              Today
                            </span>
                          )}
                          <Plus
                            className="w-3 h-3 text-[var(--unit-muted)] opacity-0 group-hover:opacity-100 transition-opacity"
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      {dayEvent && (
                        <div
                          title={dayEvent.label}
                          className="text-[10px] font-medium leading-tight truncate mt-0.5 text-[var(--unit-accent-text)]"
                        >
                          {dayEvent.label}
                        </div>
                      )}
                    </div>

                    {/* Booking chips */}
                    <div className="relative z-10 space-y-1 mt-1.5 w-full">
                      {isLoading && bookings.length === 0 ? (
                        // unslop-anything-ignore decorative-pulse
                        <div className="h-4 w-full rounded motion-safe:animate-pulse motion-reduce:animate-none bg-[var(--unit-surface-muted)]" />
                      ) : (
                        bookingsOnThisDay.map((bookingEntry) => {
                          const visualConfig = getPlatformVisualConfig(
                            bookingEntry.where,
                            isLight
                          );
                          const isCheckInDay = dayIso === bookingEntry.when;
                          const isCheckOutDay = dayIso === bookingEntry.untilWhen;

                          return (
                            <button
                              key={bookingEntry.id}
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setSelectedBooking(bookingEntry);
                              }}
                              title={`${bookingEntry.who} (${bookingEntry.where}, ${bookingEntry.status}): ${bookingEntry.when} to ${bookingEntry.untilWhen}`}
                              className={`w-full text-left px-1.5 py-1 rounded text-[11px] font-medium leading-tight flex items-center justify-between gap-1 cursor-pointer focus-visible:ring-2 ${activeTheme.focusRing} ${visualConfig.barColor} ${
                                bookingEntry.status === 'pending'
                                  ? 'border border-dashed opacity-80'
                                  : ''
                              }`}
                            >
                              <span className="flex items-center gap-1 min-w-0">
                                <PlatformIcon
                                  platform={bookingEntry.where}
                                  className={`w-3 h-3 shrink-0 ${visualConfig.iconColor}`}
                                />
                                <span className="truncate">
                                  {bookingEntry.who}
                                  {bookingEntry.status === 'pending' ? ' · Pending' : ''}
                                </span>
                              </span>
                              {isCheckInDay && (
                                <span
                                  className={`text-[9px] font-semibold px-1 rounded shrink-0 ${activeTheme.inOutBadge}`}
                                >
                                  IN
                                </span>
                              )}
                              {isCheckOutDay && (
                                <span
                                  className={`text-[9px] font-semibold px-1 rounded shrink-0 ${activeTheme.inOutBadge}`}
                                >
                                  OUT
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}

              {Array.from({ length: trailingBlanks }).map((_, idx) => (
                <div
                  key={`trail-${idx}`}
                  className="min-h-[86px] md:min-h-[100px] rounded-lg border border-[var(--unit-cell-border)] unit-cell-blank bg-[var(--unit-cell-blank)]"
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
          </div>
        </div>
      </div>

      {activeSelectedBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-peek-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label="Close reservation details"
            onClick={closeQuickPeek}
            className="fixed inset-0 bg-black/65"
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] p-5 shadow-2xl text-[var(--unit-fg)] space-y-4">
            {(() => {
              const pConfig = getPlatformVisualConfig(
                activeSelectedBooking.where,
                isLight
              );
              const nights = Math.max(
                1,
                differenceInCalendarDays(
                  parseISO(activeSelectedBooking.untilWhen),
                  parseISO(activeSelectedBooking.when)
                )
              );
              const totalAmount = activeSelectedBooking.amount ?? 0;
              const dpAmount = activeSelectedBooking.dp ?? 0;
              const balanceAmount = Math.max(0, totalAmount - dpAmount);

              return (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <h3
                        id="quick-peek-title"
                        className="text-base font-semibold text-[var(--unit-fg)] truncate"
                      >
                        {activeSelectedBooking.who}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${pConfig.badgeBg} ${pConfig.badgeText} border ${pConfig.borderAccent}`}
                        >
                          <PlatformIcon
                            platform={activeSelectedBooking.where}
                            className="w-3.5 h-3.5 shrink-0"
                          />
                          {activeSelectedBooking.where}
                        </span>
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium capitalize ${
                            activeSelectedBooking.status === 'confirmed'
                              ? isLight
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                              : isLight
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          {activeSelectedBooking.status}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={closeQuickPeek}
                      aria-label="Close"
                      className={`p-1.5 rounded-lg text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="rounded-lg border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--unit-muted)]">Stay</span>
                      <span className="font-mono tabular-nums text-[var(--unit-fg)]">
                        {activeSelectedBooking.when} → {activeSelectedBooking.untilWhen} ({nights}{' '}
                        {nights === 1 ? 'night' : 'nights'})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--unit-muted)]">Schedule</span>
                      <span className="text-[var(--unit-fg)]">2:00 PM in · 11:00 AM out</span>
                    </div>
                    {(totalAmount > 0 || dpAmount > 0) && (
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--unit-border)] tabular-nums">
                        <span className="text-[var(--unit-muted)]">Rate / DP / Bal</span>
                        <span className="text-[var(--unit-accent-text)] font-medium">
                          ₱{totalAmount.toLocaleString('en-US')} · DP ₱
                          {dpAmount.toLocaleString('en-US')} · Bal ₱
                          {balanceAmount.toLocaleString('en-US')}
                        </span>
                      </div>
                    )}
                    {activeSelectedBooking.notes && (
                      <div className="pt-1.5 border-t border-[var(--unit-border)] text-[var(--unit-fg)]">
                        {activeSelectedBooking.notes}
                      </div>
                    )}
                  </div>

                  {confirmError && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{confirmError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {activeSelectedBooking.status === 'pending' && (
                      <button
                        type="button"
                        disabled={isConfirming}
                        onClick={() => handleConfirmSelected(activeSelectedBooking.id)}
                        className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 ${
                          isLight
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border-emerald-300'
                            : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border-emerald-500/30'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isConfirming ? 'Confirming...' : 'Confirm'}</span>
                      </button>
                    )}
                    {activeSelectedBooking.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() =>
                          setQuickPeekCopySummary({
                            ...activeSelectedBooking,
                            wifiPassword,
                            lockboxPin,
                          })
                        }
                        className="px-3 py-2 rounded-lg text-xs font-medium border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] text-[var(--unit-fg)] hover:opacity-85 transition-opacity inline-flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy Check-in</span>
                      </button>
                    )}
                    {activeSelectedBooking.status !== 'cancelled' && (
                      <a
                        href={`/booth?bookingId=${encodeURIComponent(activeSelectedBooking.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 rounded-lg text-xs font-medium border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] text-[var(--unit-fg)] hover:opacity-85 transition-opacity inline-flex items-center gap-1.5"
                      >
                        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          Album{activeSelectedBooking.boothPin ? ` (${activeSelectedBooking.boothPin})` : ''}
                        </span>
                        <ExternalLink className="w-3 h-3 opacity-70" aria-hidden="true" />
                      </a>
                    )}
                    {onEditBooking && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetBooking = activeSelectedBooking;
                          closeQuickPeek();
                          onEditBooking(targetBooking);
                        }}
                        className="px-3 py-2 rounded-lg text-xs font-medium border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] text-[var(--unit-fg)] hover:opacity-85 transition-opacity inline-flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    )}
                    {onOpenGenerator && (
                      <button
                        type="button"
                        onClick={() => {
                          closeQuickPeek();
                          onOpenGenerator(activeSelectedBooking);
                        }}
                        className="px-3 py-2 rounded-lg text-xs font-medium bg-[var(--unit-accent)] text-white hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open in Generator</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const checkInDate = activeSelectedBooking.when;
                        closeQuickPeek();
                        onSelectBookingDate?.(checkInDate);
                      }}
                      className="px-3 py-2 rounded-lg text-xs font-medium border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] text-[var(--unit-fg)] hover:opacity-85 transition-opacity"
                    >
                      Add on {activeSelectedBooking.when}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      <CheckInCopyPromptModal
        isOpen={Boolean(quickPeekCopySummary)}
        booking={quickPeekCopySummary}
        lockboxPin={lockboxPin}
        onClose={() => setQuickPeekCopySummary(null)}
        onCopied={(msg) => onExportNotice?.(msg)}
      />

      {iosSavePreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-save-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label="Close image preview"
            onClick={closeIosSavePreview}
            className="fixed inset-0 bg-black/65"
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] p-4 sm:p-5 shadow-2xl text-[var(--unit-fg)] space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="ios-save-preview-title"
                  className="text-base font-semibold text-[var(--unit-fg)]"
                >
                  Save {iosSavePreview.formatLabel}
                </h3>
                <p className="text-xs text-[var(--unit-muted)] mt-0.5">
                  Tap Save to Photos (then pick Save Image), or press &amp; hold
                  the image to save directly to Photos.
                </p>
              </div>
              <button
                type="button"
                onClick={closeIosSavePreview}
                aria-label="Close"
                className={`p-1.5 rounded-lg text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] p-2">
              <img
                src={iosSavePreview.previewUrl}
                alt="Unit 4-224 calendar preview"
                className="max-h-[58vh] w-auto mx-auto rounded-lg border border-[var(--unit-border)] object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const activePreview = iosSavePreview;
                  downloadCalendarBlob(
                    activePreview.pngBlob,
                    activePreview.filename
                  );
                  closeIosSavePreview();
                  onExportNotice?.(
                    `Downloaded ${format(displayMonth, 'MMMM yyyy')} ${activePreview.formatLabel} PNG.`,
                    'success'
                  );
                }}
                className={`px-3 py-2 rounded-lg text-xs font-medium border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] text-[var(--unit-fg)] hover:opacity-85 transition-opacity inline-flex items-center gap-1.5 focus-visible:ring-2 ${activeTheme.focusRing}`}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download File</span>
              </button>

              {typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={handleIosNativeShare}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--unit-accent)] text-white hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 focus-visible:ring-2 ${activeTheme.focusRing}`}
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save to Photos</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
