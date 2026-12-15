import { getPhCalendarEvent } from './calendarThemes.js';

export interface SuggestedStayRate {
  nights: number;
  weekdayNights: number;
  peakOrWeekendNights: number;
  totalAmount: number;
}

function isPeakSeasonDate(dateObj: Date): boolean {
  const monthNum = dateObj.getMonth() + 1;
  const dayNum = dateObj.getDate();
  if (monthNum === 12) return true;
  if (monthNum === 1 && dayNum <= 15) return true;
  if (monthNum === 2) return true; // Panagbenga Festival
  return false;
}

export function calculateSuggestedStayRate(
  checkInIso: string,
  checkOutIso: string,
  weekdayRate = 1500,
  weekendRate = 1800
): SuggestedStayRate | null {
  if (!checkInIso || !checkOutIso || checkOutIso <= checkInIso) {
    return null;
  }

  const startDate = new Date(`${checkInIso}T00:00:00`);
  const endDate = new Date(`${checkOutIso}T00:00:00`);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    return null;
  }

  const nights = Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
  if (nights <= 0 || nights > 365) {
    return null;
  }

  const safeWeekdayRate = weekdayRate > 0 ? weekdayRate : 1500;
  const safeWeekendRate = weekendRate > 0 ? weekendRate : 1800;

  let weekdayNights = 0;
  let peakOrWeekendNights = 0;
  let totalAmount = 0;

  const cursorDate = new Date(startDate.getTime());
  for (let i = 0; i < nights; i++) {
    const yearNum = cursorDate.getFullYear();
    const monthStr = String(cursorDate.getMonth() + 1).padStart(2, '0');
    const dayStr = String(cursorDate.getDate()).padStart(2, '0');
    const dayIso = `${yearNum}-${monthStr}-${dayStr}`;

    const dayOfWeek = cursorDate.getDay(); // 0: Sun, 5: Fri, 6: Sat
    const isWeekend = dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0;
    const isHoliday = Boolean(getPhCalendarEvent(dayIso)?.isHoliday);
    const isPeak = isPeakSeasonDate(cursorDate);

    if (isPeak || isWeekend || isHoliday) {
      peakOrWeekendNights += 1;
      totalAmount += safeWeekendRate;
    } else {
      weekdayNights += 1;
      totalAmount += safeWeekdayRate;
    }

    cursorDate.setDate(cursorDate.getDate() + 1);
  }

  return {
    nights,
    weekdayNights,
    peakOrWeekendNights,
    totalAmount,
  };
}
