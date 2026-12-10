import React from 'react';
import {
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
} from 'date-fns';
import { ArrowRight } from 'lucide-react';
import { BookingRecord } from '../types.js';

interface StatCardsProps {
  bookings: BookingRecord[];
  displayMonth: Date;
  isLoading: boolean;
  onSelectPending?: () => void;
}

export const StatCards: React.FC<StatCardsProps> = ({
  bookings,
  displayMonth,
  isLoading,
  onSelectPending,
}) => {
  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const confirmedCount = activeBookings.filter((b) => b.status === 'confirmed').length;
  const pendingCount = activeBookings.filter((b) => b.status === 'pending').length;

  const totalNightsBooked = activeBookings.reduce((acc, b) => {
    try {
      const nights = Math.max(
        1,
        differenceInCalendarDays(parseISO(b.untilWhen), parseISO(b.when))
      );
      return acc + nights;
    } catch {
      return acc;
    }
  }, 0);

  const avgNights =
    activeBookings.length > 0
      ? (totalNightsBooked / activeBookings.length).toFixed(1)
      : null;

  const monthDays = eachDayOfInterval({
    start: startOfMonth(displayMonth),
    end: endOfMonth(displayMonth),
  });
  const bookedDaysInMonth = monthDays.reduce((count, day) => {
    const dayIso = format(day, 'yyyy-MM-dd');
    const isOccupied = activeBookings.some(
      (b) => dayIso >= b.when && dayIso < b.untilWhen
    );
    return isOccupied ? count + 1 : count;
  }, 0);
  const occupancyPct = Math.round((bookedDaysInMonth / monthDays.length) * 100);
  const monthLabel = format(displayMonth, 'MMM');
  const monthPrefix = format(displayMonth, 'yyyy-MM');
  const monthBookings = activeBookings.filter((b) => b.when.startsWith(monthPrefix));
  const monthProfit = monthBookings.reduce((sum, b) => sum + Math.max(0, b.amount ?? 0), 0);

  if (isLoading && bookings.length === 0) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 animate-pulse space-y-2.5"
          >
            <div className="h-3 w-24 bg-zinc-800 rounded" />
            <div className="h-7 w-14 bg-zinc-800 rounded" />
            <div className="h-3 w-20 bg-zinc-800/70 rounded" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      {/* Active Bookings */}
      <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
        <span className="text-xs font-medium text-zinc-400">Active Bookings</span>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {activeBookings.length}
          </span>
          <span className="text-xs text-zinc-500 tabular-nums">
            {confirmedCount} confirmed
          </span>
        </div>
      </div>

      {/* Month Occupancy */}
      <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-400">
            {monthLabel} Occupancy
          </span>
          <span className="text-xs text-zinc-500 tabular-nums">
            {bookedDaysInMonth}/{monthDays.length} nights
          </span>
        </div>
        <div className="mt-2 space-y-2">
          <span className="block text-xl sm:text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {occupancyPct}%
          </span>
          <div className="h-[3px] w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${occupancyPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Booked Nights */}
      <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
        <span className="text-xs font-medium text-zinc-400">Booked Nights</span>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {totalNightsBooked}
          </span>
          <span className="text-xs text-zinc-500 tabular-nums">
            {avgNights ? `avg ${avgNights} / stay` : '—'}
          </span>
        </div>
      </div>

      {/* Monthly Profit */}
      <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
        <span className="text-xs font-medium text-zinc-400">{monthLabel} Profit</span>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-semibold tracking-tight text-emerald-400 tabular-nums">
            ₱{monthProfit.toLocaleString('en-US')}
          </span>
          <span className="text-xs text-zinc-500 tabular-nums">
            {monthBookings.length} {monthBookings.length === 1 ? 'stay' : 'stays'}
          </span>
        </div>
      </div>

      {/* Pending Deposit (Attention Tile) */}
      {pendingCount > 0 ? (
        <button
          type="button"
          onClick={onSelectPending}
          className="col-span-2 lg:col-span-1 text-left bg-amber-500/[0.06] hover:bg-amber-500/[0.1] border border-amber-500/40 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between transition-colors"
        >
          <span className="text-xs font-medium text-amber-300">Pending Deposit</span>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-xl sm:text-2xl font-semibold tracking-tight text-amber-300 tabular-nums">
              {pendingCount}
            </span>
            <span className="text-xs font-medium text-amber-300 inline-flex items-center gap-1">
              Review
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </span>
          </div>
        </button>
      ) : (
        <div className="col-span-2 lg:col-span-1 bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
          <span className="text-xs font-medium text-zinc-400">Pending Deposit</span>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
              0
            </span>
            <span className="text-xs text-zinc-500">All clear</span>
          </div>
        </div>
      )}
    </div>
  );
};
