import { differenceInCalendarDays, endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import { BookingRecord } from '../types.js';

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function toCsvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsvCell).join(',');
}

export interface UnitCsvExportOptions {
  displayMonth: Date;
  bookings: BookingRecord[];
}

export function buildUnitMonthlyCsv({
  displayMonth,
  bookings,
}: UnitCsvExportOptions): string {
  const monthStartIso = format(startOfMonth(displayMonth), 'yyyy-MM-dd');
  const monthEndIso = format(endOfMonth(displayMonth), 'yyyy-MM-dd');
  const monthPrefix = format(displayMonth, 'yyyy-MM');
  const monthLabel = format(displayMonth, 'MMMM yyyy');

  const monthBookings = bookings
    .filter(
      (b) =>
        b.when.startsWith(monthPrefix) ||
        (b.when <= monthEndIso && b.untilWhen > monthStartIso)
    )
    .sort((a, b) => a.when.localeCompare(b.when) || a.who.localeCompare(b.who));

  let confirmedCount = 0;
  let pendingCount = 0;
  let cancelledCount = 0;
  let activeNights = 0;
  let grossRevenue = 0;
  let totalDownpayments = 0;
  let remainingBalance = 0;

  const lines: string[] = [];
  lines.push(toCsvRow([`CK Transient Inn — Unit 4-224 Monthly Report — ${monthLabel}`]));
  lines.push('');
  lines.push(
    toCsvRow([
      'Guest',
      'Platform',
      'Status',
      'Check-in',
      'Check-out',
      'Nights',
      'Total Rate (PHP)',
      'Downpayment (PHP)',
      'Balance (PHP)',
      'Notes',
    ])
  );

  for (const booking of monthBookings) {
    let nights = 1;
    try {
      nights = Math.max(1, differenceInCalendarDays(parseISO(booking.untilWhen), parseISO(booking.when)));
    } catch {
      nights = 1;
    }

    const totalRate = Math.max(0, booking.amount ?? 0);
    const dp = Math.max(0, booking.dp ?? 0);
    const balance = Math.max(0, Math.round((totalRate - dp) * 100) / 100);

    if (booking.status === 'confirmed') {
      confirmedCount += 1;
    } else if (booking.status === 'pending') {
      pendingCount += 1;
    } else if (booking.status === 'cancelled') {
      cancelledCount += 1;
    }

    if (booking.status !== 'cancelled') {
      activeNights += nights;
      grossRevenue += totalRate;
      totalDownpayments += dp;
      remainingBalance += balance;
    }

    lines.push(
      toCsvRow([
        booking.who,
        booking.where,
        booking.status,
        booking.when,
        booking.untilWhen,
        nights,
        totalRate,
        dp,
        balance,
        booking.notes?.trim() ?? '',
      ])
    );
  }

  lines.push('');
  lines.push(toCsvRow(['Monthly Summary']));
  lines.push(toCsvRow(['Total Bookings', monthBookings.length]));
  lines.push(toCsvRow(['Confirmed', confirmedCount]));
  lines.push(toCsvRow(['Pending', pendingCount]));
  lines.push(toCsvRow(['Cancelled', cancelledCount]));
  lines.push(toCsvRow(['Active Nights', activeNights]));
  lines.push(toCsvRow(['Gross Revenue (PHP)', Math.round(grossRevenue * 100) / 100]));
  lines.push(toCsvRow(['Total Downpayments (PHP)', Math.round(totalDownpayments * 100) / 100]));
  lines.push(toCsvRow(['Remaining Balance (PHP)', Math.round(remainingBalance * 100) / 100]));

  return lines.join('\r\n');
}

export function downloadUnitMonthlyCsv(options: UnitCsvExportOptions): string {
  const csvContent = buildUnitMonthlyCsv(options);
  const filename = `ck-unit-4-224-${format(options.displayMonth, 'yyyy-MM')}.csv`;
  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
