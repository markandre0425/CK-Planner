import React, { useState } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { Search, Trash2, Calendar, Globe, User, Tag } from 'lucide-react';
import { BookingRecord } from '../types.js';
import { getPlatformVisualConfig } from '../utils/platformColors.js';
import { deleteBookingById, UnauthorizedError } from '../api.js';

interface BookingsTableProps {
  bookings: BookingRecord[];
  onBookingDeleted: () => void;
  onUnauthorized?: () => void;
}

export const BookingsTable: React.FC<BookingsTableProps> = ({
  bookings,
  onBookingDeleted,
  onUnauthorized,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [deletingBookingId, setDeletingBookingId] = useState<string | null>(null);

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

  const handleDeleteBooking = async (bookingId: string, guestName: string) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to remove the reservation for "${guestName}"?`
    );
    if (!confirmDelete) return;

    try {
      setDeletingBookingId(bookingId);
      await deleteBookingById(bookingId);
      onBookingDeleted();
    } catch (deleteError) {
      if (deleteError instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      console.error('Failed to delete booking:', deleteError);
      alert('Failed to delete reservation. Please try again.');
    } finally {
      setDeletingBookingId(null);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
      {/* Table Controls */}
      <div className="p-3.5 sm:p-5 border-b border-slate-800 flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by guest or notes..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-3 w-full md:w-auto">
          {/* Platform Filter */}
          <select
            value={platformFilter}
            onChange={(event) => setPlatformFilter(event.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Platforms</option>
            <option value="Facebook">Facebook</option>
            <option value="Airbnb">Airbnb</option>
            <option value="Agoda">Agoda</option>
            <option value="Booking.com">Booking.com</option>
            <option value="Walk-in">Walk-in</option>
            <option value="Direct">Direct</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="pending">Pending</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Table View */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-950/50 text-slate-400 text-xs uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="px-5 py-3.5">
                <span className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  Who (Guest)
                </span>
              </th>
              <th className="px-5 py-3.5">
                <span className="flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  Where (Platform)
                </span>
              </th>
              <th className="px-5 py-3.5">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  When to Until When (Dates)
                </span>
              </th>
              <th className="px-5 py-3.5">Nights</th>
              <th className="px-5 py-3.5">
                <span className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  Status
                </span>
              </th>
              <th className="px-5 py-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {filteredBookings.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-slate-500 italic">
                  No reservations matching filter criteria.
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

                return (
                  <tr key={bookingEntry.id} className="hover:bg-slate-800/30 transition-colors">
                    {/* Who */}
                    <td className="px-3 sm:px-5 py-3 sm:py-4 font-medium text-white">
                      <div>{bookingEntry.who}</div>
                      {bookingEntry.notes && (
                        <div className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                          {bookingEntry.notes}
                        </div>
                      )}
                    </td>

                    {/* Where (Platform) */}
                    <td className="px-3 sm:px-5 py-3 sm:py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${config.badgeBg} ${config.badgeText} border ${config.borderAccent}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${config.dotColor}`} />
                        {bookingEntry.where}
                      </span>
                    </td>

                    {/* When & Until When */}
                    <td className="px-3 sm:px-5 py-3 sm:py-4 text-slate-300 whitespace-nowrap">
                      <div className="font-mono text-xs">
                        {bookingEntry.when} <span className="text-slate-500">→</span>{' '}
                        {bookingEntry.untilWhen}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        In: 2:00 PM | Out: 11:00 AM
                      </div>
                    </td>

                    {/* Nights */}
                    <td className="px-3 sm:px-5 py-3 sm:py-4 text-slate-300 text-xs font-mono whitespace-nowrap">
                      {nightsCount} {nightsCount === 1 ? 'night' : 'nights'}
                    </td>

                    {/* Status */}
                    <td className="px-3 sm:px-5 py-3 sm:py-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
                          bookingEntry.status === 'confirmed'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : bookingEntry.status === 'pending'
                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {bookingEntry.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-3 sm:px-5 py-3 sm:py-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => handleDeleteBooking(bookingEntry.id, bookingEntry.who)}
                        disabled={deletingBookingId === bookingEntry.id}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors disabled:opacity-50"
                        title="Delete Reservation"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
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
