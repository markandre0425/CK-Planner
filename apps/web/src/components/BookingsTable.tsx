import React, { useEffect, useRef, useState } from 'react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import {
  Search,
  Trash2,
  Check,
  AlertTriangle,
  X,
  FileText,
  Pencil,
  ChevronDown,
  Layers,
  CircleDot,
  ArrowUpDown,
  Banknote,
  Copy,
} from 'lucide-react';
import { BookingPlatform, BookingRecord } from '../types.js';
import { getPlatformVisualConfig } from '../utils/platformColors.js';
import { GuestSummaryInput } from '../utils/bookingSummary.js';
import { PlatformIcon } from './PlatformIcon.js';
import { CheckInCopyPromptModal } from './CheckInCopyPromptModal.js';
import {
  deleteBookingById,
  updateBooking,
  updateBookingStatus,
  UnauthorizedError,
} from '../api.js';

interface BookingsTableProps {
  bookings: BookingRecord[];
  isLoading?: boolean;
  initialStatusFilter?: string;
  isLight?: boolean;
  wifiPassword?: string;
  lockboxPin?: string;
  onBookingsChanged: () => void;
  onEditBooking?: (booking: BookingRecord) => void;
  onOpenGenerator?: (booking: BookingRecord) => void;
  onNotify?: (message: string) => void;
  onUnauthorized?: () => void;
}

function buildGeneratorUrl(booking: BookingRecord): string {
  const params = new URLSearchParams({
    guest: booking.who,
    checkin: booking.when,
    checkout: booking.untilWhen,
    doc: 'receipt',
  });
  if (booking.amount && booking.amount > 0) params.set('amount', String(booking.amount));
  if (booking.dp && booking.dp > 0) params.set('dp', String(booking.dp));
  return `/generator/?${params.toString()}`;
}

const PLATFORM_FILTER_OPTIONS: Array<{ value: 'all' | BookingPlatform; label: string }> = [
  { value: 'all', label: 'All Platforms' },
  { value: 'Airbnb', label: 'Airbnb' },
  { value: 'Facebook', label: 'Facebook' },
  { value: 'Agoda', label: 'Agoda' },
  { value: 'Booking.com', label: 'Booking.com' },
  { value: 'Walk-in', label: 'Walk-in' },
  { value: 'Direct', label: 'Direct' },
];

const STATUS_FILTER_OPTIONS: Array<{
  value: 'all' | 'confirmed' | 'pending' | 'cancelled';
  label: string;
  dotClass?: string;
}> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'confirmed', label: 'Confirmed', dotClass: 'bg-emerald-500' },
  { value: 'pending', label: 'Pending', dotClass: 'bg-amber-500' },
  { value: 'cancelled', label: 'Cancelled', dotClass: 'bg-rose-500' },
];

export const BookingsTable: React.FC<BookingsTableProps> = ({
  bookings,
  isLoading = false,
  initialStatusFilter = 'all',
  isLight = false,
  wifiPassword,
  lockboxPin,
  onBookingsChanged,
  onEditBooking,
  onOpenGenerator,
  onNotify,
  onUnauthorized,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | BookingPlatform>('all');
  const [isPlatformMenuOpen, setIsPlatformMenuOpen] = useState(false);
  const [highlightedPlatformIndex, setHighlightedPlatformIndex] = useState<number>(-1);
  const platformMenuRef = useRef<HTMLDivElement>(null);
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [isStatusMenuOpen, setIsStatusMenuOpen] = useState(false);
  const [highlightedStatusIndex, setHighlightedStatusIndex] = useState<number>(-1);
  const statusMenuRef = useRef<HTMLDivElement>(null);
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'soonest' | 'latest' | 'amount-desc'>('soonest');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingBookingId, setDeletingBookingId] = useState<string | null>(null);
  const [updatingBookingId, setUpdatingBookingId] = useState<string | null>(null);
  const [settlingPaymentId, setSettlingPaymentId] = useState<string | null>(null);
  const [copiedBookingId, setCopiedBookingId] = useState<string | null>(null);
  const [copyPromptBooking, setCopyPromptBooking] = useState<{
    id: string;
    summary: GuestSummaryInput;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    if (!isPlatformMenuOpen && !isStatusMenuOpen) return;
    const handleOutsideClick = (mouseEvent: MouseEvent) => {
      const targetNode = mouseEvent.target as Node;
      if (isPlatformMenuOpen && platformMenuRef.current && !platformMenuRef.current.contains(targetNode)) {
        setIsPlatformMenuOpen(false);
      }
      if (isStatusMenuOpen && statusMenuRef.current && !statusMenuRef.current.contains(targetNode)) {
        setIsStatusMenuOpen(false);
      }
    };
    const handleEscape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        setIsPlatformMenuOpen(false);
        setIsStatusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isPlatformMenuOpen, isStatusMenuOpen]);

  const handlePlatformTriggerKeyDown = (keyEvent: React.KeyboardEvent<HTMLButtonElement>) => {
    if (keyEvent.key === 'ArrowDown' || keyEvent.key === 'ArrowUp') {
      keyEvent.preventDefault();
      const step = keyEvent.key === 'ArrowDown' ? 1 : -1;
      if (!isPlatformMenuOpen) {
        const selectedIdx = PLATFORM_FILTER_OPTIONS.findIndex((opt) => opt.value === platformFilter);
        setHighlightedPlatformIndex(selectedIdx >= 0 ? selectedIdx : 0);
        setIsStatusMenuOpen(false);
        setIsPlatformMenuOpen(true);
        return;
      }
      setHighlightedPlatformIndex((prevIdx) => {
        const count = PLATFORM_FILTER_OPTIONS.length;
        const baseIdx = prevIdx < 0 ? 0 : prevIdx;
        return (baseIdx + step + count) % count;
      });
    } else if (keyEvent.key === 'Enter' && isPlatformMenuOpen) {
      keyEvent.preventDefault();
      const chosenIdx = highlightedPlatformIndex >= 0 ? highlightedPlatformIndex : 0;
      const chosenOption = PLATFORM_FILTER_OPTIONS[chosenIdx];
      if (chosenOption) {
        setPlatformFilter(chosenOption.value);
      }
      setIsPlatformMenuOpen(false);
    } else if (keyEvent.key === 'Escape' && isPlatformMenuOpen) {
      keyEvent.preventDefault();
      setIsPlatformMenuOpen(false);
    }
  };

  const handleStatusTriggerKeyDown = (keyEvent: React.KeyboardEvent<HTMLButtonElement>) => {
    if (keyEvent.key === 'ArrowDown' || keyEvent.key === 'ArrowUp') {
      keyEvent.preventDefault();
      const step = keyEvent.key === 'ArrowDown' ? 1 : -1;
      if (!isStatusMenuOpen) {
        const selectedIdx = STATUS_FILTER_OPTIONS.findIndex((opt) => opt.value === statusFilter);
        setHighlightedStatusIndex(selectedIdx >= 0 ? selectedIdx : 0);
        setIsPlatformMenuOpen(false);
        setIsStatusMenuOpen(true);
        return;
      }
      setHighlightedStatusIndex((prevIdx) => {
        const count = STATUS_FILTER_OPTIONS.length;
        const baseIdx = prevIdx < 0 ? 0 : prevIdx;
        return (baseIdx + step + count) % count;
      });
    } else if (keyEvent.key === 'Enter' && isStatusMenuOpen) {
      keyEvent.preventDefault();
      const chosenIdx = highlightedStatusIndex >= 0 ? highlightedStatusIndex : 0;
      const chosenOption = STATUS_FILTER_OPTIONS[chosenIdx];
      if (chosenOption) {
        setStatusFilter(chosenOption.value);
      }
      setIsStatusMenuOpen(false);
    } else if (keyEvent.key === 'Escape' && isStatusMenuOpen) {
      keyEvent.preventDefault();
      setIsStatusMenuOpen(false);
    }
  };

  const unpaidBookingsCount = bookings.filter(
    (b) => b.status !== 'cancelled' && Math.max(0, (b.amount ?? 0) - (b.dp ?? 0)) > 0
  ).length;

  const filteredBookings = bookings
    .filter((bookingItem) => {
      const matchesSearch =
        bookingItem.who.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (bookingItem.notes &&
          bookingItem.notes.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesPlatform =
        platformFilter === 'all' || bookingItem.where === platformFilter;

      const matchesStatus =
        statusFilter === 'all' || bookingItem.status === statusFilter;

      const matchesUnpaid =
        !unpaidOnly ||
        (bookingItem.status !== 'cancelled' &&
          Math.max(0, (bookingItem.amount ?? 0) - (bookingItem.dp ?? 0)) > 0);

      return matchesSearch && matchesPlatform && matchesStatus && matchesUnpaid;
    })
    .sort((a, b) => {
      if (sortBy === 'latest') {
        return b.when.localeCompare(a.when);
      }
      if (sortBy === 'amount-desc') {
        const diff = (b.amount ?? 0) - (a.amount ?? 0);
        return diff !== 0 ? diff : a.when.localeCompare(b.when);
      }
      return a.when.localeCompare(b.when);
    });

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    platformFilter !== 'all' ||
    statusFilter !== 'all' ||
    unpaidOnly;

  const handleConfirmBooking = async (bookingId: string) => {
    try {
      setActionError(null);
      setUpdatingBookingId(bookingId);
      await updateBookingStatus(bookingId, 'confirmed');
      onBookingsChanged();
    } catch (updateError) {
      if (updateError instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setActionError(
        updateError instanceof Error
          ? updateError.message
          : 'Failed to confirm reservation.'
      );
    } finally {
      setUpdatingBookingId(null);
    }
  };

  const handleMarkPaid = async (bookingEntry: BookingRecord) => {
    try {
      setActionError(null);
      setSettlingPaymentId(bookingEntry.id);
      await updateBooking(bookingEntry.id, {
        dp: bookingEntry.amount ?? 0,
        status: bookingEntry.status === 'pending' ? 'confirmed' : bookingEntry.status,
      });
      onBookingsChanged();
    } catch (updateError) {
      if (updateError instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setActionError(
        updateError instanceof Error
          ? updateError.message
          : 'Failed to mark reservation as paid.'
      );
    } finally {
      setSettlingPaymentId(null);
    }
  };

  const handleCopyCheckInSummary = (bookingEntry: BookingRecord) => {
    setCopyPromptBooking({
      id: bookingEntry.id,
      summary: {
        ...bookingEntry,
        wifiPassword,
        lockboxPin,
      },
    });
  };

  const handleDeleteBooking = async (bookingId: string) => {
    try {
      setActionError(null);
      setDeletingBookingId(bookingId);
      await deleteBookingById(bookingId);
      setConfirmDeleteId(null);
      onBookingsChanged();
    } catch (deleteError) {
      if (deleteError instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setActionError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Failed to delete reservation.'
      );
    } finally {
      setDeletingBookingId(null);
    }
  };

  const activePlatformOption =
    PLATFORM_FILTER_OPTIONS.find((opt) => opt.value === platformFilter) ||
    PLATFORM_FILTER_OPTIONS[0];

  const activeStatusOption =
    STATUS_FILTER_OPTIONS.find((opt) => opt.value === statusFilter) ||
    STATUS_FILTER_OPTIONS[0];

  const todayIso = format(new Date(), 'yyyy-MM-dd');

  return (
    <div className="bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl overflow-visible transition-colors">
      {/* Table Controls */}
      <div className="p-3.5 sm:p-4 border-b border-[var(--unit-border)] rounded-t-xl flex flex-col md:flex-row gap-2.5 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search
            className="w-4 h-4 text-[var(--unit-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search reservations by guest or notes"
            placeholder="Search guest or notes..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-sm text-[var(--unit-fg)] placeholder-[var(--unit-muted)] focus-visible:border-[var(--unit-accent)]"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full md:w-auto">
          <div className="relative min-w-0 w-full sm:w-44" ref={platformMenuRef}>
            <button
              type="button"
              aria-label="Filter by platform"
              aria-haspopup="listbox"
              aria-expanded={isPlatformMenuOpen}
              onClick={() => {
                const nextOpen = !isPlatformMenuOpen;
                setIsPlatformMenuOpen(nextOpen);
                if (nextOpen) {
                  setIsStatusMenuOpen(false);
                  const selectedIdx = PLATFORM_FILTER_OPTIONS.findIndex(
                    (opt) => opt.value === platformFilter
                  );
                  setHighlightedPlatformIndex(selectedIdx >= 0 ? selectedIdx : 0);
                }
              }}
              onKeyDown={handlePlatformTriggerKeyDown}
              className={`w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-medium bg-[var(--unit-bg)] text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors ${
                isPlatformMenuOpen
                  ? 'border-[var(--unit-accent)]'
                  : 'border-[var(--unit-border)]'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                {activePlatformOption.value === 'all' ? (
                  <Layers
                    className="w-3.5 h-3.5 shrink-0 text-[var(--unit-accent-text)]"
                    aria-hidden="true"
                  />
                ) : (
                  <PlatformIcon
                    platform={activePlatformOption.value}
                    className={`w-3.5 h-3.5 shrink-0 ${
                      getPlatformVisualConfig(activePlatformOption.value, isLight).iconColor
                    }`}
                  />
                )}
                <span className="truncate">{activePlatformOption.label}</span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 text-[var(--unit-muted)] transition-transform ${
                  isPlatformMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {isPlatformMenuOpen && (
              <div
                role="listbox"
                aria-label="Filter by platform"
                className="absolute left-0 sm:right-0 sm:left-auto mt-1.5 w-full sm:w-48 rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] shadow-2xl p-1.5 z-50 space-y-0.5"
              >
                {PLATFORM_FILTER_OPTIONS.map((platformOption, optionIndex) => {
                  const isSelected = platformFilter === platformOption.value;
                  const isHighlighted = highlightedPlatformIndex === optionIndex;
                  return (
                    <button
                      key={platformOption.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedPlatformIndex(optionIndex)}
                      onClick={() => {
                        setPlatformFilter(platformOption.value);
                        setIsPlatformMenuOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                          : isHighlighted
                          ? 'bg-[var(--unit-surface-muted)] text-[var(--unit-fg)]'
                          : 'hover:bg-[var(--unit-surface-muted)] text-[var(--unit-fg)]'
                      } ${
                        isHighlighted ? 'ring-1 ring-inset ring-[var(--unit-accent)]' : ''
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {platformOption.value === 'all' ? (
                          <Layers
                            className="w-3.5 h-3.5 shrink-0 text-[var(--unit-accent-text)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <PlatformIcon
                            platform={platformOption.value}
                            className={`w-3.5 h-3.5 shrink-0 ${
                              getPlatformVisualConfig(platformOption.value, isLight).iconColor
                            }`}
                          />
                        )}
                        <span className="truncate">{platformOption.label}</span>
                      </span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="relative min-w-0 w-full sm:w-40" ref={statusMenuRef}>
            <button
              type="button"
              aria-label="Filter by status"
              aria-haspopup="listbox"
              aria-expanded={isStatusMenuOpen}
              onClick={() => {
                const nextOpen = !isStatusMenuOpen;
                setIsStatusMenuOpen(nextOpen);
                if (nextOpen) {
                  setIsPlatformMenuOpen(false);
                  const selectedIdx = STATUS_FILTER_OPTIONS.findIndex(
                    (opt) => opt.value === statusFilter
                  );
                  setHighlightedStatusIndex(selectedIdx >= 0 ? selectedIdx : 0);
                }
              }}
              onKeyDown={handleStatusTriggerKeyDown}
              className={`w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-medium bg-[var(--unit-bg)] text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors ${
                isStatusMenuOpen
                  ? 'border-[var(--unit-accent)]'
                  : 'border-[var(--unit-border)]'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                {activeStatusOption.dotClass ? (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${activeStatusOption.dotClass}`}
                    aria-hidden="true"
                  />
                ) : (
                  <CircleDot
                    className="w-3.5 h-3.5 shrink-0 text-[var(--unit-accent-text)]"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{activeStatusOption.label}</span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 text-[var(--unit-muted)] transition-transform ${
                  isStatusMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {isStatusMenuOpen && (
              <div
                role="listbox"
                aria-label="Filter by status"
                className="absolute right-0 mt-1.5 w-full sm:w-44 rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] shadow-2xl p-1.5 z-50 space-y-0.5"
              >
                {STATUS_FILTER_OPTIONS.map((statusOption, optionIndex) => {
                  const isSelected = statusFilter === statusOption.value;
                  const isHighlighted = highlightedStatusIndex === optionIndex;
                  return (
                    <button
                      key={statusOption.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedStatusIndex(optionIndex)}
                      onClick={() => {
                        setStatusFilter(statusOption.value);
                        setIsStatusMenuOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                          : isHighlighted
                          ? 'bg-[var(--unit-surface-muted)] text-[var(--unit-fg)]'
                          : 'hover:bg-[var(--unit-surface-muted)] text-[var(--unit-fg)]'
                      } ${
                        isHighlighted ? 'ring-1 ring-inset ring-[var(--unit-accent)]' : ''
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {statusOption.dotClass ? (
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${statusOption.dotClass}`}
                            aria-hidden="true"
                          />
                        ) : (
                          <CircleDot
                            className="w-3.5 h-3.5 shrink-0 text-[var(--unit-accent-text)]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{statusOption.label}</span>
                      </span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-pressed={unpaidOnly}
            onClick={() => setUnpaidOnly((prev) => !prev)}
            className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              unpaidOnly
                ? isLight
                  ? 'bg-amber-100 border-amber-400 text-amber-900'
                  : 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                : 'bg-[var(--unit-bg)] border-[var(--unit-border)] text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)]'
            }`}
            title="Show only bookings with an unpaid balance"
          >
            <Banknote className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Unpaid ({unpaidBookingsCount})</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSortBy((prev) =>
                prev === 'soonest' ? 'latest' : prev === 'latest' ? 'amount-desc' : 'soonest'
              )
            }
            className="px-3 py-2 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-bg)] hover:bg-[var(--unit-surface-muted)] text-xs font-medium text-[var(--unit-fg)] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            title="Cycle sort order (Soonest, Latest, Highest ₱)"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-[var(--unit-muted)] shrink-0" aria-hidden="true" />
            <span>
              {sortBy === 'soonest' ? 'Soonest' : sortBy === 'latest' ? 'Latest' : 'Highest ₱'}
            </span>
          </button>
        </div>
      </div>

      {/* Inline Action Error */}
      {actionError && (
        <div
          role="alert"
          className="mx-3.5 sm:mx-4 mt-3 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {actionError}
          </span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setActionError(null)}
            className="p-1 rounded hover:bg-rose-500/20 text-rose-200"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Table View */}
      <div className="overflow-x-auto rounded-b-xl">
        <table className="w-full text-left text-sm">
          <thead className="bg-[var(--unit-surface-muted)] text-[var(--unit-muted)] text-[11px] uppercase tracking-wider font-medium border-b border-[var(--unit-border)]">
            <tr>
              <th className="px-3.5 sm:px-5 py-3">Guest</th>
              <th className="px-3.5 sm:px-5 py-3">Platform</th>
              <th className="px-3.5 sm:px-5 py-3">Stay Dates</th>
              <th className="px-3.5 sm:px-5 py-3 text-right">Nights</th>
              <th className="px-3.5 sm:px-5 py-3">Status</th>
              <th className="px-3.5 sm:px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--unit-border)]">
            {isLoading && bookings.length === 0 ? (
              [0, 1, 2].map((rowIdx) => (
                <tr key={rowIdx} className="animate-pulse">
                  <td colSpan={6} className="px-3.5 sm:px-5 py-4">
                    <div className="h-4 bg-[var(--unit-surface-muted)] rounded w-full" />
                  </td>
                </tr>
              ))
            ) : filteredBookings.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-[var(--unit-muted)] text-sm">
                  {bookings.length === 0 ? (
                    'No reservations recorded yet.'
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <span>No reservations match your filters.</span>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setPlatformFilter('all');
                            setStatusFilter('all');
                            setUnpaidOnly(false);
                          }}
                          className="text-xs font-medium text-[var(--unit-accent-text)] hover:opacity-80 underline"
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              filteredBookings.map((bookingEntry) => {
                const config = getPlatformVisualConfig(bookingEntry.where, isLight);
                const nightsCount = Math.max(
                  1,
                  differenceInCalendarDays(
                    parseISO(bookingEntry.untilWhen),
                    parseISO(bookingEntry.when)
                  )
                );
                const isConfirmingDelete = confirmDeleteId === bookingEntry.id;
                const isCheckingInToday =
                  bookingEntry.status !== 'cancelled' && bookingEntry.when === todayIso;
                const isCheckingOutToday =
                  bookingEntry.status !== 'cancelled' && bookingEntry.untilWhen === todayIso;
                const unpaidBalance =
                  bookingEntry.status !== 'cancelled'
                    ? Math.max(
                        0,
                        Math.round(((bookingEntry.amount ?? 0) - (bookingEntry.dp ?? 0)) * 100) / 100
                      )
                    : 0;

                return (
                  <tr
                    key={bookingEntry.id}
                    className="hover:bg-[var(--unit-surface-muted)] transition-colors"
                  >
                    {/* Who */}
                    <td className="px-3.5 sm:px-5 py-3.5 font-medium text-[var(--unit-fg)]">
                      <div>{bookingEntry.who}</div>
                      {bookingEntry.notes && (
                        <div className="text-xs font-normal text-[var(--unit-muted)] mt-0.5 line-clamp-1">
                          {bookingEntry.notes}
                        </div>
                      )}
                    </td>

                    {/* Where */}
                    <td className="px-3.5 sm:px-5 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${config.badgeBg} ${config.badgeText} border ${config.borderAccent}`}
                      >
                        <PlatformIcon
                          platform={bookingEntry.where}
                          className="w-3.5 h-3.5 shrink-0"
                        />
                        {bookingEntry.where}
                      </span>
                    </td>

                    {/* Stay Dates */}
                    <td className="px-3.5 sm:px-5 py-3.5 text-[var(--unit-fg)] whitespace-nowrap">
                      <div className="font-mono text-xs tabular-nums flex items-center gap-1.5">
                        <span>
                          {bookingEntry.when} <span className="text-[var(--unit-muted)]">→</span>{' '}
                          {bookingEntry.untilWhen}
                        </span>
                        {isCheckingInToday && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold ${isLight ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'}`}
                          >
                            In Today
                          </span>
                        )}
                        {isCheckingOutToday && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold ${isLight ? 'bg-sky-100 text-sky-800 border border-sky-300' : 'bg-sky-500/15 text-sky-300 border border-sky-500/35'}`}
                          >
                            Out Today
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--unit-muted)] mt-0.5">
                        2:00 PM in · 11:00 AM out
                      </div>
                    </td>

                    {/* Nights / Amount */}
                    <td className="px-3.5 sm:px-5 py-3.5 text-[var(--unit-fg)] text-xs font-mono tabular-nums text-right whitespace-nowrap">
                      <div>{nightsCount} {nightsCount === 1 ? 'night' : 'nights'}</div>
                      {bookingEntry.amount !== undefined && bookingEntry.amount > 0 && (
                        <div className="text-[11px] text-[var(--unit-accent-text)] mt-0.5">
                          ₱{bookingEntry.amount.toLocaleString('en-US')}
                        </div>
                      )}
                      {unpaidBalance > 0 && (
                        <div
                          className={`text-[10px] font-medium mt-0.5 ${isLight ? 'text-amber-700' : 'text-amber-300'}`}
                        >
                          Bal ₱{unpaidBalance.toLocaleString('en-US')}
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-3.5 sm:px-5 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium capitalize ${
                          bookingEntry.status === 'confirmed'
                            ? isLight
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                            : bookingEntry.status === 'pending'
                            ? isLight
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                            : isLight
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : 'bg-rose-500/10 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {bookingEntry.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-3.5 sm:px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {bookingEntry.status === 'pending' && !isConfirmingDelete && (
                          <button
                            type="button"
                            onClick={() => handleConfirmBooking(bookingEntry.id)}
                            disabled={updatingBookingId === bookingEntry.id}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50 inline-flex items-center gap-1 ${
                              isLight
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border-emerald-300'
                                : 'bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border-emerald-500/30'
                            }`}
                            aria-label={`Confirm reservation for ${bookingEntry.who}`}
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Confirm</span>
                          </button>
                        )}

                        {unpaidBalance > 0 && !isConfirmingDelete && (
                          <button
                            type="button"
                            onClick={() => handleMarkPaid(bookingEntry)}
                            disabled={settlingPaymentId === bookingEntry.id}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50 inline-flex items-center gap-1 ${
                              isLight
                                ? 'bg-amber-100 text-amber-900 hover:bg-amber-200 border-amber-300'
                                : 'bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 border-amber-500/35'
                            }`}
                            aria-label={`Mark paid for ${bookingEntry.who}`}
                            title={`Settle remaining ₱${unpaidBalance.toLocaleString('en-US')} balance`}
                          >
                            <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{settlingPaymentId === bookingEntry.id ? '...' : 'Mark Paid'}</span>
                          </button>
                        )}

                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteBooking(bookingEntry.id)}
                              disabled={deletingBookingId === bookingEntry.id}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white transition-colors disabled:opacity-50"
                            >
                              {deletingBookingId === bookingEntry.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCopyCheckInSummary(bookingEntry)}
                              className="p-2 rounded-lg text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors inline-flex items-center"
                              aria-label={`Copy check-in summary for ${bookingEntry.who}`}
                              title="Copy guest check-in summary"
                            >
                              {copiedBookingId === bookingEntry.id ? (
                                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                              ) : (
                                <Copy className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                            {onEditBooking && (
                              <button
                                type="button"
                                onClick={() => onEditBooking(bookingEntry)}
                                className="p-2 rounded-lg text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors inline-flex items-center"
                                aria-label={`Edit reservation for ${bookingEntry.who}`}
                                title="Edit reservation"
                              >
                                <Pencil className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                            {onOpenGenerator ? (
                              <button
                                type="button"
                                onClick={() => onOpenGenerator(bookingEntry)}
                                className="p-2 rounded-lg text-[var(--unit-muted)] hover:text-[var(--unit-accent-text)] hover:bg-[var(--unit-accent-soft)] transition-colors inline-flex items-center"
                                aria-label={`Open Receipt & Auth Generator for ${bookingEntry.who}`}
                                title="Open Receipt & Auth Generator"
                              >
                                <FileText className="w-4 h-4" aria-hidden="true" />
                              </button>
                            ) : (
                              <a
                                href={buildGeneratorUrl(bookingEntry)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-2 rounded-lg text-[var(--unit-muted)] hover:text-[var(--unit-accent-text)] hover:bg-[var(--unit-accent-soft)] transition-colors inline-flex items-center"
                                aria-label={`Open Receipt & Auth Generator for ${bookingEntry.who}`}
                                title="Open Receipt & Auth Generator"
                              >
                                <FileText className="w-4 h-4" aria-hidden="true" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(bookingEntry.id)}
                              className={`p-2 rounded-lg text-[var(--unit-muted)] transition-colors ${
                                isLight
                                  ? 'hover:text-rose-700 hover:bg-rose-100'
                                  : 'hover:text-rose-300 hover:bg-rose-500/10'
                              }`}
                              aria-label={`Delete reservation for ${bookingEntry.who}`}
                              title="Delete reservation"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <CheckInCopyPromptModal
        isOpen={Boolean(copyPromptBooking)}
        booking={copyPromptBooking?.summary ?? null}
        lockboxPin={lockboxPin}
        onClose={() => setCopyPromptBooking(null)}
        onCopied={(msg) => {
          if (copyPromptBooking) {
            const targetId = copyPromptBooking.id;
            setCopiedBookingId(targetId);
            window.setTimeout(() => {
              setCopiedBookingId((prev) => (prev === targetId ? null : prev));
            }, 2000);
          }
          onNotify?.(msg);
        }}
      />
    </div>
  );
};
