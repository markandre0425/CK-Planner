import React from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { Calendar, Users, Moon, CheckCircle2 } from 'lucide-react';
import { BookingRecord } from '../types.js';

interface StatCardsProps {
  bookings: BookingRecord[];
}

export const StatCards: React.FC<StatCardsProps> = ({ bookings }) => {
  const activeBookings = bookings.filter(
    (bookingItem) => bookingItem.status !== 'cancelled'
  );

  const totalNightsBooked = activeBookings.reduce((accumulatedNights, bookingItem) => {
    try {
      const nightCount = Math.max(
        1,
        differenceInCalendarDays(
          parseISO(bookingItem.untilWhen),
          parseISO(bookingItem.when)
        )
      );
      return accumulatedNights + nightCount;
    } catch {
      return accumulatedNights;
    }
  }, 0);

  const confirmedCount = activeBookings.filter(
    (bookingItem) => bookingItem.status === 'confirmed'
  ).length;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {/* Total Reservations */}
      <div className="bg-slate-900 border border-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Total Bookings
          </span>
          <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400">
            <Users className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-bold text-white">{bookings.length}</span>
          <span className="text-xs text-slate-400">reservations recorded</span>
        </div>
      </div>

      {/* Confirmed Rate */}
      <div className="bg-slate-900 border border-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Confirmed
          </span>
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-bold text-emerald-400">{confirmedCount}</span>
          <span className="text-xs text-slate-400">locked reservations</span>
        </div>
      </div>

      {/* Total Nights Booked */}
      <div className="bg-slate-900 border border-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Total Nights
          </span>
          <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
            <Moon className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-bold text-white">{totalNightsBooked}</span>
          <span className="text-xs text-slate-400">nights occupied</span>
        </div>
      </div>

      {/* Property Details */}
      <div className="bg-slate-900 border border-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Active Unit
          </span>
          <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
            <Calendar className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-3">
          <div className="text-sm font-bold text-white">Unit 4-224</div>
          <div className="text-xs text-slate-400 truncate">The Courtyards, Baguio</div>
        </div>
      </div>
    </div>
  );
};
