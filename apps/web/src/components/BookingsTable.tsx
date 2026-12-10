import React, { useEffect, useState } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { Search, Trash2, Check, AlertTriangle, X, FileText } from 'lucide-react';
import { BookingRecord } from '../types.js';
import { getPlatformVisualConfig } from '../utils/platformColors.js';
import { PlatformIcon } from './PlatformIcon.js';
import {
  deleteBookingById,
  updateBookingStatus,
  UnauthorizedError,
} from '../api.js';

interface BookingsTableProps {
  bookings: BookingRecord[];
  isLoading?: boolean;
  initialStatusFilter?: string;
  onBookingsChanged: () => void;
  onOpenGenerator?: (booking: BookingRecord) => void;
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

export const BookingsTable: React.FC<BookingsTableProps> = ({
  bookings,
  isLoading = false,
  initialStatusFilter = 'all',
  onBookingsChanged,
  onOpenGenerator,
  onUnauthorized,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingBookingId, setDeletingBookingId] = useState<string | null>(null);
  const [updatingBookingId, setUpdatingBookingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  const filteredBookings = bookings.filter((bookingItem) => {
    const matchesSearch =
      bookingItem.who.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (bookingItem.notes &&
        bookingItem.notes.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesPlatform =
      platformFilter === 'all' || bookingItem.where === platformFilter;

    const matchesStatus =
      statusFilter === 'all' || bookingItem.status === statusFilter;

    return matchesSearch && matchesPlatform && matchesStatus;
  });

  const hasActiveFilters =
    searchQuery.trim() !== '' || platformFilter !== 'all' || statusFilter !== 'all';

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

  return (
    <div className="bg-[#111113] border border-zinc-800/80 rounded-xl overflow-hidden">
      {/* Table Controls */}
      <div className="p-3.5 sm:p-4 border-b border-zinc-800/80 flex flex-col md:flex-row gap-2.5 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search
            className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search reservations by guest or notes"
            placeholder="Search guest or notes..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full md:w-auto">
          <select
            aria-label="Filter by platform"
            value={platformFilter}
            onChange={(event) => setPlatformFilter(event.target.value)}
            className="min-w-0 w-full sm:w-auto px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 focus:outline-none focus:border-emerald-500"
          >
            <option value="all" className="bg-zinc-950 text-zinc-100">All Platforms</option>
            <option value="Airbnb" className="bg-zinc-950 text-zinc-100">Airbnb</option>
            <option value="Facebook" className="bg-zinc-950 text-zinc-100">Facebook</option>
            <option value="Agoda" className="bg-zinc-950 text-zinc-100">Agoda</option>
            <option value="Booking.com" className="bg-zinc-950 text-zinc-100">Booking.com</option>
            <option value="Walk-in" className="bg-zinc-950 text-zinc-100">Walk-in</option>
            <option value="Direct" className="bg-zinc-950 text-zinc-100">Direct</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="min-w-0 w-full sm:w-auto px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 focus:outline-none focus:border-emerald-500"
          >
            <option value="all" className="bg-zinc-950 text-zinc-100">All Statuses</option>
            <option value="confirmed" className="bg-zinc-950 text-zinc-100">Confirmed</option>
            <option value="pending" className="bg-zinc-950 text-zinc-100">Pending</option>
            <option value="cancelled" className="bg-zinc-950 text-zinc-100">Cancelled</option>
          </select>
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
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-950/60 text-zinc-400 text-[11px] uppercase tracking-wider font-medium border-b border-zinc-800/80">
            <tr>
              <th className="px-3.5 sm:px-5 py-3">Guest</th>
              <th className="px-3.5 sm:px-5 py-3">Platform</th>
              <th className="px-3.5 sm:px-5 py-3">Stay Dates</th>
              <th className="px-3.5 sm:px-5 py-3 text-right">Nights</th>
              <th className="px-3.5 sm:px-5 py-3">Status</th>
              <th className="px-3.5 sm:px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {isLoading && bookings.length === 0 ? (
              [0, 1, 2].map((rowIdx) => (
                <tr key={rowIdx} className="animate-pulse">
                  <td colSpan={6} className="px-3.5 sm:px-5 py-4">
                    <div className="h-4 bg-zinc-800/70 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : filteredBookings.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-zinc-500 text-sm">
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
                          }}
                          className="text-xs font-medium text-emerald-400 hover:text-emerald-300 underline"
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
                const config = getPlatformVisualConfig(bookingEntry.where);
                const nightsCount = Math.max(
                  1,
                  differenceInCalendarDays(
                    parseISO(bookingEntry.untilWhen),
                    parseISO(bookingEntry.when)
                  )
                );
                const isConfirmingDelete = confirmDeleteId === bookingEntry.id;

                return (
                  <tr
                    key={bookingEntry.id}
                    className="hover:bg-zinc-900/60 transition-colors"
                  >
                    {/* Who */}
                    <td className="px-3.5 sm:px-5 py-3.5 font-medium text-zinc-100">
                      <div>{bookingEntry.who}</div>
                      {bookingEntry.notes && (
                        <div className="text-xs font-normal text-zinc-400 mt-0.5 line-clamp-1">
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
                    <td className="px-3.5 sm:px-5 py-3.5 text-zinc-300 whitespace-nowrap">
                      <div className="font-mono text-xs tabular-nums">
                        {bookingEntry.when} <span className="text-zinc-500">→</span>{' '}
                        {bookingEntry.untilWhen}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">
                        2:00 PM in · 11:00 AM out
                      </div>
                    </td>

                    {/* Nights / Amount */}
                    <td className="px-3.5 sm:px-5 py-3.5 text-zinc-300 text-xs font-mono tabular-nums text-right whitespace-nowrap">
                      <div>{nightsCount} {nightsCount === 1 ? 'night' : 'nights'}</div>
                      {bookingEntry.amount !== undefined && bookingEntry.amount > 0 && (
                        <div className="text-[11px] text-emerald-400/90 mt-0.5">
                          ₱{bookingEntry.amount.toLocaleString('en-US')}
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-3.5 sm:px-5 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium capitalize ${
                          bookingEntry.status === 'confirmed'
                            ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                            : bookingEntry.status === 'pending'
                            ? 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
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
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30 transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                            aria-label={`Confirm reservation for ${bookingEntry.who}`}
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Confirm</span>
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
                              className="px-2 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            {onOpenGenerator ? (
                              <button
                                type="button"
                                onClick={() => onOpenGenerator(bookingEntry)}
                                className="p-2 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-emerald-500/10 transition-colors inline-flex items-center"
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
                                className="p-2 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-emerald-500/10 transition-colors inline-flex items-center"
                                aria-label={`Open Receipt & Auth Generator for ${bookingEntry.who}`}
                                title="Open Receipt & Auth Generator"
                              >
                                <FileText className="w-4 h-4" aria-hidden="true" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(bookingEntry.id)}
                              className="p-2 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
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
    </div>
  );
};
