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
  isLight?: boolean;
  onSelectPending?: () => void;
}

export const StatCards: React.FC<StatCardsProps> = ({
  bookings,
  displayMonth,
  isLoading,
  isLight = false,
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
            // unslop-anything-ignore decorative-pulse
            className="bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl p-4 motion-safe:animate-pulse motion-reduce:animate-none space-y-2.5"
          >
            <div className="h-3 w-24 bg-[var(--unit-surface-muted)] rounded" />
            <div className="h-7 w-14 bg-[var(--unit-surface-muted)] rounded" />
            <div className="h-3 w-20 bg-[var(--unit-surface-muted)] rounded" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      {/* Active Bookings */}
      <div className="bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl p-3.5 sm:p-4 flex flex-col justify-between transition-colors">
        <span className="text-xs font-medium text-[var(--unit-muted)]">Active Bookings</span>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--unit-fg)] tabular-nums">
            {activeBookings.length}
          </span>
          <span className="text-xs text-[var(--unit-muted)] tabular-nums">
            {confirmedCount} confirmed
          </span>
        </div>
      </div>

      {/* Month Occupancy */}
      <div className="bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl p-3.5 sm:p-4 flex flex-col justify-between transition-colors">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--unit-muted)]">
            {monthLabel} Occupancy
          </span>
          <span className="text-xs text-[var(--unit-muted)] tabular-nums">
            {bookedDaysInMonth}/{monthDays.length} nights
          </span>
        </div>
        <div className="mt-2 space-y-2">
          <span className="block text-xl sm:text-2xl font-semibold tracking-tight text-[var(--unit-fg)] tabular-nums">
            {occupancyPct}%
          </span>
          <div className="h-[3px] w-full rounded-full bg-[var(--unit-cell-border)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--unit-accent)] transition-[width] duration-300"
              style={{ width: `${occupancyPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Booked Nights */}
      <div className="bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl p-3.5 sm:p-4 flex flex-col justify-between transition-colors">
        <span className="text-xs font-medium text-[var(--unit-muted)]">Booked Nights</span>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--unit-fg)] tabular-nums">
            {totalNightsBooked}
          </span>
          <span className="text-xs text-[var(--unit-muted)] tabular-nums">
            {avgNights ? `avg ${avgNights} / stay` : '—'}
          </span>
        </div>
      </div>

      {/* Monthly Profit */}
      <div className="bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl p-3.5 sm:p-4 flex flex-col justify-between transition-colors">
        <span className="text-xs font-medium text-[var(--unit-muted)]">{monthLabel} Profit</span>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--unit-accent-text)] tabular-nums">
            ₱{monthProfit.toLocaleString('en-US')}
          </span>
          <span className="text-xs text-[var(--unit-muted)] tabular-nums">
            {monthBookings.length} {monthBookings.length === 1 ? 'stay' : 'stays'}
          </span>
        </div>
      </div>

      {/* Pending Deposit (Attention Tile) */}
      {pendingCount > 0 ? (
        <button
          type="button"
          onClick={onSelectPending}
          className={`col-span-2 lg:col-span-1 text-left rounded-xl p-3.5 sm:p-4 flex flex-col justify-between transition-colors border ${
            isLight
              ? 'bg-amber-500/10 hover:bg-amber-500/15 border-amber-500/45'
              : 'bg-amber-500/[0.06] hover:bg-amber-500/[0.1] border-amber-500/40'
          }`}
        >
          <span className={`text-xs font-medium ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
            Pending Deposit
          </span>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={`text-xl sm:text-2xl font-semibold tracking-tight tabular-nums ${
                isLight ? 'text-amber-900' : 'text-amber-300'
              }`}
            >
              {pendingCount}
            </span>
            <span
              className={`text-xs font-medium inline-flex items-center gap-1 ${
                isLight ? 'text-amber-800' : 'text-amber-300'
              }`}
            >
              Review
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </span>
          </div>
        </button>
      ) : (
        <div className="col-span-2 lg:col-span-1 bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl p-3.5 sm:p-4 flex flex-col justify-between transition-colors">
          <span className="text-xs font-medium text-[var(--unit-muted)]">Pending Deposit</span>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--unit-fg)] tabular-nums">
              0
            </span>
            <span className="text-xs text-[var(--unit-muted)]">All clear</span>
          </div>
        </div>
      )}
    </div>
  );
};
