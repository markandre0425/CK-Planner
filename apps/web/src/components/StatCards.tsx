import React from 'react';
import {
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
  subMonths,
} from 'date-fns';
import { ArrowRight, LogIn, LogOut as LogOutIcon } from 'lucide-react';
import { BookingRecord } from '../types.js';

interface StatCardsProps {
  bookings: BookingRecord[];
  displayMonth: Date;
  isLoading: boolean;
  isLight?: boolean;
  onSelectPending?: () => void;
  onSelectBooking?: (booking: BookingRecord) => void;
}

export const StatCards: React.FC<StatCardsProps> = ({
  bookings,
  displayMonth,
  isLoading,
  isLight = false,
  onSelectPending,
  onSelectBooking,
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

  const prevMonthDate = subMonths(displayMonth, 1);
  const prevMonthLabel = format(prevMonthDate, 'MMM');
  const prevMonthPrefix = format(prevMonthDate, 'yyyy-MM');
  const prevMonthDays = eachDayOfInterval({
    start: startOfMonth(prevMonthDate),
    end: endOfMonth(prevMonthDate),
  });
  const prevBookedDaysInMonth = prevMonthDays.reduce((count, day) => {
    const dayIso = format(day, 'yyyy-MM-dd');
    const isOccupied = activeBookings.some(
      (b) => dayIso >= b.when && dayIso < b.untilWhen
    );
    return isOccupied ? count + 1 : count;
  }, 0);
  const prevOccupancyPct = Math.round((prevBookedDaysInMonth / prevMonthDays.length) * 100);
  const prevMonthBookings = activeBookings.filter((b) => b.when.startsWith(prevMonthPrefix));
  const prevMonthProfit = prevMonthBookings.reduce((sum, b) => sum + Math.max(0, b.amount ?? 0), 0);
  const hasPrevMonthData = prevMonthBookings.length > 0 || prevBookedDaysInMonth > 0;
  const occupancyDelta = occupancyPct - prevOccupancyPct;
  const profitDelta = Math.round((monthProfit - prevMonthProfit) * 100) / 100;

  const todayIso = format(new Date(), 'yyyy-MM-dd');
  const checkingInToday = activeBookings.filter((b) => b.when === todayIso);
  const checkingOutToday = activeBookings.filter((b) => b.untilWhen === todayIso);
  const upcomingUnpaidBalance =
    Math.round(
      activeBookings
        .filter((b) => b.untilWhen >= todayIso)
        .reduce((sum, b) => sum + Math.max(0, (b.amount ?? 0) - (b.dp ?? 0)), 0) * 100
    ) / 100;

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
    <div className="space-y-2.5">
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
          <div className="mt-2 space-y-1.5">
            <span className="block text-xl sm:text-2xl font-semibold tracking-tight text-[var(--unit-fg)] tabular-nums">
              {occupancyPct}%
            </span>
            <div className="h-[3px] w-full rounded-full bg-[var(--unit-cell-border)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--unit-accent)] transition-[width] duration-300"
                style={{ width: `${occupancyPct}%` }}
              />
            </div>
            {hasPrevMonthData && (
              <span
                className={`block text-[10px] font-medium tabular-nums ${
                  occupancyDelta >= 0
                    ? isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400/90'
                    : isLight
                    ? 'text-rose-700'
                    : 'text-rose-400/90'
                }`}
              >
                {occupancyDelta >= 0 ? `+${occupancyDelta}%` : `${occupancyDelta}%`} vs {prevMonthLabel}
              </span>
            )}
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

        {/* Monthly Profit & Unpaid Balance */}
        <div className="bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl p-3.5 sm:p-4 flex flex-col justify-between transition-colors">
          <span className="text-xs font-medium text-[var(--unit-muted)]">{monthLabel} Profit</span>
          <div className="mt-2 space-y-0.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--unit-accent-text)] tabular-nums">
                ₱{monthProfit.toLocaleString('en-US')}
              </span>
              <span className="text-xs text-[var(--unit-muted)] tabular-nums">
                {monthBookings.length} {monthBookings.length === 1 ? 'stay' : 'stays'}
              </span>
            </div>
            {hasPrevMonthData && (
              <span
                className={`block text-[10px] font-medium tabular-nums ${
                  profitDelta >= 0
                    ? isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400/90'
                    : isLight
                    ? 'text-rose-700'
                    : 'text-rose-400/90'
                }`}
              >
                {profitDelta >= 0
                  ? `+₱${profitDelta.toLocaleString('en-US')}`
                  : `-₱${Math.abs(profitDelta).toLocaleString('en-US')}`}{' '}
                vs {prevMonthLabel}
              </span>
            )}
            {upcomingUnpaidBalance > 0 && (
              <span
                title="Remaining unpaid balance (Total Rate - Downpayment) across active upcoming stays"
                className={`block text-[11px] font-medium tabular-nums ${
                  isLight ? 'text-amber-700' : 'text-amber-300'
                }`}
              >
                ₱{upcomingUnpaidBalance.toLocaleString('en-US')} unpaid balance
              </span>
            )}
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

      {/* Today's Turnovers Strip */}
      {(checkingInToday.length > 0 || checkingOutToday.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--unit-surface)] border border-[var(--unit-border)] text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--unit-muted)] mr-0.5">
            Today&apos;s Turnovers
          </span>
          {checkingOutToday.map((bookingItem) => (
            <button
              key={`out-${bookingItem.id}`}
              type="button"
              onClick={() => onSelectBooking?.(bookingItem)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium transition-colors ${
                isLight
                  ? 'bg-sky-100 hover:bg-sky-200/80 text-sky-900 border-sky-300'
                  : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border-sky-500/35'
              }`}
              title={`Checking out today (11:00 AM): ${bookingItem.who}`}
            >
              <LogOutIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Checking out today: {bookingItem.who}</span>
            </button>
          ))}
          {checkingInToday.map((bookingItem) => (
            <button
              key={`in-${bookingItem.id}`}
              type="button"
              onClick={() => onSelectBooking?.(bookingItem)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium transition-colors ${
                isLight
                  ? 'bg-emerald-100 hover:bg-emerald-200/80 text-emerald-900 border-emerald-300'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-500/35'
              }`}
              title={`Checking in today (2:00 PM): ${bookingItem.who}`}
            >
              <LogIn className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Checking in today: {bookingItem.who}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
