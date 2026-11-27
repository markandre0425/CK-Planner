import React, { useState, useEffect } from 'react';
import { X, Calendar, User, Globe, AlertTriangle, CheckCircle, FileText } from 'lucide-react';
import { BookingPlatform, CreateBookingPayload } from '../types.js';
import { checkDatesAvailability, createNewBooking, UnauthorizedError } from '../api.js';

interface BookingModalProps {
  isOpen: boolean;
  onCloseModal: () => void;
  onBookingCreated: () => void;
  onUnauthorized?: () => void;
}

const PLATFORM_OPTIONS: BookingPlatform[] = [
  'Facebook',
  'Airbnb',
  'Agoda',
  'Booking.com',
  'Walk-in',
  'Direct',
];

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onCloseModal,
  onBookingCreated,
  onUnauthorized,
}) => {
  const [guestName, setGuestName] = useState('');
  const [platform, setPlatform] = useState<BookingPlatform>('Facebook');
  const [checkInDate, setCheckInDate] = useState('');
  const [checkOutDate, setCheckOutDate] = useState('');
  const [notes, setNotes] = useState('');

  const [isCheckingConflict, setIsCheckingConflict] = useState(false);
  const [conflictErrorMessage, setConflictErrorMessage] = useState<string | null>(null);
  const [isDateRangeAvailable, setIsDateRangeAvailable] = useState<boolean | null>(null);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);

  // Re-check conflict status when check-in or check-out dates change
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

    checkDatesAvailability(checkInDate, checkOutDate)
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
  }, [checkInDate, checkOutDate]);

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
    if (isDateRangeAvailable === false) {
      setGeneralError(conflictErrorMessage || 'Cannot book overlapping dates.');
      return;
    }

    const bookingPayload: CreateBookingPayload = {
      who: guestName.trim(),
      where: platform,
      when: checkInDate,
      untilWhen: checkOutDate,
      status: 'confirmed',
      notes: notes.trim(),
    };

    try {
      setIsSubmittingForm(true);
      await createNewBooking(bookingPayload);
      onBookingCreated();
      onCloseModal();
      // Reset form fields
      setGuestName('');
      setCheckInDate('');
      setCheckOutDate('');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-800 bg-slate-950/40">
          <div>
            <h2 className="text-lg font-semibold text-white">Append New Reservation</h2>
            <p className="text-xs text-slate-400">Record guest booking and reserve calendar dates</p>
          </div>
          <button
            onClick={onCloseModal}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleFormSubmission} className="p-4 sm:p-6 space-y-4">
          {generalError && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{generalError}</span>
            </div>
          )}

          {/* Guest Name & Contact (Who) */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              <span className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-blue-400" />
                Who (Guest Name / Contact)
              </span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Maria Santos (0917-888-9999)"
              value={guestName}
              onChange={(changeEvent) => setGuestName(changeEvent.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
            />
          </div>

          {/* Booking Platform (Where) */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
                Where (Booked Through Platform)
              </span>
            </label>
            <select
              value={platform}
              onChange={(changeEvent) => setPlatform(changeEvent.target.value as BookingPlatform)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
            >
              {PLATFORM_OPTIONS.map((platformOption) => (
                <option key={platformOption} value={platformOption}>
                  {platformOption}
                </option>
              ))}
            </select>
          </div>

          {/* Stay Dates (When & Until When) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                  When (Check-in)
                </span>
              </label>
              <input
                type="date"
                required
                value={checkInDate}
                onChange={(changeEvent) => setCheckInDate(changeEvent.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
              />
              <span className="block text-[11px] text-slate-500 mt-1">Check-in at 2:00 PM</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                  Until When (Check-out)
                </span>
              </label>
              <input
                type="date"
                required
                value={checkOutDate}
                onChange={(changeEvent) => setCheckOutDate(changeEvent.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
              />
              <span className="block text-[11px] text-slate-500 mt-1">Check-out at 11:00 AM</span>
            </div>
          </div>

          {/* Real-time Conflict & Availability Alert */}
          {isCheckingConflict && (
            <div className="text-xs text-slate-400 animate-pulse flex items-center gap-1.5">
              <span>Checking calendar dates for conflicts...</span>
            </div>
          )}

          {!isCheckingConflict && isDateRangeAvailable === true && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
              <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>Dates are available! No schedule overlap detected.</span>
            </div>
          )}

          {!isCheckingConflict && isDateRangeAvailable === false && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{conflictErrorMessage || 'Selected dates conflict with an existing reservation.'}</span>
            </div>
          )}

          {/* Notes (Optional) */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                Notes / Special Requests (Optional)
              </span>
            </label>
            <textarea
              rows={2}
              placeholder="e.g., Requested extra pillows, parking reservation, family of 4"
              value={notes}
              onChange={(changeEvent) => setNotes(changeEvent.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm resize-none"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onCloseModal}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingForm || isDateRangeAvailable === false}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-lg shadow-blue-600/20 transition-all flex items-center gap-2"
            >
              {isSubmittingForm ? 'Saving...' : 'Confirm Reservation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
