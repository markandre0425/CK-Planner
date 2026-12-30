import React, { useState, useEffect, useMemo, useRef } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { X, AlertTriangle, CheckCircle, Copy, Check, Camera, RefreshCw, ExternalLink } from 'lucide-react';
import {
  BookingPlatform,
  BookingRecord,
  BookingStatus,
  CreateBookingPayload,
} from '../types.js';
import {
  checkDatesAvailability,
  createNewBooking,
  rotateBookingBoothPin,
  updateBooking,
  UnauthorizedError,
} from '../api.js';
import { getPlatformVisualConfig } from '../utils/platformColors.js';
import { calculateSuggestedStayRate } from '../utils/stayRates.js';
import { PlatformIcon } from './PlatformIcon.js';
import { CheckInCopyPromptModal } from './CheckInCopyPromptModal.js';

interface BookingModalProps {
  isOpen: boolean;
  initialCheckIn?: string;
  initialCheckOut?: string;
  editingBooking?: BookingRecord | null;
  prefillDraft?: Partial<CreateBookingPayload> | null;
  weekdayRate?: number;
  weekendRate?: number;
  wifiPassword?: string;
  lockboxPin?: string;
  onCloseModal: () => void;
  onBookingCreated: () => void;
  onNotify?: (message: string) => void;
  onUnauthorized?: () => void;
}

const PLATFORM_OPTIONS: BookingPlatform[] = [
  'Airbnb',
  'Facebook',
  'Agoda',
  'Booking.com',
  'Walk-in',
  'Direct',
];

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  initialCheckIn,
  initialCheckOut,
  editingBooking = null,
  prefillDraft = null,
  weekdayRate = 1500,
  weekendRate = 1800,
  wifiPassword,
  lockboxPin,
  onCloseModal,
  onBookingCreated,
  onNotify,
  onUnauthorized,
}) => {
  const isEditing = Boolean(editingBooking);
  const [guestName, setGuestName] = useState(editingBooking?.who ?? prefillDraft?.who ?? '');
  const [activeBoothPin, setActiveBoothPin] = useState<string | undefined>(editingBooking?.boothPin);
  const [activeBoothUrl, setActiveBoothUrl] = useState<string | undefined>(editingBooking?.boothUrl);
  const [isRotatingPin, setIsRotatingPin] = useState(false);
  const [isCopyPromptOpen, setIsCopyPromptOpen] = useState(false);

  useEffect(() => {
    setActiveBoothPin(editingBooking?.boothPin);
    setActiveBoothUrl(editingBooking?.boothUrl);
  }, [editingBooking]);
  const [platform, setPlatform] = useState<BookingPlatform>(
    editingBooking?.where ?? prefillDraft?.where ?? 'Facebook'
  );
  const [status, setStatus] = useState<BookingStatus>(
    editingBooking?.status ?? prefillDraft?.status ?? 'confirmed'
  );
  const [checkInDate, setCheckInDate] = useState(
    editingBooking?.when ?? prefillDraft?.when ?? initialCheckIn ?? ''
  );
  const [checkOutDate, setCheckOutDate] = useState(
    editingBooking?.untilWhen ?? prefillDraft?.untilWhen ?? initialCheckOut ?? ''
  );
  const [amountInput, setAmountInput] = useState(
    editingBooking?.amount && editingBooking.amount > 0
      ? String(editingBooking.amount)
      : prefillDraft?.amount && prefillDraft.amount > 0
      ? String(prefillDraft.amount)
      : ''
  );
  const [dpInput, setDpInput] = useState(
    editingBooking?.dp && editingBooking.dp > 0
      ? String(editingBooking.dp)
      : prefillDraft?.dp && prefillDraft.dp > 0
      ? String(prefillDraft.dp)
      : ''
  );
  const [notes, setNotes] = useState(editingBooking?.notes ?? prefillDraft?.notes ?? '');
  const hasManualAmountEditRef = useRef(false);

  const [isCheckingConflict, setIsCheckingConflict] = useState(false);
  const [conflictErrorMessage, setConflictErrorMessage] = useState<string | null>(null);
  const [isDateRangeAvailable, setIsDateRangeAvailable] = useState<boolean | null>(null);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const suggestedStay = useMemo(
    () => calculateSuggestedStayRate(checkInDate, checkOutDate, weekdayRate, weekendRate),
    [checkInDate, checkOutDate, weekdayRate, weekendRate]
  );

  useEffect(() => {
    if (!isOpen) return;
    setGeneralError(null);
    if (editingBooking) {
      hasManualAmountEditRef.current = true;
      setGuestName(editingBooking.who);
      setPlatform(editingBooking.where);
      setStatus(editingBooking.status);
      setCheckInDate(editingBooking.when);
      setCheckOutDate(editingBooking.untilWhen);
      setAmountInput(editingBooking.amount !== undefined && editingBooking.amount > 0 ? String(editingBooking.amount) : '');
      setDpInput(editingBooking.dp !== undefined && editingBooking.dp > 0 ? String(editingBooking.dp) : '');
      setNotes(editingBooking.notes || '');
      return;
    }
    if (prefillDraft) {
      hasManualAmountEditRef.current = Boolean(prefillDraft.amount && prefillDraft.amount > 0);
      setGuestName(prefillDraft.who || '');
      setPlatform(prefillDraft.where || 'Facebook');
      setStatus(prefillDraft.status || 'confirmed');
      setCheckInDate(prefillDraft.when || '');
      setCheckOutDate(prefillDraft.untilWhen || '');
      setAmountInput(prefillDraft.amount && prefillDraft.amount > 0 ? String(prefillDraft.amount) : '');
      setDpInput(prefillDraft.dp && prefillDraft.dp > 0 ? String(prefillDraft.dp) : '');
      setNotes(prefillDraft.notes || '');
      return;
    }
    hasManualAmountEditRef.current = false;
    setGuestName('');
    setPlatform('Facebook');
    setStatus('confirmed');
    setAmountInput('');
    setDpInput('');
    setNotes('');
    if (initialCheckIn) {
      setCheckInDate(initialCheckIn);
      if (initialCheckOut && initialCheckOut > initialCheckIn) {
        setCheckOutDate(initialCheckOut);
      } else {
        try {
          setCheckOutDate(format(addDays(parseISO(initialCheckIn), 1), 'yyyy-MM-dd'));
        } catch {
          setCheckOutDate('');
        }
      }
    } else {
      setCheckInDate('');
      setCheckOutDate('');
    }
  }, [isOpen, initialCheckIn, initialCheckOut, editingBooking, prefillDraft]);

  useEffect(() => {
    if (!isOpen || isEditing || hasManualAmountEditRef.current) return;
    if (suggestedStay) {
      setAmountInput(String(suggestedStay.totalAmount));
    }
  }, [isOpen, isEditing, suggestedStay]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isCopyPromptOpen) {
        onCloseModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCopyPromptOpen, onCloseModal]);

  useEffect(() => {
    if (!checkInDate || !checkOutDate) {
      setConflictErrorMessage(null);
      setIsDateRangeAvailable(null);
      return;
    }

    if (checkInDate >= checkOutDate) {
      setConflictErrorMessage('Check-out date must be after check-in date.');
      setIsDateRangeAvailable(false);
      return;
    }

    let isRequestCancelled = false;
    setIsCheckingConflict(true);
    setConflictErrorMessage(null);

    checkDatesAvailability(checkInDate, checkOutDate, editingBooking?.id)
      .then((availabilityResult) => {
        if (isRequestCancelled) return;
        if (!availabilityResult.available && availabilityResult.conflict?.reason) {
          setConflictErrorMessage(availabilityResult.conflict.reason);
          setIsDateRangeAvailable(false);
        } else {
          setConflictErrorMessage(null);
          setIsDateRangeAvailable(true);
        }
      })
      .catch((checkError: Error) => {
        if (!isRequestCancelled) {
          if (checkError instanceof UnauthorizedError) {
            onUnauthorized?.();
            return;
          }
          console.error('Availability check error:', checkError);
        }
      })
      .finally(() => {
        if (!isRequestCancelled) {
          setIsCheckingConflict(false);
        }
      });

    return () => {
      isRequestCancelled = true;
    };
  }, [checkInDate, checkOutDate, editingBooking?.id, onUnauthorized]);

  if (!isOpen) {
    return null;
  }

  const handleFormSubmission = async (submitEvent: React.FormEvent) => {
    submitEvent.preventDefault();
    setGeneralError(null);

    if (!guestName.trim()) {
      setGeneralError('Guest name / contact is required.');
      return;
    }
    if (!checkInDate || !checkOutDate) {
      setGeneralError('Both check-in and check-out dates are required.');
      return;
    }
    if (status !== 'cancelled' && isDateRangeAvailable === false) {
      setGeneralError(conflictErrorMessage || 'Cannot book overlapping dates.');
      return;
    }

    const parsedAmount = amountInput.trim() === '' ? 0 : Number(amountInput);
    const parsedDp = dpInput.trim() === '' ? 0 : Number(dpInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0 || !Number.isFinite(parsedDp) || parsedDp < 0) {
      setGeneralError('Total rate and downpayment must be 0 or greater.');
      return;
    }

    const bookingPayload: CreateBookingPayload = {
      who: guestName.trim(),
      where: platform,
      when: checkInDate,
      untilWhen: checkOutDate,
      status,
      amount: parsedAmount,
      dp: parsedDp,
      notes: notes.trim(),
    };

    try {
      setIsSubmittingForm(true);
      if (editingBooking) {
        await updateBooking(editingBooking.id, bookingPayload);
      } else {
        await createNewBooking(bookingPayload);
      }
      onBookingCreated();
      onCloseModal();
      setGuestName('');
      setStatus('confirmed');
      setCheckInDate('');
      setCheckOutDate('');
      setAmountInput('');
      setDpInput('');
      setNotes('');
      setConflictErrorMessage(null);
      setIsDateRangeAvailable(null);
    } catch (creationError: unknown) {
      if (creationError instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      const errorText =
        creationError instanceof Error ? creationError.message : 'Failed to save booking.';
      setGeneralError(errorText);
    } finally {
      setIsSubmittingForm(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCloseModal();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-modal-title"
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl"
      >
        {/* Modal Header */}
        <div className="sticky top-0 z-10 bg-[#111113] flex items-center justify-between px-4 sm:px-6 py-4 border-b border-zinc-800">
          <div>
            <h2 id="booking-modal-title" className="text-base font-semibold text-zinc-50">
              {isEditing ? 'Edit Reservation' : 'New Reservation'}
            </h2>
            <p className="text-xs text-zinc-400">Unit 4-224 · 2:00 PM in / 11:00 AM out</p>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onCloseModal}
            className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleFormSubmission} className="p-4 sm:p-6 space-y-4">
          {generalError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{generalError}</span>
            </div>
          )}

          {/* Guest Name & Contact */}
          <div>
            <label
              htmlFor="booking-guest"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Guest Name / Contact
            </label>
            <input
              id="booking-guest"
              type="text"
              required
              placeholder="e.g., Maria Santos (0917-888-9999)"
              value={guestName}
              onChange={(changeEvent) => setGuestName(changeEvent.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 text-sm"
            />
          </div>

          {/* Platform */}
          <div>
            <span
              id="booking-platform-label"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Platform
            </span>
            <div
              role="radiogroup"
              aria-labelledby="booking-platform-label"
              className="grid grid-cols-2 sm:grid-cols-3 gap-2"
            >
              {PLATFORM_OPTIONS.map((platformOption) => {
                const isSelected = platform === platformOption;
                const config = getPlatformVisualConfig(platformOption);
                return (
                  <button
                    key={platformOption}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setPlatform(platformOption)}
                    className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium transition-colors flex items-center gap-2 min-w-0 ${
                      isSelected
                        ? 'bg-zinc-800 border-emerald-500/70 text-zinc-50'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <PlatformIcon
                      platform={platformOption}
                      className={`w-4 h-4 shrink-0 ${config.iconColor}`}
                    />
                    <span className="truncate">{platformOption}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Status */}
          <div>
            <span
              id="booking-status-label"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Status
            </span>
            <div
              role="radiogroup"
              aria-labelledby="booking-status-label"
              className={`grid gap-2 ${isEditing ? 'grid-cols-3' : 'grid-cols-2'}`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={status === 'confirmed'}
                onClick={() => setStatus('confirmed')}
                className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  status === 'confirmed'
                    ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                Confirmed
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={status === 'pending'}
                onClick={() => setStatus('pending')}
                className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  status === 'pending'
                    ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                Pending Deposit
              </button>
              {isEditing && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={status === 'cancelled'}
                  onClick={() => setStatus('cancelled')}
                  className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                    status === 'cancelled'
                      ? 'bg-rose-500/15 border-rose-500/60 text-rose-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  Cancelled
                </button>
              )}
            </div>
          </div>

          {/* Stay Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label
                htmlFor="booking-checkin"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Check-in
              </label>
              <input
                id="booking-checkin"
                type="date"
                required
                value={checkInDate}
                onChange={(changeEvent) => setCheckInDate(changeEvent.target.value)}
                className="min-w-0 w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="booking-checkout"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Check-out
              </label>
              <input
                id="booking-checkout"
                type="date"
                required
                value={checkOutDate}
                onChange={(changeEvent) => setCheckOutDate(changeEvent.target.value)}
                className="min-w-0 w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 focus:outline-none focus:border-emerald-500 text-sm"
              />
            </div>
          </div>

          {/* Conflict & Availability Feedback */}
          {isCheckingConflict && (
            <div className="text-xs text-zinc-400 animate-pulse">
              Checking dates for conflicts...
            </div>
          )}

          {!isCheckingConflict && isDateRangeAvailable === true && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
              <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>Dates available. No overlap detected.</span>
            </div>
          )}

          {!isCheckingConflict && isDateRangeAvailable === false && (
            <div
              role="alert"
              className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
              <span>
                {conflictErrorMessage || 'Selected dates conflict with an existing reservation.'}
              </span>
            </div>
          )}

          {/* Amount & Downpayment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="booking-amount"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Total Rate (₱)
                </label>
                {suggestedStay && Number(amountInput) !== suggestedStay.totalAmount && (
                  <button
                    type="button"
                    onClick={() => {
                      hasManualAmountEditRef.current = false;
                      setAmountInput(String(suggestedStay.totalAmount));
                    }}
                    className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    Use ₱{suggestedStay.totalAmount.toLocaleString()}
                  </button>
                )}
              </div>
              <input
                id="booking-amount"
                type="number"
                min="0"
                step="any"
                placeholder={suggestedStay ? String(suggestedStay.totalAmount) : 'e.g., 3600'}
                value={amountInput}
                onChange={(changeEvent) => {
                  hasManualAmountEditRef.current = true;
                  setAmountInput(changeEvent.target.value);
                }}
                className="min-w-0 w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 text-sm tabular-nums"
              />
              {suggestedStay && (
                <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                  {suggestedStay.nights} {suggestedStay.nights === 1 ? 'night' : 'nights'} · ₱
                  {suggestedStay.totalAmount.toLocaleString()} auto
                  {suggestedStay.peakOrWeekendNights > 0 && suggestedStay.weekdayNights > 0
                    ? ` (${suggestedStay.weekdayNights} wkdy, ${suggestedStay.peakOrWeekendNights} wknd/peak)`
                    : suggestedStay.peakOrWeekendNights > 0
                    ? ' (wknd/peak)'
                    : ' (weekday)'}
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label
                htmlFor="booking-dp"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Downpayment (₱)
              </label>
              <input
                id="booking-dp"
                type="number"
                min="0"
                step="any"
                placeholder="e.g., 1000"
                value={dpInput}
                onChange={(e) => setDpInput(e.target.value)}
                className="min-w-0 w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 text-sm tabular-nums"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="booking-notes"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Notes (Optional)
            </label>
            <textarea
              id="booking-notes"
              rows={2}
              placeholder="e.g., Extra pillows, parking slot, pax count"
              value={notes}
              onChange={(changeEvent) => setNotes(changeEvent.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 text-sm resize-none"
            />
          </div>

          {/* Stay Photo Booth Access (existing non-cancelled bookings) */}
          {editingBooking && editingBooking.status !== 'cancelled' && (
            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                  <Camera className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Stay Photo Booth</span>
                  {activeBoothPin && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 font-mono text-emerald-300">
                      PIN: {activeBoothPin}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <a
                    href={`/booth?bookingId=${encodeURIComponent(editingBooking.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 inline-flex items-center gap-1 transition-colors"
                  >
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    <span>Open Album</span>
                  </a>
                  <button
                    type="button"
                    disabled={isRotatingPin}
                    onClick={async () => {
                      try {
                        setIsRotatingPin(true);
                        const rotated = await rotateBookingBoothPin(editingBooking.id);
                        setActiveBoothPin(rotated.boothPin);
                        setActiveBoothUrl(rotated.boothUrl);
                        onBookingCreated();
                        onNotify?.(`Rotated Booth PIN to ${rotated.boothPin}`);
                      } catch (err) {
                        if (err instanceof UnauthorizedError) {
                          onUnauthorized?.();
                          return;
                        }
                        onNotify?.(
                          err instanceof Error ? err.message : 'Failed to rotate Booth PIN.'
                        );
                      } finally {
                        setIsRotatingPin(false);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-300 hover:text-zinc-100 disabled:opacity-50 inline-flex items-center gap-1 transition-colors"
                    title="Generate a new 4-digit Booth PIN and revoke previous booth links"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${isRotatingPin ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Rotate PIN</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-zinc-800">
            {guestName.trim() && checkInDate && checkOutDate ? (
              <button
                type="button"
                onClick={() => setIsCopyPromptOpen(true)}
                className="px-3 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-50 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition-colors inline-flex items-center gap-1.5"
                title="Copy guest check-in confirmation message"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-400">Copied Summary</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy Check-in Info</span>
                  </>
                )}
              </button>
            ) : (
              <span />
            )}
            <CheckInCopyPromptModal
              isOpen={isCopyPromptOpen}
              booking={{
                who: guestName,
                when: checkInDate,
                untilWhen: checkOutDate,
                amount: amountInput.trim() === '' ? 0 : Number(amountInput) || 0,
                dp: dpInput.trim() === '' ? 0 : Number(dpInput) || 0,
                notes,
                wifiPassword,
                lockboxPin,
                boothPin: activeBoothPin,
                boothUrl: activeBoothUrl,
              }}
              lockboxPin={lockboxPin}
              onClose={() => setIsCopyPromptOpen(false)}
              onCopied={(msg) => {
                setCopiedSummary(true);
                window.setTimeout(() => setCopiedSummary(false), 2000);
                onNotify?.(msg);
              }}
            />
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onCloseModal}
                className="px-4 py-2 text-sm font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingForm || (status !== 'cancelled' && isDateRangeAvailable === false)}
                className="px-4 py-2 text-sm font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
              >
                {isSubmittingForm
                  ? 'Saving...'
                  : isEditing
                  ? 'Update Reservation'
                  : 'Save Reservation'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
