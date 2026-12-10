import React from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  addMonths,
  subMonths,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { BookingRecord, BookingPlatform } from '../types.js';
import { getPlatformVisualConfig } from '../utils/platformColors.js';
import { PlatformIcon } from './PlatformIcon.js';

interface PlannerTimelineProps {
  bookings: BookingRecord[];
  displayMonth: Date;
  onChangeDisplayMonth: (month: Date) => void;
  onSelectBookingDate?: (selectedIsoDate: string) => void;
  isLoading?: boolean;
}

const PLATFORMS_LIST: BookingPlatform[] = [
  'Airbnb',
  'Facebook',
  'Agoda',
  'Booking.com',
  'Walk-in',
  'Direct',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const PlannerTimeline: React.FC<PlannerTimelineProps> = ({
  bookings,
  displayMonth,
  onChangeDisplayMonth,
  onSelectBookingDate,
  isLoading = false,
}) => {
  const monthStart = startOfMonth(displayMonth);
  const monthEnd = endOfMonth(displayMonth);
  const calendarDays = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const leadingBlanks = getDay(monthStart);
  const trailingBlanks = (7 - ((leadingBlanks + calendarDays.length) % 7)) % 7;
  const todayIso = format(new Date(), 'yyyy-MM-dd');

  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');

  const getBookingsForDay = (dayIso: string): BookingRecord[] =>
    activeBookings.filter((b) => dayIso >= b.when && dayIso <= b.untilWhen);

  const hasOvernightStay = (dayIso: string): boolean =>
    activeBookings.some((b) => dayIso >= b.when && dayIso < b.untilWhen);

  return (
    <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 sm:p-5 space-y-4">
      {/* Month Navigation & Legend */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
        <div className="flex items-center justify-between sm:justify-start gap-3">
          <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-50">
            {format(displayMonth, 'MMMM yyyy')}
          </h2>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeDisplayMonth(startOfMonth(new Date()))}
              className="px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-zinc-50 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition-colors"
            >
              Today
            </button>
            <div className="flex items-center bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => onChangeDisplayMonth(subMonths(displayMonth, 1))}
                className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-50 hover:bg-zinc-800 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => onChangeDisplayMonth(addMonths(displayMonth, 1))}
                className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-50 hover:bg-zinc-800 transition-colors"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Quiet inline legend */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {PLATFORMS_LIST.map((platformName) => {
            const config = getPlatformVisualConfig(platformName);
            return (
              <span
                key={platformName}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-medium ${config.badgeBg} ${config.badgeText} border ${config.borderAccent}`}
              >
                <PlatformIcon
                  platform={platformName}
                  className={`w-3.5 h-3.5 shrink-0 ${config.iconColor}`}
                />
                <span>{platformName}</span>
              </span>
            );
          })}
        </div>
      </div>

      {/* Calendar Grid (horizontally swipeable on narrow screens) */}
      <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="min-w-[720px] space-y-1.5">
          {/* Day of Week Headers */}
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-zinc-500 uppercase tracking-wider pb-1">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          {/* Calendar Cells */}
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: leadingBlanks }).map((_, idx) => (
              <div
                key={`lead-${idx}`}
                className="min-h-[86px] md:min-h-[100px] rounded-lg bg-zinc-950/30 border border-zinc-900/60"
                aria-hidden="true"
              />
            ))}

            {calendarDays.map((dayItem) => {
              const dayIso = format(dayItem, 'yyyy-MM-dd');
              const bookingsOnThisDay = getBookingsForDay(dayIso);
              const isOccupiedNight = hasOvernightStay(dayIso);
              const isTodayDate = dayIso === todayIso;

              return (
                <button
                  key={dayIso}
                  type="button"
                  onClick={() => onSelectBookingDate?.(dayIso)}
                  aria-label={`Add reservation starting ${format(dayItem, 'MMMM d, yyyy')}`}
                  className={`group text-left min-h-[86px] md:min-h-[100px] p-2 rounded-lg border transition-colors flex flex-col justify-between ${
                    isOccupiedNight
                      ? 'bg-zinc-900/90 border-zinc-700/80 hover:border-zinc-600'
                      : 'bg-zinc-950/60 border-zinc-800/60 hover:border-zinc-700 hover:bg-zinc-900/40'
                  } ${isTodayDate ? 'ring-1 ring-emerald-500/70' : ''}`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-xs font-medium tabular-nums ${
                        isTodayDate
                          ? 'text-emerald-400 font-semibold'
                          : 'text-zinc-300'
                      }`}
                    >
                      {format(dayItem, 'd')}
                    </span>

                    <div className="flex items-center gap-1">
                      {isTodayDate && (
                        <span className="text-[10px] font-medium text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                          Today
                        </span>
                      )}
                      <Plus
                        className="w-3 h-3 text-zinc-600 opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {/* Booking chips */}
                  <div className="space-y-1 mt-1.5 w-full">
                    {isLoading && bookings.length === 0 ? (
                      <div className="h-4 w-full bg-zinc-800/60 rounded animate-pulse" />
                    ) : (
                      bookingsOnThisDay.map((bookingEntry) => {
                        const visualConfig = getPlatformVisualConfig(bookingEntry.where);
                        const isCheckInDay = dayIso === bookingEntry.when;
                        const isCheckOutDay = dayIso === bookingEntry.untilWhen;

                        return (
                          <div
                            key={bookingEntry.id}
                            title={`${bookingEntry.who} (${bookingEntry.where}, ${bookingEntry.status}): ${bookingEntry.when} to ${bookingEntry.untilWhen}`}
                            className={`px-1.5 py-1 rounded text-[11px] font-medium leading-tight flex items-center justify-between gap-1 ${visualConfig.barColor} ${
                              bookingEntry.status === 'pending' ? 'border border-dashed opacity-80' : ''
                            }`}
                          >
                            <span className="flex items-center gap-1 min-w-0">
                              <PlatformIcon
                                platform={bookingEntry.where}
                                className={`w-3 h-3 shrink-0 ${visualConfig.iconColor}`}
                              />
                              <span className="truncate">
                                {bookingEntry.who}
                                {bookingEntry.status === 'pending' ? ' · Pending' : ''}
                              </span>
                            </span>
                            {isCheckInDay && (
                              <span className="text-[9px] font-semibold bg-black/30 px-1 rounded shrink-0">
                                IN
                              </span>
                            )}
                            {isCheckOutDay && (
                              <span className="text-[9px] font-semibold bg-black/30 px-1 rounded shrink-0">
                                OUT
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </button>
              );
            })}

            {Array.from({ length: trailingBlanks }).map((_, idx) => (
              <div
                key={`trail-${idx}`}
                className="min-h-[86px] md:min-h-[100px] rounded-lg bg-zinc-950/30 border border-zinc-900/60"
                aria-hidden="true"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
