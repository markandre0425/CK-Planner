import React, { useState } from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
  parseISO,
  isWithinInterval,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Clock } from 'lucide-react';
import { BookingRecord, BookingPlatform } from '../types.js';
import { getPlatformVisualConfig } from '../utils/platformColors.js';

interface PlannerTimelineProps {
  bookings: BookingRecord[];
  onSelectBookingDate?: (selectedIsoDate: string) => void;
}

const PLATFORMS_LIST: BookingPlatform[] = [
  'Facebook',
  'Airbnb',
  'Agoda',
  'Booking.com',
  'Walk-in',
  'Direct',
];

export const PlannerTimeline: React.FC<PlannerTimelineProps> = ({ bookings }) => {
  const [currentDisplayMonth, setCurrentDisplayMonth] = useState<Date>(new Date(2026, 11, 1)); // Default to Dec 2026 or current

  const monthStart = startOfMonth(currentDisplayMonth);
  const monthEnd = endOfMonth(currentDisplayMonth);
  const calendarDays = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // Get active non-cancelled bookings
  const activeBookings = bookings.filter(
    (bookingItem) => bookingItem.status !== 'cancelled'
  );

  const handlePreviousMonth = () => {
    setCurrentDisplayMonth((previousDate) => subMonths(previousDate, 1));
  };

  const handleNextMonth = () => {
    setCurrentDisplayMonth((previousDate) => addMonths(previousDate, 1));
  };

  const handleResetToToday = () => {
    setCurrentDisplayMonth(new Date());
  };

  // Find bookings occupying a specific day
  const getBookingsForDay = (calendarDay: Date): BookingRecord[] => {
    return activeBookings.filter((bookingItem) => {
      const checkInDate = parseISO(bookingItem.when);
      const checkOutDate = parseISO(bookingItem.untilWhen);

      // In transient rental, a guest occupies from check-in up until the morning of check-out
      // Day is considered booked if calendarDay >= checkIn && calendarDay < checkOut
      return (
        isWithinInterval(calendarDay, { start: checkInDate, end: checkOutDate })
      );
    });
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4 sm:space-y-6">
      {/* Month Navigation Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
            <CalendarIcon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">
              {format(currentDisplayMonth, 'MMMM yyyy')}
            </h2>
            <p className="text-xs text-slate-400">
              Interactive timeline of occupied vs available dates
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleResetToToday}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
          >
            Current Month
          </button>
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            <button
              onClick={handlePreviousMonth}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={handleNextMonth}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Platform Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span className="text-slate-400 font-medium">Platforms:</span>
        {PLATFORMS_LIST.map((platformName) => {
          const config = getPlatformVisualConfig(platformName);
          return (
            <div key={platformName} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950 border border-slate-800">
              <span className={`w-2 h-2 rounded-full ${config.dotColor}`} />
              <span className="text-slate-300">{platformName}</span>
            </div>
          );
        })}
      </div>

      {/* Calendar Grid (horizontally swipeable on narrow screens) */}
      <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="min-w-[640px] space-y-2">
          {/* Day of Week Headers */}
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-slate-400 uppercase tracking-wider">
            <span>Sun</span>
            <span>Mon</span>
            <span>Tue</span>
            <span>Wed</span>
            <span>Thu</span>
            <span>Fri</span>
            <span>Sat</span>
          </div>

          {/* Calendar Cells */}
          <div className="grid grid-cols-7 gap-2">
            {calendarDays.map((dayItem) => {
              const bookingsOnThisDay = getBookingsForDay(dayItem);
              const hasBooking = bookingsOnThisDay.length > 0;
              const isTodayDate = isSameDay(dayItem, new Date());

              return (
                <div
                  key={dayItem.toISOString()}
                  className={`min-h-[88px] md:min-h-[105px] p-2 sm:p-2.5 rounded-xl border transition-all flex flex-col justify-between ${
                    hasBooking
                      ? 'bg-slate-950/80 border-slate-700/80'
                      : 'bg-slate-950/40 border-slate-800/60 hover:border-slate-700'
                  } ${isTodayDate ? 'ring-2 ring-blue-500/50' : ''}`}
                >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-bold ${
                    isTodayDate
                      ? 'text-blue-400'
                      : isSameMonth(dayItem, currentDisplayMonth)
                      ? 'text-slate-300'
                      : 'text-slate-600'
                  }`}
                >
                  {format(dayItem, 'd')}
                </span>
                {isTodayDate && (
                  <span className="text-[10px] uppercase font-bold text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded">
                    Today
                  </span>
                )}
              </div>

              {/* Booking chips on this day */}
              <div className="space-y-1 mt-1.5">
                {bookingsOnThisDay.map((bookingEntry) => {
                  const visualConfig = getPlatformVisualConfig(bookingEntry.where);
                  const isCheckInDay = isSameDay(dayItem, parseISO(bookingEntry.when));
                  const isCheckOutDay = isSameDay(dayItem, parseISO(bookingEntry.untilWhen));

                  return (
                    <div
                      key={bookingEntry.id}
                      title={`${bookingEntry.who} (${bookingEntry.where}): ${bookingEntry.when} to ${bookingEntry.untilWhen}`}
                      className={`px-2 py-1 rounded text-[11px] font-medium leading-tight truncate shadow-sm ${visualConfig.barColor}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{bookingEntry.who}</span>
                        {isCheckInDay && (
                          <span className="text-[9px] font-bold bg-black/30 px-1 rounded shrink-0">
                            IN
                          </span>
                        )}
                        {isCheckOutDay && (
                          <span className="text-[9px] font-bold bg-black/30 px-1 rounded shrink-0">
                            OUT
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {!hasBooking && (
                  <div className="text-[11px] text-slate-600 font-mono italic">
                    Available
                  </div>
                )}
              </div>

              <div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">
                <Clock className="w-2.5 h-2.5" />
                <span>{hasBooking ? 'Reserved' : 'Vacant'}</span>
              </div>
            </div>
          );
        })}
          </div>
        </div>
      </div>
    </div>
  );
};
